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

function extract(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker);

  const end = source.indexOf(
    endMarker,
    start + startMarker.length
  );

  assert.ok(
    start >= 0 && end > start,
    startMarker
  );

  return source.slice(start, end);
}

function registrationFixture() {
  const context = vm.createContext({
    _uid: () => "qa-new-user",

    createUniqueAccountHandle: () => "@qa_new_user",

    normalizeProfilePrivacy: () => ({}),
    normalizeFavorites: () => ({}),
    normalizeFollowing: () => [],
    normalizeBlockedUserIds: () => [],
    normalizeFollowRequests: () => [],
    normalizeRecommendations: () => [],

    _normalizeExploreUiState: () => ({}),
    _normalizeLibraryUiState: () => ({}),
    _normalizeListsUiState: () => ({}),
    normalizeWhatsNewUiState: () => ({})
  });

  vm.runInContext(
    extract(
      server,
      "function _createRegisteredUser(",
      'app.post(\n  "/api/auth/email-verification/confirm",'
    ),
    context
  );

  return context;
}

function endpointFixture(users) {
  let handler;
  let middleware;
  let writes = 0;

  function requireAuth() {}

  const db = { users };

  const context = vm.createContext({
    _requireAuth: requireAuth,

    _readDb: () => db,

    _getUserBucket: (data, id) =>
      data.users[id],

    _writeDb() {
      writes++;
    },

    app: {
      get(path, auth, callback) {
        assert.equal(
          path,
          "/api/user/ui/home-onboarding"
        );

        middleware = auth;
        handler = callback;
      }
    }
  });

  vm.runInContext(
    extract(
      server,
      "function _buildHomeOnboardingState(",
      'app.get("/api/user/ui/whats-new",'
    ),
    context
  );

  function get(id) {
    const result = {
      headers: {},
      body: null
    };

    const res = {
      set(key, value) {
        result.headers[key] = value;
        return res;
      },

      json(value) {
        result.body = plain(value);
        return res;
      }
    };

    handler(
      {
        session: { userId: id },

        // No debe utilizar un identificador ajeno
        // enviado por el cliente.
        query: { userId: "qa-other" },

        body: { userId: "qa-other" }
      },
      res
    );

    return result;
  }

  return {
    get,
    authenticated: middleware === requireAuth,
    writes: () => writes,

    build: bucket =>
      plain(context._buildHomeOnboardingState(bucket))
  };
}

function clientFixture({
  http = true,
  response = { variant: "new" },
  fail = false
} = {}) {
  const requests = [];

  const context = vm.createContext({
    _isHttp: () => http,

    async _httpJson(method, path) {
      requests.push({ method, path });

      if (fail) {
        throw new Error("qa_network");
      }

      return response;
    }
  });

  vm.runInContext(
    extract(
      api,
      "  async function getHomeOnboardingState(",
      "  async function getWhatsNewUIState()"
    ),
    context
  );

  return {
    requests,

    get: async () =>
      plain(await context.getHomeOnboardingState())
  };
}

test(
  "NEW-01: conserva registro verificado y preferencias anteriores",
  () => {
    assert.match(
      server,
      /function _createRegisteredUser\(/
    );

    assert.ok(
      server.includes(
        '"/api/auth/email-verification/confirm"'
      )
    );

    assert.ok(
      server.includes("commitVerifiedRegistration")
    );

    assert.match(
      api,
      /async function getWhatsNewUIState\(\)/
    );
  }
);

test(
  "NEW-01: solo las nuevas cuentas reciben bienvenida",
  () => {
    const context = registrationFixture();

    const existing = {
      profile: {
        id: "qa-existing"
      },
      library: [],
      ui: {}
    };

    const db = {
      users: {
        "qa-existing": plain(existing)
      }
    };

    const id = context._createRegisteredUser(
      db,
      {
        email: "qa@example.test",
        name: "QA Usuario",
        language: "es",
        passwordSalt: "qa-salt",
        passwordHash: "qa-hash"
      }
    );

    assert.equal(id, "qa-new-user");

    const created = plain(db.users[id]);

    assert.deepEqual(
      created.ui.homeOnboarding,
      {
        version: 1,
        status: "pending"
      }
    );

    assert.deepEqual(created.library, []);

    assert.deepEqual(
      plain(db.users["qa-existing"]),
      existing
    );

    const bucketCode = extract(
      server,
      "function _getUserBucket(",
      "// ===== API BASE ====="
    );

    assert.doesNotMatch(
      bucketCode,
      /homeOnboarding\s*:/
    );
  }
);

test(
  "NEW-01: variante por cuenta sin depender de Biblioteca",
  () => {
    const users = {
      "qa-new": {
        ui: {
          homeOnboarding: {
            version: 1,
            status: "pending"
          }
        },
        library: []
      },

      "qa-old": {
        ui: {},
        library: []
      },

      "qa-completed": {
        ui: {
          homeOnboarding: {
            version: 1,
            status: "completed"
          }
        },
        library: []
      },

      "qa-other": {
        ui: {
          homeOnboarding: {
            version: 1,
            status: "pending"
          }
        },
        library: []
      }
    };

    const original = plain(users);
    const f = endpointFixture(users);

    assert.equal(f.authenticated, true);

    assert.deepEqual(
      f.get("qa-new").body,
      { variant: "new" }
    );

    assert.equal(
      f.get("qa-new").headers["Cache-Control"],
      "no-store"
    );

    assert.deepEqual(
      f.get("qa-old").body,
      { variant: "habitual" }
    );

    assert.deepEqual(
      f.get("qa-completed").body,
      { variant: "habitual" }
    );

    assert.deepEqual(users, original);

    users["qa-new"].library = Array.from(
      { length: 10 },
      (_, index) => ({ id: String(index) })
    );

    assert.deepEqual(
      f.get("qa-new").body,
      { variant: "new" }
    );

    for (const invalid of [
      undefined,
      null,
      {},
      { version: 1, status: true },
      { version: 2, status: "pending" }
    ]) {
      assert.deepEqual(
        f.build({
          ui: {
            homeOnboarding: invalid
          }
        }),
        { variant: "habitual" }
      );
    }

    assert.equal(f.writes(), 0);
  }
);

test(
  "NEW-01: transporte estricto y modo local habitual",
  async () => {
    const local = clientFixture({
      http: false
    });

    assert.deepEqual(
      await local.get(),
      { variant: "habitual" }
    );

    assert.equal(local.requests.length, 0);

    const http = clientFixture();

    assert.deepEqual(
      await http.get(),
      { variant: "new" }
    );

    assert.deepEqual(
      http.requests,
      [
        {
          method: "GET",
          path: "/user/ui/home-onboarding"
        }
      ]
    );

    const existing = clientFixture({
      response: {
        variant: "habitual",
        unexpected: "qa"
      }
    });

    assert.deepEqual(
      await existing.get(),
      { variant: "habitual" }
    );

    const malformed = clientFixture({
      response: { variant: "invalid" }
    });

    await assert.rejects(
      () => malformed.get(),
      /invalid_home_onboarding_response/
    );

    const failed = clientFixture({
      fail: true
    });

    await assert.rejects(
      () => failed.get(),
      /qa_network/
    );

    assert.match(
      api,
      /\n\s+getHomeOnboardingState,\n/
    );
  }
);
