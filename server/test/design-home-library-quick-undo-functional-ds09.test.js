import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const root = new URL("../../", import.meta.url);

const read = path =>
  fs.readFileSync(new URL(path, root), "utf8");

const api = read("assets/js/data/api-client.js");
const library = read("assets/js/app/library.js");

const token = "a".repeat(64);

const plain = value =>
  JSON.parse(JSON.stringify(value));

function extract(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(
    endMarker,
    start + startMarker.length
  );

  assert.ok(start >= 0 && end > start);

  return source.slice(start, end);
}

const completeApi = extract(
  api,
  "  async function completeLibraryItem(",
  "  function _normalizeSeriesSeasonBreakdown("
);

const quick = extract(
  library,
  "  async function applyQuickProgressWithUndo(",
  "  async function markAsCompletedWithUndo("
);

const complete = extract(
  library,
  "  async function markAsCompletedWithUndo(",
  "\n  function bind()"
);

const item = {
  id: "qa-game",
  title: "QA Game",
  type: "game",
  progress: 20,
  status: "playing",
  updatedAt: "2026-11-28T12:00:00.000Z",
  meta: {
    hoursPlayed: 4
  }
};

function apiFixture({
  receiptToken = token,
  receiptId = item.id,
  receiptVersion = "2026-11-28T12:01:00.000Z",
  alreadyCompleted = false
} = {}) {
  const calls = [];

  const current = {
    ...plain(item),
    progress: alreadyCompleted ? 100 : 20,
    status: alreadyCompleted
      ? "completed"
      : "playing"
  };

  const saved = {
    ...plain(current),
    progress: 100,
    status: "completed",
    updatedAt: "2026-11-28T12:01:00.000Z"
  };

  const context = vm.createContext({
    _normalizeDataId: value => String(value || ""),
    _isHttp: () => true,

    async _httpJson(method, path, body) {
      calls.push({
        method,
        path,
        ...(body ? { body: plain(body) } : {})
      });

      if (method === "GET") {
        return plain(current);
      }

      if (!body.includeUndoReceipt) {
        return plain(saved);
      }

      return {
        item: plain(saved),
        undoReceipt: {
          token: receiptToken,
          itemId: receiptId,
          updatedAt: receiptVersion
        }
      };
    },

    _extractLibraryMutationItem:
      response => response.item || response,

    _emitDataChanged() {},

    async maybeNotifyStreak() {},

    console: {
      warn() {}
    }
  });

  vm.runInContext(completeApi, context);

  return {
    calls,

    run: options =>
      context.completeLibraryItem(item.id, options)
  };
}

function libraryFixture({
  undoToken = token,
  conflict = false
} = {}) {
  const calls = [];
  const toasts = [];

  const helper = extract(
    library,
    "  function createLibraryQuickUndo(",
    "  async function applyQuickProgressWithUndo("
  );

  const card = { dataset: {} };

  const context = vm.createContext({
    console: { error() {} },

    t: key => key,

    _normalizeLibraryItemId:
      value => String(value || ""),

    _getLibrarySafeItemId:
      value => value,

    document: {
      querySelector: () => card
    },

    allItems: [plain(item)],

    playLibraryQuickFx() {},
    flashLibraryCard() {},

    getLibraryUndoErrorMessage:
      () => "undo_error",

    getLibraryActionErrorMessage:
      () => "save_error",

    assertLibraryMutationOk(result) {
      if (!result || result.ok === false) {
        throw new Error("mutation_failed");
      }

      return result;
    },

    assertLibraryItemWithId(result) {
      assert.ok(result.item?.id);

      return result.item;
    },

    ApiClient: {
      async getLibraryItemById() {
        return plain(item);
      },

      async updateLibraryItem(value, options) {
        calls.push({
          kind: "update",
          value: plain(value),
          options: plain(options)
        });

        return {
          ok: true,
          item: plain(value),
          undoToken
        };
      },

      async completeLibraryItem(id, options) {
        calls.push({
          kind: "complete",
          id,
          options: plain(options)
        });

        return {
          ok: true,
          itemId: id,
          undoToken
        };
      },

      async undoLibraryUpdate(id, value) {
        calls.push({
          kind: "undo",
          id,
          token: value
        });

        if (conflict) {
          throw new Error("undo_unavailable");
        }

        return { ok: true };
      }
    },

    window: {
      toast: value => toasts.push(value)
    }
  });

  vm.runInContext(
    helper + "\n" + quick + "\n" + complete,
    context
  );

  return {
    calls,
    toasts,
    card,

    quick: () =>
      context.applyQuickProgressWithUndo(item.id),

    complete: () =>
      context.markAsCompletedWithUndo(item.id)
  };
}

test(
  "HOME-04B3B.7: conserva el registro de juego y contratos de finalizacion",
  () => {
    assert.match(quick, /eventType:\s*"played"/);
    assert.match(quick, /durationHours:\s*1/);

    assert.match(
      quick,
      /nextItem\.meta\.hoursPlayed = currentHours \+ 1/
    );

    assert.match(
      completeApi,
      /alreadyCompleted:\s*true/
    );

    assert.match(
      completeApi,
      /eventType:\s*"read_completed"/
    );

    assert.match(
      completeApi,
      /eventType:\s*"completed"/
    );
  }
);

test(
  "HOME-04B3B.7: completar solicita recibo opcional y valida su identidad",
  async () => {
    const f = apiFixture();

    const old = await f.run();

    assert.equal(old.ok, true);
    assert.equal(old.undoToken, undefined);

    assert.equal(
      f.calls[1].body.includeUndoReceipt,
      undefined
    );

    const saved = await f.run({
      includeUndoReceipt: true
    });

    assert.equal(saved.undoToken, token);

    assert.equal(
      f.calls[3].body.includeUndoReceipt,
      true
    );

    assert.equal(
      f.calls[3].body.expectedUpdatedAt,
      item.updatedAt
    );

    for (const options of [
      { receiptToken: "invalid" },
      { receiptId: "other-item" },
      { receiptVersion: "old-version" }
    ]) {
      const invalid = apiFixture(options);

      const result = await invalid.run({
        includeUndoReceipt: true
      });

      assert.equal(result.ok, true);
      assert.equal(result.undoToken, undefined);
    }

    const finished = apiFixture({
      alreadyCompleted: true
    });

    const result = await finished.run({
      includeUndoReceipt: true
    });

    assert.equal(result.alreadyCompleted, true);
    assert.equal(result.undoToken, undefined);
    assert.equal(finished.calls.length, 1);
  }
);

test(
  "HOME-04B3B.7: avance rapido conserva sesion y usa deshacer exacto",
  async () => {
    const f = libraryFixture();

    await f.quick();

    assert.equal(f.calls.length, 1);

    const mutation = f.calls[0];

    assert.equal(mutation.kind, "update");

    assert.equal(
      mutation.value.includeUndoReceipt,
      true
    );

    assert.equal(
      mutation.value.expectedUpdatedAt,
      item.updatedAt
    );

    assert.equal(
      mutation.value.meta.hoursPlayed,
      5
    );

    assert.deepEqual(
      mutation.value.consumptionPayload,
      {
        eventType: "played",
        durationHours: 1
      }
    );

    assert.equal(
      f.toasts[0].actionLabel,
      "common_undo"
    );

    const undo = f.toasts[0].onAction;

    await Promise.all([undo(), undo()]);
    await undo();

    assert.deepEqual(
      f.calls[1],
      {
        kind: "undo",
        id: item.id,
        token
      }
    );

    assert.equal(f.calls.length, 2);

    assert.equal(f.card.dataset.busy, "0");
  }
);

test(
  "HOME-04B3B.7: completar reutiliza el mismo controlador de deshacer",
  async () => {
    const f = libraryFixture();

    await f.complete();

    assert.deepEqual(
      f.calls,
      [{
        kind: "complete",
        id: item.id,
        options: {
          includeUndoReceipt: true
        }
      }]
    );

    await f.toasts[0].onAction();

    assert.deepEqual(
      f.calls[1],
      {
        kind: "undo",
        id: item.id,
        token
      }
    );

    assert.equal(f.calls.length, 2);

    assert.equal(
      f.toasts.at(-1).type,
      "success"
    );
  }
);

test(
  "HOME-04B3B.7: sin token o ante conflicto no elimina registros por fecha",
  async () => {
    for (const value of [null, "invalid"]) {
      const f = libraryFixture({
        undoToken: value
      });

      await f.quick();
      await f.complete();

      for (const toast of f.toasts) {
        assert.equal(toast.actionLabel, null);
        assert.equal(toast.onAction, null);
      }

      assert.equal(f.calls.length, 2);
    }

    const f = libraryFixture({
      conflict: true
    });

    await f.complete();
    await f.toasts[0].onAction();

    assert.equal(f.calls.length, 2);

    assert.equal(
      f.toasts.at(-1).type,
      "error"
    );

    assert.doesNotMatch(
      quick + complete,
      /undoActivitiesForItemSince|undoConsumptionHistoryForItemSince|sinceIso/
    );
  }
);
