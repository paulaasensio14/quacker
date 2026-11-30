import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const root = new URL("../../", import.meta.url);

const read = path =>
  fs.readFileSync(new URL(path, root), "utf8");

const server = read("server/server.js");
const client = read("assets/js/data/api-client.js");

const plain = value =>
  JSON.parse(JSON.stringify(value));

function extract(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker);

  assert.ok(start >= 0, startMarker);

  const end = source.indexOf(
    endMarker,
    start + startMarker.length
  );

  assert.ok(end > start, endMarker);

  return source.slice(start, end);
}

function response() {
  return {
    statusCode: 200,
    headers: {},
    body: null,

    status(value) {
      this.statusCode = value;
      return this;
    },

    set(key, value) {
      this.headers[key] = value;
      return this;
    },

    json(value) {
      this.body = plain(value);
      return this;
    }
  };
}

function fixture() {
  let stored = {
    users: {
      a: {
        profile: { id: "a" },
        library: [],
        privacy: {
          profile: false,
          profileVisibility: "hidden",
          activity: false
        },
        ui: {
          homeOnboarding: {
            version: 1,
            status: "pending"
          }
        }
      },

      b: {
        profile: { id: "b" },
        library: [],
        privacy: {},
        ui: {
          homeOnboarding: {
            version: 1,
            status: "pending"
          }
        }
      },

      old: {
        library: [],
        privacy: {},
        ui: {}
      },

      skipped: {
        library: [],
        privacy: {},
        ui: {
          homeOnboarding: {
            version: 1,
            status: "completed",
            reason: "skipped"
          }
        }
      }
    }
  };

  let writes = 0;
  let failWrite = false;

  let hydrate = async ({ meta }) => meta;

  const routes = new Map();

  const requireAuth = () => {};

  const register = method =>
    (path, auth, handler) => {
      assert.equal(auth, requireAuth);
      routes.set(`${method} ${path}`, handler);
    };

  const context = vm.createContext({
    _requireAuth: requireAuth,

    _readDb: () => structuredClone(stored),

    _writeDb(db) {
      if (failWrite) {
        throw new Error("qa_write_failed");
      }

      writes += 1;
      stored = structuredClone(db);
    },

    _getUserBucket: (db, id) =>
      db.users[id],

    PROFILE_VISIBILITIES: [
      "public",
      "followers",
      "friends",
      "hidden"
    ],

    normalizeProfilePrivacy(value) {
      return { ...value };
    },

    hydrateLibraryImportMeta: args =>
      hydrate(args),

    getTmdbDetail: async () => ({}),

    _addLibraryItem(bucket, data) {
      if (!data.externalId || !data.title) {
        return { ok: false };
      }

      const existing = bucket.library.find(
        item =>
          item.externalId === data.externalId
      );

      if (existing) {
        return {
          ok: true,
          alreadyExists: true,
          item: existing
        };
      }

      const item = {
        ...data,
        id: String(data.externalId)
      };

      bucket.library.push(item);

      return {
        ok: true,
        alreadyExists: false,
        item
      };
    },

    app: {
      get: register("GET"),
      post: register("POST"),
      patch: register("PATCH")
    }
  });

  const execute = source =>
    vm.runInContext(source, context);

  execute(
    extract(
      server,
      'app.patch("/api/user/privacy",',
      'app.get("/api/user/favorites",'
    )
  );

  execute(
    extract(
      server,
      'app.post(\n  "/api/library/import/confirm",',
      'app.post(\n  "/api/library",'
    )
  );

  function loadSteps() {
    execute(
      extract(
        server,
        "// NEW-03A: estado real de primeros pasos.",
        "// NEW-01B: salida voluntaria"
      )
    );
  }

  async function call(method, path, id, body) {
    const route = routes.get(`${method} ${path}`);

    assert.equal(typeof route, "function");

    const res = response();

    await route(
      {
        session: { userId: id },
        body
      },
      res
    );

    return res;
  }

  return {
    loadSteps,

    steps: id => call(
      "GET",
      "/api/user/ui/home-onboarding/steps",
      id
    ),

    privacy: (id, body) => call(
      "PATCH",
      "/api/user/privacy",
      id,
      body
    ),

    import: (id, rows) => call(
      "POST",
      "/api/library/import/confirm",
      id,
      { rows }
    ),

    user: id =>
      structuredClone(stored.users[id]),

    mutate(id, operation) {
      operation(stored.users[id]);
    },

    writes: () => writes,

    failWrite(value) {
      failWrite = value;
    },

    hydrate(value) {
      hydrate = value;
    }
  };
}

function row(id) {
  return {
    status: "matched",
    match: {
      title: `QA ${id}`,
      type: "pelicula",
      source: "tmdb",
      externalId: String(id)
    },
    data: {}
  };
}

test(
  "NEW-03A: estado inicial real y lectura sin escrituras",
  async () => {
    const f = fixture();

    f.loadSteps();

    const result = await f.steps("a");

    assert.equal(result.statusCode, 200);

    assert.equal(
      result.headers["Cache-Control"],
      "no-store"
    );

    assert.deepEqual(result.body, {
      variant: "new",
      steps: {
        email: true,
        library: false,
        import: false,
        privacy: false
      },
      libraryCount: 0,
      completed: 1,
      total: 4,
      requiredComplete: false
    });

    for (const id of ["old", "skipped"]) {
      assert.deepEqual(
        (await f.steps(id)).body,
        { variant: "habitual" }
      );
    }

    assert.equal(f.writes(), 0);
  }
);

test(
  "NEW-03A: cinco titulos reales y progreso recalculado",
  async () => {
    const f = fixture();

    f.loadSteps();

    f.mutate("a", user => {
      user.library = Array.from(
        { length: 4 },
        (_, index) => ({
          id: String(index)
        })
      );
    });

    assert.equal(
      (await f.steps("a")).body.steps.library,
      false
    );

    f.mutate("a", user => {
      user.library.push({ id: "fifth" });
    });

    const completed = (await f.steps("a")).body;

    assert.equal(completed.libraryCount, 5);
    assert.equal(completed.steps.library, true);
    assert.equal(completed.completed, 2);

    f.mutate("a", user => {
      user.library.pop();
    });

    const afterDelete = (await f.steps("a")).body;

    assert.equal(afterDelete.libraryCount, 4);
    assert.equal(afterDelete.steps.library, false);
    assert.equal(f.writes(), 0);
  }
);

test(
  "NEW-03A: privacidad valida incluso sin cambios",
  async () => {
    const f = fixture();

    const result = await f.privacy("a", {
      profileVisibility: "hidden",
      activity: false
    });

    assert.equal(result.statusCode, 200);

    assert.equal(
      f.user("a").ui.homeOnboarding.privacyReviewed,
      true
    );

    assert.equal(
      f.user("b").ui.homeOnboarding.privacyReviewed,
      undefined
    );

    assert.equal(
      f.user("a").privacy.profileVisibility,
      "hidden"
    );

    assert.equal(f.writes(), 1);
  }
);

test(
  "NEW-03A: privacidad invalida o fallida no completa tareas",
  async () => {
    const f = fixture();

    for (const body of [
      {},
      { profileVisibility: "invalid" },
      { activity: "true" },
      { privacyReviewed: true }
    ]) {
      assert.equal(
        (await f.privacy("a", body)).statusCode,
        400
      );
    }

    assert.equal(f.writes(), 0);

    f.failWrite(true);

    await assert.rejects(
      f.privacy("a", {
        profileVisibility: "hidden"
      }),
      /qa_write_failed/
    );

    assert.equal(
      f.user("a").ui.homeOnboarding.privacyReviewed,
      undefined
    );
  }
);

test(
  "NEW-03A: solo una importacion efectiva completa su tarea",
  async () => {
    const f = fixture();

    await f.import("a", []);

    await f.import("a", [{
      status: "unmatched"
    }]);

    await f.import("a", [{
      status: "matched"
    }]);

    assert.equal(f.writes(), 0);

    assert.equal(
      f.user("a").ui.homeOnboarding.importCompleted,
      undefined
    );

    const result = await f.import("a", [
      row(100)
    ]);

    assert.equal(result.body.summary.imported, 1);

    assert.equal(
      f.user("a").ui.homeOnboarding.importCompleted,
      true
    );

    assert.equal(f.user("a").library.length, 1);

    const repeated = await f.import("a", [
      row(100)
    ]);

    assert.equal(repeated.body.summary.imported, 0);
    assert.equal(repeated.body.summary.duplicate, 1);
    assert.equal(f.writes(), 1);

    assert.equal(
      f.user("b").ui.homeOnboarding.importCompleted,
      undefined
    );
  }
);

test(
  "NEW-03A: importacion fallida sin confirmacion ficticia",
  async () => {
    const f = fixture();

    f.failWrite(true);

    await assert.rejects(
      f.import("a", [row(200)]),
      /qa_write_failed/
    );

    assert.equal(f.user("a").library.length, 0);

    assert.equal(
      f.user("a").ui.homeOnboarding.importCompleted,
      undefined
    );
  }
);

test(
  "NEW-03A: importacion concurrente conserva privacidad y otras cuentas",
  async () => {
    const f = fixture();

    let release;
    let started;

    const entered = new Promise(resolve => {
      started = resolve;
    });

    f.hydrate(({ meta }) =>
      new Promise(resolve => {
        release = () => resolve(meta);
        started();
      })
    );

    const pending = f.import("a", [
      row(300)
    ]);

    await entered;

    await f.privacy("a", {
      profileVisibility: "followers"
    });

    await f.privacy("b", {
      profileVisibility: "friends"
    });

    f.mutate("a", user => {
      user.library.push({
        id: "concurrent",
        externalId: "999"
      });
    });

    release();

    await pending;

    const a = f.user("a");
    const b = f.user("b");

    assert.equal(
      a.privacy.profileVisibility,
      "followers"
    );

    assert.equal(
      a.ui.homeOnboarding.privacyReviewed,
      true
    );

    assert.equal(
      a.ui.homeOnboarding.importCompleted,
      true
    );

    assert.equal(a.library.length, 2);

    assert.equal(
      b.privacy.profileVisibility,
      "friends"
    );

    assert.equal(
      b.ui.homeOnboarding.privacyReviewed,
      true
    );
  }
);

test(
  "NEW-03A: una importacion antigua no reactiva bienvenida descartada",
  async () => {
    const f = fixture();

    let release;
    let started;

    const entered = new Promise(resolve => {
      started = resolve;
    });

    f.hydrate(({ meta }) =>
      new Promise(resolve => {
        release = () => resolve(meta);
        started();
      })
    );

    const pending = f.import("a", [
      row(400)
    ]);

    await entered;

    f.mutate("a", user => {
      user.ui.homeOnboarding = {
        version: 1,
        status: "completed",
        reason: "skipped",
        completedAt: "2026-11-29T10:00:00Z"
      };
    });

    const skipped = f.user("a").ui.homeOnboarding;

    release();

    await pending;

    assert.deepEqual(
      f.user("a").ui.homeOnboarding,
      skipped
    );

    assert.equal(f.user("a").library.length, 1);
  }
);

test(
  "NEW-03A: cuentas habituales sin nuevos marcadores",
  async () => {
    const f = fixture();

    for (const id of ["old", "skipped"]) {
      const before = f.user(id).ui;

      await f.privacy(id, {
        profileVisibility: "hidden"
      });

      await f.import(id, [
        row(500)
      ]);

      assert.deepEqual(f.user(id).ui, before);
      assert.equal(f.user(id).library.length, 1);
    }
  }
);

test(
  "NEW-03A: importacion opcional no bloquea tareas requeridas",
  async () => {
    const f = fixture();

    f.loadSteps();

    f.mutate("a", user => {
      user.library = Array.from(
        { length: 5 },
        (_, index) => ({
          id: String(index)
        })
      );
    });

    await f.privacy("a", {
      profileVisibility: "hidden"
    });

    const result = (await f.steps("a")).body;

    assert.equal(result.completed, 3);
    assert.equal(result.total, 4);
    assert.equal(result.steps.import, false);
    assert.equal(result.requiredComplete, true);

    await f.import("a", [
      row(600)
    ]);

    const all = (await f.steps("a")).body;

    assert.equal(all.completed, 4);
    assert.equal(all.requiredComplete, true);
  }
);

function clientFixture({
  http = true,
  result,
  error
} = {}) {
  const requests = [];

  const context = vm.createContext({
    _isHttp: () => http,

    _httpJson: async (method, path) => {
      requests.push({ method, path });

      if (error) throw error;

      return result;
    }
  });

  vm.runInContext(
    extract(
      client,
      "async function getHomeOnboardingSteps(",
      "async function getWhatsNewUIState("
    ),
    context
  );

  return {
    get: async () =>
      plain(
        await context.getHomeOnboardingSteps()
      ),

    requests
  };
}

test(
  "NEW-03A: transporte HTTP estricto y modo local habitual",
  async () => {
    const local = clientFixture({
      http: false
    });

    assert.deepEqual(
      await local.get(),
      { variant: "habitual" }
    );

    assert.equal(local.requests.length, 0);

    const expected = {
      variant: "new",
      steps: {
        email: true,
        library: false,
        import: false,
        privacy: false
      },
      libraryCount: 0,
      completed: 1,
      total: 4,
      requiredComplete: false
    };

    const remote = clientFixture({
      result: expected
    });

    assert.deepEqual(
      await remote.get(),
      expected
    );

    assert.deepEqual(remote.requests, [{
      method: "GET",
      path: "/user/ui/home-onboarding/steps"
    }]);

    for (const invalid of [
      null,
      {},
      { variant: "new" },
      { ...expected, completed: 4 },
      { ...expected, libraryCount: 5 },
      { ...expected, requiredComplete: true },
      { ...expected, total: 3 },
      {
        ...expected,
        steps: {
          ...expected.steps,
          privacy: "true"
        }
      }
    ]) {
      await assert.rejects(
        clientFixture({
          result: invalid
        }).get(),
        /invalid_home_onboarding_steps_response/
      );
    }

    await assert.rejects(
      clientFixture({
        error: new Error("qa_network_failure")
      }).get(),
      /qa_network_failure/
    );
  }
);
