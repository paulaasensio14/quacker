import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const root = new URL("../../", import.meta.url);

const read = path =>
  fs.readFileSync(new URL(path, root), "utf8");

const api = read("assets/js/data/api-client.js");
const home = read("assets/js/app/home-lists-ui.js");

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

const quick = extract(
  api,
  "  async function applyQuickProgress(",
  "\n  return {\n    login,"
);

const tick = extract(
  home,
  "  async function applyProgressTick(",
  "  function playCompleteFx("
);

const resume = extract(
  home,
  "  async function retomarItem(",
  "  function renderContinueWatching("
);

function apiFixture() {
  const calls = [];

  const item = {
    id: "qa-book",
    type: "book",
    title: "QA Book",
    status: "reading",
    progress: 20,
    updatedAt: "2026-01-02T12:00:00.000Z",
    lastActivityAt: "2026-01-01T12:00:00.000Z",
    meta: {
      pagesRead: 20,
      totalPages: 100
    }
  };

  const context = vm.createContext({
    _normalizeDataId: value => String(value || ""),

    getLibraryItemById: async () => plain(item),

    _t: (key, params, fallback) =>
      fallback || key,

    _buildSeriesQuickProgressPatch:
      () => null,

    updateLibraryItem: async (value, options) => {
      calls.push({
        value: plain(value),
        options: plain(options)
      });

      return {
        ok: true,
        item: value,
        undoToken: token
      };
    }
  });

  vm.runInContext(quick, context);

  return {
    calls,
    item,

    run: options =>
      context.applyQuickProgress(item.id, options)
  };
}

function homeFixture({
  resultToken = token,
  conflict = false
} = {}) {
  const requests = [];
  const toasts = [];

  const helper = extract(
    home,
    "  function createHomeQuickUndo(",
    "  async function applyProgressTick("
  );

  const context = vm.createContext({
    console: { error() {} },

    document: {
      querySelector: () => null
    },

    setTimeout: callback => callback(),

    lastResumedItemId: null,

    _getHomeSafeItemId: value => value,

    _normalizeHomeItemId:
      value => String(value || ""),

    playCompleteFx() {},

    assertHomeMutationOk(result) {
      if (!result || result.ok === false) {
        throw new Error("mutation_failed");
      }

      return result;
    },

    ApiClient: {
      async applyQuickProgress(id, options) {
        requests.push({
          kind: "quick",
          id,
          options: plain(options)
        });

        return {
          ok: true,
          undoToken: resultToken,
          daysSinceLast: 10,
          deltaLabel: "40%"
        };
      },

      async undoLibraryUpdate(id, value) {
        requests.push({
          kind: "undo",
          id,
          token: value
        });

        if (conflict) {
          throw {
            body: {
              error: "undo_unavailable"
            }
          };
        }

        return { ok: true };
      }
    },

    window: {
      I18n: {
        t: key => key
      },

      toast: value => toasts.push(value)
    }
  });

  vm.runInContext(
    helper + "\n" + tick + "\n" + resume,
    context
  );

  const button = {
    dataset: {},
    disabled: false,
    innerHTML: "QA"
  };

  const card = {
    dataset: {},
    querySelector: () => button,

    classList: {
      add() {},
      remove() {}
    }
  };

  return {
    requests,
    toasts,
    button,

    tick: () =>
      context.applyProgressTick("qa-book", button),

    resume: () =>
      context.retomarItem("qa-book", card)
  };
}

test(
  "HOME-04B3B.6: conserva accesos de Inicio y funciones anteriores de API",
  () => {
    assert.match(home, /applyProgressTick\(id, btn\)/);
    assert.match(home, /applyProgressTick\(itemId, markLastActivityBtn\)/);
    assert.match(home, /retomarItem\(id, card\)/);

    assert.match(api, /async function resumeLibraryItem\(/);
    assert.match(api, /async function undoLibraryUpdate\(/);

    assert.match(quick, /case "book":/);
    assert.match(quick, /case "game":/);
    assert.match(quick, /case "serie":/);
  }
);

test(
  "HOME-04B3B.6: recibo opcional, fecha actual y version esperada",
  async () => {
    const f = apiFixture();

    const legacy = await f.run();

    assert.equal(legacy.undoToken, undefined);

    assert.equal(
      f.calls[0].value.includeUndoReceipt,
      undefined
    );

    const result = await f.run({
      includeUndoReceipt: true
    });

    assert.equal(result.undoToken, token);
    assert.ok(result.daysSinceLast >= 0);

    const request = f.calls[1].value;

    assert.equal(request.includeUndoReceipt, true);

    assert.equal(
      request.expectedUpdatedAt,
      f.item.updatedAt
    );

    assert.ok(
      Date.parse(request.lastActivityAt) >
      Date.parse(f.item.lastActivityAt)
    );

    assert.equal(request.meta.pagesRead, 40);

    assert.equal(
      request.consumptionPayload,
      undefined
    );
  }
);

test(
  "HOME-04B3B.6: progreso rapido guarda una vez y deshace por token",
  async () => {
    const f = homeFixture();

    await f.tick();

    assert.deepEqual(
      f.requests,
      [{
        kind: "quick",
        id: "qa-book",
        options: { includeUndoReceipt: true }
      }]
    );

    const undo = f.toasts[0].onAction;

    assert.equal(typeof undo, "function");

    await Promise.all([undo(), undo()]);
    await undo();

    assert.deepEqual(
      f.requests[1],
      {
        kind: "undo",
        id: "qa-book",
        token
      }
    );

    assert.equal(f.requests.length, 2);
    assert.equal(f.button.disabled, false);
  }
);

test(
  "HOME-04B3B.6: retomar realiza una sola mutacion y reutiliza deshacer",
  async () => {
    const f = homeFixture();

    await f.resume();

    assert.equal(f.requests.length, 1);

    assert.deepEqual(
      f.requests[0],
      {
        kind: "quick",
        id: "qa-book",
        options: { includeUndoReceipt: true }
      }
    );

    assert.equal(
      f.toasts[0].actionLabel,
      "common_undo"
    );

    await f.toasts[0].onAction();

    assert.equal(f.requests.length, 2);
    assert.equal(f.requests[1].kind, "undo");

    assert.doesNotMatch(
      resume,
      /ApiClient\.resumeLibraryItem\(|undoActivitiesForItemSince|undoConsumptionHistoryForItemSince/
    );
  }
);

test(
  "HOME-04B3B.6: token ausente y conflicto no activan borrados antiguos",
  async () => {
    for (const value of [null, "invalid"]) {
      const f = homeFixture({
        resultToken: value
      });

      await f.tick();

      assert.equal(f.toasts[0].actionLabel, null);
      assert.equal(f.toasts[0].onAction, null);
      assert.equal(f.requests.length, 1);
    }

    const f = homeFixture({
      conflict: true
    });

    await f.tick();
    await f.toasts[0].onAction();

    assert.equal(f.requests.length, 2);

    assert.equal(
      f.toasts.at(-1).type,
      "error"
    );

    assert.equal(
      f.toasts.at(-1).message,
      "library_undo_error_unavailable"
    );

    assert.doesNotMatch(
      tick,
      /undoActivitiesForItemSince|undoConsumptionHistoryForItemSince|snapshotBefore|sinceIso/
    );
  }
);
