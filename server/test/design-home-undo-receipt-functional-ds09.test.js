import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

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

function fixture() {
  const start = source.indexOf(
    "function _snapshotLibraryUndoIds("
  );

  const end = source.indexOf(
    "function _applyLibraryTransitionEffects(",
    start
  );

  assert.ok(start >= 0 && end > start);

  const context = vm.createContext({});

  vm.runInContext(source.slice(start, end), context);

  return {
    snapshot(bucket, id) {
      return JSON.parse(JSON.stringify(
        context._snapshotLibraryUndoIds(bucket, id)
      ));
    },

    receipt(bucket, id, before, next) {
      return JSON.parse(JSON.stringify(
        context._buildLibraryUndoReceipt(
          bucket, id, before, next
        )
      ));
    }
  };
}

const timestamp = "2026-11-28T12:00:00.000Z";

test(
  "HOME-04B3B.1: conserva guardado y respuesta originales",
  () => {
    assert.match(route, /_applyLibraryTransitionEffects\(/);
    assert.match(route, /bucket\.library\[idx\] = next;/);
    assert.match(route, /_writeDb\(db\);/);
    assert.match(route, /res\.json\(next\);/);

    assert.match(
      route,
      /stale_library_update/
    );
  }
);

test(
  "HOME-04B3B.1: identifica solo registros nuevos de la operacion",
  () => {
    const f = fixture();

    const bucket = {
      activities: [
        { id: "old-a", targetId: "qa" }
      ],
      consumptionHistory: [
        { id: "old-c", itemId: "qa" }
      ],
      notifications: []
    };

    const before = f.snapshot(bucket, "qa");

    bucket.activities.unshift({
      id: "new-a",
      targetId: "qa"
    });

    bucket.consumptionHistory.unshift(
      { id: "new-c1", itemId: "qa" },
      { id: "new-c2", itemId: "qa" }
    );

    bucket.notifications.unshift({
      id: "new-n",
      itemId: "qa",
      action: "rate_content"
    });

    assert.deepEqual(
      f.receipt(bucket, "qa", before, {
        updatedAt: timestamp
      }),
      {
        itemId: "qa",
        updatedAt: timestamp,
        activityIds: ["new-a"],
        consumptionIds: ["new-c1", "new-c2"],
        notificationIds: ["new-n"]
      }
    );
  }
);

test(
  "HOME-04B3B.1: excluye otros contenidos y avisos no relacionados",
  () => {
    const f = fixture();

    const bucket = {
      activities: [],
      consumptionHistory: [],
      notifications: []
    };

    const before = f.snapshot(bucket, "qa");

    bucket.activities.push(
      { id: "other-a", targetId: "other" },
      { id: "own-a", targetId: "qa" }
    );

    bucket.consumptionHistory.push(
      { id: "other-c", itemId: "other" }
    );

    bucket.notifications.push(
      {
        id: "other-n",
        itemId: "other",
        action: "rate_content"
      },
      {
        id: "generic-n",
        itemId: "qa",
        action: "other"
      }
    );

    const receipt = f.receipt(
      bucket,
      "qa",
      before,
      { updatedAt: timestamp }
    );

    assert.deepEqual(receipt.activityIds, ["own-a"]);
    assert.deepEqual(receipt.consumptionIds, []);
    assert.deepEqual(receipt.notificationIds, []);
  }
);

test(
  "HOME-04B3B.1: deduplica IDs y no depende de fechas",
  () => {
    const f = fixture();

    const bucket = {
      activities: [],
      consumptionHistory: [
        {
          id: "old",
          itemId: "qa",
          occurredAt: timestamp
        }
      ],
      notifications: []
    };

    const before = f.snapshot(bucket, "qa");

    bucket.consumptionHistory.unshift(
      {
        id: "new",
        itemId: "qa",
        occurredAt: timestamp
      },
      {
        id: "new",
        itemId: "qa",
        occurredAt: timestamp
      },
      {
        id: "",
        itemId: "qa"
      },
      null
    );

    const receipt = f.receipt(
      bucket,
      "qa",
      before,
      { updatedAt: timestamp }
    );

    assert.deepEqual(receipt.consumptionIds, ["new"]);

    const empty = f.receipt(
      bucket,
      "qa",
      f.snapshot(bucket, "qa"),
      { updatedAt: timestamp }
    );

    assert.deepEqual(empty.activityIds, []);
    assert.deepEqual(empty.consumptionIds, []);
    assert.deepEqual(empty.notificationIds, []);
  }
);

test(
  "HOME-04B3B.1: recibo opcional capturado antes y despues de los efectos",
  () => {
    assert.match(
      route,
      /rawPatch\.includeUndoReceipt === true && shouldLogActivity/
    );

    const before = route.indexOf(
      "_snapshotLibraryUndoIds(bucket, id)"
    );

    const effects = route.indexOf(
      "_applyLibraryTransitionEffects({"
    );

    const after = route.indexOf(
      "_buildLibraryUndoReceipt(bucket, id, undoBefore, next)"
    );

    const write = route.indexOf(
      "_writeDb(db);",
      effects
    );

    const response = route.indexOf(
      "return res.json({ item: next, undoReceipt });"
    );

    assert.ok(before >= 0);
    assert.ok(before < effects);
    assert.ok(effects < after);
    assert.ok(after < write);
    assert.ok(write < response);

    assert.match(route, /if \(undoReceipt\)/);
    assert.match(route, /res\.json\(next\);/);
  }
);
