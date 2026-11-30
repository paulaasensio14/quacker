import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const root = new URL("../../", import.meta.url);

const read = path =>
  fs.readFileSync(new URL(path, root), "utf8");

const html = read("dashboard.html");
const css = read("assets/css/design-home.css");
const home = read("assets/js/app/home-lists-ui.js");
const i18n = read("assets/js/app/i18n.js");

const ids = [
  "ds09WeeklyEpisodes",
  "ds09WeeklyPages",
  "ds09WeeklyGames",
  "ds09WeeklyMovies"
];

function sample(overrides = {}) {
  const start = new Date(2026, 10, 23);
  const end = new Date(2026, 10, 30);

  return {
    weekStart: start.toISOString(),
    weekEndExclusive: end.toISOString(),
    episodesWatched: 8,
    pagesRead: 145,
    gameHours: 4.5,
    moviesWatched: 3,
    ...overrides
  };
}

function fixture({
  lang = "es",
  getStats = async () => sample()
} = {}) {
  const start = home.indexOf(
    "let homeWeeklyMetricsGeneration = 0;"
  );

  const end = home.indexOf(
    "async function renderHomeDashboard()",
    start
  );

  assert.ok(start >= 0 && end > start);

  const elements = new Map();

  for (const id of [
    "ds09WeeklyMetrics",
    "ds09WeeklyRange",
    "ds09WeeklyStatus",
    "ds09WeeklyPagesNote",
    "ds09WeeklyGamesNote",
    ...ids
  ]) {
    elements.set(id, {
      textContent: "",
      dataset: {},
      attributes: {},
      setAttribute(key, value) {
        this.attributes[key] = value;
      }
    });
  }

  const context = vm.createContext({
    window: {
      I18n: {
        getLang: () => lang,
        t: key => key
      }
    },

    document: {
      getElementById: id =>
        elements.get(id) || null
    },

    ApiClient: {
      getHomeWeeklyConsumptionStats: getStats
    }
  });

  vm.runInContext(
    home.slice(start, end),
    context
  );

  return {
    elements,

    text: id =>
      elements.get(id).textContent,

    render: (data, state = "ready") =>
      context.renderHomeWeeklyMetrics(data, state),

    refresh: () =>
      context.refreshHomeWeeklyMetrics()
  };
}

test(
  "HOME-04C: conserva resumen, racha, reto e historial anteriores",
  () => {
    assert.match(html, /id="metricWeeklyTime"/);
    assert.match(html, /id="metricStreak"/);
    assert.match(html, /id="challengeTitle"/);
    assert.match(home, /ApiClient\.getHomeStats\(\)/);
    assert.match(home, /ApiClient\.getMonthlyChallenge\(\)/);
    assert.match(home, /ApiClient\.getLastActivityDetailed\(\)/);
  }
);

test(
  "HOME-04C: cuatro metricas accesibles, responsive y traducidas",
  () => {
    const start = html.indexOf('id="ds09WeeklyMetrics"');

    const end = html.indexOf("</section>", start);

    assert.ok(start >= 0 && end > start);

    const panel = html.slice(start, end);

    for (const id of ids) {
      assert.equal(
        (panel.match(new RegExp(`id="${id}"`, "g")) || []).length,
        1
      );
    }

    assert.match(panel, /aria-labelledby="ds09WeeklyTitle"/);
    assert.match(panel, /role="status"/);
    assert.match(panel, /aria-live="polite"/);

    assert.match(
      css,
      /\.ds09-weekly-grid\s*\{[\s\S]*?grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/
    );

    for (const token of [
      "--q-series",
      "--q-book",
      "--q-game",
      "--q-movie"
    ]) {
      assert.ok(
        css.slice(css.indexOf("HOME-04C: estadisticas semanales"))
          .includes(`var(${token})`)
      );
    }

    for (const key of [
      "home_weekly_title",
      "home_weekly_episodes",
      "home_weekly_pages",
      "home_weekly_games",
      "home_weekly_movies",
      "home_weekly_pages_unknown",
      "home_weekly_games_unknown",
      "home_weekly_recorded_note",
      "home_weekly_error",
      "home_weekly_legacy",
      "home_weekly_legacy_note"
    ]) {
      assert.equal(
        (i18n.match(new RegExp(`${key}:`, "g")) || []).length,
        2
      );
    }

    assert.match(
      html,
      /<details class="ds09-legacy-metrics">/
    );
  }
);

test(
  "HOME-04C: datos reales, cero y desconocido diferenciados en ES y EN",
  () => {
    const es = fixture();

    es.render(sample());

    assert.equal(es.text("ds09WeeklyEpisodes"), "8");
    assert.equal(es.text("ds09WeeklyPages"), "145");
    assert.equal(es.text("ds09WeeklyGames"), "4,5 h");
    assert.equal(es.text("ds09WeeklyMovies"), "3");

    assert.ok(es.text("ds09WeeklyRange").length > 0);

    es.render(sample({
      episodesWatched: 0,
      pagesRead: null,
      gameHours: null,
      moviesWatched: 0
    }));

    assert.equal(es.text("ds09WeeklyEpisodes"), "0");
    assert.equal(es.text("ds09WeeklyPages"), "—");
    assert.equal(es.text("ds09WeeklyGames"), "—");
    assert.equal(es.text("ds09WeeklyMovies"), "0");

    assert.equal(
      es.text("ds09WeeklyPagesNote"),
      "home_weekly_pages_unknown"
    );

    assert.equal(
      es.text("ds09WeeklyGamesNote"),
      "home_weekly_games_unknown"
    );

    es.render(sample({
      episodesWatched: "8",
      pagesRead: -1,
      gameHours: Infinity,
      moviesWatched: NaN
    }));

    for (const id of ids) {
      assert.equal(es.text(id), "—");
    }

    es.render(sample({ gameHours: 0.001 }));

    assert.equal(
      es.text("ds09WeeklyGames"),
      "< 0,01 h"
    );

    const en = fixture({ lang: "en" });

    en.render(sample());

    assert.equal(en.text("ds09WeeklyGames"), "4.5 h");

    en.render(sample({ gameHours: 0 }));

    assert.equal(en.text("ds09WeeklyGames"), "0 h");
  }
);

test(
  "HOME-04C: carga y error independientes sin convertir fallos en cero",
  async () => {
    let shouldFail = false;

    const f = fixture({
      getStats: async () => {
        if (shouldFail) {
          throw new Error("qa_history_error");
        }

        return sample();
      }
    });

    await f.refresh();

    assert.equal(f.text("ds09WeeklyEpisodes"), "8");

    shouldFail = true;

    const pending = f.refresh();

    assert.equal(
      f.elements.get("ds09WeeklyMetrics").attributes["aria-busy"],
      "true"
    );

    assert.equal(f.text("ds09WeeklyEpisodes"), "…");

    await pending;

    for (const id of ids) {
      assert.equal(f.text(id), "—");
    }

    assert.equal(
      f.text("ds09WeeklyStatus"),
      "home_weekly_error"
    );

    assert.equal(
      f.elements.get("ds09WeeklyMetrics").attributes["aria-busy"],
      "false"
    );

    shouldFail = false;

    await f.refresh();

    assert.equal(f.text("ds09WeeklyEpisodes"), "8");

    f.render(sample({
      weekStart: "invalid"
    }));

    assert.equal(
      f.text("ds09WeeklyStatus"),
      "home_weekly_error"
    );
  }
);

test(
  "HOME-04C: prevalece la carga mas reciente y reutiliza el refresco de Inicio",
  async () => {
    const pending = [];

    const f = fixture({
      getStats: () => new Promise((resolve, reject) => {
        pending.push({ resolve, reject });
      })
    });

    const older = f.refresh();
    const newer = f.refresh();

    pending[1].resolve(sample({
      episodesWatched: 12
    }));

    await newer;

    assert.equal(f.text("ds09WeeklyEpisodes"), "12");

    pending[0].resolve(sample({
      episodesWatched: 1
    }));

    await older;

    assert.equal(f.text("ds09WeeklyEpisodes"), "12");

    const staleError = f.refresh();
    const valid = f.refresh();

    pending[3].resolve(sample({
      episodesWatched: 20
    }));

    await valid;

    pending[2].reject(new Error("qa_stale"));

    await staleError;

    assert.equal(f.text("ds09WeeklyEpisodes"), "20");

    assert.equal(
      f.text("ds09WeeklyStatus"),
      "home_weekly_recorded_note"
    );

    assert.match(
      home,
      /const weeklyMetricsTask = refreshHomeWeeklyMetrics\(\);/
    );

    assert.match(home, /await weeklyMetricsTask;/);

    assert.match(
      home,
      /await ApiClient\.getHomeWeeklyConsumptionStats\(\)/
    );

    const start = home.indexOf(
      "function renderHomeWeeklyMetrics("
    );

    const end = home.indexOf(
      "async function renderHomeDashboard()",
      start
    );

    assert.doesNotMatch(
      home.slice(start, end),
      /innerHTML|weeklyMinutes|todayMinutes|Math\.random/
    );
  }
);
