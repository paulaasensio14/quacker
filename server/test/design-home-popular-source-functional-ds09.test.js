import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const root = new URL("../../", import.meta.url);

const read = path =>
  fs.readFileSync(new URL(path, root), "utf8");

const api = read("assets/js/data/api-client.js");
const explore = read("assets/js/app/explore.js");
const detail = read("assets/js/app/detail.js");
const i18n = read("assets/js/app/i18n.js");

const plain = value =>
  JSON.parse(JSON.stringify(value));

function extract(source, first, last) {
  const start = source.indexOf(first);
  assert.ok(start >= 0, first);

  const end = source.indexOf(last, start + first.length);
  assert.ok(end > start, last);

  return source.slice(start, end);
}

function movie(id = "12") {
  return {
    eid: `tmdb:movie:${id}`,
    source: "tmdb",
    type: "pelicula",
    externalId: id,
    title: "Película de prueba",
    cover: "https://image.tmdb.org/t/p/w500/test.jpg"
  };
}

function series(id = "34") {
  return {
    eid: `tmdb:series:${id}`,
    source: "tmdb",
    type: "serie",
    externalId: id,
    title: "Serie de prueba",
    cover: "https://image.tmdb.org/t/p/w500/test.jpg"
  };
}

function sourceFixture({
  http = true,
  request = async () => ({ items: [] })
} = {}) {
  const calls = [];

  const context = vm.createContext({
    DOMException,
    URLSearchParams,
    _isHttp: () => http,

    async _httpJson(method, path, body, options) {
      calls.push({ method, path, body, options });
      return request(method, path, body, options);
    }
  });

  vm.runInContext(
    extract(
      api,
      "async function getHomeWeeklyTrending(",
      "// FIN NEW-04A: tendencias reales."
    ),
    context
  );

  return {
    calls,
    load: options =>
      context.getHomeWeeklyTrending(options)
  };
}

test("NEW-04A: transporte local sin tendencias ficticias", async () => {
  const f = sourceFixture({ http: false });

  assert.deepEqual(plain(await f.load()), {
    supported: false,
    items: [],
    failedTypes: []
  });

  assert.equal(f.calls.length, 0);
});

test("NEW-04A: consulta semanal solo de series y peliculas", async () => {
  const f = sourceFixture({
    request: async (_, path) => ({
      items: [
        path.includes("type=serie")
          ? series()
          : movie()
      ]
    })
  });

  const controller = new AbortController();

  const result = await f.load({
    signal: controller.signal
  });

  assert.equal(f.calls.length, 2);

  assert.deepEqual(
    f.calls.map(call => call.path),
    [
      "/explore?type=serie&sort=weekly&limit=3",
      "/explore?type=pelicula&sort=weekly&limit=3"
    ]
  );

  for (const call of f.calls) {
    assert.equal(call.method, "GET");
    assert.equal(call.body, null);
    assert.equal(call.options.signal, controller.signal);
  }

  assert.equal(result.supported, true);
  assert.equal(result.items.length, 2);
  assert.deepEqual(plain(result.failedTypes), []);
});

test("NEW-04A: fallo parcial distinto de ausencia de resultados", async () => {
  const f = sourceFixture({
    request: async (_, path) => {
      if (path.includes("type=serie")) {
        throw new Error("provider_unavailable");
      }

      return { items: [movie()] };
    }
  });

  const result = await f.load();

  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].type, "pelicula");
  assert.deepEqual(plain(result.failedTypes), ["serie"]);

  const empty = await sourceFixture().load();

  assert.deepEqual(plain(empty.items), []);
  assert.deepEqual(plain(empty.failedTypes), []);
});

test("NEW-04A: rechaza respuestas invalidas y contenido alternativo", async () => {
  const f = sourceFixture({
    request: async (_, path) =>
      path.includes("type=serie")
        ? { items: [{ ...series(), source: "quacker_seed" }] }
        : { unexpected: true }
  });

  const result = await f.load();

  assert.deepEqual(plain(result.items), []);
  assert.deepEqual(
    plain(result.failedTypes),
    ["serie", "pelicula"]
  );
});

test("NEW-04A: limite de tres y deduplicacion por identidad", async () => {
  const f = sourceFixture({
    request: async (_, path) =>
      path.includes("type=serie")
        ? {
            items: [
              series("1"),
              series("1"),
              series("2"),
              series("3"),
              series("4")
            ]
          }
        : { items: [movie("1")] }
  });

  const result = await f.load();

  assert.equal(result.items.length, 4);

  assert.deepEqual(
    plain(result.items.map(item => item.eid)),
    [
      "tmdb:series:1",
      "tmdb:series:2",
      "tmdb:series:3",
      "tmdb:movie:1"
    ]
  );
});

test("NEW-04A: abortar no produce un resultado ficticio", async () => {
  const controller = new AbortController();
  const f = sourceFixture();

  controller.abort();

  await assert.rejects(
    f.load({ signal: controller.signal }),
    error => error.name === "AbortError"
  );

  assert.equal(f.calls.length, 0);

  const active = new AbortController();

  const pending = sourceFixture({
    request: async () => {
      active.abort();
      return { items: [] };
    }
  });

  await assert.rejects(
    pending.load({ signal: active.signal }),
    error => error.name === "AbortError"
  );
});

function bridgeFixture() {
  const calls = [];

  const context = vm.createContext({
    window: {},

    async _ensureInLibrary(item, options) {
      calls.push({ item, options });
      return { ok: true, createdId: "library-1" };
    }
  });

  vm.runInContext(
    read("assets/js/data/item-identity.js"),
    context
  );

  vm.runInContext(
    extract(
      explore,
      "async function ensureHomeTrendingLibraryItem(",
      "// FIN NEW-04A: alta externa."
    ),
    context
  );

  return {
    calls,
    add: item =>
      context.ensureHomeTrendingLibraryItem(item)
  };
}

test("NEW-04A: puente rechaza identidades no validas", async () => {
  const f = bridgeFixture();

  for (const item of [
    null,
    {},
    { ...movie(), externalId: "invalid" },
    { ...movie(), source: "quacker_seed" },
    { ...movie(), title: "" },
    { ...movie(), type: "game" }
  ]) {
    assert.equal((await f.add(item)).ok, false);
  }

  assert.equal(f.calls.length, 0);
});

test("NEW-04A: puente reutiliza alta con identidad canonica", async () => {
  const f = bridgeFixture();

  const result = await f.add({
    ...series("00034"),
    eid: "untrusted",
    __inLibrary: true,
    __libraryItemId: "untrusted"
  });

  assert.equal(result.ok, true);
  assert.equal(f.calls.length, 1);

  const call = f.calls[0];

  assert.equal(call.item.externalId, "34");
  assert.equal(call.item.eid, "tmdb:series:34");

  assert.equal(call.item.__inLibrary, false);
  assert.equal(call.item.__libraryItemId, "");

  assert.equal(call.options.externalCatalog, true);
});

function ensureFixture({ duplicate = false } = {}) {
  const calls = [];

  const context = vm.createContext({
    console: { error() {} },

    window: {
      I18n: { t: key => key }
    },

    __pendingLibraryEnsures: new Map(),

    _normalizeId: value =>
      String(value ?? "").trim(),

    _getCanonicalIdentityKey: item =>
      `${item.source}::${item.type}::${item.externalId}`,

    _getExploreItemByEid: () => ({
      __inLibrary: true,
      __libraryItemId: "stale-feed-id"
    }),

    _getActiveDetailItem: () => null,
    _patchExploreItemsByEid() {},
    _syncActiveExploreSurfaces() {},
    _applyFilters() {},

    _libraryCache: [],

    ApiClient: {
      async getExploreItemDetail() {
        return {
          meta: {
            totalSeasons: 2,
            totalEpisodes: 16,
            seasonBreakdown: [
              { seasonNumber: 1, episodeCount: 8 },
              { seasonNumber: 2, episodeCount: 8 }
            ]
          }
        };
      },

      async createLibraryItem(payload) {
        calls.push(payload);

        if (duplicate) {
          throw Object.assign(
            new Error("duplicate_item"),
            { status: 409 }
          );
        }

        return { id: "real-library-id" };
      }
    }
  });

  context._syncInLibraryFlags = async () => {
    context._libraryCache = [{
      ...series(),
      id: "real-library-id"
    }];
  };

  vm.runInContext(
    extract(
      explore,
      "async function _ensureInLibrary(",
      "async function _saveUIState("
    ),
    context
  );

  return {
    calls,
    add: item =>
      context._ensureInLibrary(
        item,
        { externalCatalog: true }
      ),

    normal: item =>
      context._ensureInLibrary(item)
  };
}

test("NEW-04A: alta externa no confia en flags antiguos de Explore", async () => {
  const f = ensureFixture();

  const result = await f.add(series());

  assert.equal(result.ok, true);
  assert.equal(result.createdId, "real-library-id");

  assert.equal(f.calls.length, 1);
  assert.equal(f.calls[0].meta.totalSeasons, 2);
  assert.equal(f.calls[0].meta.totalEpisodes, 16);
  assert.equal(f.calls[0].meta.seasonBreakdown.length, 2);
});

test("NEW-04A: altas simultaneas comparten la misma operacion", async () => {
  const f = ensureFixture();

  const results = await Promise.all([
    f.add(series()),
    f.add(series())
  ]);

  assert.equal(f.calls.length, 1);
  assert.equal(results[0].createdId, "real-library-id");
  assert.equal(results[1].createdId, "real-library-id");
});

test("NEW-04A: conflicto recupera identidad real fuera del feed", async () => {
  const f = ensureFixture({ duplicate: true });

  const result = await f.add(series());

  assert.equal(result.ok, true);
  assert.equal(result.createdId, "real-library-id");
  assert.equal(f.calls.length, 1);
});

test("NEW-04A: comportamiento anterior de Explore conservado", async () => {
  const f = ensureFixture();

  const result = await f.normal(series());

  assert.equal(result.ok, true);
  assert.equal(result.createdId, "stale-feed-id");
  assert.equal(f.calls.length, 0);
});

test("NEW-04A: ficha identifica Inicio como origen", () => {
  const button = {
    dataset: {},
    textContent: ""
  };

  const context = vm.createContext({
    document: {
      getElementById: () => button
    },

    window: {
      I18n: { t: key => key }
    }
  });

  vm.runInContext(
    extract(
      detail,
      "function syncDetailBackLabel(",
      "function setDetailState("
    ),
    context
  );

  for (const [origin, expected] of [
    ["home", "detail_back_to_home"],
    ["library", "detail_back_to_library"],
    ["explore", "detail_back_to_explore"]
  ]) {
    context.syncDetailBackLabel(origin);

    assert.equal(button.dataset.i18n, expected);
    assert.equal(button.textContent, expected);
  }

  assert.match(
    explore,
    /window\.Router\?\.showView\?\.\(originView\)/
  );
});

test("NEW-04A: exportaciones y traducciones completas", () => {
  assert.match(
    api,
    /^\s+getHomeWeeklyTrending,/m
  );

  assert.match(
    explore,
    /^\s+ensureHomeTrendingLibraryItem,/m
  );

  assert.equal(
    i18n.split("detail_back_to_home:").length - 1,
    2
  );

  assert.ok(
    i18n.includes('detail_back_to_home: "Volver a Inicio"')
  );

  assert.ok(
    i18n.includes('detail_back_to_home: "Back to Home"')
  );
});
