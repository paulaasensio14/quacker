import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { webcrypto } from "node:crypto";

const source = fs.readFileSync(
  new URL("../../assets/js/data/api-client.js", import.meta.url),
  "utf8"
);

const clone = value =>
  JSON.parse(JSON.stringify(value));

function fixture(type = "book") {
  const start = source.indexOf(
    "  const _localUndoReceipts = new Map();"
  );

  const end = source.indexOf(
    "  async function updateLibraryItem(",
    start
  );

  assert.ok(start >= 0 && end > start);

  const original = {
    id: "qa",
    title: "QA Content",
    type,
    source: "manual",
    externalId: "qa-identity",
    progress: 20,
    status: type === "book" ? "reading" : "playing",
    updatedAt: "2026-11-28T12:00:00.000Z",
    meta: {
      pagesRead: 20,
      totalPages: 100,
      hoursPlayed: 2
    }
  };

  let state = {
    user: { id: "qa-user" },
    library: [clone(original)],
    activities: [
      { id: "old-a", targetId: "qa" }
    ],
    consumptionHistory: [
      { id: "old-c", itemId: "qa" }
    ],
    notifications: [],
    opinions: []
  };

  let writes = 0;
  let fail = false;
  let clock = Date.now();

  class TestDate extends Date {
    static now() {
      return clock;
    }
  }

  const events = [];

  const context = vm.createContext({
    Date: TestDate,
    crypto: webcrypto,
    _normalizeDataId: value => String(value || "").trim(),
    _getCurrentUiLang: () => "es",

    _makeApiError: message => new Error(message),

    _safeState: () => clone(state),

    _isSameLibraryIdentity: (a, b) =>
      a.type === b.type &&
      a.source === b.source &&
      a.externalId === b.externalId,

    _emitDataChanged: event =>
      events.push(clone(event)),

    FakeBackend: {
      saveState(draft) {
        if (fail) throw new Error("qa_storage_failed");
        state = clone(draft);
        writes++;
      }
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

  function save(payload, progress = 45) {
    const current = clone(state.library[0]);

    return context._commitLocalUndoableUpdate(
      clone(state),
      0,
      current,
      {
        ...clone(current),
        progress,
        status: progress >= 100
          ? "completed"
          : current.status
      },
      {
        expectedUpdatedAt: current.updatedAt,
        consumptionPayload: payload
      }
    );
  }

  return {
    original,
    save,
    events,
    state: () => clone(state),
    writes: () => writes,
    change: callback => callback(state),
    fail: value => { fail = value; },
    advance: ms => { clock += ms; },
    undo: token =>
      context._undoLocalLibraryUpdate("qa", token)
  };
}

test(
  "HOME-04B3B.8: conserva transporte HTTP y funciones anteriores",
  () => {
    assert.match(source, /async function updateLibraryItem\(/);
    assert.match(source, /async function completeLibraryItem\(/);
    assert.match(source, /async function undoLibraryUpdate\(/);
    assert.match(source, /async function undoActivitiesForItemSince\(/);
    assert.match(source, /async function undoConsumptionHistoryForItemSince\(/);

    assert.match(
      source,
      /"POST",\s*`\/library\/\$\{encodeURIComponent\(normalizedItemId\)\}\/undo`/
    );
  }
);

test(
  "HOME-04B3B.8: lectura guarda una vez y deshace solo sus registros",
  () => {
    const f = fixture();

    const saved = f.save({
      eventType: "pages_read",
      pages: 25
    });

    assert.equal(saved.ok, true);
    assert.match(saved.undoToken, /^[a-f0-9]{64}$/);
    assert.equal(f.writes(), 1);

    assert.equal(
      f.state().consumptionHistory[0].meta.pages,
      25
    );

    f.change(state => {
      state.consumptionHistory.unshift({
        id: "independent",
        itemId: "qa",
        eventType: "pages_read",
        meta: { pages: 7 }
      });
    });

    const result = f.undo(saved.undoToken);

    assert.equal(result.ok, true);
    assert.equal(f.writes(), 2);
    assert.equal(result.item.progress, 20);

    assert.deepEqual(
      f.state().consumptionHistory.map(x => x.id),
      ["independent", "old-c"]
    );

    assert.deepEqual(
      f.state().activities.map(x => x.id),
      ["old-a"]
    );

    assert.equal(
      f.undo(saved.undoToken).ok,
      false
    );

    assert.equal(f.writes(), 2);
  }
);

test(
  "HOME-04B3B.8: sesiones sin avance y finalizaciones mantienen consumo exacto",
  () => {
    const game = fixture("game");

    const session = game.save({
      eventType: "played",
      durationHours: 1.5
    }, 20);

    assert.equal(game.writes(), 1);

    assert.equal(
      game.state().consumptionHistory[0].meta.durationHours,
      1.5
    );

    assert.equal(game.state().activities.length, 1);

    assert.equal(
      game.undo(session.undoToken).ok,
      true
    );

    const book = fixture();

    const finished = book.save({
      eventType: "pages_read",
      pages: 80
    }, 100);

    assert.equal(
      book.state().notifications[0].action,
      "rate_content"
    );

    assert.deepEqual(
      book.state().consumptionHistory
        .filter(x => x.id !== "old-c")
        .map(x => x.eventType)
        .sort(),
      ["pages_read", "read_completed"]
    );

    assert.equal(
      book.undo(finished.undoToken).ok,
      true
    );

    assert.equal(
      book.state().notifications.length,
      0
    );

    assert.equal(
      book.state().consumptionHistory.length,
      1
    );
  }
);

test(
  "HOME-04B3B.8: caducidad, propietario, cambios posteriores y duplicados",
  () => {
    const expired = fixture();

    const first = expired.save();

    expired.advance(120001);

    assert.equal(
      expired.undo(first.undoToken).ok,
      false
    );

    assert.equal(expired.writes(), 1);

    const other = fixture();

    const second = other.save();

    other.change(state => {
      state.user.id = "other-user";
    });

    assert.equal(
      other.undo(second.undoToken).ok,
      false
    );

    const changed = fixture();

    const third = changed.save();

    changed.change(state => {
      state.library[0].meta.pagesRead = 99;
    });

    assert.equal(
      changed.undo(third.undoToken).ok,
      false
    );

    assert.equal(changed.writes(), 1);

    const duplicate = fixture();

    const fourth = duplicate.save();

    duplicate.change(state => {
      state.library.push({
        ...duplicate.original,
        id: "duplicate"
      });
    });

    assert.equal(
      duplicate.undo(fourth.undoToken).ok,
      false
    );
  }
);

test(
  "HOME-04B3B.8: fallo de escritura y conexiones locales protegidas",
  () => {
    const f = fixture();

    const before = f.state();

    f.fail(true);

    assert.throws(
      () => f.save({
        eventType: "pages_read",
        pages: 25
      }),
      /qa_storage_failed/
    );

    assert.deepEqual(f.state(), before);
    assert.equal(f.writes(), 0);

    f.fail(false);

    const saved = f.save();

    f.fail(true);

    assert.throws(
      () => f.undo(saved.undoToken),
      /qa_storage_failed/
    );

    assert.equal(f.writes(), 1);

    f.fail(false);

    assert.equal(
      f.undo(saved.undoToken).ok,
      true
    );

    assert.match(
      source,
      /const committed = _commitLocalUndoableUpdate\(/
    );

    assert.match(
      source,
      /return _undoLocalLibraryUpdate\(\s*normalizedItemId,\s*token/
    );

    const start = source.indexOf(
      "  async function completeLibraryItem("
    );

    const end = source.indexOf(
      "  function _normalizeSeriesSeasonBreakdown(",
      start
    );

    const complete = source.slice(start, end);

    assert.match(
      complete,
      /if \(options\.includeUndoReceipt === true\) \{\s*const result = await updateLibraryItem\(/
    );
  }
);
