import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const source = fs.readFileSync(
  new URL(
    "../../assets/js/app/home-lists-ui.js",
    import.meta.url
  ),
  "utf8"
);

function extract(name) {
  const lines = source.split(/\r?\n/);

  const pattern = new RegExp(
    `^([ \\t]*)(?:async )?function ${name}\\(`
  );

  const start = lines.findIndex(line =>
    pattern.test(line)
  );

  assert.ok(start >= 0, name);

  const indent = lines[start].match(pattern)[1];

  const end = lines.findIndex(
    (line, index) =>
      index > start &&
      line.trimEnd() === `${indent}}`
  );

  assert.ok(end > start, name);

  return lines.slice(start, end + 1).join("\n");
}

function deferred() {
  let resolve;
  let reject;

  const promise = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });

  return { promise, resolve, reject };
}

const settle = () =>
  new Promise(resolve => setImmediate(resolve));

function fixture() {
  const button = { disabled: false };
  const feedback = { textContent: "" };

  let cleared = false;
  let continueLoads = 0;
  let dashboardLoads = 0;
  let stateReads = 0;
  let skipWrites = 0;

  const errors = [];

  const mount = {
    hidden: false,

    querySelector(selector) {
      if (cleared) return null;

      if (selector === "#ds09WelcomeSkip") {
        return button;
      }

      if (selector === ".ds09-welcome-feedback") {
        return feedback;
      }

      return null;
    },

    replaceChildren() {
      cleared = true;
    }
  };

  const habitual = { hidden: true };

  const active = {
    classList: {
      contains: name => name === "is-active"
    }
  };

  const status = { hidden: true };

  const context = vm.createContext({
    homeWelcomeExited: false,
    homeWelcomeSkipBusy: false,
    homeCurrentVariant: "new",
    homeWelcomeName: "QA",
    homeVariantGeneration: 0,
    homeStepsCache: {},
    __homeRefreshInFlight: false,
    __homeRefreshQueued: false,
    continueGrid: null,
    CONTINUE_LIMIT: 6,

    document: {
      querySelector(selector) {
        return selector === "#view-home"
          ? active
          : null;
      },

      getElementById() {
        return null;
      }
    },

    window: {
      I18n: {
        t: key => key
      }
    },

    console: {
      error(error) {
        errors.push(error);
      }
    },

    ApiClient: {
      async getHomeOnboardingState() {
        stateReads++;
        return { variant: "new" };
      },

      async skipHomeOnboarding() {
        skipWrites++;
        return { variant: "habitual" };
      }
    },

    homeVariantElements: () => ({
      habitual,
      mount,
      status
    }),

    homeStepsIsActive: () => true,

    invalidateHomeSteps() {},

    setHomeVariantStatus() {},

    renderHomeWelcomeVariant() {
      throw new Error("unexpected_welcome_render");
    },

    renderContinueSkeleton() {},
    renderBacklogSkeleton() {},

    async initContinueWatching() {
      continueLoads++;
    },

    async renderHomeDashboard() {
      dashboardLoads++;
    }
  });

  vm.runInContext(
    [
      "showHabitualHomeVariant",
      "resolveHomeVariant",
      "leaveHomeWelcome",
      "refreshHomeIfActive"
    ].map(extract).join("\n\n"),
    context
  );

  return {
    context,
    button,
    feedback,
    mount,
    habitual,
    errors,

    counts: () => ({
      continueLoads,
      dashboardLoads,
      stateReads,
      skipWrites
    })
  };
}

test("QA-DS09-03: estado habitual confirmado prevalece sobre bloqueo transitorio", async () => {
  const f = fixture();

  f.context.homeWelcomeExited = true;
  f.context.homeCurrentVariant = "habitual";
  f.context.homeWelcomeSkipBusy = true;

  assert.equal(
    await f.context.resolveHomeVariant(),
    true
  );

  assert.equal(f.counts().stateReads, 0);
});

test("QA-DS09-03: saltar carga inmediatamente el Inicio habitual", async () => {
  const f = fixture();

  assert.equal(
    await f.context.leaveHomeWelcome(),
    true
  );

  await settle();

  assert.equal(f.mount.hidden, true);
  assert.equal(f.habitual.hidden, false);

  assert.equal(
    f.context.homeCurrentVariant,
    "habitual"
  );

  assert.equal(
    f.context.homeWelcomeSkipBusy,
    false
  );

  assert.deepEqual(f.counts(), {
    continueLoads: 1,
    dashboardLoads: 1,
    stateReads: 0,
    skipWrites: 1
  });

  assert.equal(f.errors.length, 0);
});

test("QA-DS09-03: carga anterior no bloquea ni reactiva la bienvenida", async () => {
  const f = fixture();
  const old = deferred();

  f.context.ApiClient.getHomeOnboardingState =
    () => old.promise;

  const pending =
    f.context.refreshHomeIfActive({ silent: true });

  assert.equal(
    f.context.__homeRefreshInFlight,
    true
  );

  assert.equal(
    await f.context.leaveHomeWelcome(),
    true
  );

  old.resolve({ variant: "new" });

  await pending;
  await settle();

  assert.equal(f.mount.hidden, true);
  assert.equal(f.habitual.hidden, false);
  assert.equal(f.counts().continueLoads, 1);
  assert.equal(f.counts().dashboardLoads, 1);

  assert.equal(
    f.context.__homeRefreshInFlight,
    false
  );

  assert.equal(
    f.context.__homeRefreshQueued,
    false
  );

  assert.equal(f.errors.length, 0);
});

test("QA-DS09-03: una salida pendiente o fallida no abre el Inicio habitual", async () => {
  const f = fixture();
  const request = deferred();

  f.context.ApiClient.skipHomeOnboarding =
    () => request.promise;

  const leaving = f.context.leaveHomeWelcome();

  assert.equal(
    f.context.homeWelcomeSkipBusy,
    true
  );

  assert.equal(
    await f.context.resolveHomeVariant(),
    false
  );

  assert.equal(
    await f.context.leaveHomeWelcome(),
    false
  );

  request.reject(new Error("network"));

  assert.equal(await leaving, false);

  await settle();

  assert.equal(f.habitual.hidden, true);
  assert.equal(f.mount.hidden, false);
  assert.equal(f.button.disabled, false);

  assert.equal(
    f.feedback.textContent,
    "home_new_skip_error"
  );

  assert.equal(f.counts().dashboardLoads, 0);
  assert.equal(f.counts().stateReads, 0);

  assert.equal(
    f.context.homeWelcomeSkipBusy,
    false
  );
});
