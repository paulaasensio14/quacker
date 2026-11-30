import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const root = new URL("../../", import.meta.url);

const read = path =>
  fs.readFileSync(new URL(path, root), "utf8");

const server = read("server/server.js");
const api = read("assets/js/data/api-client.js");

const plain = value =>
  JSON.parse(JSON.stringify(value));

function extract(source, first, last) {
  const start = source.indexOf(first);
  const end = source.indexOf(last, start + first.length);

  assert.ok(start >= 0 && end > start, first);

  return source.slice(start, end);
}

function fixture() {
  let stored = {
    users: {
      newUser: {
        ui: {
          homeOnboarding: {
            version: 1,
            status: "pending"
          },
          library: { filter: "all" }
        },
        library: []
      },

      oldUser: {
        ui: {},
        library: []
      },

      completedUser: {
        ui: {
          homeOnboarding: {
            version: 1,
            status: "completed",
            reason: "completed",
            completedAt: "2026-11-20T10:00:00Z"
          }
        },
        library: []
      },

      otherUser: {
        ui: {
          homeOnboarding: {
            version: 1,
            status: "pending"
          }
        }
      }
    }
  };

  let handler;
  let auth;
  let writes = 0;
  let failWrite = false;

  function requireAuth() {}

  const context = vm.createContext({
    Date,

    _requireAuth: requireAuth,

    _readDb: () => plain(stored),

    _getUserBucket: (db, id) =>
      db.users[id],

    _writeDb(db) {
      if (failWrite) {
        throw new Error("qa_write_failure");
      }

      stored = plain(db);
      writes++;
    },

    app: {
      patch(path, middleware, callback) {
        assert.equal(
          path,
          "/api/user/ui/home-onboarding"
        );

        auth = middleware;
        handler = callback;
      }
    }
  });

  vm.runInContext(
    extract(
      server,
      "function _skipHomeOnboarding(",
      'app.get(\n  "/api/user/ui/home-onboarding",'
    ),
    context
  );

  function call(userId, body) {
    const result = {
      status: 200,
      headers: {},
      body: null
    };

    const res = {
      status(code) {
        result.status = code;
        return res;
      },

      set(key, value) {
        result.headers[key] = value;
        return res;
      },

      json(value) {
        result.body = plain(value);
        return res;
      }
    };

    handler({
      session: { userId },
      body
    }, res);

    return result;
  }

  return {
    call,
    authenticated: auth === requireAuth,

    writes: () => writes,

    user: id => plain(stored.users[id]),

    variant: id => plain(
      context._buildHomeOnboardingState(
        stored.users[id]
      )
    ),

    setLibrary(id, library) {
      stored.users[id].library = library;
    },

    setWriteFailure(value) {
      failWrite = value;
    }
  };
}

function clientFixture({
  http = true,
  response = { variant: "habitual" },
  fail = false
} = {}) {
  const requests = [];

  const context = vm.createContext({
    _isHttp: () => http,

    async _httpJson(method, path, body) {
      requests.push({
        method,
        path,
        body: plain(body)
      });

      if (fail) {
        throw new Error("qa_network");
      }

      return response;
    }
  });

  vm.runInContext(
    extract(
      api,
      "  async function skipHomeOnboarding(",
      "  // NEW-01: estado de bienvenida"
    ),
    context
  );

  return {
    requests,

    skip: async () =>
      plain(await context.skipHomeOnboarding())
  };
}

test(
  "NEW-01B: conserva registro y lectura de bienvenida",
  () => {
    assert.match(
      server,
      /function _createRegisteredUser\(/
    );

    assert.match(
      server,
      /function _buildHomeOnboardingState\(/
    );

    assert.match(
      api,
      /async function getHomeOnboardingState\(/
    );
  }
);

test(
  "NEW-01B: salida permanente con Biblioteca vacia y aislamiento por cuenta",
  () => {
    const f = fixture();

    assert.equal(f.authenticated, true);

    const otherBefore = f.user("otherUser");

    const result = f.call("newUser", {
      action: "skip",

      // Un identificador enviado por el cliente
      // no puede cambiar otra cuenta.
      userId: "otherUser",
      status: "pending"
    });

    assert.equal(result.status, 200);

    assert.equal(
      result.headers["Cache-Control"],
      "no-store"
    );

    assert.deepEqual(
      result.body,
      { variant: "habitual" }
    );

    const user = f.user("newUser");

    assert.equal(
      user.ui.homeOnboarding.status,
      "completed"
    );

    assert.equal(
      user.ui.homeOnboarding.reason,
      "skipped"
    );

    assert.ok(Number.isFinite(
      new Date(
        user.ui.homeOnboarding.completedAt
      ).getTime()
    ));

    assert.deepEqual(
      user.ui.library,
      { filter: "all" }
    );

    assert.deepEqual(
      f.user("otherUser"),
      otherBefore
    );

    assert.equal(f.writes(), 1);

    f.setLibrary("newUser", [
      { id: "qa-content" }
    ]);

    assert.deepEqual(
      f.variant("newUser"),
      { variant: "habitual" }
    );

    f.setLibrary("newUser", []);

    assert.deepEqual(
      f.variant("newUser"),
      { variant: "habitual" }
    );
  }
);

test(
  "NEW-01B: accion idempotente y cuentas habituales protegidas",
  () => {
    const f = fixture();

    const old = f.user("oldUser");
    const completed = f.user("completedUser");

    for (const id of ["oldUser", "completedUser"]) {
      assert.deepEqual(
        f.call(id, { action: "skip" }).body,
        { variant: "habitual" }
      );
    }

    assert.equal(f.writes(), 0);
    assert.deepEqual(f.user("oldUser"), old);

    assert.deepEqual(
      f.user("completedUser"),
      completed
    );

    f.call("newUser", { action: "skip" });

    const skipped = f.user("newUser");

    f.call("newUser", { action: "skip" });
    f.call("newUser", { action: "skip" });

    assert.deepEqual(
      f.user("newUser"),
      skipped
    );

    assert.equal(f.writes(), 1);
  }
);

test(
  "NEW-01B: reactivacion denegada y escritura fallida sin confirmacion",
  () => {
    const f = fixture();

    for (const body of [
      undefined,
      null,
      {},
      { action: "reset" },
      { action: "pending" },
      { status: "pending" },
      { action: "completed" }
    ]) {
      const response = f.call("newUser", body);

      assert.equal(response.status, 400);

      assert.equal(
        response.body.error,
        "invalid_home_onboarding_action"
      );
    }

    assert.equal(f.writes(), 0);

    f.setWriteFailure(true);

    assert.throws(
      () => f.call("newUser", { action: "skip" }),
      /qa_write_failure/
    );

    assert.deepEqual(
      f.variant("newUser"),
      { variant: "new" }
    );

    assert.equal(f.writes(), 0);

    f.setWriteFailure(false);

    f.call("newUser", { action: "skip" });

    assert.equal(
      f.call("newUser", { action: "reset" }).status,
      400
    );

    assert.deepEqual(
      f.variant("newUser"),
      { variant: "habitual" }
    );
  }
);

test(
  "NEW-01B: cliente solo confirma la salida autorizada por el servidor",
  async () => {
    const local = clientFixture({ http: false });

    assert.deepEqual(
      await local.skip(),
      { variant: "habitual" }
    );

    assert.equal(local.requests.length, 0);

    const http = clientFixture();

    assert.deepEqual(
      await http.skip(),
      { variant: "habitual" }
    );

    assert.deepEqual(
      http.requests,
      [{
        method: "PATCH",
        path: "/user/ui/home-onboarding",
        body: { action: "skip" }
      }]
    );

    for (const response of [
      null,
      {},
      { variant: "new" },
      { variant: "invalid" }
    ]) {
      const invalid = clientFixture({ response });

      await assert.rejects(
        () => invalid.skip(),
        /invalid_home_onboarding_skip_response/
      );
    }

    const offline = clientFixture({ fail: true });

    await assert.rejects(
      () => offline.skip(),
      /qa_network/
    );

    assert.match(
      api,
      /\n\s+skipHomeOnboarding,\n/
    );
  }
);
