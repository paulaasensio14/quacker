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
const i18n = read("assets/js/app/i18n.js");

const plain = value =>
  JSON.parse(JSON.stringify(value));

function entry(id, extra = {}) {
  return {
    id: `qa-${id}`,
    contentType: "pelicula",
    title: `QA ${id}`,
    cover: "",
    message: "Recomendacion QA",
    createdAt: "2026-11-28T12:00:00.000Z",
    sender: {
      name: "QA Sender",
      username: "qa_sender"
    },
    ...extra
  };
}

function payload(rows = []) {
  return {
    supported: true,
    recommendations: rows
  };
}

class FakeNode {
  constructor() {
    this.children = [];
    this.fields = new Map();
    this.attributes = {};
    this.listeners = {};
    this.textContent = "";
    this.hidden = false;
    this.disabled = false;
  }

  querySelector(key) {
    return this.fields.get(key) || null;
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
    const node = new FakeNode();

    for (const [key, value] of this.fields) {
      node.fields.set(key, value.cloneNode());
    }

    return node;
  }
}

function fixture({
  getData = async () => payload(),
  resolve = async id => ({
    recommendation: {
      id,
      status: "added"
    },
    item: { id: "library-qa" }
  })
} = {}) {
  const start = logic.indexOf(
    "let homeRecommendationsGeneration = 0;"
  );

  const end = logic.indexOf(
    "let homeSeriesNewsGeneration = 0;",
    start
  );

  assert.ok(start >= 0 && end > start);

  const row = new FakeNode();

  for (const field of [
    "avatar",
    "sender",
    "title",
    "message",
    "action"
  ]) {
    row.fields.set(
      `[data-ds09-rec-${field}]`,
      new FakeNode()
    );
  }

  const list = new FakeNode();
  const feedback = new FakeNode();
  const retry = new FakeNode();
  const panel = new FakeNode();

  panel.fields.set("h3", new FakeNode());
  panel.fields.set(".ds09-social-list", list);
  panel.fields.set(".ds09-rec-feedback", feedback);
  panel.fields.set(".ds09-rec-retry", retry);

  const mount = new FakeNode();

  mount.fields.set(".ds09-social-panel", panel);

  const template = {
    content: new FakeNode()
  };

  template.content.fields.set(".ds09-social-row", row);

  const calls = [];
  const toasts = [];

  let homeActive = true;

  const context = vm.createContext({
    Date,

    document: {
      activeElement: null,

      getElementById(id) {
        if (id === "ds09HomeRecommendationsMount") {
          return mount;
        }

        if (id === "ds09HomeRecommendationsTemplate") {
          return template;
        }

        return null;
      },

      querySelector(selector) {
        assert.equal(selector, "#view-home");

        return {
          classList: {
            contains: () => homeActive
          }
        };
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
        t(key) {
          if (key === "home_rec_from") {
            return "Te recomienda {name}";
          }

          return key;
        }
      },

      toast(options) {
        toasts.push(options);
      }
    },

    ApiClient: {
      getHomeRecommendations: getData,

      async resolveRecommendation(id, status) {
        calls.push({ id, status });

        return resolve(id, status);
      }
    },

    _normalizeHomeCoverUrl: value =>
      typeof value === "string" &&
      /^https:\/\//.test(value)
        ? value
        : ""
  });

  vm.runInContext(
    logic.slice(start, end),
    context
  );

  return {
    calls,
    toasts,
    panel,
    list,
    feedback,
    retry,

    setActive: value => {
      homeActive = value;
    },

    select: data =>
      plain(context.selectHomeRecommendations(data)),

    createRow: data =>
      context.createHomeRecommendationRow(row, data),

    add: (id, button) =>
      context.addHomeRecommendation(id, button),

    render: (data, state = "ready") =>
      context.renderHomeRecommendations(data, state),

    refresh: () =>
      context.refreshHomeRecommendations()
  };
}

test(
  "HOME-07B: conserva novedades, calendario y plantillas sociales",
  () => {
    assert.match(html, /id="ds09HomeUpdatesMount"/);
    assert.match(html, /id="ds09ConsistencyPanel"/);
    assert.match(html, /id="ds09HomeRecommendationsTemplate"/);
    assert.match(html, /id="ds09HomeRecentActivityTemplate"/);

    assert.match(logic, /await seriesNewsTask;/);
  }
);

test(
  "HOME-07B: seleccion real limitada y traducciones completas",
  () => {
    const f = fixture();

    const result = f.select(payload([
      entry(1, {
        createdAt: "2026-11-24T12:00:00Z"
      }),
      entry(2, {
        createdAt: "2026-11-28T12:00:00Z"
      }),
      entry(3, {
        createdAt: "2026-11-27T12:00:00Z"
      }),
      entry(4, {
        createdAt: "2026-11-26T12:00:00Z"
      }),
      entry(2),
      entry(5, { sender: {} }),
      entry(6, { contentType: "unknown" }),
      entry(7, { createdAt: "invalid" })
    ]));

    assert.equal(result.total, 4);

    assert.deepEqual(
      result.rows.map(row => row.id),
      ["qa-2", "qa-3", "qa-4"]
    );

    assert.deepEqual(
      f.select({
        supported: false,
        recommendations: [entry(1)]
      }),
      {
        supported: false,
        rows: [],
        total: 0
      }
    );

    assert.throws(
      () => f.select(null),
      /invalid_home_recommendations/
    );

    assert.match(html, /id="ds09HomeRecommendationsMount"/);
    assert.match(css, /HOME-07B: recomendaciones funcionales/);

    for (const key of [
      "home_rec_from",
      "home_rec_add",
      "home_rec_added",
      "home_rec_add_error",
      "home_rec_empty",
      "home_rec_error",
      "home_rec_unsupported",
      "home_rec_count",
      "home_rec_retry"
    ]) {
      assert.equal(
        (i18n.match(new RegExp(`${key}:`, "g")) || []).length,
        2
      );
    }
  }
);

test(
  "HOME-07B: titulos, remitentes, mensajes y portadas seguros",
  () => {
    const f = fixture();

    const dangerous = '<img src=x onerror="alert(1)">';

    const row = f.createRow(entry(1, {
      title: dangerous,
      message: dangerous,
      cover: "javascript:alert(1)",
      sender: {
        name: "$& " + dangerous,
        username: "qa_sender"
      }
    }));

    assert.equal(
      row.querySelector("[data-ds09-rec-title]").textContent,
      dangerous
    );

    assert.equal(
      row.querySelector("[data-ds09-rec-message]").textContent,
      dangerous
    );

    assert.equal(
      row.querySelector("[data-ds09-rec-sender]").textContent,
      "Te recomienda $& " + dangerous
    );

    assert.equal(
      row.querySelector("[data-ds09-rec-avatar]")
        .children[0].textContent,
      "<"
    );

    const button = row.querySelector(
      "[data-ds09-rec-action]"
    ).replacement;

    assert.equal(button.type, "button");

    assert.ok(
      button.attributes["aria-label"].includes(dangerous)
    );

    const safe = f.createRow(entry(2, {
      cover: "https://example.test/qa.jpg",
      message: "",
      sender: {
        name: "",
        username: "qa_sender"
      }
    }));

    assert.equal(
      safe.querySelector("[data-ds09-rec-message]").hidden,
      true
    );

    assert.equal(
      safe.querySelector("[data-ds09-rec-sender]").textContent,
      "Te recomienda @qa_sender"
    );

    const cover = safe.querySelector(
      "[data-ds09-rec-avatar]"
    );

    assert.equal(
      cover.children[0].src,
      "https://example.test/qa.jpg"
    );

    cover.children[0].listeners.error();

    assert.equal(cover.children[0].textContent, "Q");
  }
);

test(
  "HOME-07B: guardado oficial, doble accion y errores protegidos",
  async () => {
    let complete;

    const f = fixture({
      resolve: id => new Promise(resolve => {
        complete = () => resolve({
          recommendation: {
            id,
            status: "added"
          },
          item: { id: "library-qa" }
        });
      })
    });

    const button = new FakeNode();

    const pending = f.add("qa-1", button);

    assert.equal(button.disabled, true);

    // Un boton nuevo puede aparecer durante un repintado.
    const other = new FakeNode();

    assert.equal(
      await f.add("qa-1", other),
      false
    );

    const replacement = f.createRow(entry(1))
      .querySelector("[data-ds09-rec-action]")
      .replacement;

    assert.equal(replacement.disabled, true);

    assert.equal(f.calls.length, 1);

    assert.deepEqual(f.calls[0], {
      id: "qa-1",
      status: "added"
    });

    complete();

    assert.equal(await pending, true);
    assert.equal(button.disabled, false);
    assert.equal(f.toasts[0].type, "success");

    for (const resolve of [
      async () => {
        throw new Error("qa_blocked");
      },
      async () => ({
        recommendation: {
          id: "different",
          status: "added"
        },
        item: { id: "library-qa" }
      }),
      async () => ({
        recommendation: {
          id: "qa-1",
          status: "added"
        }
      })
    ]) {
      const failed = fixture({ resolve });

      const retry = new FakeNode();

      assert.equal(
        await failed.add("qa-1", retry),
        false
      );

      assert.equal(retry.disabled, false);

      assert.equal(
        failed.toasts.some(
          toast => toast.type === "success"
        ),
        false
      );

      assert.equal(
        failed.toasts[0].type,
        "error"
      );
    }
  }
);

test(
  "HOME-07B: estados independientes, bloqueos y respuestas antiguas",
  async () => {
    const pending = [];

    const f = fixture({
      getData: () => new Promise((resolve, reject) => {
        pending.push({ resolve, reject });
      })
    });

    f.render(payload());

    assert.equal(
      f.feedback.textContent,
      "home_rec_empty"
    );

    f.render({
      supported: false,
      recommendations: []
    });

    assert.equal(
      f.feedback.textContent,
      "home_rec_unsupported"
    );

    const older = f.refresh();
    const newer = f.refresh();

    assert.equal(
      f.panel.attributes["aria-busy"],
      "true"
    );

    pending[1].resolve(payload([entry(1)]));

    await newer;

    assert.equal(f.list.hidden, false);

    const feedback = f.feedback.textContent;

    pending[0].reject(new Error("qa_stale"));

    await older;

    assert.equal(f.feedback.textContent, feedback);
    assert.equal(f.list.hidden, false);

    const blocked = f.refresh();

    pending[2].resolve(payload());

    await blocked;

    assert.equal(f.list.hidden, true);
    assert.equal(f.feedback.textContent, "home_rec_empty");

    const failed = f.refresh();

    pending[3].reject(new Error("qa_network"));

    await failed;

    assert.equal(f.retry.hidden, false);
    assert.equal(f.feedback.textContent, "home_rec_error");

    assert.equal(
      f.panel.attributes["aria-busy"],
      "false"
    );

    assert.match(
      logic,
      /event\.detail\?\.kind !== "user_blocks"/
    );

    assert.match(
      logic,
      /const recommendationsTask = refreshHomeRecommendations\(\);/
    );

    assert.match(logic, /await recommendationsTask;/);

    const start = logic.indexOf(
      "let homeRecommendationsGeneration = 0;"
    );

    const end = logic.indexOf(
      "let homeSeriesNewsGeneration = 0;",
      start
    );

    assert.doesNotMatch(
      logic.slice(start, end),
      /innerHTML|insertAdjacentHTML|createLibraryItem\(|Math\.random/
    );
  }
);
