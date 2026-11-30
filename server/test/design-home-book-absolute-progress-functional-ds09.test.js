import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const source = fs.readFileSync(
  new URL("../server.js", import.meta.url),
  "utf8"
);

function fixture() {
  const start = source.indexOf(
    "// QA-1437F: progreso absoluto de lectura."
  );

  const end = source.indexOf(
    "// FIN QA-1437F: progreso absoluto de lectura.",
    start
  );

  assert.ok(start >= 0 && end > start,
    "motor absoluto pendiente");

  const context = vm.createContext({});

  vm.runInContext(
    source.slice(start, end),
    context
  );

  const copy = value =>
    JSON.parse(JSON.stringify(value));

  return {
    plan(previous, current, history, completed = false) {
      return copy(
        context._planAbsoluteBookProgress({
          itemId: "book-a",
          previousPages: previous,
          nextPages: current,
          previousCompleted: completed,
          nextCompleted: false,
          history
        })
      );
    },

    snapshot(history) {
      return copy(
        context._snapshotAbsoluteBookHistory(
          history,
          "book-a"
        )
      );
    },

    restore(current, receipt) {
      return copy(
        context._restoreAbsoluteBookHistory(
          current,
          "book-a",
          receipt
        )
      );
    }
  };
}

function event(id, pages, date, itemId = "book-a") {
  return {
    id,
    itemId,
    contentType: "book",
    eventType: "pages_read",
    occurredAt: date,
    itemSnapshot: { title: itemId },
    meta: { pages }
  };
}

function completed(id, date) {
  return {
    id,
    itemId: "book-a",
    contentType: "book",
    eventType: "read_completed",
    occurredAt: date,
    meta: {}
  };
}

const monday = "2026-11-30T09:00:00.000Z";
const later = "2026-11-30T10:00:00.000Z";
const sunday = "2026-11-29T09:00:00.000Z";

const sum = history => history
  .filter(e => e.itemId === "book-a" &&
    e.eventType === "pages_read")
  .reduce((total, e) => total + e.meta.pages, 0);

test("QA-1437F: avance, rectificacion y guardado repetido", () => {
  const f = fixture();

  let history = [];

  let result = f.plan(0, 50, history);
  assert.equal(result.pagesToAdd, 50);

  history = [event("first", 50, monday)];

  result = f.plan(50, 100, history);
  assert.equal(result.pagesToAdd, 50);

  history.unshift(event("second", 50, later));

  result = f.plan(100, 80, history);
  assert.equal(result.pagesToAdd, 0);
  assert.equal(sum(result.history), 80);
  assert.equal(result.history[0].meta.pages, 30);

  result = f.plan(80, 80, result.history);
  assert.equal(result.pagesToAdd, 0);
  assert.equal(result.changed, false);

  result = f.plan(80, 120, result.history);
  assert.equal(result.pagesToAdd, 40);
});

test("QA-1437F: volver a cero sin afectar a otros libros", () => {
  const f = fixture();

  const other = event("other", 40, monday, "book-b");

  const history = [
    event("new", 30, later),
    other,
    event("old", 50, monday)
  ];

  const result = f.plan(80, 0, history);

  assert.equal(result.pagesToAdd, 0);
  assert.equal(sum(result.history), 0);
  assert.deepEqual(result.history, [other]);

  assert.equal(sum(history), 80);
});

test("QA-1437F: correcciones respetan fechas originales", () => {
  const f = fixture();

  const old = event("sunday", 50, sunday);
  const recent = event("monday", 50, monday);

  const result = f.plan(100, 80, [recent, old]);

  assert.deepEqual(result.history[1], old);
  assert.equal(result.history[0].occurredAt, monday);
  assert.equal(result.history[0].meta.pages, 30);

  const second = f.plan(80, 40, result.history);

  assert.equal(second.history.length, 1);
  assert.equal(second.history[0].occurredAt, sunday);
  assert.equal(second.history[0].meta.pages, 40);
});

test("QA-1437F: no atribuye progreso antiguo a esta semana", () => {
  const f = fixture();

  const result = f.plan(100, 120, []);

  assert.equal(result.pagesToAdd, 20);

  const correction = f.plan(120, 80, [
    event("new", 20, monday)
  ]);

  assert.equal(correction.pagesToAdd, 0);
  assert.equal(sum(correction.history), 0);
});

test("QA-1437F: discrepancias antiguas se corrigen al guardar", () => {
  const f = fixture();

  const history = [
    event("legacy", 10, monday)
  ];

  const zero = f.plan(0, 0, history);

  assert.equal(zero.pagesToAdd, 0);
  assert.equal(sum(zero.history), 0);

  const advance = f.plan(0, 50, history);

  assert.equal(advance.pagesToAdd, 40);
  assert.equal(sum(advance.history), 10);
});

test("QA-1437F: protege lecturas completas anteriores", () => {
  const f = fixture();

  const previousRead = completed("complete-old", sunday);
  const previousPages = event(
    "previous-pages",
    260,
    "2026-11-28T09:00:00.000Z"
  );

  const history = [
    event("current", 80, monday),
    previousRead,
    previousPages
  ];

  const result = f.plan(80, 0, history);

  assert.deepEqual(result.history, [
    previousRead,
    previousPages
  ]);
});

test("QA-1437F: deshacer restaura exactamente las paginas corregidas", () => {
  const f = fixture();

  const history = [
    event("new", 50, later),
    event("other", 40, monday, "book-b"),
    event("old", 50, monday)
  ];

  const result = f.plan(100, 40, history);

  const receipt = {
    before: f.snapshot(history),
    after: f.snapshot(result.history)
  };

  assert.deepEqual(
    f.restore(result.history, receipt),
    history
  );

  const unrelated = event(
    "another",
    12,
    later,
    "book-c"
  );

  const restored = f.restore(
    [unrelated, ...result.history],
    receipt
  );

  assert.equal(sum(restored), 100);
  assert.ok(restored.some(e => e.id === "another"));

  // Una modificación posterior del mismo libro
  // invalida el recibo.
  assert.equal(
    f.restore([
      event("conflict", 5, later),
      ...result.history
    ], receipt),
    null
  );
});

test("QA-1437F: rectifica la finalizacion actual sin borrar otras", () => {
  const f = fixture();

  const older = completed("old-read", sunday);

  const history = [
    event("last-pages", 50, later),
    completed("current-completion", later),
    event("first-pages", 50, monday),
    older
  ];

  const result = f.plan(100, 80, history, true);

  assert.equal(sum(result.history), 80);

  assert.ok(
    !result.history.some(
      e => e.id === "current-completion"
    )
  );

  assert.ok(
    result.history.some(e => e.id === "old-read")
  );
});

test("QA-1437F: entrada invalida no modifica el historial", () => {
  const f = fixture();

  assert.throws(() => f.plan(0, -1, []));
  assert.throws(() => f.plan(0, 1.5, []));
  assert.throws(() => f.plan(0, Infinity, []));
});

test("QA-1437F: guardado y deshacer integrados en servidor", () => {
  assert.match(source,
    /rawPatch\.bookProgressMode === "absolute"/);

  assert.match(source,
    /readingPlan = _planAbsoluteBookProgress\(/);

  assert.match(source,
    /pages: readingPlan\.pagesToAdd/);

  assert.match(source,
    /bucket\.consumptionHistory = readingPlan\.history/);

  assert.match(source,
    /undoReceipt\.readingUndo = /);

  assert.match(source,
    /delete undoReceipt\.readingUndo/);

  assert.match(source,
    /_restoreAbsoluteBookHistory\(\s*bucket\.consumptionHistory/);
});
