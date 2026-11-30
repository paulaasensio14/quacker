import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const root = new URL("../../", import.meta.url);

const read = path =>
  fs.readFileSync(new URL(path, root), "utf8");

const api = read("assets/js/data/api-client.js");
const server = read("server/server.js");

const clone = value =>
  JSON.parse(JSON.stringify(value));

function engine(source) {
  const start = source.indexOf(
    "// QA-1437F: progreso absoluto de lectura."
  );

  const end = source.indexOf(
    "// FIN QA-1437F: progreso absoluto de lectura.",
    start
  );

  assert.ok(start >= 0 && end > start);

  return source.slice(start, end)
    .split("\n")
    .map(line => line.trim())
    .join("\n");
}

function extract(name, async = false) {
  const marker = "  " +
    (async ? "async " : "") +
    "function " + name + "(";

  const start = api.indexOf(marker);

  assert.ok(start >= 0, name);

  const end = api.indexOf("\n  }", start);

  assert.ok(end > start, name);

  return api.slice(start, end + 4);
}

function fixture(
  initialPages = 0,
  history = [],
  initialCompleted = false
) {
  let counter = 0;
  let writes = 0;
  let fail = false;

  let state = {
    user: { id: "qa-local", lastStreakNotified: 0 },
    library: [{
      id: "book-a",
      title: "QA Book",
      type: "book",
      source: "manual",
      externalId: "12345678-1234-4234-8234-123456789abc",
      status: initialCompleted
        ? "completed"
        : initialPages > 0 ? "reading" : "not_started",
      progress: initialCompleted ? 100 : initialPages / 260 * 100,
      meta: { pagesRead: initialPages, totalPages: 260 },
      createdAt: "2026-11-29T09:00:00.000Z",
      updatedAt: "2026-11-29T09:00:00.000Z"
    }],
    activities: [],
    notifications: [],
    opinions: [],
    consumptionHistory: clone(history)
  };

  const receipts = new Map();

  const context = vm.createContext({
    _isHttp: () => false,
    _safeState: () => clone(state),

    getLibraryItemById: async id =>
      clone(state.library.find(item => item.id === id) || null),

    _t: (_key, _values, fallback) => fallback || "",
    _normalizeDataId: value => String(value ?? "").trim(),
    _normalizeLibraryStatus: status => status,
    _sanitizeLibraryMeta: value => clone(value),
    _newLocalUndoId: () =>
      (++counter).toString(16).padStart(64, "0"),
    _localUndoReceipts: receipts,
    _pruneLocalUndoReceipts: () => {},
    _getCurrentUiLang: () => "es",
    _getUndoStreakCorrection: () => null,
    _emitDataChanged: () => {},
    maybeNotifyStreak: async () => {},
    _makeApiError: (message, status) =>
      Object.assign(new Error(message), { status }),
    FakeBackend: {
      saveState(next) {
        if (fail) throw new Error("qa_write_failed");
        writes++;
        state = clone(next);
      }
    }
  });

  const start = api.indexOf(
    "// QA-1437F: progreso absoluto de lectura."
  );

  const end = api.indexOf(
    "// FIN QA-1437F: progreso absoluto de lectura.",
    start
  );

  assert.ok(start >= 0 && end > start);

  const identityStart = api.indexOf(
    "  const _allowedIdentityTypes = new Set(["
  );

  const identityEnd = api.indexOf(
    "  function _sanitizeLibraryMeta(",
    identityStart
  );

  assert.ok(identityStart >= 0 && identityEnd > identityStart);

  vm.runInContext(
    api.slice(identityStart, identityEnd) + "\n" +
    extract("_normalizeContentText") + "\n" +
    api.slice(start, end) + "\n" +
    extract("_commitLocalUndoableUpdate") + "\n" +
    extract("_undoLocalLibraryUpdate") + "\n" +
    extract("updateLibraryItem", true) + "\n" +
    extract("applyQuickProgress", true) + "\n" +
    extract("completeLibraryItem", true),
    context
  );

  return {
    async save(pages, extra = {}, options = {}) {
      return clone(await context.updateLibraryItem({
        id: "book-a",
        meta: { pagesRead: pages, totalPages: 260 },
        bookProgressMode: "absolute",
        includeUndoReceipt: true,
        expectedUpdatedAt: state.library[0].updatedAt,
        ...extra
      }, options));
    },

    async quick() {
      return clone(await context.applyQuickProgress(
        "book-a",
        { includeUndoReceipt: true }
      ));
    },

    async complete() {
      return clone(await context.completeLibraryItem(
        "book-a",
        { includeUndoReceipt: true }
      ));
    },

    undo(token) {
      return clone(
        context._undoLocalLibraryUpdate("book-a", token)
      );
    },

    state: () => clone(state),
    writes: () => writes,

    failWrite(value) {
      fail = value;
    },

    addUnrelated(event) {
      state.consumptionHistory.unshift(clone(event));
    }
  };
}

function event(id, pages, itemId = "book-a") {
  return {
    id,
    itemId,
    contentType: "book",
    eventType: "pages_read",
    occurredAt: "2026-11-29T09:00:00.000Z",
    itemSnapshot: { title: itemId },
    meta: { pages }
  };
}

function pages(state, itemId = "book-a") {
  return state.consumptionHistory
    .filter(e => e.itemId === itemId &&
      e.eventType === "pages_read")
    .reduce((sum, e) => sum + e.meta.pages, 0);
}

test("QA-1437H: motor local identico al servidor", () => {
  assert.equal(engine(api), engine(server));
  assert.ok(!api.includes("book_progress_local_unavailable"));
});

test("QA-1437H: avance y correccion sin duplicados", async () => {
  const other = event("other", 25, "book-b");
  const f = fixture(0, [other]);

  for (const [index, value] of
    [50, 100, 80, 80, 120, 0].entries()) {

    const result = await f.save(value);
    const state = f.state();

    assert.equal(result.ok, true);
    assert.equal(state.library[0].meta.pagesRead, value);
    assert.equal(state.library[0].progress, value / 260 * 100);
    assert.equal(pages(state), value);
    assert.equal(pages(state, "book-b"), 25);
    assert.equal(f.writes(), index + 1);
  }

  assert.equal(f.state().library[0].status, "not_started");
});

test("QA-1437H: deshacer rectificacion y conservar otros libros", async () => {
  const f = fixture();

  await f.save(50);
  await f.save(100);

  const before = f.state().consumptionHistory;

  const corrected = await f.save(80);

  assert.equal(pages(f.state()), 80);
  assert.match(corrected.undoToken, /^[a-f0-9]{64}$/);

  const unrelated = event("other", 12, "book-b");

  f.addUnrelated(unrelated);

  assert.equal(f.undo(corrected.undoToken).ok, true);
  assert.equal(f.state().library[0].meta.pagesRead, 100);
  assert.equal(pages(f.state()), 100);

  assert.deepEqual(
    f.state().consumptionHistory.filter(e => e.itemId === "book-a"),
    before
  );

  assert.equal(pages(f.state(), "book-b"), 12);
  assert.equal(f.undo(corrected.undoToken).ok, false);
});

test("QA-1437H: rechaza datos invalidos y versiones antiguas", async () => {
  const f = fixture();
  const before = f.state();

  for (const value of [-1, 1.5, 261, "50", Infinity]) {
    await assert.rejects(
      () => f.save(value),
      { message: "invalid_book_progress", status: 400 }
    );
  }

  await assert.rejects(
    () => f.save(50, {
      expectedUpdatedAt: "stale"
    }),
    { message: "stale_library_update", status: 409 }
  );

  await assert.rejects(
    () => f.save(50, {
      consumptionPayload: {
        eventType: "pages_read",
        pages: 50
      }
    }),
    { message: "invalid_book_progress", status: 400 }
  );

  await assert.rejects(
    () => f.save(50, {}, { logActivity: false }),
    { message: "invalid_book_progress", status: 400 }
  );

  // Una identidad manual invalida tampoco puede persistir.
  await assert.rejects(
    () => f.save(50, { externalId: "invalid-uuid" }),
    { message: "invalid_manual_uuid", status: 400 }
  );

  assert.equal(f.writes(), 0);
  assert.deepEqual(f.state(), before);
});

test("QA-1437H: no inventa paginas antiguas y corrige discrepancias", async () => {
  const f = fixture(100);

  await f.save(120);
  assert.equal(pages(f.state()), 20);

  const g = fixture(0, [event("legacy", 10)]);

  await g.save(0);
  assert.equal(pages(g.state()), 0);

  await g.save(50);
  assert.equal(pages(g.state()), 50);
});

test("QA-1437H: escritura fallida y guardado sin recibo", async () => {
  const f = fixture();
  const before = f.state();

  f.failWrite(true);

  await assert.rejects(
    () => f.save(50),
    { message: "qa_write_failed" }
  );

  assert.deepEqual(f.state(), before);
  assert.equal(f.writes(), 0);

  f.failWrite(false);

  const result = await f.save(50, {
    includeUndoReceipt: false
  });

  assert.equal(result.ok, true);
  assert.equal(result.undoToken, undefined);
  assert.equal(pages(f.state()), 50);
  assert.equal(f.writes(), 1);
});


test("AUD-DS09 LOCAL: corregir total y deshacer historial exacto", async () => {
  const f = fixture(0, [event("other", 25, "book-b")]);

  await f.save(100);
  await f.save(260);

  const before = f.state();

  const corrected = await f.save(260, {
    meta: { pagesRead: 260, totalPages: 520 }
  });

  const state = f.state();

  assert.equal(state.library[0].progress, 50);
  assert.equal(state.library[0].status, "reading");
  assert.equal(pages(state), 260);

  assert.equal(
    state.consumptionHistory.filter(entry =>
      entry.itemId === "book-a" &&
      entry.eventType === "read_completed"
    ).length,
    0
  );

  assert.equal(f.undo(corrected.undoToken).ok, true);

  assert.equal(f.state().library[0].meta.totalPages, 260);
  assert.equal(f.state().library[0].progress, 100);

  const sort = entries =>
    [...entries].sort((a, b) => a.id.localeCompare(b.id));

  assert.deepEqual(
    sort(f.state().consumptionHistory),
    sort(before.consumptionHistory)
  );

  await f.save(260, {
    meta: { pagesRead: 260, totalPages: 520 }
  });

  await f.save(200, {
    meta: { pagesRead: 200, totalPages: 520 }
  });

  assert.equal(pages(f.state()), 200);
  assert.equal(pages(f.state(), "book-b"), 25);
});

test("AUD-DS09 LOCAL: avance rapido y completar con deshacer", async () => {
  const f = fixture();

  await f.save(80);

  const before = f.state().consumptionHistory;

  const quick = await f.quick();

  assert.equal(quick.ok, true);
  assert.equal(f.state().library[0].meta.pagesRead, 100);
  assert.equal(pages(f.state()), 100);

  assert.equal(f.undo(quick.undoToken).ok, true);
  assert.equal(f.state().library[0].meta.pagesRead, 80);

  assert.deepEqual(f.state().consumptionHistory, before);

  const completed = await f.complete();

  assert.equal(completed.ok, true);
  assert.equal(f.state().library[0].meta.pagesRead, 260);
  assert.equal(f.state().library[0].progress, 100);
  assert.equal(f.state().library[0].status, "completed");
  assert.equal(pages(f.state()), 260);

  assert.equal(f.undo(completed.undoToken).ok, true);

  assert.equal(f.state().library[0].meta.pagesRead, 80);
  assert.equal(f.state().library[0].status, "reading");
  assert.deepEqual(f.state().consumptionHistory, before);
});

test("AUD-DS09 LOCAL: completar metadatos antiguos sin inventar paginas", async () => {
  const legacy = {
    ...event("legacy-completion", 0),
    eventType: "read_completed",
    occurredAt: "2026-11-10T09:00:00.000Z",
    meta: {}
  };

  const f = fixture(0, [legacy], true);

  const result = await f.save(260);

  assert.equal(result.ok, true);
  assert.equal(f.state().library[0].meta.pagesRead, 260);
  assert.equal(f.state().library[0].progress, 100);
  assert.equal(pages(f.state()), 0);
  assert.deepEqual(f.state().consumptionHistory, [legacy]);
});
