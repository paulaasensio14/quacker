import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import crypto from "node:crypto";

const source = fs.readFileSync(
  new URL("../server.js", import.meta.url),
  "utf8"
);

const routeStart = source.indexOf(
  'app.patch("/api/library/:id"'
);

const routeEnd = source.indexOf(
  'app.delete("/api/library/:id"',
  routeStart
);

assert.ok(routeStart >= 0 && routeEnd > routeStart);

const route = source.slice(routeStart, routeEnd);

function fixture(options = {}) {
  const start = source.indexOf(
    "function _createLibraryUndoReceiptStore("
  );

  const end = source.indexOf(
    "function _snapshotLibraryUndoIds(",
    start
  );

  assert.ok(start >= 0 && end > start);

  const context = vm.createContext({ crypto });

  vm.runInContext(source.slice(start, end), context);

  return context._createLibraryUndoReceiptStore(options);
}

function data() {
  const previous = {
    id: "qa-item",
    progress: 20,
    updatedAt: "2026-11-28T12:00:00.000Z",
    meta: {
      pagesRead: 20,
      totalPages: 100
    }
  };

  const current = {
    ...previous,
    progress: 40,
    updatedAt: "2026-11-28T12:01:00.000Z",
    meta: {
      pagesRead: 40,
      totalPages: 100
    }
  };

  const receipt = {
    itemId: current.id,
    updatedAt: current.updatedAt,
    activityIds: ["qa-activity"],
    consumptionIds: ["qa-session"],
    notificationIds: []
  };

  return { previous, current, receipt };
}

const plain = value =>
  JSON.parse(JSON.stringify(value));

test(
  "HOME-04B3B.2: conserva recibo y persistencia anteriores",
  () => {
    assert.match(
      route,
      /rawPatch\.includeUndoReceipt === true && shouldLogActivity/
    );

    assert.match(route, /_writeDb\(db\);/);

    assert.match(
      route,
      /return res\.json\(\{ item: next, undoReceipt \}\);/
    );

    assert.match(route, /res\.json\(next\);/);
  }
);

test(
  "HOME-04B3B.2: token seguro vinculado al propietario y contenido",
  () => {
    const store = fixture();

    const { previous, current, receipt } = data();

    const token = store.issue(
      "qa-user",
      receipt,
      previous,
      current
    );

    assert.match(token, /^[a-f0-9]{64}$/);

    assert.deepEqual(
      plain(store.lookup(
        token,
        "qa-user",
        "qa-item",
        current
      )),
      {
        receipt,
        previousItem: previous
      }
    );

    assert.equal(
      store.lookup(token, "other-user", "qa-item", current),
      null
    );

    assert.equal(
      store.lookup(token, "qa-user", "other-item", current),
      null
    );

    const forged =
      (token[0] === "a" ? "b" : "a") + token.slice(1);

    assert.equal(
      store.lookup(forged, "qa-user", "qa-item", current),
      null
    );

    assert.equal(
      store.lookup("invalid", "qa-user", "qa-item", current),
      null
    );

    const otherToken = store.issue(
      "qa-user",
      receipt,
      previous,
      current
    );

    assert.notEqual(token, otherToken);
  }
);

test(
  "HOME-04B3B.2: rechaza cambios posteriores incluso con misma fecha",
  () => {
    const store = fixture();

    const { previous, current, receipt } = data();

    const token = store.issue(
      "qa-user",
      receipt,
      previous,
      current
    );

    const changed = {
      ...current,
      progress: 70
    };

    assert.equal(
      store.lookup(token, "qa-user", "qa-item", changed),
      null
    );

    assert.equal(
      store.lookup(token, "qa-user", "qa-item", {
        ...current,
        meta: {
          pagesRead: 50,
          totalPages: 100
        }
      }),
      null
    );

    assert.equal(
      store.lookup(token, "qa-user", "qa-item", {
        ...current,
        updatedAt: "2026-11-28T12:02:00.000Z"
      }),
      null
    );

    assert.equal(
      store.lookup(token, "qa-user", "qa-item", null),
      null
    );

    assert.ok(
      store.lookup(token, "qa-user", "qa-item", current)
    );
  }
);

test(
  "HOME-04B3B.2: caducidad, limite y snapshots aislados",
  () => {
    let time = 1000;

    const store = fixture({
      now: () => time,
      ttlMs: 100,
      maxEntries: 2
    });

    const { previous, current, receipt } = data();

    const first = store.issue(
      "qa-user", receipt, previous, current
    );

    const second = store.issue(
      "qa-user", receipt, previous, current
    );

    const third = store.issue(
      "qa-user", receipt, previous, current
    );

    assert.equal(
      store.lookup(first, "qa-user", "qa-item", current),
      null
    );

    assert.ok(
      store.lookup(second, "qa-user", "qa-item", current)
    );

    const copy = store.lookup(
      third, "qa-user", "qa-item", current
    );

    copy.previousItem.meta.pagesRead = 999;
    copy.receipt.consumptionIds.push("unexpected");

    previous.meta.pagesRead = 888;
    receipt.consumptionIds.push("another");

    const retained = store.lookup(
      third, "qa-user", "qa-item", current
    );

    assert.equal(retained.previousItem.meta.pagesRead, 20);

    assert.deepEqual(
      plain(retained.receipt.consumptionIds),
      ["qa-session"]
    );

    time = 1100;

    assert.equal(
      store.lookup(third, "qa-user", "qa-item", current),
      null
    );
  }
);

test(
  "HOME-04B3B.2: emision posterior a escritura y respuesta compatible",
  () => {
    const write = route.indexOf("_writeDb(db);");

    const issue = route.indexOf(
      "_libraryUndoReceiptStore.issue("
    );

    const response = route.indexOf(
      "return res.json({ item: next, undoReceipt });"
    );

    assert.ok(write >= 0);
    assert.ok(issue > write);
    assert.ok(response > issue);

    assert.match(
      route,
      /_libraryUndoReceiptStore\.issue\(\s*req\.session\.userId,\s*undoReceipt,\s*prev,\s*next\s*\)/
    );

    assert.match(
      route,
      /if \(token\) undoReceipt\.token = token;/
    );

    assert.match(route, /if \(undoReceipt\)/);
    assert.match(route, /res\.json\(next\);/);
  }
);
