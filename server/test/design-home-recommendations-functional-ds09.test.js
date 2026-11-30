import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { areUsersBlocked } from "../lib/user-blocks.js";

const root = new URL("../../", import.meta.url);

const read = path =>
  fs.readFileSync(new URL(path, root), "utf8");

const api = read("assets/js/data/api-client.js");
const server = read("server/server.js");

const clone = value =>
  JSON.parse(JSON.stringify(value));

function recommendation(id, extra = {}) {
  return {
    id,
    fromUserId: "sender",
    contentType: "pelicula",
    source: "tmdb",
    externalId: "603",
    itemSnapshot: {
      title: "QA Matrix",
      cover: "https://example.test/poster.jpg"
    },
    message: "QA recommendation",
    createdAt: "2026-11-28T12:00:00.000Z",
    status: "pending",
    sender: {
      name: "QA Sender",
      username: "qa_sender",
      email: "private@example.test"
    },
    ...extra
  };
}

function clientFixture({
  http = true,
  response = { recommendations: [] },
  fail = false
} = {}) {
  const start = api.indexOf(
    "  function _buildHomeRecommendations("
  );

  const end = api.indexOf(
    "  async function getRecommendations()",
    start
  );

  assert.ok(start >= 0 && end > start);

  const requests = [];

  const context = vm.createContext({
    Date,

    _isHttp: () => http,

    async _httpJson(method, path) {
      requests.push({ method, path });

      if (fail) {
        throw new Error("qa_network_error");
      }

      return response;
    }
  });

  vm.runInContext(api.slice(start, end), context);

  return {
    requests,

    build: entries =>
      clone(context._buildHomeRecommendations(entries)),

    load: async () =>
      clone(await context.getHomeRecommendations())
  };
}

function serverFixture() {
  const db = {
    users: {
      owner: {
        profile: { name: "QA Owner" },
        blockedUserIds: [],
        recommendations: [
          recommendation("rec-1"),
          recommendation("rec-2", {
            fromUserId: "missing"
          }),
          recommendation("rec-3", {
            status: "dismissed"
          })
        ]
      },
      sender: {
        profile: {
          name: "QA Sender",
          username: "qa_sender"
        },
        blockedUserIds: []
      }
    }
  };

  const routes = new Map();

  let writes = 0;
  let resolutions = 0;

  const getStart = server.indexOf(
    'app.get(\n  "/api/user/recommendations",'
  );

  const helperStart = server.indexOf(
    "function _canAccessReceivedRecommendation("
  );

  const start = helperStart >= 0
    ? helperStart
    : getStart;

  const end = server.indexOf(
    'app.post(\n  "/api/user/recommendations/:username",',
    start
  );

  assert.ok(start >= 0 && end > start);

  const context = vm.createContext({
    Date,
    areUsersBlocked,

    _requireAuth() {},

    app: {
      get(path, middleware, handler) {
        routes.set("GET", handler);
      },

      patch(path, middleware, handler) {
        routes.set("PATCH", handler);
      }
    },

    _readDb: () => db,

    _getUserBucket: (data, id) => data.users[id],

    _writeDb() {
      writes++;
    },

    normalizePublicIdentity: profile => profile,

    resolveRecommendation(entries, id, status) {
      resolutions++;

      const found = entries.find(entry => entry.id === id);

      if (!found) {
        return {
          ok: false,
          error: "recommendation_not_found"
        };
      }

      return {
        ok: true,
        recommendation: {
          ...found,
          status
        },
        recommendations: entries
      };
    }
  });

  vm.runInContext(server.slice(start, end), context);

  function call(method, id = "rec-1") {
    const result = {
      status: 200,
      body: null
    };

    const res = {
      status(code) {
        result.status = code;
        return res;
      },

      json(body) {
        result.body = clone(body);
        return res;
      }
    };

    routes.get(method)({
      session: { userId: "owner" },
      params: { id },
      body: { status: "dismissed" }
    }, res);

    return result;
  }

  return {
    db,
    call,
    writes: () => writes,
    resolutions: () => resolutions
  };
}

test(
  "HOME-07A: conserva bandeja, resolucion y envio existentes",
  () => {
    assert.match(api, /async function getRecommendations\(\)/);
    assert.match(api, /async function resolveRecommendation\(/);

    assert.ok(
      server.includes('"/api/user/recommendations/:username"')
    );

    assert.ok(server.includes("friendship_required"));
  }
);

test(
  "HOME-07A: solo recomendaciones pendientes validas y datos publicos",
  () => {
    const f = clientFixture();

    const rows = f.build([
      recommendation("older", {
        createdAt: "2026-11-27T12:00:00Z"
      }),

      recommendation("newer"),
      recommendation("newer"),

      recommendation("resolved", {
        status: "added"
      }),

      recommendation("invalid", {
        createdAt: "invalid"
      }),

      recommendation("unknown", {
        contentType: "other"
      }),

      recommendation("no-sender", {
        sender: {}
      }),

      recommendation("no-title", {
        itemSnapshot: { title: "" }
      })
    ]);

    assert.deepEqual(
      rows.map(row => row.id),
      ["newer", "older"]
    );

    assert.equal(rows[0].title, "QA Matrix");
    assert.equal(rows[0].sender.username, "qa_sender");

    assert.equal(
      Object.hasOwn(rows[0].sender, "email"),
      false
    );

    assert.throws(
      () => f.build(null),
      /invalid_home_recommendations_response/
    );
  }
);

test(
  "HOME-07A: transporte local no simula recomendaciones y HTTP distingue errores",
  async () => {
    const local = clientFixture({ http: false });

    assert.deepEqual(
      await local.load(),
      {
        supported: false,
        recommendations: []
      }
    );

    assert.equal(local.requests.length, 0);

    const http = clientFixture({
      response: {
        recommendations: [
          recommendation("rec-1")
        ]
      }
    });

    const data = await http.load();

    assert.equal(data.supported, true);
    assert.equal(data.recommendations.length, 1);

    assert.deepEqual(
      http.requests,
      [{
        method: "GET",
        path: "/user/recommendations"
      }]
    );

    const malformed = clientFixture({
      response: { unexpected: true }
    });

    await assert.rejects(
      () => malformed.load(),
      /invalid_home_recommendations_response/
    );

    const offline = clientFixture({ fail: true });

    await assert.rejects(
      () => offline.load(),
      /qa_network_error/
    );

    assert.match(api, /\n\s+getHomeRecommendations,\n/);
  }
);

test(
  "HOME-07A: bandeja excluye bloqueos en ambos sentidos y remitentes inexistentes",
  () => {
    const f = serverFixture();

    assert.deepEqual(
      f.call("GET").body.recommendations.map(
        entry => entry.id
      ),
      ["rec-1"]
    );

    f.db.users.owner.blockedUserIds = ["sender"];

    assert.deepEqual(
      f.call("GET").body.recommendations,
      []
    );

    f.db.users.owner.blockedUserIds = [];
    f.db.users.sender.blockedUserIds = ["owner"];

    assert.deepEqual(
      f.call("GET").body.recommendations,
      []
    );

    assert.equal(f.writes(), 0);
    assert.equal(
      f.db.users.owner.recommendations.length,
      3
    );
  }
);

test(
  "HOME-07A: no se resuelven recomendaciones bloqueadas ni de remitentes inexistentes",
  () => {
    const f = serverFixture();

    f.db.users.owner.blockedUserIds = ["sender"];

    const blocked = f.call("PATCH");

    assert.equal(blocked.status, 404);
    assert.equal(
      blocked.body.error,
      "recommendation_not_found"
    );

    f.db.users.owner.blockedUserIds = [];
    f.db.users.sender.blockedUserIds = ["owner"];

    assert.equal(f.call("PATCH").status, 404);

    assert.equal(
      f.call("PATCH", "rec-2").status,
      404
    );

    assert.equal(f.writes(), 0);
    assert.equal(f.resolutions(), 0);

    f.db.users.sender.blockedUserIds = [];

    const allowed = f.call("PATCH");

    assert.equal(allowed.status, 200);
    assert.equal(f.writes(), 1);
    assert.equal(f.resolutions(), 1);
  }
);
