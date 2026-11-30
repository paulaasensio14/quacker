import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const server = fs.readFileSync(
  new URL("../server.js", import.meta.url),
  "utf8"
);

const api = fs.readFileSync(
  new URL("../../assets/js/data/api-client.js", import.meta.url),
  "utf8"
);

const library = fs.readFileSync(
  new URL("../../assets/js/app/library.js", import.meta.url),
  "utf8"
);

function extract(source, name) {
  const lines = source.split(/\r?\n/);

  const marker = new RegExp(
    "^\\s*(?:async\\s+)?function\\s+" +
    name + "\\("
  );

  const start = lines.findIndex(line => marker.test(line));

  assert.ok(start >= 0, name);

  const indentation = lines[start].match(/^\s*/)[0];

  const end = lines.findIndex(
    (line, i) => i > start && line === indentation + "}"
  );

  assert.ok(end > start, name);

  return lines.slice(start, end + 1).join("\n");
}

function load(source, name, context = {}) {
  return vm.runInNewContext(
    extract(source, name) + "\n" + name + ";",
    context,
    { timeout: 1000 }
  );
}

const itemId = "audit-book";

function event(id, eventType, pages, occurredAt) {
  return {
    id,
    itemId,
    contentType: "book",
    eventType,
    occurredAt,
    meta: pages === null ? {} : { pages }
  };
}

function total(history) {
  return history
    .filter(entry =>
      entry.itemId === itemId &&
      entry.eventType === "pages_read"
    )
    .reduce((sum, entry) => sum + entry.meta.pages, 0);
}

function countCompleted(history) {
  return history.filter(entry =>
    entry.itemId === itemId &&
    entry.eventType === "read_completed"
  ).length;
}

function completedHistory() {
  return [
    event("last", "pages_read", 20, "2026-11-30T09:00:00Z"),
    event("completed", "read_completed", null, "2026-11-30T09:00:00Z"),
    event("first", "pages_read", 80, "2026-11-30T08:00:00Z")
  ];
}

function plan(engine, before, after, wasComplete, isComplete, history) {
  return engine({
    itemId,
    previousPages: before,
    nextPages: after,
    previousCompleted: wasComplete,
    nextCompleted: isComplete,
    history
  });
}

for (const [transport, source] of [
  ["HTTP", server],
  ["LOCAL", api]
]) {
  const engine = load(source, "_planAbsoluteBookProgress");

  test(`AUD-DS09 ${transport}: corregir total retira finalizacion`, () => {
    const history = completedHistory();
    const original = JSON.stringify(history);

    const result = plan(
      engine, 100, 100, true, false, history
    );

    assert.equal(result.pagesToAdd, 0);
    assert.equal(total(result.history), 100);
    assert.equal(countCompleted(result.history), 0);
    assert.equal(result.changed, true);
    assert.equal(JSON.stringify(history), original);
  });

  test(`AUD-DS09 ${transport}: reducir despues de corregir total`, () => {
    const first = plan(
      engine, 100, 100, true, false, completedHistory()
    );

    const second = plan(
      engine, 100, 60, false, false, first.history
    );

    assert.equal(second.pagesToAdd, 0);
    assert.equal(total(second.history), 60);
    assert.equal(countCompleted(second.history), 0);
  });

  test(`AUD-DS09 ${transport}: metadatos antiguos no inventan consumo`, () => {
    const history = [
      event("legacy", "read_completed", null, "2026-11-10T09:00:00Z")
    ];

    const result = plan(
      engine, 0, 100, true, true, history
    );

    assert.equal(result.pagesToAdd, 0);
    assert.equal(result.changed, false);
    assert.equal(JSON.stringify(result.history), JSON.stringify(history));
  });

  test(`AUD-DS09 ${transport}: conservar lectura anterior y otro libro`, () => {
    const other = {
      ...event("other", "pages_read", 50, "2026-11-30T09:00:00Z"),
      itemId: "other-book"
    };

    const oldCompletion = event(
      "old-completion", "read_completed", null,
      "2026-10-10T08:00:00Z"
    );

    const oldPages = event(
      "old-pages", "pages_read", 100,
      "2026-10-10T07:00:00Z"
    );

    const history = [
      other,
      ...completedHistory(),
      oldCompletion,
      oldPages
    ];

    const result = plan(
      engine, 100, 100, true, false, history
    );

    assert.equal(result.pagesToAdd, 0);
    assert.equal(total(result.history), 200);
    assert.equal(countCompleted(result.history), 1);

    for (const entry of [other, oldCompletion, oldPages]) {
      assert.ok(result.history.some(
        value => JSON.stringify(value) === JSON.stringify(entry)
      ));
    }
  });

  test(`AUD-DS09 ${transport}: correccion con orden local de eventos`, () => {
    const history = completedHistory();

    [history[0], history[1]] = [history[1], history[0]];

    const result = plan(
      engine, 100, 80, true, false, history
    );

    assert.equal(total(result.history), 80);
    assert.equal(result.pagesToAdd, 0);
    assert.equal(countCompleted(result.history), 0);
  });

  test(`AUD-DS09 ${transport}: ampliar total de libro ya completado`, () => {
    const result = plan(
      engine, 100, 120, true, true, completedHistory()
    );

    assert.equal(result.pagesToAdd, 0);
    assert.equal(total(result.history), 100);
    assert.equal(countCompleted(result.history), 1);
  });
}

function book(pages = 0, totalPages = 200) {
  return {
    id: itemId,
    title: "Libro de auditoria",
    type: "book",
    progress: totalPages ? pages / totalPages * 100 : 0,
    status: pages > 0 ? "reading" : "not_started",
    meta: { pagesRead: pages, totalPages },
    updatedAt: "2026-11-30T08:00:00Z"
  };
}

test("AUD-DS09 Inicio: avance rapido utiliza progreso absoluto", async () => {
  const item = book();
  let captured = null;

  const quick = load(api, "applyQuickProgress", {
    _normalizeDataId: value => String(value ?? "").trim(),
    getLibraryItemById: async () => item,
    _t: (_key, _values, fallback) => fallback || "",
    updateLibraryItem: async payload => {
      captured = payload;
      return { ok: true, item: payload, undoToken: "token" };
    }
  });

  const result = await quick(itemId, { includeUndoReceipt: true });

  assert.equal(result.ok, true);
  assert.equal(captured.meta.pagesRead, 20);
  assert.equal(captured.meta.totalPages, 200);
  assert.equal(captured.bookProgressMode, "absolute");
  assert.equal(captured.expectedUpdatedAt, item.updatedAt);
  assert.equal(captured.includeUndoReceipt, true);
  assert.equal(result.undoToken, "token");
});

test("AUD-DS09 Inicio: no completar por redondeo prematuro", async () => {
  const item = book(979, 1000);
  let captured = null;

  const quick = load(api, "applyQuickProgress", {
    _normalizeDataId: String,
    getLibraryItemById: async () => item,
    _t: (_key, _values, fallback) => fallback || "",
    updateLibraryItem: async payload => {
      captured = payload;
      return { ok: true, item: payload };
    }
  });

  const result = await quick(itemId);

  assert.equal(result.ok, true);
  assert.equal(captured.meta.pagesRead, 999);
  assert.ok(captured.progress < 100);
  assert.equal(captured.status, "reading");
  assert.equal(result.justCompleted, false);
});

test("AUD-DS09 Biblioteca: avance rapido registra paginas", async () => {
  const item = book(10, 300);
  let captured = null;

  const quick = load(library, "applyQuickProgressWithUndo", {
    _normalizeLibraryItemId: String,
    _getLibrarySafeItemId: String,
    document: { querySelector: () => null },
    ApiClient: {
      getLibraryItemById: async () => item,
      updateLibraryItem: async payload => {
        captured = payload;
        return { ok: true, item: payload, undoToken: "token" };
      }
    },
    assertLibraryMutationOk: value => value,
    assertLibraryItemWithId: value => value.item,
    createLibraryQuickUndo: () => null,
    playLibraryQuickFx: () => {},
    t: key => key,
    window: { toast: () => {} },
    console
  });

  const result = await quick(itemId);

  assert.equal(result.ok, true);
  assert.equal(captured.meta.pagesRead, 40);
  assert.equal(captured.meta.totalPages, 300);
  assert.equal(captured.bookProgressMode, "absolute");
  assert.equal(captured.includeUndoReceipt, true);
  assert.equal(captured.expectedUpdatedAt, item.updatedAt);
});

for (const includeUndoReceipt of [false, true]) {
  test(`AUD-DS09 HTTP: completar libro con recibo=${includeUndoReceipt}`, async () => {
    const item = book(80, 200);
    let captured = null;

    const complete = load(api, "completeLibraryItem", {
      _normalizeDataId: String,
      _isHttp: () => true,
      _httpJson: async (method, path, payload) => {
        if (method === "GET") return item;

        assert.equal(method, "PATCH");

        captured = payload;

        return {
          item: { ...item, ...payload },
          undoReceipt: {
            itemId,
            updatedAt: item.updatedAt,
            token: "a".repeat(64)
          }
        };
      },
      _extractLibraryMutationItem: value => value.item,
      _emitDataChanged: () => {},
      maybeNotifyStreak: async () => {},
      console
    });

    const result = await complete(itemId, { includeUndoReceipt });

    assert.equal(result.ok, true);
    assert.equal(captured.bookProgressMode, "absolute");
    assert.equal(captured.meta.pagesRead, 200);
    assert.equal(captured.meta.totalPages, 200);
    assert.equal(captured.progress, 100);
    assert.equal(captured.status, "completed");
    assert.equal(captured.expectedUpdatedAt, item.updatedAt);
  });

  test(`AUD-DS09 LOCAL: completar libro con recibo=${includeUndoReceipt}`, async () => {
    const item = book(80, 200);
    let captured = null;

    const complete = load(api, "completeLibraryItem", {
      _normalizeDataId: String,
      _isHttp: () => false,
      _safeState: () => ({ library: [item], activities: [] }),
      updateLibraryItem: async payload => {
        captured = payload;
        return { ok: true, item: payload, undoToken: "token" };
      },
      _emitDataChanged: () => {},
      maybeNotifyStreak: async () => {},
      addConsumptionHistoryEvent: async () => {},
      _maybeAddCompletionOpinionPrompt: async () => {},
      console
    });

    const result = await complete(itemId, { includeUndoReceipt });

    assert.equal(result.ok, true);
    assert.ok(captured);
    assert.equal(captured.bookProgressMode, "absolute");
    assert.equal(captured.meta.pagesRead, 200);
    assert.equal(captured.meta.totalPages, 200);
    assert.equal(captured.progress, 100);
    assert.equal(captured.status, "completed");
    assert.equal(captured.expectedUpdatedAt, item.updatedAt);
    assert.equal(captured.includeUndoReceipt, includeUndoReceipt);
  });
}

test("AUD-DS09: motores HTTP y LOCAL mantienen paridad", () => {
  assert.equal(
    extract(server, "_planAbsoluteBookProgress").trim(),
    extract(api, "_planAbsoluteBookProgress")
      .replace(/^  /gm, "")
      .trim()
  );
});
