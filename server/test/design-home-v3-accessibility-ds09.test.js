import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const root = new URL("../../", import.meta.url);

const read = path =>
  fs.readFileSync(new URL(path, root), "utf8");

const source = read("assets/js/app/home-lists-ui.js");
const html = read("dashboard.html");
const css = read("assets/css/design-home.css");

function element(id = "") {
  const attrs = new Map();
  const classes = new Set();
  const listeners = new Map();

  return {
    id,
    attrs,
    listeners,
    dataset: {},
    disabled: false,
    hidden: false,
    textContent: "",
    innerHTML: "",
    classList: {
      add(...names) {
        names.forEach(name => classes.add(name));
      },
      remove(...names) {
        names.forEach(name => classes.delete(name));
      },
      toggle(name, force) {
        if (force) classes.add(name);
        else classes.delete(name);
      }
    },
    setAttribute(name, value) {
      attrs.set(name, String(value));
    },
    removeAttribute(name) {
      attrs.delete(name);
    },
    addEventListener(name, handler) {
      const list = listeners.get(name) || [];
      list.push(handler);
      listeners.set(name, list);
    },
    fire(name, event) {
      for (const handler of listeners.get(name) || []) {
        handler(event);
      }
    }
  };
}

function setup() {
  const card = element();
  const mark = element("btnMarkLastActivity");
  const open = element("btnOpenLastActivityLibrary");
  const title = element("lastActivityTitle");
  const error = element("homeDashboardError");

  const searches = [];
  const routes = [];
  const errors = [];

  let current = null;

  const document = {
    documentElement: { dataset: {} },
    querySelector(selector) {
      return {
        ".last-activity-card": card,
        "#btnMarkLastActivity": mark,
        "#lastActivityTitle": title
      }[selector] || null;
    },
    querySelectorAll() {
      return [];
    },
    getElementById(id) {
      return {
        btnMarkLastActivity: mark,
        btnOpenLastActivityLibrary: open,
        lastActivityTitle: title,
        homeDashboardError: error
      }[id] || null;
    },
    addEventListener() {}
  };

  const context = {
    document,
    console: {
      error(...args) {
        errors.push(args);
      },
      log() {}
    },
    setTimeout(fn) {
      fn();
      return 1;
    },
    ApiClient: {
      async getHomeStats() {
        return {
          weeklyMinutes: 0,
          todayMinutes: 0,
          inProgressCount: 0,
          completedThisYear: 0,
          completedToday: 0,
          streakDays: 0
        };
      },
      async getLastActivityDetailed() {
        return current;
      },
      async getMonthlyChallenge() {
        return null;
      },
      async getBacklogItems() {
        return [];
      }
    },
    I18n: {
      t(key) {
        return key;
      }
    },
    Router: {
      showView(view) {
        routes.push(view);
      }
    },
    LibraryUI: {
      setSearchTerm(value) {
        searches.push(value);
      }
    }
  };

  context.window = context;

  vm.createContext(context);
  vm.runInContext(source, context);

  return {
    card,
    mark,
    open,
    title,
    searches,
    routes,
    errors,

    async render(item) {
      current = item;

      await vm.runInContext(
        "renderHomeDashboard()",
        context
      );

      assert.deepEqual(errors, []);
    },

    loading() {
      vm.runInContext(
        "setHomeDashboardLoading(true)",
        context
      );
    },

    error() {
      vm.runInContext(
        "setHomeDashboardError(true)",
        context
      );
    },

    click(button = null) {
      card.fire("click", {
        target: {
          closest(selector) {
            return selector === "button"
              ? button
              : null;
          }
        }
      });
    }
  };
}

const A = {
  id: "fixture-a",
  title: "Contenido A",
  progressPercent: 25,
  type: "book"
};

const B = {
  id: "fixture-b",
  title: "Contenido B",
  progressPercent: 50,
  type: "serie"
};

test("DS-09 V3.7: conserva progreso e historial existentes", async () => {
  const ui = setup();

  await ui.render(A);

  assert.equal(ui.mark.disabled, false);
  assert.equal(ui.mark.dataset.itemId, A.id);

  assert.ok(source.includes(
    "applyProgressTick(itemId, markLastActivityBtn)"
  ));

  assert.ok(source.includes("__openActivityModal()"));
});

test("DS-09 V3.7: boton nativo sin controles interactivos anidados", async () => {
  const ui = setup();

  await ui.render(A);

  assert.match(
    html,
    /<button\b[^>]*id="btnOpenLastActivityLibrary"[^>]*>/
  );

  assert.ok(!ui.card.attrs.has("role"));
  assert.ok(!ui.card.attrs.has("tabindex"));

  assert.equal(ui.open.disabled, false);

  assert.ok(css.includes(
    "#btnOpenLastActivityLibrary:focus-visible"
  ));
});

test("DS-09 V3.7: utiliza los datos de la actividad mas reciente", async () => {
  const ui = setup();

  await ui.render(A);
  await ui.render(B);

  ui.click();

  assert.deepEqual(ui.searches, [B.title]);
  assert.deepEqual(ui.routes, ["library"]);

  assert.equal(
    ui.card.listeners.get("click")?.length,
    1
  );
});

test("DS-09 V3.7: navegacion y progreso son acciones independientes", async () => {
  const ui = setup();

  await ui.render(A);

  ui.click(ui.mark);

  assert.deepEqual(ui.routes, []);

  // Click generado por el boton nativo:
  // valido tambien para activacion mediante teclado.
  ui.click(ui.open);

  assert.deepEqual(ui.routes, ["library"]);
  assert.deepEqual(ui.searches, [A.title]);

  assert.equal(
    ui.card.listeners.get("keydown")?.length || 0,
    0
  );
});

test("DS-09 V3.7: carga error y cuenta vacia invalidan navegacion", async () => {
  const ui = setup();

  await ui.render(A);

  ui.loading();

  assert.equal(ui.open.disabled, true);
  assert.equal(ui.card.dataset.itemId, "");

  ui.click();
  ui.click(ui.open);

  assert.deepEqual(ui.routes, []);

  await ui.render(B);

  assert.equal(ui.open.disabled, false);

  ui.error();

  assert.equal(ui.open.disabled, true);
  assert.equal(ui.card.dataset.itemId, "");

  ui.click();

  assert.deepEqual(ui.routes, []);

  await ui.render(null);

  assert.equal(ui.open.disabled, true);
  assert.equal(ui.mark.disabled, true);

  ui.click();

  assert.deepEqual(ui.routes, []);
});
