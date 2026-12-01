import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const source = fs.readFileSync(
  new URL("../../assets/js/data/api-client.js", import.meta.url),
  "utf8"
);

const NOW = new Date(2026, 10, 28, 18);

const plain = value =>
  JSON.parse(JSON.stringify(value));

function civilDate(offset) {
  const date = new Date(Date.UTC(2026, 10, 28));

  date.setUTCDate(date.getUTCDate() + offset);

  return date.toISOString().slice(0, 10);
}

function pointer(offset, episode = 4) {
  return {
    season: 2,
    episode,
    airDate: civilDate(offset)
  };
}

function series(id, meta = {}, extra = {}) {
  return {
    id: `library-${id}`,
    externalId: String(id),
    title: `Serie ${id}`,
    type: "serie",
    source: "tmdb",
    status: "watching",
    progress: 30,
    cover: "",
    meta,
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
  fail = false,
  malformed = false,
  wrapped = false
} = {}) {
  const requests = [];

  const context = vm.createContext({
    Date,

    _isHttp: () => http,

    _normalizeDataId: value =>
      String(value ?? "").trim(),

    _safeState: () => ({
      library: items
    }),

    async _httpJson(method, path) {
      requests.push({ method, path });

      if (fail) {
        throw new Error("qa_library_unavailable");
      }

      if (malformed) {
        return { unexpected: true };
      }

      if (path.endsWith("/lifecycle")) {
        const id = decodeURIComponent(path.split("/")[5]);
        const item = items.find(
          entry => String(entry.externalId) === id
        );

        assert.ok(item);
        assert.equal(method, "GET");

        return {
          seriesStatus: item.meta?.seriesStatus ?? "",
          lastEpisodeToAir: item.meta?.lastEpisodeToAir ?? null,
          nextEpisodeToAir: item.meta?.nextEpisodeToAir ?? null
        };
      }

      assert.equal(path, "/library");

      return wrapped
        ? { items }
        : items;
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

    calculate: (entries, now = NOW) =>
      plain(
        context._buildHomeSeriesNews(entries, now)
      ),

    load: async () =>
      plain(
        await context.getHomeSeriesNews(NOW)
      )
  };
}

test(
  "HOME-06A: conserva Biblioteca y actualizacion dinamica de series",
  () => {
    assert.match(
      source,
      /async function getLibrary\(\)/
    );

    assert.match(
      source,
      /async function _refreshDynamicSeriesLibraryItem\(/
    );

    assert.match(
      source,
      /async function getHomeConsistencyStats\(/
    );
  }
);

test(
  "HOME-06A: proximos estrenos y recientes ordenados por fecha civil",
  () => {
    const f = fixture();

    const result = f.calculate([
      series("3", {
        nextEpisodeToAir: pointer(15),
        lastEpisodeToAir: pointer(-5, 3)
      }),

      series("1", {
        nextEpisodeToAir: pointer(1),
        lastEpisodeToAir: pointer(0, 3)
      }),

      series("2", {
        nextEpisodeToAir: pointer(3),
        lastEpisodeToAir: pointer(-1, 3)
      }),

      series("4", {
        nextEpisodeToAir: pointer(30)
      }),

      series("5", {
        nextEpisodeToAir: pointer(31),
        lastEpisodeToAir: pointer(-7)
      })
    ]);

    assert.equal(result.today, "2026-11-28");

    assert.deepEqual(
      result.upcoming.map(row => row.daysUntil),
      [1, 3, 15, 30]
    );

    assert.deepEqual(
      result.recent.map(row => row.daysUntil),
      [0, -1, -5]
    );

    assert.equal(
      result.upcoming[0].date,
      "2026-11-29"
    );

    assert.equal(
      result.upcoming[3].date,
      "2026-12-28"
    );

    assert.equal(
      result.upcoming[0].itemId,
      "library-1"
    );
  }
);

test(
  "HOME-06A: series personales guardadas y estados compatibles",
  () => {
    const f = fixture();

    const upcoming = {
      nextEpisodeToAir: pointer(3)
    };

    const result = f.calculate([
      series("1", upcoming, {
        status: "completed",
        progress: 100
      }),

      series("2", upcoming, {
        status: "pending",
        progress: 0
      }),

      series("3", upcoming, {
        type: "game"
      }),

      series("4", upcoming, {
        source: "manual"
      }),

      series("5", {
        ...upcoming,
        seriesStatus: "Ended",
        lastEpisodeToAir: pointer(-2, 3)
      }),

      series("6", {
        ...upcoming,
        seriesStatus: "Canceled"
      }),

      series("7", upcoming, {
        title: ""
      }),

      series("8", upcoming, {
        externalId: ""
      })
    ]);

    assert.deepEqual(
      result.upcoming.map(row => row.externalId),
      ["1", "2"]
    );

    assert.deepEqual(
      result.recent.map(row => row.externalId),
      ["5"]
    );
  }
);

test(
  "HOME-06A: fechas invalidas, duplicados y episodios ya emitidos",
  () => {
    const f = fixture();

    const duplicate = series("1", {
      nextEpisodeToAir: pointer(2)
    });

    const result = f.calculate([
      duplicate,
      { ...duplicate },

      series("2", {
        nextEpisodeToAir: {
          ...pointer(1),
          airDate: "2026-11-31"
        }
      }),

      series("3", {
        nextEpisodeToAir: {
          ...pointer(1),
          airDate: ""
        }
      }),

      series("4", {
        nextEpisodeToAir: {
          ...pointer(1),
          episode: 1.5
        }
      }),

      series("5", {
        nextEpisodeToAir: pointer(-1),
        lastEpisodeToAir: pointer(2)
      }),

      series("6", {
        lastEpisodeToAir: pointer(0),
        nextEpisodeToAir: pointer(0)
      }),

      series("7", {
        lastEpisodeToAir: pointer(-6, 3),
        nextEpisodeToAir: pointer(0, 4)
      })
    ]);

    assert.deepEqual(
      result.upcoming.map(row => row.externalId),
      ["7", "1"]
    );

    assert.deepEqual(
      result.recent.map(row => row.externalId),
      ["6", "7"]
    );

    assert.equal(
      result.upcoming[0].daysUntil,
      0
    );

    assert.throws(
      () => f.calculate(null),
      /invalid_home_series_news/
    );

    assert.throws(
      () => f.calculate([], new Date(NaN)),
      /invalid_home_series_news/
    );

    assert.deepEqual(
      f.calculate([]),
      {
        today: "2026-11-28",
        upcoming: [],
        recent: []
      }
    );
  }
);

test(
  "HOME-06A: paridad local y HTTP, errores estrictos y lectura sin mutaciones",
  async () => {
    const items = [
      series("1", {
        nextEpisodeToAir: pointer(1)
      })
    ];

    const local = fixture({ items });

    const http = fixture({
      http: true,
      items
    });

    const wrapped = fixture({
      http: true,
      wrapped: true,
      items
    });

    assert.deepEqual(
      await local.load(),
      await http.load()
    );

    assert.deepEqual(
      await local.load(),
      await wrapped.load()
    );

    assert.equal(local.requests.length, 0);

    assert.deepEqual(
      http.requests,
      [
        { method: "GET", path: "/library" },
        {
          method: "GET",
          path: "/explore/item/tmdb/serie/1/lifecycle"
        }
      ]
    );

    const unavailable = fixture({
      http: true,
      fail: true
    });

    await assert.rejects(
      () => unavailable.load(),
      /qa_library_unavailable/
    );

    const malformed = fixture({
      http: true,
      malformed: true
    });

    await assert.rejects(
      () => malformed.load(),
      /invalid_home_series_news_response/
    );

    const invalidLocal = fixture({
      items: {}
    });

    await assert.rejects(
      () => invalidLocal.load(),
      /invalid_home_series_news_response/
    );

    assert.match(
      source,
      /\n\s+getHomeSeriesNews,\n/
    );

    const block = extract(
      "  function _buildHomeSeriesNews(",
      "  async function getLibrary()"
    );

    assert.doesNotMatch(
      block,
      /updateLibraryItem\(|saveState\(|Math\.random/
    );
  }
);
