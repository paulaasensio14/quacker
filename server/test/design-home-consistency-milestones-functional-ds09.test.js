import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { webcrypto } from "node:crypto";

const source = fs.readFileSync(
  new URL("../../assets/js/data/api-client.js", import.meta.url),
  "utf8"
);

const NOW = new Date(2026, 10, 28, 18, 0, 0);

const clone = value =>
  JSON.parse(JSON.stringify(value));

function dateAt(offset) {
  const date = new Date(NOW);

  date.setDate(date.getDate() + offset);
  date.setHours(12, 0, 0, 0);

  return date.toISOString();
}

function activity(offset) {
  return {
    id: `a-${offset}`,
    targetId: "qa-book",
    type: "progress",
    createdAt: dateAt(offset)
  };
}

function reading(offset) {
  return {
    id: `c-${offset}`,
    itemId: "qa-book",
    contentType: "book",
    eventType: "pages_read",
    occurredAt: dateAt(offset),
    meta: { pages: 25 }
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
  activities = [],
  history = [],
  lastNotified = 0,
  malformedHistory = false,
  http = true
} = {}) {
  const calls = [];

  const original = {
    id: "qa-book",
    title: "QA Book",
    type: "book",
    source: "manual",
    externalId: "qa-book",
    status: "reading",
    progress: 20,
    updatedAt: dateAt(-1),
    meta: { pagesRead: 20 }
  };

  let state = {
    user: {
      id: "qa-user",
      lastStreakNotified: lastNotified
    },
    library: [clone(original)],
    activities: clone(activities),
    consumptionHistory: clone(history),
    notifications: [],
    opinions: []
  };

  class TestDate extends Date {
    static now() {
      return NOW.getTime();
    }
  }

  const context = vm.createContext({
    Date: TestDate,
    crypto: webcrypto,

    _isHttp: () => http,

    _normalizeDataId: value =>
      String(value || "").trim(),

    _safeState: () => clone(state),

    _getCurrentUiLang: () => "es",

    _makeApiError: message =>
      new Error(message),

    _isSameLibraryIdentity: (a, b) =>
      a.type === b.type &&
      a.externalId === b.externalId,

    _emitDataChanged() {},

    async getHomeStats() {
      throw new Error("legacy_stats_must_not_be_used");
    },

    async getUser() {
      return clone(state.user);
    },

    async updateUser(patch) {
      calls.push({ patch: clone(patch) });

      state.user = {
        ...state.user,
        ...clone(patch)
      };
    },

    async addNotification(notification) {
      calls.push({
        notification: clone(notification)
      });
    },

    async _httpJson(method, path) {
      calls.push({ method, path });

      if (path === "/activities") {
        return {
          activities: clone(state.activities)
        };
      }

      if (path === "/consumption-history") {
        return malformedHistory
          ? { unexpected: true }
          : {
              consumptionHistory:
                clone(state.consumptionHistory)
            };
      }

      throw new Error("qa_unexpected_endpoint");
    },

    FakeBackend: {
      saveState(draft) {
        state = clone(draft);
      }
    }
  });

  vm.runInContext(
    extract(
      "  function _buildHomeConsistencyStats(",
      "  // === DASHBOARD HOME: última actividad ==="
    ),
    context
  );

  vm.runInContext(
    extract(
      "  const _localUndoReceipts = new Map();",
      "  async function updateLibraryItem("
    ),
    context
  );

  vm.runInContext(
    extract(
      "  async function maybeNotifyStreak(",
      "  async function undoActivitiesForItemSince("
    ),
    context
  );

  return {
    calls,
    state: () => clone(state),

    change: callback => callback(state),

    calculate: (entries, events) =>
      context._getUndoStreakMilestone(
        entries,
        NOW,
        events
      ),

    notify: () =>
      context.maybeNotifyStreak(),

    reconcile: (activities, consumption) =>
      context._reconcileHttpUndoStreak(
        activities,
        consumption
      ),

    saveSession() {
      const previous = clone(state.library[0]);

      return context._commitLocalUndoableUpdate(
        clone(state),
        0,
        previous,
        clone(previous),
        {
          expectedUpdatedAt: previous.updatedAt,
          consumptionPayload: {
            eventType: "pages_read",
            pages: 25
          }
        }
      );
    },

    undo: token =>
      context._undoLocalLibraryUpdate(
        "qa-book",
        token
      )
  };
}

test(
  "HOME-05B: conserva motor de calendario y contratos de deshacer",
  () => {
    assert.match(source, /function _buildHomeConsistencyStats\(/);
    assert.match(source, /async function getHomeConsistencyStats\(/);
    assert.match(source, /async function undoLibraryUpdate\(/);
    assert.match(source, /async function maybeNotifyStreak\(/);
  }
);

test(
  "HOME-05B: calendario e hitos utilizan las mismas sesiones",
  () => {
    const f = fixture();

    const activities = [
      activity(-2),
      activity(-1)
    ];

    assert.equal(
      f.calculate(activities, []),
      0
    );

    assert.equal(
      f.calculate(activities, [reading(0)]),
      3
    );

    assert.equal(
      f.calculate([
        ...activities,
        activity(0)
      ], [
        reading(0),
        reading(0)
      ]),
      3
    );

    assert.equal(
      f.calculate(activities, null),
      null
    );
  }
);

test(
  "HOME-05B: notificacion desde consumo real y sin repetir hito",
  async () => {
    for (const http of [true, false]) {
      const f = fixture({
        http,
        activities: [
          activity(-2),
          activity(-1)
        ],
        history: [reading(0)]
      });

      const result = await f.notify();

      assert.equal(result.notified, true);
      assert.equal(result.streak, 3);

      assert.equal(
        f.state().user.lastStreakNotified,
        3
      );

      const repeated = await f.notify();

      assert.equal(repeated.notified, false);

      assert.equal(
        f.calls.filter(call => call.notification).length,
        1
      );
    }

    const unavailable = fixture({
      malformedHistory: true
    });

    await assert.rejects(
      () => unavailable.notify(),
      /invalid_consistency_response/
    );

    assert.equal(
      unavailable.calls.some(call => call.patch),
      false
    );
  }
);

test(
  "HOME-05B: deshacer consumo HTTP reconcilia y conserva sesiones independientes",
  async () => {
    const f = fixture({
      lastNotified: 3,
      activities: [
        activity(-2),
        activity(-1)
      ]
    });

    assert.equal(
      await f.reconcile(0, 0),
      false
    );

    assert.equal(f.calls.length, 0);

    assert.equal(
      await f.reconcile(0, 1),
      true
    );

    assert.equal(
      f.state().user.lastStreakNotified,
      0
    );

    const retained = fixture({
      lastNotified: 3,
      activities: [
        activity(-2),
        activity(-1)
      ],
      history: [reading(0)]
    });

    assert.equal(
      await retained.reconcile(1, 1),
      false
    );

    assert.equal(
      retained.state().user.lastStreakNotified,
      3
    );

    const malformed = fixture({
      lastNotified: 3,
      malformedHistory: true
    });

    assert.equal(
      await malformed.reconcile(1, 1),
      false
    );

    assert.equal(
      malformed.state().user.lastStreakNotified,
      3
    );
  }
);

test(
  "HOME-05B: deshacer local sin avance reconcilia y guardados conectados",
  () => {
    for (const independent of [false, true]) {
      const f = fixture({
        http: false,
        activities: [
          activity(-2),
          activity(-1)
        ]
      });

      const saved = f.saveSession();

      assert.ok(saved.undoToken);

      assert.equal(
        f.state().activities.length,
        2
      );

      f.change(state => {
        state.user.lastStreakNotified = 3;

        if (independent) {
          state.consumptionHistory.push({
            ...reading(0),
            id: "independent"
          });
        }
      });

      assert.equal(
        f.undo(saved.undoToken).ok,
        true
      );

      assert.equal(
        f.state().user.lastStreakNotified,
        independent ? 3 : 0
      );

      assert.equal(
        f.state().consumptionHistory.length,
        independent ? 1 : 0
      );
    }

    const update = extract(
      "  async function updateLibraryItem(",
      "  async function undoLibraryUpdate("
    );

    assert.match(
      update,
      /updatedItem\.includeUndoReceipt === true[\s\S]*?await maybeNotifyStreak\(\)/
    );

    const independent = extract(
      "  async function addConsumptionHistoryEvent(",
      "  async function undoConsumptionHistoryForItemSince("
    );

    assert.equal(
      (independent.match(/await maybeNotifyStreak\(\)/g) || []).length,
      2
    );

    const undo = extract(
      "  async function undoLibraryUpdate(",
      "  async function deleteLibraryItem("
    );

    assert.match(
      undo,
      /await _reconcileHttpUndoStreak\(\s*res\.removed\.activities,\s*res\.removed\.consumption/
    );
  }
);
