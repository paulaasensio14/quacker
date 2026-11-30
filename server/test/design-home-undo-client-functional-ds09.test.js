import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const root = new URL("../../", import.meta.url);

const read = path =>
  fs.readFileSync(new URL(path, root), "utf8");

const api = read("assets/js/data/api-client.js");
const library = read("assets/js/app/library.js");
const i18n = read("assets/js/app/i18n.js");

const plain = value =>
  JSON.parse(JSON.stringify(value));

const token = "a".repeat(64);

const item = {
  id: "qa-book",
  type: "book",
  progress: 45,
  updatedAt: "2026-11-28T12:00:00.000Z"
};

function extract(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start + startMarker.length);

  assert.ok(start >= 0 && end > start);

  return source.slice(start, end);
}

const update = extract(
  api,
  "  async function updateLibraryItem(",
  "  async function deleteLibraryItem("
);

const save = extract(
  library,
  "async function saveLibraryItem(updatedItem)",
  "function deleteLibraryItemAnimated("
);

function apiFixture(response, http = true) {
  const requests = [];
  const events = [];

  const context = vm.createContext({
    _isHttp: () => http,

    _normalizeDataId: value =>
      String(value || "").trim(),

    _httpJson: async (method, path, body) => {
      requests.push(plain({ method, path, body }));

      if (response instanceof Error) {
        throw response;
      }

      return response;
    },

    _extractLibraryMutationItem(res, reason, id) {
      const value = res?.item || res;

      if (!value || value.id !== id) {
        throw new Error(reason);
      }

      return plain(value);
    },

    _makeApiError: reason => new Error(reason),

    _emitDataChanged: event =>
      events.push(plain(event))
  });

  vm.runInContext(update, context);

  return {
    requests,
    events,

    save(input) {
      return context.updateLibraryItem(input);
    },

    undo(id, value) {
      return context.undoLibraryUpdate(id, value);
    }
  };
}

function editorFixture({
  undoToken = token,
  undoResult = { ok: true }
} = {}) {
  const toasts = [];
  const calls = [];

  const context = vm.createContext({
    console: { error() {} },

    t: key => key,

    window: {
      LibraryUI: {
        _captureAnchor() {},
        _playQuickFx() {}
      },

      toast: options => toasts.push(options)
    },

    ApiClient: {
      async updateLibraryItem(value, options) {
        calls.push({
          kind: "update",
          value: plain(value),
          options: plain(options)
        });

        return {
          ok: true,
          item,
          undoToken
        };
      },

      async getLibraryItemById() {
        calls.push({ kind: "snapshot" });

        return {
          ...item,
          progress: 20
        };
      },

      async undoActivitiesForItemSince() {
        calls.push({ kind: "legacy_delete" });
        return { ok: true };
      },

      async undoConsumptionHistoryForItemSince() {
        calls.push({ kind: "legacy_consumption" });
        return { ok: true };
      },

      async undoLibraryUpdate(id, value) {
        calls.push({
          kind: "undo",
          id,
          token: value
        });

        if (undoResult instanceof Error) {
          throw undoResult;
        }

        return undoResult;
      }
    },

    closeProgressModal() {},
    flashLibraryCard() {},

    assertLibraryMutationOk(result, reason) {
      if (!result || result.ok === false) {
        throw new Error(reason);
      }

      return result;
    },

    getLibraryUndoErrorMessage:
      () => "undo_error",

    getLibraryActionErrorMessage:
      () => "save_error"
  });

  vm.runInContext(save, context);

  return {
    calls,
    toasts,

    run: () => context.saveLibraryItem({
      ...item,
      consumptionPayload: {
        eventType: "pages_read",
        pages: 25
      }
    })
  };
}

test(
  "HOME-04B3B.4: conserva guardado, editor y contratos anteriores",
  () => {
    assert.match(
      save,
      /ApiClient\.updateLibraryItem\(updatedItem, \{ logActivity: true \}\)/
    );

    assert.match(save, /closeProgressModal\(\)/);
    assert.match(update, /return \{ ok: true, item \};/);

    assert.match(
      api,
      /async function undoActivitiesForItemSince\(/
    );
  }
);

test(
  "HOME-04B3B.4: recibe solo tokens validos asociados al contenido guardado",
  async () => {
    const receipt = {
      itemId: item.id,
      updatedAt: item.updatedAt,
      token
    };

    const f = apiFixture({
      item,
      undoReceipt: receipt
    });

    const result = await f.save({
      ...item,
      includeUndoReceipt: true
    });

    assert.equal(result.undoToken, token);

    assert.equal(
      f.requests[0].body.includeUndoReceipt,
      true
    );

    assert.deepEqual(plain(result.item), item);

    assert.equal(
      Object.hasOwn(result.item, "undoToken"),
      false
    );

    const legacy = await f.save(item);

    assert.equal(
      Object.hasOwn(legacy, "undoToken"),
      false
    );

    for (const wrong of [
      { ...receipt, token: "invalid" },
      { ...receipt, itemId: "other" },
      { ...receipt, updatedAt: "old-version" }
    ]) {
      const invalid = apiFixture({
        item,
        undoReceipt: wrong
      });

      const saved = await invalid.save({
        ...item,
        includeUndoReceipt: true
      });

      assert.equal(saved.ok, true);
      assert.equal(saved.undoToken, undefined);
    }
  }
);

test(
  "HOME-04B3B.4: endpoint exacto sin fallback y respuesta estricta",
  async () => {
    const f = apiFixture({
      ok: true,
      item
    });

    const result = await f.undo(item.id, token);

    assert.equal(result.ok, true);

    assert.deepEqual(
      f.requests,
      [{
        method: "POST",
        path: "/library/qa-book/undo",
        body: { token }
      }]
    );

    assert.deepEqual(
      f.events,
      [{
        kind: "library",
        action: "undo",
        itemId: "qa-book"
      }]
    );

    assert.equal(
      (await f.undo(item.id, "invalid")).ok,
      false
    );

    assert.equal(f.requests.length, 1);

    const local = apiFixture({}, false);

    assert.equal(
      (await local.undo(item.id, token)).ok,
      false
    );

    assert.equal(local.requests.length, 0);

    const failed = apiFixture({
      ok: false,
      item
    });

    await assert.rejects(
      () => failed.undo(item.id, token),
      /invalid_undo_response/
    );

    assert.equal(failed.events.length, 0);

    const wrongId = apiFixture({
      ok: true,
      item: { ...item, id: "other" }
    });

    await assert.rejects(
      () => wrongId.undo(item.id, token),
      /invalid_undo_response/
    );

    assert.equal(wrongId.events.length, 0);

    assert.match(api, /\n\s+undoLibraryUpdate,\n/);
  }
);

test(
  "HOME-04B3B.4: editor guarda una vez y protege doble deshacer",
  async () => {
    const f = editorFixture();

    const result = await f.run();

    assert.equal(result.ok, true);
    assert.equal(f.calls.length, 1);

    assert.equal(
      f.calls[0].value.includeUndoReceipt,
      true
    );

    assert.equal(
      f.calls[0].value.consumptionPayload.pages,
      25
    );

    assert.equal(
      f.toasts[0].actionLabel,
      "common_undo"
    );

    const undo = f.toasts[0].onAction;

    await Promise.all([undo(), undo()]);

    await undo();

    assert.equal(
      f.calls.filter(x => x.kind === "undo").length,
      1
    );

    assert.deepEqual(
      f.calls[1],
      {
        kind: "undo",
        id: item.id,
        token
      }
    );

    assert.equal(f.calls.length, 2);
  }
);

test(
  "HOME-04B3B.4: sin token no ofrece deshacer y ante conflicto no borra por fechas",
  async () => {
    for (const missing of [null, "invalid"]) {
      const f = editorFixture({
        undoToken: missing
      });

      await f.run();

      assert.equal(f.toasts[0].actionLabel, null);
      assert.equal(f.toasts[0].onAction, null);
      assert.equal(f.calls.length, 1);
    }

    const f = editorFixture({
      undoResult: new Error("undo_unavailable")
    });

    await f.run();

    await f.toasts[0].onAction();

    assert.equal(f.calls.length, 2);
    assert.equal(f.calls[1].kind, "undo");

    assert.equal(
      f.toasts.at(-1).type,
      "error"
    );

    assert.doesNotMatch(
      save,
      /undoActivitiesForItemSince|undoConsumptionHistoryForItemSince|sinceIso/
    );

    assert.equal(
      (i18n.match(/library_undo_error_unavailable:/g) || []).length,
      2
    );

    assert.match(
      library,
      /errorCode === "undo_unavailable"/
    );
  }
);
