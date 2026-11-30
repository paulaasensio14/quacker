import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const root = new URL("../../", import.meta.url);
const read = path =>
  fs.readFileSync(new URL(path, root), "utf8");

const logic = read("assets/js/app/home-lists-ui.js");
const api = read("assets/js/data/api-client.js");
const identity = read("assets/js/data/item-identity.js");
const i18n = read("assets/js/app/i18n.js");

function extract(source, first, last) {
  const start = source.indexOf(first);
  assert.ok(start >= 0, first);
  const end = source.indexOf(last, start + first.length);
  assert.ok(end > start, last);
  return source.slice(start, end);
}

const plain = value => JSON.parse(JSON.stringify(value));

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((a, b) => {
    resolve = a;
    reject = b;
  });
  return { promise, resolve, reject };
}

function movie(id = "12") {
  return {
    source: "tmdb",
    type: "pelicula",
    externalId: id,
    eid: `tmdb:movie:${id}`,
    title: "Titulo de prueba",
    releaseDate: "2026-10-01",
    cover: "https://image.tmdb.org/t/p/w500/test.jpg"
  };
}

function feed(items = [movie()], failedTypes = []) {
  return { supported: true, items, failedTypes };
}

class Node {
  constructor(tag = "div") {
    this.tagName = tag;
    this.className = "";
    this.children = [];
    this.attrs = {};
    this.hidden = false;
    this.textContent = "";
    this.listeners = {};
    this.parent = null;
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
    for (const node of nodes) {
      if (node.parent) {
        node.parent.children = node.parent.children.filter(
          child => child !== node
        );
      }
      node.parent = this;
      this.children.push(node);
    }
  }

  replaceChildren(...nodes) {
    for (const node of this.children) {
      node.parent = null;
    }
    this.children = [];
    this.append(...nodes);
  }

  addEventListener(name, fn) {
    this.listeners[name] = fn;
  }

  querySelector(selector) {
    for (const child of this.children) {
      if (
        selector.startsWith(".") &&
        child.className.split(" ").includes(selector.slice(1))
      ) return child;

      const attr = /^\[([^=\]]+)(?:="([^"]+)")?\]$/.exec(selector);

      if (
        attr &&
        Object.hasOwn(child.attrs, attr[1]) &&
        (attr[2] === undefined || child.attrs[attr[1]] === attr[2])
      ) return child;

      const found = child.querySelector(selector);
      if (found) return found;
    }

    return null;
  }

  contains(node) {
    return this === node ||
      this.children.some(child => child.contains(node));
  }

  focus() {
    this.focused = true;
  }
}

function fixture(options = {}) {
  const mount = new Node();
  const slot = new Node();
  const panel = new Node("section");
  const grid = new Node("ul");
  const heading = new Node("h3");

  slot.setAttribute("data-ds09-new-slot", "popular");
  slot.hidden = true;
  panel.className = "ds09-popular-panel";
  grid.className = "ds09-popular-grid";
  heading.setAttribute("data-i18n", "home_ds09_popular_title");

  grid.append(new Node("li"));
  panel.append(heading, grid);
  slot.append(panel);
  mount.append(slot);

  const calls = {
    feed: 0,
    library: 0,
    add: [],
    detail: []
  };

  let active = true;

  const context = vm.createContext({
    AbortController,
    URL,
    console,

    document: {
      activeElement: null,
      createElement: tag => new Node(tag),
      addEventListener() {}
    },

    window: {
      I18n: {
        t: key => key
      },

      ExploreModule: {
        async ensureHomeTrendingLibraryItem(item) {
          calls.add.push(item);
          return options.add
            ? options.add(item)
            : { ok: true, createdId: "new-id" };
        }
      },

      DetailModule: {
        open(item, opts) {
          calls.detail.push({ item, opts });
        }
      }
    },

    ApiClient: {
      async getHomeWeeklyTrending(opts) {
        calls.feed++;
        return options.load
          ? options.load(opts)
          : feed();
      },

      async getHomeTrendingLibrary() {
        calls.library++;
        return options.library
          ? options.library()
          : [];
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
    })
  });

  vm.runInContext(identity, context);

  vm.runInContext(
    extract(
      logic,
      "// NEW-04B: populares funcionales.",
      "// FIN NEW-04B: populares funcionales."
    ),
    context
  );

  return {
    context,
    calls,
    slot,
    panel,
    grid,
    load: () => context.refreshHomePopular(),
    state: () => vm.runInContext(
      "homePopularPanel", context
    ),
    leave() {
      active = false;
      context.invalidateHomePopular();
    },
    enter() {
      active = true;
    }
  };
}

test("NEW-04B: fuente real y estado confirmado de biblioteca", async () => {
  const f = fixture({
    library: async () => [{ ...movie(), id: "existing" }]
  });

  await f.load();

  assert.equal(f.slot.hidden, false);
  assert.equal(f.grid.hidden, false);
  assert.equal(f.grid.children.length, 1);

  const entry = [...f.state().entries.values()][0];

  assert.equal(entry.item.__libraryItemId, "existing");
  assert.equal(entry.item.__inLibrary, true);
  assert.equal(entry.add.textContent, "✓");
  assert.equal(entry.add.getAttribute("aria-disabled"), "true");
});

test("NEW-04B: deduplicacion y portadas externas seguras", async () => {
  const f = fixture({
    load: async () => feed([
      { ...movie(), title: "<script>texto</script>" },
      movie("12"),
      { ...movie("13"), cover: "javascript:alert(1)" },
      { ...movie("14"), source: "quacker_seed" }
    ])
  });

  await f.load();

  const entries = [...f.state().entries.values()];

  assert.equal(entries.length, 2);
  assert.equal(entries[0].title.textContent, "<script>texto</script>");
  assert.equal(entries[1].open.querySelector(".ds09-popular-image"), null);
  assert.equal(entries[1].item.cover, "");
});

test("NEW-04B: ficha reutilizada con origen Inicio", async () => {
  const f = fixture();

  await f.load();

  const entry = [...f.state().entries.values()][0];

  entry.open.listeners.click();

  assert.equal(f.calls.detail.length, 1);
  assert.equal(f.calls.detail[0].opts.originView, "home");
  assert.equal(f.calls.detail[0].opts.triggerEl, entry.open);
});

test("NEW-04B: alta simultanea protegida y reutilizacion de Explore", async () => {
  const wait = deferred();

  let library = [];

  const f = fixture({
    library: async () => library,

    add: async () => {
      await wait.promise;
      library = [{ ...movie(), id: "created" }];
      return { ok: true, createdId: "created" };
    }
  });

  await f.load();

  const entry = [...f.state().entries.values()][0];

  const first = f.context.addHomePopularItem(entry);
  const second = f.context.addHomePopularItem(entry);

  assert.equal(f.calls.add.length, 1);

  wait.resolve();

  await Promise.all([first, second]);

  assert.equal(entry.add.textContent, "✓");
  assert.equal(entry.item.__libraryItemId, "created");
  assert.equal(f.calls.feed, 1);
});

test("NEW-04B: error de alta recuperable", async () => {
  const f = fixture({
    add: async () => ({ ok: false })
  });

  await f.load();

  const entry = [...f.state().entries.values()][0];

  await f.context.addHomePopularItem(entry);

  assert.equal(entry.add.textContent, "+");
  assert.equal(entry.add.getAttribute("aria-disabled"), "false");

  assert.equal(
    f.state().actionStatus.textContent,
    "home_new_popular_add_error"
  );
});

test("NEW-04B: error de biblioteca no se presenta como ausencia", async () => {
  const f = fixture({
    library: async () => {
      throw new Error("library_unavailable");
    }
  });

  await f.load();

  assert.equal(f.state().ready, false);
  assert.equal(f.grid.hidden, true);
  assert.equal(f.state().retry.hidden, false);
  assert.equal(f.state().status.textContent, "home_new_popular_error");
});

test("NEW-04B: resultados parciales, vacios y fallos totales", async () => {
  const partial = fixture({
    load: async () => feed([movie()], ["serie"])
  });

  await partial.load();

  assert.equal(partial.grid.hidden, false);
  assert.equal(partial.state().retry.hidden, false);

  assert.equal(
    partial.state().status.textContent,
    "home_new_popular_partial"
  );

  const empty = fixture({
    load: async () => feed([])
  });

  await empty.load();

  assert.equal(empty.grid.hidden, true);
  assert.equal(empty.state().retry.hidden, true);
  assert.equal(empty.state().status.textContent, "home_new_popular_empty");

  const failed = fixture({
    load: async () => feed([], ["serie", "pelicula"])
  });

  await failed.load();

  assert.equal(failed.grid.hidden, true);
  assert.equal(failed.state().retry.hidden, false);
  assert.equal(failed.state().status.textContent, "home_new_popular_error");
});

test("NEW-04B: descarta respuestas antiguas al abandonar Inicio", async () => {
  const wait = deferred();

  let signal;

  const f = fixture({
    load: opts => {
      signal = opts.signal;
      return wait.promise;
    }
  });

  const pending = f.load();

  f.leave();

  assert.equal(signal.aborted, true);

  wait.resolve(feed());

  await pending;

  assert.equal(f.state().entries.size, 0);
  assert.equal(f.state().ready, false);
});

test("NEW-04B: no reactiva la bienvenida tras saltarla", async () => {
  const wait = deferred();

  const f = fixture({
    load: () => wait.promise
  });

  const pending = f.load();

  f.context.homeWelcomeExited = true;
  f.context.homeCurrentVariant = "habitual";

  wait.resolve(feed());

  await pending;

  assert.equal(f.state().entries.size, 0);
  assert.equal(await f.load(), false);
});

test("NEW-04B: cache de catalogo y biblioteca actualizada", async () => {
  let library = [];

  const f = fixture({
    library: async () => library
  });

  await f.load();

  const first = [...f.state().entries.values()][0];

  library = [{ ...movie(), id: "existing" }];

  await f.load();

  const next = [...f.state().entries.values()][0];

  assert.equal(f.calls.feed, 1);
  assert.equal(f.calls.library, 2);
  assert.equal(first.open, next.open);
  assert.equal(next.add.textContent, "✓");
});

test("NEW-04B: idioma dinamico sin recrear botones", async () => {
  const f = fixture();

  await f.load();

  const first = [...f.state().entries.values()][0];

  f.context.window.I18n.t = key => `EN:${key}`;

  await f.load();

  const next = [...f.state().entries.values()][0];

  assert.equal(first.open, next.open);

  assert.match(
    next.open.getAttribute("aria-label"),
    /^EN:/
  );

  assert.match(
    next.add.getAttribute("aria-label"),
    /^EN:/
  );
});

test("NEW-04B: lectura estricta sin fallback de biblioteca", async () => {
  let response = { items: [{ ...movie(), id: "existing" }] };

  const context = vm.createContext({
    _isHttp: () => true,

    async _httpJson(method, path) {
      assert.equal(method, "GET");
      assert.equal(path, "/library");
      return response;
    }
  });

  vm.runInContext(
    extract(
      api,
      "async function getHomeTrendingLibrary(",
      "// FIN NEW-04B: biblioteca estricta."
    ),
    context
  );

  assert.equal(
    (await context.getHomeTrendingLibrary())[0].id,
    "existing"
  );

  response = { unexpected: true };

  await assert.rejects(
    context.getHomeTrendingLibrary(),
    /invalid_home_popular_library/
  );
});

test("NEW-04B: integracion y traducciones", () => {
  assert.match(logic, /initHomePopularControls\(\);/);
  assert.match(logic, /void refreshHomePopular\(\)/);
  assert.match(api, /^\s+getHomeTrendingLibrary,/m);

  for (const key of [
    "home_new_popular_loading",
    "home_new_popular_error",
    "home_new_popular_empty",
    "home_new_popular_partial",
    "home_new_popular_retry",
    "home_new_popular_unsupported",
    "home_new_popular_open",
    "home_new_popular_add",
    "home_new_popular_added",
    "home_new_popular_add_error"
  ]) {
    assert.equal(
      i18n.split(`${key}:`).length - 1,
      2,
      key
    );
  }
});
