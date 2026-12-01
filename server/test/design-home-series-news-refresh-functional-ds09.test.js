import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const source = fs.readFileSync(
  new URL("../../assets/js/data/api-client.js", import.meta.url),
  "utf8"
);

const NOW = new Date(2026, 10, 30, 19, 20);

const plain = value => JSON.parse(JSON.stringify(value));

const lifecycle = {
  seriesStatus: "Returning Series",
  inProduction: true,
  lastAirDate: "2026-11-22",
  lastEpisodeToAir: {
    season: 2,
    episode: 4,
    airDate: "2026-11-29"
  },
  nextEpisodeToAir: {
    season: 2,
    episode: 5,
    airDate: "2026-12-06"
  },
  totalSeasons: 2,
  totalEpisodes: 16
};

function series(extra = {}) {
  return {
    id: "qa-series-news",
    title: "Serie QA de emision semanal",
    type: "serie",
    source: "tmdb",
    externalId: "253372",
    status: "not_started",
    progress: 0,
    cover: "",
    meta: {
      totalSeasons: 2,
      totalEpisodes: 16
    },
    ...extra
  };
}

function extract(startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(
    endMarker,
    start + startMarker.length
  );

  assert.ok(start >= 0 && end > start);

  return source.slice(start, end);
}

function fixture({
  http = false,
  items = [],
  provider = () => plain(lifecycle)
} = {}) {
  let clock = NOW.getTime();

  class ClockDate extends Date {
    static now() {
      return clock;
    }
  }
  const requests = [];
  const original = plain(items);

  async function request(method, path) {
    requests.push({ method, path });

    assert.equal(method, "GET");

    if (path === "/library") {
      return plain(items);
    }

    if (
      path.startsWith("/explore/item/tmdb/serie/") &&
      path.endsWith("/lifecycle")
    ) {
      return provider(path);
    }

    throw new Error("unexpected_request: " + path);
  }

  const context = vm.createContext({
    Date: ClockDate,
    console,
    _isHttp: () => http,
    _normalizeDataId: value =>
      String(value ?? "").trim(),
    _safeState: () => ({ library: items }),
    _httpJson: request,
    updateLibraryItem() {
      throw new Error("unexpected_library_mutation");
    },
    FakeBackend: {
      saveState() {
        throw new Error("unexpected_local_mutation");
      }
    }
  });

  vm.runInContext(
    extract(
      "  function _isTerminalSeriesLifecycleStatus(",
      "  function _shouldRefreshDynamicSeries("
    ),
    context
  );

  vm.runInContext(
    extract(
      "  const _seriesLifecycleReadCache =",
      "  function _hasDynamicSeriesStateChanged("
    ),
    context
  );

  vm.runInContext(
    extract(
      "  function _buildHomeSeriesNews(",
      "  async function getLibrary()"
    ),
    context
  );

  return {
    requests,
    advanceTime(ms) {
      clock += ms;
    },
    async lifecycleRead() {
      return context._getExploreSeriesLifecycle({
        source: "tmdb",
        type: "serie",
        externalId: "253372"
      });
    },
    async load() {
      const result = await context.getHomeSeriesNews(NOW);

      assert.deepEqual(items, original);

      return plain(result);
    }
  };
}

function assertExpectedNews(result) {
  assert.equal(result.today, "2026-11-30");

  assert.deepEqual(
    result.recent.map(row => [
      row.season,
      row.episode,
      row.date
    ]),
    [[2, 4, "2026-11-29"]]
  );

  assert.deepEqual(
    result.upcoming.map(row => [
      row.season,
      row.episode,
      row.date
    ]),
    [[2, 5, "2026-12-06"]]
  );
}

test(
  "QA-DS09-07: serie sin empezar con fechas conocidas",
  async () => {
    const f = fixture({
      items: [series({ meta: plain(lifecycle) })]
    });

    assertExpectedNews(await f.load());

    assert.equal(f.requests.length, 0);
  }
);

test(
  "QA-DS09-07: HTTP serie guardada sin metadatos de emision",
  async () => {
    const f = fixture({
      http: true,
      items: [series()]
    });

    assertExpectedNews(await f.load());

    assert.ok(
      f.requests.some(request =>
        request.path.endsWith("/lifecycle")
      )
    );
  }
);

test(
  "QA-DS09-07: HTTP fechas antiguas de serie en seguimiento",
  async () => {
    const f = fixture({
      http: true,
      items: [
        series({
          status: "watching",
          progress: 50,
          meta: {
            seriesStatus: "Returning Series",
            inProduction: true,
            lastEpisodeToAir: {
              season: 2,
              episode: 2,
              airDate: "2026-11-15"
            },
            nextEpisodeToAir: {
              season: 2,
              episode: 3,
              airDate: "2026-11-22"
            }
          }
        })
      ]
    });

    assertExpectedNews(await f.load());
  }
);

test(
  "QA-DS09-07 control: excluir contenidos ajenos a series TMDB",
  async () => {
    const f = fixture({
      http: true,
      items: [
        series({
          source: "manual",
          status: "watching",
          progress: 50,
          meta: plain(lifecycle)
        }),
        series({
          type: "pelicula",
          status: "completed",
          progress: 100,
          meta: plain(lifecycle)
        })
      ]
    });

    const result = await f.load();

    assert.deepEqual(result.recent, []);
    assert.deepEqual(result.upcoming, []);

    assert.deepEqual(f.requests, [
      { method: "GET", path: "/library" }
    ]);
  }
);

test(
  "QA-DS09-07: cache compartida y peticiones concurrentes",
  async () => {
    const f = fixture({
      http: true,
      items: [
        series(),
        series({ id: "qa-duplicate-series" })
      ]
    });

    const results = await Promise.all([
      f.load(),
      f.load(),
      f.lifecycleRead()
    ]);

    assertExpectedNews(results[0]);
    assertExpectedNews(results[1]);

    const reads = () => f.requests.filter(
      request => request.path.endsWith("/lifecycle")
    ).length;

    assert.equal(reads(), 1);

    assertExpectedNews(await f.load());
    assert.equal(reads(), 1);

    f.advanceTime(30 * 60 * 1000 + 1);

    assertExpectedNews(await f.load());
    assert.equal(reads(), 2);

    assert.ok(
      f.requests.every(request => request.method === "GET")
    );
  }
);

test(
  "QA-DS09-07: fallo temporal diferenciado y reintento",
  async () => {
    let calls = 0;

    const f = fixture({
      http: true,
      items: [series()],
      provider() {
        calls += 1;

        if (calls === 1) {
          throw new Error("qa_tmdb_unavailable");
        }

        return plain(lifecycle);
      }
    });

    const failed = await f.load();

    assert.equal(failed.partial, true);
    assert.deepEqual(failed.upcoming, []);
    assert.deepEqual(failed.recent, []);

    const repeated = await f.load();

    assert.equal(repeated.partial, true);
    assert.equal(calls, 1);

    f.advanceTime(60 * 1000 + 1);

    const recovered = await f.load();

    assertExpectedNews(recovered);
    assert.equal(recovered.partial, undefined);
    assert.equal(calls, 2);
  }
);

test(
  "QA-DS09-07: fallo parcial conserva novedades validas",
  async () => {
    const f = fixture({
      http: true,
      items: [
        series(),
        series({
          id: "qa-other-series",
          externalId: "12345",
          meta: plain(lifecycle)
        })
      ],
      provider(path) {
        if (path.includes("/12345/")) {
          throw new Error("qa_partial_failure");
        }

        return plain(lifecycle);
      }
    });

    const result = await f.load();

    assert.equal(result.partial, true);
    assert.equal(result.upcoming.length, 2);
    assert.equal(result.recent.length, 2);
  }
);

test(
  "QA-DS09-07: proveedor puede retirar fechas antiguas",
  async () => {
    const f = fixture({
      http: true,
      items: [
        series({ meta: plain(lifecycle) })
      ],
      provider() {
        return {
          ...plain(lifecycle),
          nextEpisodeToAir: null
        };
      }
    });

    const result = await f.load();

    assert.equal(result.partial, undefined);
    assert.deepEqual(result.upcoming, []);
    assert.equal(result.recent.length, 1);
  }
);

test(
  "QA-DS09-07: respuesta incompleta no equivale a ausencia",
  async () => {
    const f = fixture({
      http: true,
      items: [series()],
      provider() {
        return { unexpected: true };
      }
    });

    const result = await f.load();

    assert.equal(result.partial, true);
    assert.deepEqual(result.upcoming, []);
    assert.deepEqual(result.recent, []);
  }
);

test(
  "QA-DS09-07: maximo cuatro consultas simultaneas",
  async () => {
    const pending = [];

    let active = 0;
    let maximum = 0;

    const items = Array.from({ length: 9 }, (_, i) =>
      series({
        id: `qa-series-${i}`,
        externalId: String(1000 + i)
      })
    );

    const f = fixture({
      http: true,
      items,
      provider() {
        active += 1;
        maximum = Math.max(maximum, active);

        return new Promise(resolve => {
          pending.push(() => {
            active -= 1;
            resolve(plain(lifecycle));
          });
        });
      }
    });

    const resultPromise = f.load();

    for (let round = 0; round < 3; round += 1) {
      await new Promise(resolve => setImmediate(resolve));

      assert.equal(
        pending.length,
        round === 2 ? 1 : 4
      );

      const release = pending.splice(0);

      release.forEach(resolve => resolve());
    }

    const result = await resultPromise;

    assert.equal(maximum, 4);
    assert.equal(active, 0);
    assert.equal(result.upcoming.length, 9);
    assert.equal(result.recent.length, 9);
    assert.equal(result.partial, undefined);
  }
);
