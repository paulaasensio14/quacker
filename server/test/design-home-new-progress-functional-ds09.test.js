import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const root = new URL("../../", import.meta.url);

const read = path =>
  fs.readFileSync(new URL(path, root), "utf8");

const home = read("assets/js/app/home-lists-ui.js");
const api = read("assets/js/data/api-client.js");
const i18n = read("assets/js/app/i18n.js");

function extract(source, first, last) {
  const start = source.indexOf(first);
  assert.ok(start >= 0, first);

  const end = source.indexOf(last, start + first.length);
  assert.ok(end > start, last);

  return source.slice(start, end);
}

function stats(overrides = {}) {
  return {
    weekStart: "2026-11-23T00:00:00.000Z",
    weekEndExclusive: "2026-11-30T00:00:00.000Z",
    episodesWatched: 0,
    moviesWatched: 0,
    pagesRead: null,
    gameHours: 0,
    knownGameHours: 0,
    gameSessionsWithoutDuration: 0,
    ...overrides
  };
}

function deferred() {
  let resolve;
  let reject;

  const promise = new Promise((a, b) => {
    resolve = a;
    reject = b;
  });

  return { promise, resolve, reject };
}

class Node {
  constructor(tag = "div") {
    this.tagName = tag;
    this.className = "";
    this.hidden = false;
    this.textContent = "";
    this.attrs = {};
    this.children = [];
    this.listeners = {};
  }

  setAttribute(key, value) {
    this.attrs[key] = String(value);
  }

  getAttribute(key) {
    return this.attrs[key] ?? null;
  }

  removeAttribute(key) {
    delete this.attrs[key];
  }

  append(...nodes) {
    this.children.push(...nodes);
  }

  addEventListener(name, callback) {
    this.listeners[name] = callback;
  }

  querySelector(selector) {
    for (const child of this.children) {
      if (
        selector.startsWith(".") &&
        child.className.split(" ").includes(selector.slice(1))
      ) return child;

      const attr =
        /^\[([^=\]]+)(?:="([^"]+)")?\]$/.exec(selector);

      if (
        attr &&
        Object.hasOwn(child.attrs, attr[1]) &&
        (attr[2] === undefined ||
          child.attrs[attr[1]] === attr[2])
      ) return child;

      if (
        selector.startsWith("#") &&
        child.attrs.id === selector.slice(1)
      ) return child;

      const result = child.querySelector(selector);
      if (result) return result;
    }

    return null;
  }
}

function fixture(options = {}) {
  const mount = new Node();
  const layout = new Node();
  const aside = new Node();
  const slot = new Node();
  const collab = new Node();
  const panel = new Node("section");
  const illustration = new Node("svg");
  const heading = new Node("h3");
  const intro = new Node("p");

  layout.className = "ds09-new-layout";
  layout.setAttribute("data-ds09-steps-only", "");

  aside.className = "ds09-new-aside";
  aside.hidden = true;

  slot.setAttribute("data-ds09-new-slot", "progress");
  slot.hidden = true;

  collab.setAttribute("data-ds09-new-slot", "collaboration");
  collab.hidden = true;

  panel.className = "ds09-new-progress-panel";
  illustration.className = "ds09-progress-illustration";

  heading.setAttribute("id", "ds09NewProgressTitle");
  heading.setAttribute("data-i18n", "home_ds09_new_progress_title");

  intro.setAttribute(
    "data-i18n",
    "home_ds09_new_progress_text"
  );

  panel.append(illustration, heading, intro);
  slot.append(panel);
  aside.append(slot, collab);
  layout.append(aside);
  mount.append(layout);

  let active = true;
  let language = "es";
  let calls = 0;
  let refreshes = 0;

  const listeners = new Map();

  const context = vm.createContext({
    console,

    document: {
      createElement: tag => new Node(tag),

      addEventListener(name, callback) {
        if (!listeners.has(name)) {
          listeners.set(name, []);
        }

        listeners.get(name).push(callback);
      }
    },

    window: {
      I18n: {
        t: key => `${language}:${key}`,
        getLang: () => language
      }
    },

    ApiClient: {
      async getHomeWeeklyConsumptionStats() {
        calls++;
        return options.load ? options.load() : stats();
      }
    },

    homeVariantGeneration: 0,
    homeWelcomeExited: false,
    homeWelcomeSkipBusy: false,
    homeCurrentVariant: "new",

    homeStepsIsActive: () => active,

    homeVariantElements: () => ({
      mount,
      status: { hidden: true }
    }),

    refreshHomeIfActive: async () => {
      refreshes++;
    }
  });

  vm.runInContext(
    extract(
      home,
      "// NEW-05: progreso de bienvenida.",
      "// FIN NEW-05: progreso de bienvenida."
    ),
    context
  );

  context.initHomeNewProgressControls();

  return {
    context,
    slot,
    aside,
    collab,
    layout,
    illustration,
    heading,
    intro,
    load: () => context.refreshHomeNewProgress(),
    calls: () => calls,
    refreshes: () => refreshes,

    state: () =>
      vm.runInContext("homeNewProgressPanel", context),

    emit(name, detail = {}) {
      for (const fn of listeners.get(name) || []) {
        fn({ detail });
      }
    },

    lang(value) {
      language = value;
    },

    leave() {
      active = false;

      this.emit("quacker:view-change", {
        viewId: "library"
      });
    }
  };
}

test("NEW-05: estado inicial conserva ilustracion y activa solo progreso", async () => {
  const f = fixture();

  await f.load();

  assert.equal(f.slot.hidden, false);
  assert.equal(f.aside.hidden, false);
  assert.equal(f.collab.hidden, true);

  assert.equal(
    f.layout.getAttribute("data-ds09-steps-only"),
    null
  );

  assert.equal(f.illustration.hidden, false);
  assert.equal(f.intro.hidden, false);
  assert.equal(f.state().grid.hidden, true);
  assert.equal(f.state().retry.hidden, true);

  assert.equal(
    f.state().panel.getAttribute("data-state"),
    "empty"
  );
});

test("NEW-05: resumen real de las cuatro categorias", async () => {
  const f = fixture({
    load: async () => stats({
      episodesWatched: 8,
      moviesWatched: 2,
      pagesRead: 125,
      gameHours: 4.5,
      knownGameHours: 4.5
    })
  });

  await f.load();

  const p = f.state();

  assert.equal(f.illustration.hidden, true);
  assert.equal(f.intro.hidden, true);
  assert.equal(p.grid.hidden, false);

  assert.equal(p.metrics.episodes.value.textContent, "8");
  assert.equal(p.metrics.movies.value.textContent, "2");
  assert.equal(p.metrics.pages.value.textContent, "125");
  assert.equal(p.metrics.games.value.textContent, "4,5 h");
  assert.ok(p.range.textContent.length > 0);

  assert.equal(p.panel.getAttribute("data-state"), "ready");
});

test("NEW-05: valores desconocidos no se convierten en cero", async () => {
  const f = fixture({
    load: async () => stats({
      episodesWatched: 1,
      gameHours: null,
      knownGameHours: 2,
      gameSessionsWithoutDuration: 1
    })
  });

  await f.load();

  const p = f.state();

  assert.equal(p.metrics.pages.value.textContent, "—");
  assert.equal(p.metrics.games.value.textContent, "—");

  assert.equal(
    p.metrics.pages.note.textContent,
    "es:home_weekly_pages_unknown"
  );

  assert.equal(
    p.metrics.games.note.textContent,
    "es:home_weekly_games_unknown"
  );

  assert.equal(p.metrics.movies.value.textContent, "0");
});

test("NEW-05: sesion sin duracion constituye actividad real", async () => {
  const f = fixture({
    load: async () => stats({
      gameHours: null,
      gameSessionsWithoutDuration: 1
    })
  });

  await f.load();

  assert.equal(f.state().grid.hidden, false);

  assert.equal(
    f.state().metrics.games.value.textContent,
    "—"
  );

  assert.equal(f.illustration.hidden, true);
});

test("NEW-05: error no equivale a ausencia de consumo y permite reintentar", async () => {
  let failure = true;

  const f = fixture({
    load: async () => {
      if (failure) throw new Error("network");
      return stats();
    }
  });

  await f.load();

  assert.equal(f.state().grid.hidden, true);
  assert.equal(f.illustration.hidden, true);
  assert.equal(f.state().retry.hidden, false);

  assert.equal(
    f.state().status.textContent,
    "es:home_weekly_error"
  );

  failure = false;

  await f.state().retry.listeners.click();

  assert.equal(f.illustration.hidden, false);
  assert.equal(f.state().retry.hidden, true);
  assert.equal(f.calls(), 2);
});

test("NEW-05: respuestas invalidas se rechazan", async () => {
  for (const result of [
    null,
    stats({ episodesWatched: -1 }),
    stats({ pagesRead: "125" }),
    stats({ gameHours: NaN }),
    stats({ weekStart: "invalid" }),
    stats({ weekEndExclusive: "2026-11-20T00:00:00.000Z" }),
    stats({ gameHours: null, gameSessionsWithoutDuration: 0 })
  ]) {
    const f = fixture({
      load: async () => result
    });

    await f.load();

    assert.equal(
      f.state().panel.getAttribute("data-state"),
      "error"
    );

    assert.equal(f.state().grid.hidden, true);
  }
});

test("NEW-05: prevalece la ultima lectura", async () => {
  const old = deferred();
  const recent = deferred();
  let number = 0;

  const f = fixture({
    load: () => ++number === 1
      ? old.promise
      : recent.promise
  });

  const first = f.load();
  const second = f.load();

  recent.resolve(stats({ episodesWatched: 12 }));

  await second;

  old.resolve(stats({ episodesWatched: 1 }));

  await first;

  assert.equal(
    f.state().metrics.episodes.value.textContent,
    "12"
  );
});

test("NEW-05: abandonar Inicio invalida la lectura pendiente", async () => {
  const wait = deferred();

  const f = fixture({
    load: () => wait.promise
  });

  const pending = f.load();

  f.leave();

  wait.resolve(stats({ episodesWatched: 8 }));

  await pending;

  assert.equal(f.state().grid.hidden, true);

  assert.equal(
    f.state().metrics.episodes.value.textContent,
    ""
  );

  assert.equal(await f.load(), false);
});

test("NEW-05: saltar bienvenida impide repintar datos", async () => {
  const wait = deferred();

  const f = fixture({
    load: () => wait.promise
  });

  const pending = f.load();

  f.context.homeWelcomeExited = true;
  f.context.homeCurrentVariant = "habitual";

  f.context.invalidateHomeNewProgress(true);

  wait.resolve(stats({ episodesWatched: 2 }));

  await pending;

  assert.equal(f.state(), null);
  assert.equal(await f.load(), false);
});

test("NEW-05: cambios de actividad solicitan refresco sin alterar otros paneles", async () => {
  const f = fixture();

  await f.load();

  f.emit("quacker:data-changed", {
    kind: "consumptionHistory",
    action: "undo_since"
  });

  assert.equal(f.refreshes(), 1);

  f.emit("quacker:data-changed", {
    kind: "lists",
    action: "create"
  });

  assert.equal(f.refreshes(), 1);

  f.emit("quacker:data-changed", {
    kind: "library",
    action: "update"
  });

  // El listener existente de primeros pasos
  // ya controla el refresco general de biblioteca.
  assert.equal(f.refreshes(), 1);
});

test("NEW-05: idioma dinamico sin recrear el panel", async () => {
  const f = fixture({
    load: async () => stats({
      gameHours: 4.5,
      knownGameHours: 4.5
    })
  });

  await f.load();

  const before = f.state();

  f.lang("en");

  f.emit("quacker:lang-change");

  await f.load();

  const after = f.state();

  assert.equal(before, after);
  assert.equal(after.metrics.games.value.textContent, "4.5 h");

  assert.equal(
    after.metrics.games.label.textContent,
    "en:home_weekly_games"
  );
});

test("NEW-05: reutiliza calculo semanal real sin estimaciones", async () => {
  const context = vm.createContext({});

  vm.runInContext(
    extract(
      api,
      "function _buildHomeWeeklyConsumptionStats(",
      "async function getHomeWeeklyConsumptionStats("
    ),
    context
  );

  const result = vm.runInContext(`
    _buildHomeWeeklyConsumptionStats([
      {
        id: "movie-1",
        itemId: "1",
        contentType: "pelicula",
        eventType: "watched",
        occurredAt: "2026-11-26T12:00:00.000Z"
      },
      {
        id: "game-1",
        itemId: "2",
        contentType: "game",
        eventType: "played",
        occurredAt: "2026-11-26T12:00:00.000Z",
        meta: {}
      }
    ], new Date("2026-11-29T12:00:00.000Z"))
  `, context);

  const f = fixture({
    load: async () => result
  });

  await f.load();

  assert.equal(
    f.state().metrics.movies.value.textContent,
    "1"
  );

  assert.equal(
    f.state().metrics.games.value.textContent,
    "—"
  );

  assert.equal(
    f.state().metrics.pages.value.textContent,
    "0"
  );
});

test("NEW-05: integracion y traducciones completas", () => {
  assert.match(home, /initHomeNewProgressControls\(\);/);
  assert.match(home, /void refreshHomeNewProgress\(\)/);

  const block = extract(
    home,
    "// NEW-05: progreso de bienvenida.",
    "// FIN NEW-05: progreso de bienvenida."
  );

  assert.match(
    block,
    /ApiClient\.getHomeWeeklyConsumptionStats\(\)/
  );

  assert.doesNotMatch(
    block,
    /innerHTML|weeklyMinutes|Math\.random|localStorage/
  );

  for (const key of [
    "home_new_progress_loading",
    "home_new_progress_empty",
    "home_new_progress_retry"
  ]) {
    assert.equal(i18n.split(`${key}:`).length - 1, 2);
  }
});

test("QA-DS09-01: SVG refleja ocultacion mediante atributo DOM", async () => {
  let current = stats({
    moviesWatched: 1,
    episodesWatched: 2
  });

  let failure = false;

  const f = fixture({
    load: async () => {
      if (failure) throw new Error("network");
      return current;
    }
  });

  await f.load();

  // En SVGElement, asignar .hidden no garantiza
  // la presencia del atributo HTML hidden.
  assert.equal(
    f.illustration.getAttribute("hidden"),
    "",
    "El SVG debe tener un atributo hidden real"
  );

  assert.equal(f.state().grid.hidden, false);

  current = stats();

  await f.load();

  assert.equal(
    f.illustration.getAttribute("hidden"),
    null,
    "El SVG debe reaparecer en ausencia de consumo"
  );

  assert.equal(f.state().grid.hidden, true);

  failure = true;

  await f.load();

  assert.equal(
    f.illustration.getAttribute("hidden"),
    ""
  );

  assert.equal(f.state().grid.hidden, true);
  assert.equal(f.state().retry.hidden, false);
});
