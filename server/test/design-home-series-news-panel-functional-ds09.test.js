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

const plain = value =>
  JSON.parse(JSON.stringify(value));

function entry(id, kind = "upcoming", extra = {}) {
  return {
    itemId: `qa-${id}`,
    externalId: String(id),
    type: "serie",
    source: "tmdb",
    title: `QA Serie ${id}`,
    season: 2,
    episode: 4,
    date: kind === "upcoming"
      ? "2026-11-29"
      : "2026-11-27",
    daysUntil: kind === "upcoming" ? 1 : -1,
    kind,
    cover: "",
    ...extra
  };
}

class Node {
  constructor() {
    this.children = [];
    this.fields = new Map();
    this.attributes = {};
    this.dataset = {};
    this.listeners = {};
    this.textContent = "";
    this.disabled = false;
    this.hidden = false;
  }

  querySelector(selector) {
    return this.fields.get(selector) || null;
  }

  setAttribute(key, value) {
    this.attributes[key] = value;
  }

  replaceChildren(...children) {
    this.children = children;
  }

  append(...children) {
    this.children.push(...children);
  }

  replaceWith(node) {
    this.replacement = node;
  }

  addEventListener(name, callback) {
    this.listeners[name] = callback;
  }

  contains() {
    return false;
  }

  focus() {
    this.focused = true;
  }

  cloneNode() {
    const clone = new Node();

    for (const [key, node] of this.fields) {
      clone.fields.set(key, node.cloneNode());
    }

    return clone;
  }
}

function fixture({
  lang = "es",
  getNews = async () => ({
    upcoming: [entry(1)],
    recent: []
  }),
  openDetail = async () => ({ ok: true })
} = {}) {
  const start = home.indexOf(
    "let homeSeriesNewsGeneration = 0;"
  );

  const end = home.indexOf(
    "let homeWeeklyMetricsGeneration = 0;",
    start
  );

  assert.ok(start >= 0 && end > start);

  const templateRow = new Node();

  for (const name of [
    "cover",
    "title",
    "description",
    "date",
    "status",
    "action"
  ]) {
    templateRow.fields.set(
      `[data-ds09-update-${name}]`,
      new Node()
    );
  }

  const list = new Node();
  const feedback = new Node();
  const title = new Node();
  const panel = new Node();

  panel.fields.set(".ds09-updates-list", list);
  panel.fields.set(".ds09-updates-feedback", feedback);
  panel.fields.set("h3", title);

  const mount = new Node();

  mount.fields.set(".ds09-updates-panel", panel);

  const content = new Node();

  content.fields.set(".ds09-update-row", templateRow);

  const template = { content };

  const opened = [];
  const toasts = [];

  const context = vm.createContext({
    document: {
      activeElement: null,

      getElementById(id) {
        if (id === "ds09HomeUpdatesMount") return mount;
        if (id === "ds09HomeUpdatesTemplate") return template;
        return null;
      },

      createElement() {
        return new Node();
      },

      createDocumentFragment() {
        return new Node();
      }
    },

    window: {
      I18n: {
        getLang: () => lang,

        t(key) {
          if (key === "home_news_episode") {
            return lang === "es"
              ? "Temporada {season} · Episodio {episode}"
              : "Season {season} · Episode {episode}";
          }

          return key;
        }
      },

      LibraryUI: {
        async openDetailByItemId(id, options) {
          opened.push({ id, options });

          return openDetail(id, options);
        }
      },

      toast(options) {
        toasts.push(options);
      }
    },

    _normalizeHomeCoverUrl(value) {
      return typeof value === "string" &&
        /^https:\/\//.test(value)
          ? value
          : "";
    },

    ApiClient: {
      getHomeSeriesNews: getNews
    }
  });

  vm.runInContext(
    home.slice(start, end),
    context
  );

  return {
    opened,
    toasts,
    panel,
    list,
    feedback,

    select: data => plain(
      context.selectHomeSeriesNewsRows(data)
    ),

    row: (data, locale = "es-ES") =>
      context.createHomeSeriesNewsRow(
        templateRow,
        data,
        locale
      ),

    render: (data, state = "ready") =>
      context.renderHomeSeriesNews(data, state),

    refresh: () =>
      context.refreshHomeSeriesNews(),

    open: (id, button) =>
      context.openHomeSeriesNewsItem(id, button)
  };
}

test(
  "HOME-06B: conserva plantilla, calendario y progreso anteriores",
  () => {
    assert.match(
      html,
      /<template id="ds09HomeUpdatesTemplate">/
    );

    assert.match(html, /id="ds09WeeklyMetrics"/);
    assert.match(html, /id="ds09ConsistencyPanel"/);
    assert.match(html, /id="continueGrid"/);
    assert.match(html, /id="backlogList"/);

    assert.match(
      home,
      /await consistencyTask;/
    );
  }
);

test(
  "HOME-06B: seis filas como maximo, fechas y datos invalidos protegidos",
  () => {
    const f = fixture();

    const result = f.select({
      upcoming: [
        ...Array.from(
          { length: 5 },
          (_, i) => entry(i + 1)
        ),
        entry(1),
        entry(99, "upcoming", {
          date: "2026-11-31"
        })
      ],

      recent: [
        ...Array.from(
          { length: 4 },
          (_, i) => entry(i + 10, "recent")
        ),
        entry(50, "recent", {
          daysUntil: 5
        })
      ]
    });

    assert.equal(result.rows.length, 6);
    assert.equal(result.total, 9);

    assert.deepEqual(
      result.rows.map(row => row.itemId),
      [
        "qa-1",
        "qa-2",
        "qa-3",
        "qa-10",
        "qa-11",
        "qa-12"
      ]
    );

    assert.throws(
      () => f.select(null),
      /invalid_home_series_news/
    );

    assert.throws(
      () => f.select({ upcoming: [] }),
      /invalid_home_series_news/
    );

    assert.match(html, /id="ds09HomeUpdatesMount"/);
    assert.match(css, /HOME-06B: novedades funcionales/);

    for (const key of [
      "home_news_episode",
      "home_news_recent",
      "home_news_today",
      "home_news_tomorrow",
      "home_news_upcoming",
      "home_news_open",
      "home_news_open_error",
      "home_news_empty",
      "home_news_error",
      "home_news_partial",
      "home_news_count"
    ]) {
      assert.equal(
        (i18n.match(new RegExp(`${key}:`, "g")) || []).length,
        2
      );
    }
  }
);

test(
  "HOME-06B: portadas seguras, textos literales y botones nativos",
  () => {
    const f = fixture();

    const dangerous = '<img src=x onerror="alert(1)">';

    const row = f.row(
      entry(1, "upcoming", {
        title: dangerous,
        cover: "javascript:alert(1)"
      })
    );

    assert.equal(
      row.querySelector("[data-ds09-update-title]").textContent,
      dangerous
    );

    assert.equal(
      row.querySelector("[data-ds09-update-description]").textContent,
      "Temporada 2 · Episodio 4"
    );

    assert.equal(
      row.querySelector("[data-ds09-update-status]").textContent,
      "home_news_tomorrow"
    );

    assert.equal(
      row.querySelector("[data-ds09-update-cover]")
        .children[0].textContent,
      "TV"
    );

    const button = row.querySelector(
      "[data-ds09-update-action]"
    ).replacement;

    assert.equal(button.type, "button");

    assert.ok(
      button.attributes["aria-label"].includes(dangerous)
    );

    const safe = f.row(
      entry(2, "recent", {
        cover: "https://example.test/poster.jpg"
      })
    );

    const image = safe.querySelector(
      "[data-ds09-update-cover]"
    ).children[0];

    assert.equal(
      image.src,
      "https://example.test/poster.jpg"
    );

    assert.equal(image.alt, "");
    assert.equal(image.loading, "lazy");

    image.listeners.error();

    assert.equal(
      safe.querySelector("[data-ds09-update-cover]")
        .children[0].textContent,
      "TV"
    );

    const en = fixture({ lang: "en" });

    assert.equal(
      en.row(entry(3), "en-GB")
        .querySelector("[data-ds09-update-description]")
        .textContent,
      "Season 2 · Episode 4"
    );

    assert.ok(
      row.querySelector("[data-ds09-update-date]")
        .textContent.includes("29")
    );
  }
);

test(
  "HOME-06B: abre ficha real, protege doble clic y recupera errores",
  async () => {
    let resolve;

    const f = fixture({
      openDetail: () => new Promise(done => {
        resolve = done;
      })
    });

    const button = new Node();

    const pending = f.open("qa-1", button);

    assert.equal(button.disabled, true);

    assert.equal(
      await f.open("qa-1", button),
      false
    );

    assert.equal(f.opened.length, 1);
    assert.equal(f.opened[0].id, "qa-1");

    assert.equal(
      f.opened[0].options.triggerEl,
      button
    );

    resolve({ ok: true });

    assert.equal(await pending, true);
    assert.equal(button.disabled, false);

    const failed = fixture({
      openDetail: async () => ({
        ok: false,
        reason: "not_found"
      })
    });

    const retry = new Node();

    assert.equal(
      await failed.open("qa-missing", retry),
      false
    );

    assert.equal(retry.disabled, false);
    assert.equal(failed.toasts.length, 1);
  }
);

test(
  "HOME-06B: carga, vacio, error y respuestas antiguas protegidas",
  async () => {
    const pending = [];

    const f = fixture({
      getNews: () => new Promise((resolve, reject) => {
        pending.push({ resolve, reject });
      })
    });

    f.render({
      upcoming: [],
      recent: []
    });

    assert.equal(f.list.hidden, true);
    assert.equal(f.feedback.textContent, "home_news_empty");

    f.render({
      upcoming: [entry(9)],
      recent: [],
      partial: true
    });

    assert.equal(f.list.hidden, false);
    assert.equal(f.feedback.textContent, "home_news_partial");

    f.render({
      upcoming: [],
      recent: [],
      partial: true
    });

    assert.equal(f.list.hidden, true);
    assert.equal(f.feedback.textContent, "home_news_error");

    const older = f.refresh();
    const newer = f.refresh();

    assert.equal(
      f.panel.attributes["aria-busy"],
      "true"
    );

    pending[1].resolve({
      upcoming: [entry(9)],
      recent: []
    });

    await newer;

    assert.equal(f.list.hidden, false);

    assert.equal(
      f.panel.attributes["aria-busy"],
      "false"
    );

    const feedbackBefore = f.feedback.textContent;

    pending[0].reject(new Error("qa_stale"));

    await older;

    assert.equal(
      f.feedback.textContent,
      feedbackBefore
    );

    const failed = f.refresh();

    pending[2].reject(new Error("qa_network"));

    await failed;

    assert.equal(f.list.hidden, true);
    assert.equal(f.feedback.textContent, "home_news_error");

    assert.match(
      home,
      /const seriesNewsTask = refreshHomeSeriesNews\(\);/
    );

    assert.match(home, /await seriesNewsTask;/);

    assert.match(
      home,
      /await ApiClient\.getHomeSeriesNews\(\)/
    );

    const start = home.indexOf(
      "let homeSeriesNewsGeneration = 0;"
    );

    const end = home.indexOf(
      "let homeWeeklyMetricsGeneration = 0;",
      start
    );

    assert.doesNotMatch(
      home.slice(start, end),
      /innerHTML|insertAdjacentHTML|updateLibraryItem\(|Math\.random/
    );
  }
);
