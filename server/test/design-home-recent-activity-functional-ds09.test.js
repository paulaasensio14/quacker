import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const root = new URL("../../", import.meta.url);

const read = path =>
  fs.readFileSync(new URL(path, root), "utf8");

const html = read("dashboard.html");
const css = read("assets/css/design-home.css");
const logic = read("assets/js/app/home-lists-ui.js");
const api = read("assets/js/data/api-client.js");
const i18n = read("assets/js/app/i18n.js");

const NOW = new Date("2026-11-28T18:00:00Z");

const plain = value =>
  JSON.parse(JSON.stringify(value));

function extract(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start + 1);

  assert.ok(start >= 0 && end > start);

  return source.slice(start, end);
}

function item(id, extra = {}) {
  return {
    id,
    type: "book",
    title: `QA ${id}`,
    progress: 90,
    meta: {
      pagesRead: 450,
      totalPages: 500
    },
    ...extra
  };
}

function activity(id, offset, extra = {}) {
  return {
    id,
    targetId: "book-1",
    targetType: "library_item",
    type: "progress",
    createdAt: new Date(
      NOW.getTime() + offset * 60000
    ).toISOString(),
    payload: {
      progress: 20
    },
    ...extra
  };
}

function apiFixture({
  http = false,
  library = [],
  activities = [],
  fail = false,
  malformed = false
} = {}) {
  const requests = [];

  const context = vm.createContext({
    Date,

    _normalizeDataId: value =>
      String(value ?? "").trim(),

    _isHttp: () => http,

    _safeState: () => ({
      library,
      activities
    }),

    async _httpJson(method, path) {
      requests.push({ method, path });

      if (fail) {
        throw new Error("qa_network");
      }

      if (malformed) {
        return { invalid: true };
      }

      return path === "/library"
        ? { items: library }
        : { activities };
    }
  });

  vm.runInContext(
    extract(
      api,
      "  function _buildHomeRecentActivity(",
      "  // HOME-06A: novedades"
    ),
    context
  );

  return {
    requests,

    build: (items, records) => plain(
      context._buildHomeRecentActivity(
        items,
        records,
        NOW
      )
    ),

    load: async () =>
      plain(await context.getHomeRecentActivity(NOW))
  };
}

class FakeNode {
  constructor() {
    this.children = [];
    this.fields = new Map();
    this.attributes = {};
    this.dataset = {};
    this.listeners = {};
    this.textContent = "";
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

  focus() {
    this.focused = true;
  }

  cloneNode() {
    const copy = new FakeNode();

    for (const [key, value] of this.fields) {
      copy.fields.set(key, value.cloneNode());
    }

    return copy;
  }
}

function row(id, extra = {}) {
  return {
    id,
    itemId: "book-1",
    itemTitle: `QA ${id}`,
    contentType: "book",
    type: "progress",
    createdAt: "2026-11-28T17:40:00Z",
    progress: 20,
    season: null,
    episode: null,
    ...extra
  };
}

function uiFixture({
  lang = "es",
  getData = async () => ({ activities: [] })
} = {}) {
  const templateRow = new FakeNode();

  for (const field of [
    "icon",
    "title",
    "meta",
    "time"
  ]) {
    templateRow.fields.set(
      `[data-ds09-activity-${field}]`,
      new FakeNode()
    );
  }

  const panel = new FakeNode();
  const list = new FakeNode();
  const feedback = new FakeNode();
  const retry = new FakeNode();
  const button = new FakeNode();

  panel.fields.set("h3", new FakeNode());

  panel.fields.set(".ds09-social-list", list);
  panel.fields.set(".ds09-activity-feedback", feedback);
  panel.fields.set(".ds09-activity-retry", retry);
  panel.fields.set(".ds09-activity-view-all", button);

  const mount = new FakeNode();

  mount.fields.set(".ds09-social-panel", panel);

  const template = {
    content: new FakeNode()
  };

  template.content.fields.set(
    ".ds09-social-row",
    templateRow
  );

  const context = vm.createContext({
    Date,

    document: {
      activeElement: null,

      getElementById(id) {
        if (id === "ds09HomeRecentActivityMount") {
          return mount;
        }

        if (id === "ds09HomeRecentActivityTemplate") {
          return template;
        }

        return null;
      },

      createElement() {
        return new FakeNode();
      },

      createDocumentFragment() {
        return new FakeNode();
      }
    },

    window: {
      I18n: {
        getLang: () => lang,

        t(key) {
          const translations = {
            home_recent_progress:
              lang === "es"
                ? "Progreso registrado"
                : "Progress recorded",

            home_last_activity_button_completed:
              lang === "es"
                ? "Completado"
                : "Completed",

            home_news_episode:
              lang === "es"
                ? "Temporada {season} · Episodio {episode}"
                : "Season {season} · Episode {episode}"
          };

          return translations[key] || key;
        }
      }
    },

    ApiClient: {
      getHomeRecentActivity: getData
    }
  });

  vm.runInContext(
    extract(
      logic,
      "let homeRecentActivityGeneration = 0;",
      "// HOME-07B: recomendaciones"
    ),
    context
  );

  return {
    panel,
    list,
    feedback,
    retry,
    button,

    select: data =>
      plain(context.selectHomeRecentActivity(data)),

    create: entry =>
      context.createHomeRecentActivityRow(
        templateRow,
        entry,
        lang === "en" ? "en-GB" : "es-ES",
        NOW
      ),

    render: (data, state = "ready") =>
      context.renderHomeRecentActivity(data, state),

    refresh: () =>
      context.refreshHomeRecentActivity()
  };
}

test(
  "HOME-08: conserva historial, ultima actividad y recomendaciones",
  () => {
    assert.match(
      api,
      /async function getRecentActivitiesDetailed\(/
    );

    assert.match(logic, /function __openActivityModal\(/);

    assert.match(
      html,
      /id="ds09HomeRecommendationsMount"/
    );

    assert.match(html, /id="lastActivityTitle"/);
    assert.match(html, /id="btnMarkLastActivity"/);
  }
);

test(
  "HOME-08: solo registros reales, fechas validas y progreso historico",
  () => {
    const f = apiFixture();

    const library = [
      item("book-1"),
      item("series-1", {
        type: "serie",
        meta: {
          season: 9,
          episode: 20
        }
      })
    ];

    const result = f.build(library, [
      activity("old", -60),

      activity("new", -20),

      activity("new", -20),

      activity("resume", -10, {
        type: "resume"
      }),

      activity("future", 60),

      activity("deleted", -1, {
        targetId: "deleted-item"
      }),

      activity("invalid", -1, {
        createdAt: "invalid"
      }),

      activity("series", -5, {
        targetId: "series-1",
        payload: {
          season: 2,
          episode: 3
        }
      }),

      activity("missing-payload", -2, {
        payload: null
      }),

      activity("completed", -40, {
        type: "completed",
        payload: { progress: 100 }
      })
    ]);

    assert.deepEqual(
      result.activities.map(entry => entry.id),
      [
        "missing-payload",
        "series",
        "new",
        "completed"
      ]
    );

    assert.equal(result.activities[0].progress, null);
    assert.equal(result.activities[1].season, 2);
    assert.equal(result.activities[1].episode, 3);
    assert.equal(result.activities[2].progress, 20);

    assert.deepEqual(
      f.build(library, []),
      { activities: [] }
    );

    assert.throws(
      () => f.build(null, []),
      /invalid_home_recent_activity/
    );
  }
);

test(
  "HOME-08: transporte HTTP estricto y paridad local",
  async () => {
    const options = {
      library: [item("book-1")],
      activities: [activity("progress", -20)]
    };

    const local = apiFixture(options);

    const http = apiFixture({
      ...options,
      http: true
    });

    assert.deepEqual(
      await http.load(),
      await local.load()
    );

    assert.equal(local.requests.length, 0);

    assert.deepEqual(
      http.requests,
      [
        { method: "GET", path: "/library" },
        { method: "GET", path: "/activities" }
      ]
    );

    const failure = apiFixture({
      http: true,
      fail: true
    });

    await assert.rejects(
      () => failure.load(),
      /qa_network/
    );

    const malformed = apiFixture({
      http: true,
      malformed: true
    });

    await assert.rejects(
      () => malformed.load(),
      /invalid_home_recent_activity_response/
    );

    assert.match(
      api,
      /\n\s+getHomeRecentActivity,\n/
    );
  }
);

test(
  "HOME-08: renderizado seguro, fechas traducidas y datos historicos",
  () => {
    const f = uiFixture();

    const dangerous = '<img src=x onerror="alert(1)">';

    const node = f.create(
      row("qa-1", {
        itemTitle: dangerous
      })
    );

    assert.equal(
      node.querySelector(
        "[data-ds09-activity-title]"
      ).textContent,
      dangerous
    );

    assert.equal(
      node.querySelector(
        "[data-ds09-activity-meta]"
      ).textContent,
      "Progreso registrado · 20%"
    );

    assert.match(
      node.querySelector(
        "[data-ds09-activity-time]"
      ).textContent,
      /20 minutos/
    );

    const episode = f.create(
      row("series", {
        contentType: "serie",
        season: 2,
        episode: 3,
        progress: null
      })
    );

    assert.equal(
      episode.querySelector(
        "[data-ds09-activity-meta]"
      ).textContent,
      "Progreso registrado · Temporada 2 · Episodio 3"
    );

    const en = uiFixture({ lang: "en" });

    const completed = en.create(
      row("completed", {
        type: "completed",
        progress: null
      })
    );

    assert.equal(
      completed.querySelector(
        "[data-ds09-activity-meta]"
      ).textContent,
      "Completed"
    );

    assert.match(
      completed.querySelector(
        "[data-ds09-activity-time]"
      ).textContent,
      /20 minutes ago/
    );

    assert.equal(
      f.select({
        activities: [
          ...Array.from(
            { length: 6 },
            (_, i) => row(`qa-${i}`)
          ),
          row("qa-0")
        ]
      }).length,
      4
    );
  }
);

test(
  "HOME-08: carga, vacio, reintento y respuestas obsoletas",
  async () => {
    const pending = [];

    const f = uiFixture({
      getData: () => new Promise((resolve, reject) => {
        pending.push({ resolve, reject });
      })
    });

    f.render({ activities: [] });

    assert.equal(f.list.hidden, true);

    assert.equal(
      f.feedback.textContent,
      "home_activity_empty_text"
    );

    const older = f.refresh();
    const newer = f.refresh();

    assert.equal(
      f.panel.attributes["aria-busy"],
      "true"
    );

    pending[1].resolve({
      activities: [row("new")]
    });

    await newer;

    assert.equal(f.list.hidden, false);

    pending[0].reject(new Error("qa_stale"));

    await older;

    assert.equal(f.list.hidden, false);
    assert.equal(f.feedback.textContent, "");

    const failure = f.refresh();

    pending[2].reject(new Error("qa_offline"));

    await failure;

    assert.equal(f.retry.hidden, false);

    assert.equal(
      f.feedback.textContent,
      "home_activity_error_title"
    );

    assert.equal(
      f.panel.attributes["aria-busy"],
      "false"
    );

    const recovered = f.refresh();

    pending[3].resolve({ activities: [] });

    await recovered;

    assert.equal(f.retry.hidden, true);
    assert.equal(f.list.hidden, true);
  }
);

test(
  "HOME-08: plantilla, historial oficial, refresco y traducciones",
  () => {
    assert.match(
      html,
      /id="ds09HomeRecentActivityMount"/
    );

    const template = extract(
      html,
      '<template id="ds09HomeRecentActivityTemplate">',
      "</template>"
    );

    assert.doesNotMatch(
      template,
      /<(?:button|script|img|a)\b/i
    );

    const controller = extract(
      logic,
      "let homeRecentActivityGeneration = 0;",
      "// HOME-07B: recomendaciones"
    );

    assert.match(
      controller,
      /template\.content\.cloneNode\(true\)/
    );

    assert.match(
      controller,
      /button\.addEventListener\("click", \(\) => \{\s*__openActivityModal\(\);/
    );

    assert.match(
      logic,
      /const recentActivityTask = refreshHomeRecentActivity\(\);/
    );

    assert.match(logic, /await recentActivityTask;/);

    assert.doesNotMatch(
      controller,
      /innerHTML|insertAdjacentHTML|Math\.random/
    );

    const engine = extract(
      api,
      "  function _buildHomeRecentActivity(",
      "  // HOME-06A: novedades"
    );

    assert.doesNotMatch(
      engine,
      /_buildSyntheticActivitiesFromLibrary|_getDashboardActivityStatus|updateLibraryItem/
    );

    assert.match(
      css,
      /HOME-08: actividad reciente funcional/
    );

    for (const key of [
      "home_recent_progress",
      "home_recent_view_all"
    ]) {
      assert.equal(
        (i18n.match(new RegExp(`${key}:`, "g")) || []).length,
        2
      );
    }
  }
);
