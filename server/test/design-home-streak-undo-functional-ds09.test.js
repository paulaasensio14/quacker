import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const source = fs.readFileSync(
  new URL("../../assets/js/data/api-client.js", import.meta.url),
  "utf8"
);

const NOW = new Date(2026, 10, 28, 18, 0, 0);

function activityDays(count) {
  return Array.from({ length: count }, (_, i) => {
    const date = new Date(NOW);

    date.setDate(date.getDate() - i);
    date.setHours(12, 0, 0, 0);

    return {
      id: `qa-${i}`,
      targetId: "qa-book",
      type: "progress",
      createdAt: date.toISOString()
    };
  });
}

function fixture({
  activities = [],
  lastNotified = 7,
  failHistory = false,
  changedOwner = false,
  changedMarker = false,
  responseOverride = undefined,
  failWrite = false
} = {}) {
  const start = source.indexOf(
    "  function _getUndoStreakMilestone("
  );

  const end = source.indexOf(
    "  function _newLocalUndoId(",
    start
  );

  assert.ok(start >= 0 && end > start);

  const calls = [];
  let reads = 0;

  class TestDate extends Date {
    static now() {
      return NOW.getTime();
    }
  }

  const context = vm.createContext({
    Date: TestDate,

    _normalizeDataId: value =>
      String(value || "").trim(),

    async getUser() {
      reads++;

      return {
        id: changedOwner && reads > 1
          ? "other-user"
          : "qa-user",
        lastStreakNotified:
          changedMarker && reads > 1
            ? 14
            : lastNotified
      };
    },

    async _httpJson(method, path) {
      calls.push({ method, path });

      if (failHistory) {
        throw new Error("qa_history_unavailable");
      }

      return responseOverride !== undefined
        ? responseOverride
        : path === "/consumption-history"
          ? { consumptionHistory: [] }
          : { activities };
    },

    async updateUser(patch) {
      if (failWrite) {
        throw new Error("qa_update_failed");
      }

      calls.push({
        patch: JSON.parse(JSON.stringify(patch))
      });
    }
  });

  const consistencyStart = source.indexOf(
    "  function _buildHomeConsistencyStats("
  );

  const consistencyEnd = source.indexOf(
    "  // === DASHBOARD HOME: última actividad ===",
    consistencyStart
  );

  assert.ok(
    consistencyStart >= 0 &&
    consistencyEnd > consistencyStart
  );

  vm.runInContext(
    source.slice(consistencyStart, consistencyEnd),
    context
  );

  vm.runInContext(
    source.slice(start, end),
    context
  );

  return {
    calls,

    milestone: entries =>
      context._getUndoStreakMilestone(
        entries,
        NOW
      ),

    correction: (last, entries) =>
      context._getUndoStreakCorrection(
        last,
        entries,
        NOW
      ),

    reconcile: count =>
      context._reconcileHttpUndoStreak(count)
  };
}

test(
  "HOME-04B3B.9: conserva deshacer exacto y contratos anteriores",
  () => {
    assert.match(
      source,
      /async function undoLibraryUpdate\(/
    );

    assert.match(
      source,
      /function _undoLocalLibraryUpdate\(/
    );

    assert.match(
      source,
      /async function maybeNotifyStreak\(/
    );

    assert.match(
      source,
      /async function undoActivitiesForItemSince\(/
    );
  }
);

test(
  "HOME-04B3B.9: calcula hitos sin duplicar dias ni inventar actividad",
  () => {
    const f = fixture();

    for (const [days, expected] of [
      [0, 0],
      [2, 0],
      [3, 3],
      [6, 3],
      [7, 7],
      [14, 14],
      [30, 30],
      [40, 30]
    ]) {
      assert.equal(
        f.milestone(activityDays(days)),
        expected
      );
    }

    assert.equal(
      f.milestone([
        ...activityDays(7),
        ...activityDays(7)
      ]),
      7
    );

    const entries = activityDays(7);

    const today = entries.shift();

    assert.equal(f.milestone(entries), 0);

    assert.equal(
      f.milestone([
        ...entries,
        { ...today, type: "resume" }
      ]),
      0
    );

    assert.equal(
      f.milestone([
        ...entries,
        {
          ...today,
          createdAt: new Date(
            NOW.getTime() + 3600000
          ).toISOString()
        },
        { type: "progress", createdAt: "invalid" }
      ]),
      0
    );

    assert.equal(
      f.milestone([
        ...entries,
        { ...today, type: "completed" }
      ]),
      7
    );
  }
);

test(
  "HOME-04B3B.9: solo reduce una marca que ya no corresponde",
  () => {
    const f = fixture();

    assert.equal(
      f.correction(7, activityDays(6)),
      3
    );

    assert.equal(
      f.correction(7, activityDays(7)),
      null
    );

    assert.equal(
      f.correction(3, activityDays(14)),
      null
    );

    assert.equal(
      f.correction(7, []),
      0
    );

    assert.equal(
      f.correction(7, null),
      null
    );

    assert.equal(
      f.correction("invalid", []),
      null
    );
  }
);

test(
  "HOME-04B3B.9: HTTP reconcilia sin borrados y solo cuando corresponde",
  async () => {
    const f = fixture({
      activities: activityDays(6)
    });

    assert.equal(await f.reconcile(0), false);
    assert.equal(f.calls.length, 0);

    assert.equal(await f.reconcile(1), true);

    assert.deepEqual(
      f.calls,
      [
        { method: "GET", path: "/activities" },
        { method: "GET", path: "/consumption-history" },
        { patch: { lastStreakNotified: 3 } }
      ]
    );

    const retained = fixture({
      activities: activityDays(7)
    });

    assert.equal(
      await retained.reconcile(1),
      false
    );

    assert.deepEqual(
      retained.calls,
      [
        { method: "GET", path: "/activities" },
        { method: "GET", path: "/consumption-history" }
      ]
    );
  }
);

test(
  "HOME-04B3B.9: fallos de lectura, cambios de usuario y conexiones protegidos",
  async () => {
    for (const options of [
      { failHistory: true },
      { changedOwner: true },
      { changedMarker: true },
      { responseOverride: { unexpected: true } },
      { failWrite: true }
    ]) {
      const f = fixture(options);

      assert.equal(
        await f.reconcile(1),
        false
      );

      assert.equal(
        f.calls.some(call => call.patch),
        false
      );
    }

    const localStart = source.indexOf(
      "  function _undoLocalLibraryUpdate("
    );

    const localEnd = source.indexOf(
      "  async function updateLibraryItem(",
      localStart
    );

    const local = source.slice(localStart, localEnd);

    const correction = local.indexOf(
      "draft.user.lastStreakNotified = correction;"
    );

    const write = local.indexOf(
      "FakeBackend.saveState(draft);"
    );

    assert.ok(correction >= 0 && write > correction);

    assert.match(
      local,
      /\(removedActivities > 0 \|\| removedConsumption > 0\)\s*&&\s*draft.user/
    );

    const httpStart = source.indexOf(
      "  async function undoLibraryUpdate("
    );

    const httpEnd = source.indexOf(
      "  async function deleteLibraryItem(",
      httpStart
    );

    const http = source.slice(httpStart, httpEnd);

    assert.match(
      http,
      /await _reconcileHttpUndoStreak\(\s*res\.removed\.activities/
    );

    assert.doesNotMatch(
      local + http,
      /undoActivitiesForItemSince|undoConsumptionHistoryForItemSince/
    );
  }
);
