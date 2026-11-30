import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const root = new URL("../../", import.meta.url);

const read = path =>
  fs.readFileSync(new URL(path, root), "utf8");

const api = read("assets/js/data/api-client.js");
const logic = read("assets/js/app/home-lists-ui.js");

const NOW = new Date("2026-11-29T12:00:00Z");

const plain = value =>
  JSON.parse(JSON.stringify(value));

function ago(days) {
  return new Date(
    NOW.getTime() - days * 86400000
  ).toISOString();
}

function item(id, extra = {}) {
  return {
    id,
    title: `QA ${id}`,
    type: "book",
    status: "reading",
    progress: 30,
    source: "manual",
    createdAt: ago(30),
    lastActivityAt: ago(20),
    meta: {
      pagesRead: 30,
      totalPages: 100
    },
    ...extra
  };
}

function activity(id, days, extra = {}) {
  return {
    id: `activity-${id}-${days}`,
    targetId: id,
    targetType: "library_item",
    type: "progress",
    createdAt: ago(days),
    ...extra
  };
}

function event(id, days, extra = {}) {
  return {
    id: `event-${id}-${days}`,
    itemId: id,
    contentType: "book",
    eventType: "pages_read",
    occurredAt: ago(days),
    meta: {
      pages: 15
    },
    ...extra
  };
}

function fixture({
  http = false,
  library = [],
  activities = [],
  consumptionHistory = [],
  fail = false,
  malformed = false
} = {}) {
  const start = api.indexOf(
    "  function _buildHomeBacklogItems("
  );

  const end = api.indexOf(
    "  // === DASHBOARD HOME: sugerencias ===",
    start
  );

  assert.ok(start >= 0 && end > start);

  const requests = [];

  class TestDate extends Date {
    constructor(...args) {
      super(...(args.length ? args : [NOW.getTime()]));
    }

    static now() {
      return NOW.getTime();
    }
  }

  const context = vm.createContext({
    Date: TestDate,

    _normalizeDataId: value =>
      String(value || "").trim(),

    _t: (key, params, fallback) =>
      fallback || key,

    _isHttp: () => http,

    _safeState: () => ({
      library,
      activities,
      consumptionHistory
    }),

    window: {
      ItemIdentity: {
        getCanonicalContentKey(entry) {
          return entry.externalId
            ? `${entry.type}:${entry.source}:${entry.externalId}`
            : "";
        }
      }
    },

    async _httpJson(method, path) {
      requests.push({ method, path });

      if (
        fail &&
        path === "/consumption-history"
      ) {
        throw new Error("qa_history_unavailable");
      }

      if (
        malformed &&
        path === "/activities"
      ) {
        return { unexpected: true };
      }

      if (path === "/library") {
        return { items: library };
      }

      if (path === "/activities") {
        return { activities };
      }

      if (path === "/consumption-history") {
        return { consumptionHistory };
      }

      throw new Error("unexpected_request");
    }
  });

  vm.runInContext(
    api.slice(start, end),
    context
  );

  return {
    requests,

    build: (
      items,
      records = [],
      history = [],
      limit = 6,
      minDays = 1
    ) => plain(
      context._buildHomeBacklogItems(
        items,
        records,
        history,
        limit,
        minDays,
        NOW
      )
    ),

    load: async () =>
      plain(await context.getBacklogItems(6, 1))
  };
}

test(
  "HOME-09: conserva Retomar, Deshacer y contratos anteriores",
  () => {
    assert.match(
      api,
      /async function getBacklogItems\(/
    );

    assert.match(
      logic,
      /retomarItem\(id, card\)/
    );

    assert.match(
      logic,
      /function renderBacklogSkeleton\(/
    );

    assert.match(
      logic,
      /createHomeQuickUndo\(/
    );

    assert.match(
      logic,
      /backlogContainer\.innerHTML = backlogUnique/
    );
  }
);

test(
  "HOME-09: seis pendientes ordenados y deduplicados antes del limite",
  () => {
    const f = fixture();

    const entries = Array.from(
      { length: 8 },
      (_, index) => item(`item-${index}`, {
        lastActivityAt: ago(index + 1)
      })
    );

    const original = item("duplicate-a", {
      source: "tmdb",
      externalId: "123",
      type: "serie",
      status: "watching",
      lastActivityAt: ago(25)
    });

    const duplicate = {
      ...original,
      id: "duplicate-b"
    };

    const rows = f.build([
      ...entries,
      original,
      duplicate,
      original
    ]);

    assert.equal(rows.length, 6);

    assert.deepEqual(
      rows.map(row => row.id),
      [
        "duplicate-a",
        "item-7",
        "item-6",
        "item-5",
        "item-4",
        "item-3"
      ]
    );

    assert.deepEqual(
      rows.map(row => row.daysSinceLast),
      [25, 8, 7, 6, 5, 4]
    );

    assert.equal(
      new Set(rows.map(row => row.id)).size,
      rows.length
    );

    assert.match(
      logic,
      /ApiClient\.getBacklogItems\(6,1\)/
    );
  }
);

test(
  "HOME-09: sesiones sin avance y ultima fecha real prevalecen",
  () => {
    const f = fixture();

    const library = [
      item("book-recent"),
      item("book-old"),
      item("newer-last-activity", {
        lastActivityAt: ago(2)
      }),
      item("game-recent", {
        type: "game",
        status: "playing"
      }),
      item("series-recent", {
        type: "serie",
        status: "watching"
      }),
      item("old-event-new-session")
    ];

    const activities = [
      activity("newer-last-activity", 15),
      activity("old-event-new-session", 12)
    ];

    const history = [
      event("book-recent", 0.25),

      event("book-old", 7),

      event("game-recent", 0.5, {
        contentType: "game",
        eventType: "played",
        meta: {}
      }),

      event("series-recent", 0.75, {
        contentType: "serie",
        eventType: "episode_watched",
        meta: {
          season: 2,
          episode: 3
        }
      }),

      event("old-event-new-session", 3)
    ];

    const rows = f.build(
      library,
      activities,
      history
    );

    assert.deepEqual(
      rows.map(row => row.id),
      [
        "book-old",
        "old-event-new-session",
        "newer-last-activity"
      ]
    );

    assert.deepEqual(
      rows.map(row => row.daysSinceLast),
      [7, 3, 2]
    );

    // Deshacer elimina la sesion original:
    // vuelve a prevalecer la fecha anterior.

    const afterUndo = f.build(
      library,
      activities,
      history.filter(
        entry => entry.itemId !== "book-recent"
      )
    );

    assert.equal(
      afterUndo.find(
        entry => entry.id === "book-recent"
      ).daysSinceLast,
      20
    );
  }
);

test(
  "HOME-09: no inventa fechas ni incluye contenidos no elegibles",
  () => {
    const f = fixture();

    const library = [
      item("unknown", {
        createdAt: "",
        lastActivityAt: "invalid"
      }),

      item("future-only", {
        createdAt: ago(-5),
        lastActivityAt: ago(-1)
      }),

      item("finished", {
        progress: 100,
        status: "completed"
      }),

      item("movie", {
        type: "pelicula"
      }),

      item("not-started", {
        status: "not_started",
        progress: 0
      }),

      item("valid"),

      item("invalid-progress", {
        progress: "not-a-number"
      }),

      item("series-no-episode", {
        type: "serie",
        status: "watching",
        meta: {}
      }),

      null
    ];

    const records = [
      activity("valid", -1),
      activity("valid", 0.1, {
        type: "resume"
      })
    ];

    const history = [
      event("valid", 0.1, {
        meta: { pages: -5 }
      }),

      event("valid", 0.1, {
        contentType: "game",
        eventType: "played"
      }),

      event("valid", -2),

      event("valid", 0.2, {
        eventType: "unknown"
      })
    ];

    const rows = f.build(
      library,
      records,
      history
    );

    assert.deepEqual(
      rows.map(row => row.id),
      ["series-no-episode", "valid"]
    );

    assert.ok(
      rows.every(row => row.daysSinceLast === 20)
    );

    assert.doesNotMatch(
      rows[0].progressLabel,
      /T1 · E1/
    );

    assert.deepEqual(
      f.build([], [], []),
      []
    );

    assert.throws(
      () => f.build(null),
      /invalid_home_backlog/
    );
  }
);

test(
  "HOME-09: lectura HTTP estricta y paridad local sin mutaciones",
  async () => {
    const data = {
      library: [item("book-1")],
      activities: [activity("book-1", 15)],
      consumptionHistory: [
        event("book-1", 4)
      ]
    };

    const local = fixture(data);

    const http = fixture({
      ...data,
      http: true
    });

    assert.deepEqual(
      await local.load(),
      await http.load()
    );

    assert.equal(local.requests.length, 0);

    assert.deepEqual(
      http.requests,
      [
        {
          method: "GET",
          path: "/library"
        },
        {
          method: "GET",
          path: "/activities"
        },
        {
          method: "GET",
          path: "/consumption-history"
        }
      ]
    );

    const unavailable = fixture({
      ...data,
      http: true,
      fail: true
    });

    await assert.rejects(
      () => unavailable.load(),
      /qa_history_unavailable/
    );

    const malformed = fixture({
      ...data,
      http: true,
      malformed: true
    });

    await assert.rejects(
      () => malformed.load(),
      /invalid_home_backlog_response/
    );

    const start = api.indexOf(
      "  function _buildHomeBacklogItems("
    );

    const end = api.indexOf(
      "  // === DASHBOARD HOME: sugerencias ===",
      start
    );

    assert.doesNotMatch(
      api.slice(start, end),
      /saveState\(|updateLibraryItem\(|Math\.random|_buildSyntheticActivitiesFromLibrary/
    );
  }
);
