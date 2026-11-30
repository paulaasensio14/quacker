import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import crypto from "node:crypto";

const source = fs.readFileSync(
  new URL("../server.js", import.meta.url),
  "utf8"
);

const plain = value =>
  JSON.parse(JSON.stringify(value));

function fixture() {
  const storeStart = source.indexOf(
    "function _createLibraryUndoReceiptStore("
  );

  const storeEnd = source.indexOf(
    "function _snapshotLibraryUndoIds(",
    storeStart
  );

  const restoreStart = source.indexOf(
    "function _restoreLibraryUndoOperation("
  );

  const restoreEnd = source.indexOf(
    "// ===== STATIC",
    restoreStart
  );

  assert.ok(storeStart >= 0 && storeEnd > storeStart);
  assert.ok(restoreStart >= 0 && restoreEnd > restoreStart);

  const previous = {
    id: "qa-book",
    title: "Libro QA",
    source: "manual",
    externalId: "qa-identity",
    type: "book",
    progress: 20,
    status: "in_progress",
    updatedAt: "2026-11-28T12:00:00.000Z",
    lastActivityAt: "2026-11-28T11:50:00.000Z",
    meta: {
      pagesRead: 20,
      totalPages: 100
    }
  };

  const current = {
    ...plain(previous),
    progress: 45,
    updatedAt: "2026-11-28T12:01:00.000Z",
    lastActivityAt: "2026-11-28T12:01:00.000Z",
    meta: {
      pagesRead: 45,
      totalPages: 100
    }
  };

  const receipt = {
    itemId: current.id,
    updatedAt: current.updatedAt,
    activityIds: ["new-a"],
    consumptionIds: ["new-c"],
    notificationIds: ["new-n"]
  };

  const bucket = {
    library: [plain(current)],
    activities: [
      {
        id: "old-a",
        targetId: current.id
      },
      {
        id: "new-a",
        targetId: current.id
      },
      {
        id: "independent-a",
        targetId: current.id
      },
      {
        id: "new-a",
        targetId: "other-item"
      }
    ],
    consumptionHistory: [
      {
        id: "old-c",
        itemId: current.id
      },
      {
        id: "new-c",
        itemId: current.id,
        eventType: "pages_read",
        meta: { pages: 25 }
      },
      {
        id: "independent-c",
        itemId: current.id
      },
      {
        id: "new-c",
        itemId: "other-item"
      }
    ],
    notifications: [
      {
        id: "new-n",
        itemId: current.id,
        action: "rate_content"
      },
      {
        id: "old-n",
        itemId: current.id,
        action: "rate_content"
      },
      {
        id: "new-n",
        itemId: current.id,
        action: "other"
      }
    ]
  };

  let stored = {
    users: {
      owner: plain(bucket),
      other: plain(bucket)
    }
  };

  let writes = 0;
  let failWrite = false;
  let handler = null;

  const auth = () => {};

  const context = vm.createContext({
    crypto,
    _requireAuth: auth,

    app: {
      post(path, middleware, fn) {
        assert.equal(path, "/api/library/:id/undo");
        assert.equal(middleware, auth);
        handler = fn;
      }
    },

    _readDb: () => plain(stored),

    _getUserBucket(db, userId) {
      return db.users[userId];
    },

    _writeDb(db) {
      if (failWrite) {
        throw new Error("qa_write_failed");
      }

      writes += 1;
      stored = plain(db);
    },

    _isSameLibraryIdentity(a, b) {
      return (
        a.type === b.type &&
        a.source === b.source &&
        a.externalId === b.externalId
      );
    }
  });

  vm.runInContext(
    source.slice(storeStart, storeEnd),
    context
  );

  vm.runInContext(
    source.slice(restoreStart, restoreEnd),
    context
  );

  assert.equal(typeof handler, "function");

  const store = vm.runInContext(
    "_libraryUndoReceiptStore",
    context
  );

  const token = store.issue(
    "owner",
    receipt,
    previous,
    current
  );

  function request({
    userId = "owner",
    itemId = current.id,
    suppliedToken = token,
    extra = {}
  } = {}) {
    let code = 200;
    let response = null;

    handler(
      {
        session: { userId },
        params: { id: itemId },
        body: {
          ...extra,
          token: suppliedToken
        }
      },
      {
        set(name, value) {
          assert.equal(name, "Cache-Control");
          assert.equal(value, "no-store");
          return this;
        },

        status(value) {
          code = value;
          return this;
        },

        json(value) {
          response = plain(value);
          return this;
        }
      }
    );

    return { code, response };
  }

  return {
    token,
    previous,
    current,
    request,
    state: () => plain(stored),
    writes: () => writes,
    change(fn) { fn(stored); },
    failWrite(value) { failWrite = value; }
  };
}

test(
  "HOME-04B3B.3: conserva rutas y recibo anteriores",
  () => {
    assert.match(
      source,
      /app\.patch\("\/api\/library\/:id"/
    );

    assert.match(
      source,
      /app\.delete\("\/api\/library\/:id"/
    );

    assert.match(
      source,
      /return res\.json\(\{ item: next, undoReceipt \}\);/
    );

    assert.match(
      source,
      /_libraryUndoReceiptStore\.issue\(/
    );
  }
);

test(
  "HOME-04B3B.3: restaura snapshot y elimina solo los IDs autorizados",
  () => {
    const f = fixture();
    const before = f.state();

    const result = f.request({
      extra: {
        consumptionIds: ["old-c", "independent-c"],
        previousItem: {
          progress: 99
        }
      }
    });

    assert.equal(result.code, 200);
    assert.equal(result.response.ok, true);
    assert.equal(f.writes(), 1);

    const after = f.state();
    const restored = after.users.owner.library[0];

    const comparable = {
      ...restored,
      updatedAt: f.previous.updatedAt
    };

    assert.deepEqual(comparable, f.previous);

    assert.ok(
      Date.parse(restored.updatedAt) >
      Date.parse(f.current.updatedAt)
    );

    assert.deepEqual(
      after.users.owner.activities.map(x => x.id),
      ["old-a", "independent-a", "new-a"]
    );

    assert.deepEqual(
      after.users.owner.consumptionHistory.map(x => x.id),
      ["old-c", "independent-c", "new-c"]
    );

    assert.deepEqual(
      after.users.owner.notifications.map(x => x.id),
      ["old-n", "new-n"]
    );

    assert.deepEqual(
      result.response.removed,
      {
        activities: 1,
        consumption: 1,
        notifications: 1
      }
    );

    assert.deepEqual(
      after.users.other,
      before.users.other
    );
  }
);

test(
  "HOME-04B3B.3: rechaza token ajeno, manipulado y contenido modificado",
  () => {
    const f = fixture();
    const before = f.state();

    assert.equal(
      f.request({ userId: "other" }).code,
      409
    );

    const forged =
      (f.token[0] === "a" ? "b" : "a") +
      f.token.slice(1);

    assert.equal(
      f.request({ suppliedToken: forged }).code,
      409
    );

    assert.equal(
      f.request({ suppliedToken: null }).code,
      409
    );

    assert.equal(
      f.request({ itemId: "other-item" }).code,
      409
    );

    assert.equal(f.writes(), 0);
    assert.deepEqual(f.state(), before);

    f.change(db => {
      db.users.owner.library[0].meta.pagesRead = 70;
    });

    const changed = f.state();

    assert.equal(f.request().code, 409);
    assert.equal(f.writes(), 0);
    assert.deepEqual(f.state(), changed);
  }
);

test(
  "HOME-04B3B.3: no introduce duplicados ni modifica datos ante conflicto",
  () => {
    const f = fixture();

    f.change(db => {
      db.users.owner.library.push({
        ...plain(f.previous),
        id: "duplicate-item"
      });
    });

    const before = f.state();

    assert.equal(f.request().code, 409);
    assert.equal(f.writes(), 0);
    assert.deepEqual(f.state(), before);
  }
);

test(
  "HOME-04B3B.3: fallo de escritura conserva token y exito impide reutilizarlo",
  () => {
    const f = fixture();
    const before = f.state();

    f.failWrite(true);

    assert.throws(
      () => f.request(),
      /qa_write_failed/
    );

    assert.equal(f.writes(), 0);
    assert.deepEqual(f.state(), before);

    f.failWrite(false);

    assert.equal(f.request().code, 200);
    assert.equal(f.writes(), 1);

    // Recuperar artificialmente la version previa a Deshacer
    // permite comprobar que el token realmente se consumio.
    f.change(db => {
      db.users.owner.library[0] = plain(f.current);
    });

    const after = f.state();

    assert.equal(f.request().code, 409);
    assert.equal(f.writes(), 1);
    assert.deepEqual(f.state(), after);
  }
);
