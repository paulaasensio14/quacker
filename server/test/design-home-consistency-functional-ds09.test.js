import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const source = fs.readFileSync(
  new URL("../../assets/js/data/api-client.js", import.meta.url),
  "utf8"
);

const NOW = new Date(2026, 10, 28, 18, 0, 0);

const plain = value =>
  JSON.parse(JSON.stringify(value));

function dateAt(offset, now = NOW) {
  const date = new Date(now.getTime());

  date.setDate(date.getDate() + offset);
  date.setHours(12, 0, 0, 0);

  return date.toISOString();
}

function activity(offset, extra = {}, now = NOW) {
  return {
    id: `activity-${offset}`,
    type: "progress",
    targetId: "qa-book",
    createdAt: dateAt(offset, now),
    ...extra
  };
}

function reading(offset, extra = {}, now = NOW) {
  return {
    id: `reading-${offset}`,
    itemId: "qa-book",
    contentType: "book",
    eventType: "pages_read",
    occurredAt: dateAt(offset, now),
    meta: { pages: 25 },
    ...extra
  };
}

function fixture({
  http = false,
  activities = [],
  history = [],
  fail = false,
  badResponse = false
} = {}) {
  const start = source.indexOf(
    "  function _buildHomeConsistencyStats("
  );

  const end = source.indexOf(
    "  // === DASHBOARD HOME: última actividad ===",
    start
  );

  assert.ok(start >= 0 && end > start);

  const requests = [];

  const context = vm.createContext({
    Date,

    _isHttp: () => http,

    _safeState: () => ({
      activities,
      consumptionHistory: history,

      // No debe utilizarse para inventar actividad.
      library: [{
        id: "qa-fake",
        status: "completed",
        progress: 100,
        updatedAt: NOW.toISOString()
      }]
    }),

    async _httpJson(method, path) {
      requests.push({ method, path });

      if (fail) {
        throw new Error("qa_http_unavailable");
      }

      if (badResponse) {
        return { unexpected: true };
      }

      if (path === "/activities") {
        return { activities };
      }

      if (path === "/consumption-history") {
        return { consumptionHistory: history };
      }

      throw new Error("qa_unexpected_endpoint");
    }
  });

  vm.runInContext(
    source.slice(start, end),
    context
  );

  return {
    requests,

    calculate: (
      entries,
      events,
      now = NOW
    ) => plain(
      context._buildHomeConsistencyStats(
        entries,
        events,
        now
      )
    ),

    load: async () => plain(
      await context.getHomeConsistencyStats(NOW)
    )
  };
}

test(
  "HOME-05A: conserva estadisticas semanales y contratos anteriores",
  () => {
    assert.match(
      source,
      /async function getHomeStats\(/
    );

    assert.match(
      source,
      /async function getHomeWeeklyConsumptionStats\(/
    );

    assert.match(
      source,
      /async function getLastActivityDetailed\(/
    );

    assert.match(
      source,
      /async function undoLibraryUpdate\(/
    );
  }
);

test(
  "HOME-05A: semana real, racha actual y record historico",
  () => {
    const f = fixture();

    const oldStreak = Array.from(
      { length: 14 },
      (_, i) => activity(-20 - i)
    );

    const result = f.calculate(
      [
        ...oldStreak,
        activity(-4),
        activity(-3),
        activity(-2)
      ],
      [
        reading(-1),
        reading(0)
      ]
    );

    assert.equal(result.weekStart, "2026-11-23");
    assert.equal(result.weekEnd, "2026-11-29");

    assert.equal(result.currentStreak, 5);
    assert.equal(result.longestStreak, 14);
    assert.equal(result.activeDaysThisWeek, 5);

    assert.equal(result.days.length, 7);

    assert.deepEqual(
      result.days.map(day => day.active),
      [false, true, true, true, true, true, false]
    );

    assert.deepEqual(
      result.days.map(day => day.today),
      [false, false, false, false, false, true, false]
    );

    assert.equal(result.days[6].future, true);
  }
);

test(
  "HOME-05A: sesiones independientes cuentan sin duplicar dias ni inventar consumo",
  () => {
    const f = fixture();

    const result = f.calculate(
      [
        activity(-2),
        activity(-2),
        activity(-1),
        activity(0, { type: "resume" }),
        activity(1),
        activity(0, { targetId: "" }),
        activity(0, { createdAt: "invalid" }),
        activity(0, {
          createdAt: new Date(
            NOW.getTime() + 3600000
          ).toISOString()
        })
      ],
      [
        reading(0, { meta: { pages: -5 } }),
        reading(0, { meta: { pages: "25" } }),
        reading(0, { itemId: "" }),
        reading(0, { id: "" }),
        reading(1)
      ]
    );

    assert.equal(result.currentStreak, 0);
    assert.equal(result.longestStreak, 2);
    assert.equal(result.activeDaysThisWeek, 2);

    const withSession = f.calculate(
      [
        activity(-2),
        activity(-1)
      ],
      [
        reading(0),
        reading(0, { id: "independent" })
      ]
    );

    assert.equal(withSession.currentStreak, 3);
    assert.equal(withSession.activeDaysThisWeek, 3);

    const independentGame = f.calculate(
      [],
      [{
        ...reading(0),
        itemId: "qa-game",
        contentType: "game",
        eventType: "played",
        meta: { durationHours: 1.5 }
      }]
    );

    assert.equal(independentGame.currentStreak, 1);

    const movie = f.calculate(
      [],
      [{
        ...reading(0),
        itemId: "qa-movie",
        contentType: "pelicula",
        eventType: "watched",
        meta: {}
      }]
    );

    assert.equal(movie.currentStreak, 1);

    const series = f.calculate(
      [],
      [{
        ...reading(0),
        itemId: "qa-series",
        contentType: "serie",
        eventType: "episode_watched",
        meta: { season: 1, episode: 2 }
      }]
    );

    assert.equal(series.currentStreak, 1);
  }
);

test(
  "HOME-05A: cambios de semana, ano y horario; recalculo tras deshacer",
  () => {
    const f = fixture();

    for (const now of [
      new Date(2026, 0, 1, 18),
      new Date(2026, 2, 30, 18),
      new Date(2026, 9, 26, 18),
      new Date(2026, 2, 9, 18),
      new Date(2026, 10, 2, 18)
    ]) {
      const entries = Array.from(
        { length: 8 },
        (_, i) => activity(-i, {}, now)
      );

      const full = f.calculate(entries, [], now);

      assert.equal(full.currentStreak, 8);
      assert.equal(full.longestStreak, 8);

      const undone = f.calculate(
        entries.slice(1),
        [],
        now
      );

      assert.equal(undone.currentStreak, 0);
      assert.equal(undone.longestStreak, 7);

      const anotherSession = f.calculate(
        entries.slice(1),
        [reading(0, {}, now)],
        now
      );

      assert.equal(
        anotherSession.currentStreak,
        8
      );
    }

    const empty = f.calculate([], []);

    assert.equal(empty.currentStreak, 0);
    assert.equal(empty.longestStreak, 0);
    assert.equal(empty.activeDaysThisWeek, 0);

    assert.equal(
      empty.days.filter(day => day.today).length,
      1
    );

    assert.throws(
      () => f.calculate(null, []),
      /invalid_consistency_history/
    );

    assert.throws(
      () => f.calculate([], [], new Date(NaN)),
      /invalid_consistency_history/
    );
  }
);

test(
  "HOME-05A: HTTP y local equivalentes; errores no se convierten en ceros",
  async () => {
    const options = {
      activities: [
        activity(-2),
        activity(-1)
      ],
      history: [
        reading(0)
      ]
    };

    const local = fixture(options);

    const http = fixture({
      ...options,
      http: true
    });

    assert.deepEqual(
      await http.load(),
      await local.load()
    );

    assert.deepEqual(
      http.requests,
      [
        { method: "GET", path: "/activities" },
        { method: "GET", path: "/consumption-history" }
      ]
    );

    assert.equal(local.requests.length, 0);

    const empty = fixture();

    assert.equal(
      (await empty.load()).currentStreak,
      0
    );

    const unavailable = fixture({
      http: true,
      fail: true
    });

    await assert.rejects(
      () => unavailable.load(),
      /qa_http_unavailable/
    );

    const invalid = fixture({
      http: true,
      badResponse: true
    });

    await assert.rejects(
      () => invalid.load(),
      /invalid_consistency_response/
    );

    const invalidLocal = fixture({
      activities: {}
    });

    await assert.rejects(
      () => invalidLocal.load(),
      /invalid_consistency_response/
    );

    assert.match(
      source,
      /\n\s+getHomeConsistencyStats,\n/
    );

    const start = source.indexOf(
      "  function _buildHomeConsistencyStats("
    );

    const end = source.indexOf(
      "  // === DASHBOARD HOME: última actividad ===",
      start
    );

    assert.doesNotMatch(
      source.slice(start, end),
      /_buildSyntheticActivitiesFromLibrary|getLibrary\(|weeklyMinutes|todayMinutes/
    );
  }
);
