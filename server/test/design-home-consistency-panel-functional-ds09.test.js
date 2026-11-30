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

function sample(overrides = {}) {
  return {
    weekStart: "2026-11-23",
    weekEnd: "2026-11-29",
    currentStreak: 5,
    longestStreak: 14,
    activeDaysThisWeek: 5,

    days: Array.from({ length: 7 }, (_, index) => ({
      date: `2026-11-${23 + index}`,
      active: index >= 1 && index <= 5,
      today: index === 5,
      future: index === 6
    })),

    ...overrides
  };
}

function fixture({
  lang = "es",
  getStats = async () => sample()
} = {}) {
  const start = home.indexOf(
    "let homeConsistencyGeneration = 0;"
  );

  const end = home.indexOf(
    "async function renderHomeDashboard()",
    start
  );

  assert.ok(start >= 0 && end > start);

  const elements = new Map();

  function element(id) {
    if (!elements.has(id)) {
      const classes = new Set();

      elements.set(id, {
        textContent: "",
        dataset: {},
        attributes: {},
        classes,

        classList: {
          toggle(name, force) {
            if (force) classes.add(name);
            else classes.delete(name);
          }
        },

        setAttribute(name, value) {
          this.attributes[name] = value;
        },

        removeAttribute(name) {
          delete this.attributes[name];
        }
      });
    }

    return elements.get(id);
  }

  const context = vm.createContext({
    document: {
      getElementById: element
    },

    window: {
      I18n: {
        getLang: () => lang,

        t(key) {
          if (key === "home_day_singular") {
            return lang === "es" ? "día" : "day";
          }

          if (key === "home_day_plural") {
            return lang === "es" ? "días" : "days";
          }

          if (key === "home_consistency_week_count") {
            return lang === "es"
              ? "{count} de 7 días activos esta semana"
              : "{count} of 7 active days this week";
          }

          return key;
        }
      }
    },

    ApiClient: {
      getHomeConsistencyStats: getStats
    }
  });

  vm.runInContext(home.slice(start, end), context);

  return {
    element,
    text: id => element(id).textContent,

    render: (stats, state = "ready") =>
      context.renderHomeConsistencyPanel(stats, state),

    refresh: () =>
      context.refreshHomeConsistencyPanel()
  };
}

test(
  "HOME-05C: conserva estadisticas semanales, resumen y reto",
  () => {
    assert.match(html, /id="ds09WeeklyMetrics"/);
    assert.match(html, /id="metricStreak"/);
    assert.match(html, /id="challengeTitle"/);
    assert.match(home, /ApiClient\.getHomeStats\(\)/);
    assert.match(home, /await weeklyMetricsTask;/);
  }
);

test(
  "HOME-05C: calendario accesible, siete dias y traducciones",
  () => {
    assert.match(html, /id="ds09ConsistencyPanel"/);

    const start = html.indexOf('id="ds09ConsistencyPanel"');
    const end = html.indexOf("</section>", start);
    const panel = html.slice(start, end);

    assert.match(panel, /aria-labelledby="ds09ConsistencyTitle"/);
    assert.match(panel, /role="status"/);
    assert.match(panel, /aria-live="polite"/);
    assert.match(panel, /role="list"/);

    for (let i = 0; i < 7; i++) {
      for (const id of [
        `ds09ConsistencyDay${i}`,
        `ds09ConsistencyWeekday${i}`,
        `ds09ConsistencyMarker${i}`,
        `ds09ConsistencyLabel${i}`
      ]) {
        assert.equal(
          (panel.match(new RegExp(`id="${id}"`, "g")) || []).length,
          1
        );
      }
    }

    assert.match(
      css,
      /\.ds09-consistency-days\s*\{[\s\S]*?grid-template-columns:\s*repeat\(7,\s*minmax\(0,\s*1fr\)\)/
    );

    for (const key of [
      "home_consistency_title",
      "home_consistency_current",
      "home_consistency_record",
      "home_consistency_calendar",
      "home_consistency_active",
      "home_consistency_inactive",
      "home_consistency_future",
      "home_consistency_week_count",
      "home_consistency_error"
    ]) {
      assert.equal(
        (i18n.match(new RegExp(`${key}:`, "g")) || []).length,
        2
      );
    }
  }
);

test(
  "HOME-05C: rachas reales, calendario civil y saludo sincronizado",
  () => {
    const f = fixture();

    f.render(sample());

    assert.equal(
      f.text("ds09ConsistencyCurrent"),
      "5 días"
    );

    assert.equal(
      f.text("ds09ConsistencyRecord"),
      "14 días"
    );

    assert.equal(f.text("metricStreak"), "5 días");

    assert.ok(
      f.element("welcomeStreakChip").classes.has("is-warm")
    );

    assert.equal(
      f.text("ds09ConsistencyStatus"),
      "5 de 7 días activos esta semana"
    );

    assert.deepEqual(
      Array.from(
        { length: 7 },
        (_, i) => f.element(`ds09ConsistencyDay${i}`).dataset.state
      ),
      [
        "inactive",
        "active",
        "active",
        "active",
        "active",
        "active",
        "future"
      ]
    );

    assert.equal(
      f.element("ds09ConsistencyDay5").attributes["aria-current"],
      "date"
    );

    assert.equal(f.text("ds09ConsistencyMarker0"), "23");
    assert.equal(f.text("ds09ConsistencyMarker5"), "✓");
    assert.equal(f.text("ds09ConsistencyMarker6"), "29");

    assert.ok(
      f.text("ds09ConsistencyLabel5").includes("28")
    );

    assert.ok(
      f.text("ds09ConsistencyRange").includes("23")
    );

    const en = fixture({ lang: "en" });

    en.render(sample());

    assert.equal(en.text("ds09ConsistencyCurrent"), "5 days");

    assert.equal(
      en.text("ds09ConsistencyStatus"),
      "5 of 7 active days this week"
    );
  }
);

test(
  "HOME-05C: cero, carga y errores diferenciados; datos invalidos rechazados",
  () => {
    const f = fixture();

    const empty = sample({
      currentStreak: 0,
      longestStreak: 0,
      activeDaysThisWeek: 0
    });

    empty.days = empty.days.map(
      day => ({ ...day, active: false })
    );

    f.render(empty);

    assert.equal(f.text("ds09ConsistencyCurrent"), "0 días");
    assert.equal(f.text("ds09ConsistencyRecord"), "0 días");

    assert.ok(
      f.element("welcomeStreakChip").classes.has("is-hidden")
    );

    f.render(null, "loading");

    assert.equal(f.text("ds09ConsistencyCurrent"), "…");

    assert.equal(
      f.element("ds09ConsistencyPanel").attributes["aria-busy"],
      "true"
    );

    assert.equal(
      f.element("ds09ConsistencyDay5").attributes["aria-current"],
      undefined
    );

    for (const invalid of [
      null,
      sample({ currentStreak: "5" }),
      sample({ longestStreak: 2 }),
      sample({ activeDaysThisWeek: 6 }),
      sample({ days: [] }),
      sample({
        days: sample().days.map(
          day => ({ ...day, today: false })
        )
      }),
      sample({
        days: sample().days.map(
          (day, i) => i === 6
            ? { ...day, active: true }
            : day
        )
      })
    ]) {
      f.render(invalid);

      assert.equal(f.text("ds09ConsistencyCurrent"), "—");
      assert.equal(f.text("ds09ConsistencyRecord"), "—");

      assert.equal(
        f.text("ds09ConsistencyStatus"),
        "home_consistency_error"
      );

      assert.equal(
        f.element("ds09ConsistencyPanel").attributes["aria-busy"],
        "false"
      );
    }
  }
);

test(
  "HOME-05C: refresco independiente y descarte de respuestas antiguas",
  async () => {
    const pending = [];

    const f = fixture({
      getStats: () => new Promise((resolve, reject) => {
        pending.push({ resolve, reject });
      })
    });

    const older = f.refresh();
    const newer = f.refresh();

    pending[1].resolve(sample({ longestStreak: 30 }));

    await newer;

    pending[0].resolve(sample());

    await older;

    assert.equal(
      f.text("ds09ConsistencyRecord"),
      "30 días"
    );

    const staleError = f.refresh();
    const success = f.refresh();

    pending[3].resolve(sample({ longestStreak: 31 }));
    await success;

    pending[2].reject(new Error("qa_stale"));
    await staleError;

    assert.equal(
      f.text("ds09ConsistencyRecord"),
      "31 días"
    );

    const failure = f.refresh();

    pending[4].reject(new Error("qa_unavailable"));

    await failure;

    assert.equal(
      f.text("ds09ConsistencyStatus"),
      "home_consistency_error"
    );

    assert.match(
      home,
      /const consistencyTask = refreshHomeConsistencyPanel\(\);/
    );

    assert.match(home, /await consistencyTask;/);

    assert.match(
      home,
      /await ApiClient\.getHomeConsistencyStats\(\)/
    );

    const start = home.indexOf(
      "async function renderHomeDashboard()"
    );

    const end = home.indexOf(
      "  function animateNumber(",
      start
    );

    assert.doesNotMatch(
      home.slice(start, end),
      /stats\?\.streakDays/
    );

    const renderStart = home.indexOf(
      "function renderHomeConsistencyPanel("
    );

    assert.doesNotMatch(
      home.slice(renderStart, start),
      /innerHTML|weeklyMinutes|todayMinutes|Math\.random/
    );
  }
);
