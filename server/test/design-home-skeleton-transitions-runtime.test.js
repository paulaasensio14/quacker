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

  const start = lines.findIndex(
    line => pattern.test(line)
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

function element(hidden = false) {
  const classes = new Set();

  return {
    hidden,
    innerHTML: "",
    textContent: "",
    dataset: {},
    attributes: {},

    classList: {
      add(name) {
        classes.add(name);
      },

      remove(name) {
        classes.delete(name);
      },

      contains(name) {
        return classes.has(name);
      },

      toggle(name, enabled) {
        if (enabled) classes.add(name);
        else classes.delete(name);
      }
    },

    setAttribute(name, value) {
      this.attributes[name] = value;
    },

    replaceChildren() {
      this.innerHTML = "";
    },

    querySelector(selector) {
      if (
        selector === ".cw-card:not(.cw-card--skeleton)" &&
        this.innerHTML.includes('class="cw-card"')
      ) {
        return {};
      }

      if (
        selector === ".backlog-card:not(.backlog-card--skeleton)" &&
        this.innerHTML.includes('class="backlog-card"')
      ) {
        return {};
      }

      return null;
    }
  };
}

function fixture() {
  const gates = {
    variant: deferred(),
    continuing: deferred(),
    primary: deferred(),
    secondary: deferred()
  };

  const calls = {
    variant: 0,
    continuing: 0,
    dashboard: 0,
    welcome: 0
  };

  const errors = [];

  const skeleton = element();
  const status = element();
  const message = element();
  const retry = element(true);
  const habitual = element(true);
  const mount = element(true);
  const errorState = element(true);

  const continueGrid = element();
  const backlog = element();

  const view = element();

  view.classList.add("is-active");

  const elements = {
    "view-home": view,
    ds09HomeSkeleton: skeleton,
    ds09HomeVariantStatus: status,
    ds09HomeVariantMessage: message,
    ds09HomeVariantRetry: retry,
    ds09HabitualHomeMount: habitual,
    ds09NewHomeMount: mount,
    homeDashboardError: errorState,
    continueGrid,
    backlogList: backlog
  };

  const getElement = id => elements[id] || null;

  const context = vm.createContext({
    homeVariantGeneration: 0,
    homeCurrentVariant: "loading",
    homeWelcomeExited: false,
    homeWelcomeSkipBusy: false,
    homeWelcomeName: "",
    homeStepsCache: null,

    __homeRefreshInFlight: false,
    __homeRefreshQueued: false,

    CONTINUE_LIMIT: 4,
    continueGrid,

    console: {
      error(...args) {
        errors.push(args);
      }
    },

    window: {
      I18n: {
        t: key => key
      }
    },

    document: {
      getElementById: getElement,

      querySelector(selector) {
        return selector.startsWith("#")
          ? getElement(selector.slice(1))
          : null;
      }
    },

    $: selector =>
      getElement(selector.slice(1)),

    updateLastActivityNavigation() {},
    updateHomeGreeting() {},
    updateHomeGreetingSummary() {},
    invalidateHomeSteps() {},
    updateHomeWelcomeGreeting() {},

    homeStepsIsActive: () => false,

    ApiClient: {
      async getHomeOnboardingState() {
        calls.variant++;
        return gates.variant.promise;
      },

      async getUser() {
        return { name: "QA" };
      }
    }
  });

  for (const name of [
    "homeVariantElements",
    "setHomeVariantStatus",
    "showHabitualHomeVariant",
    "resolveHomeVariant",
    "setHomeDashboardLoading",
    "setHomeDashboardError",
    "renderContinueSkeleton",
    "renderBacklogSkeleton",
    "refreshHomeIfActive"
  ]) {
    vm.runInContext(
      extract(name),
      context
    );
  }

  // Los renders de datos completos se sustituyen
  // por respuestas controladas. La seleccion de
  // variante y el coordinador son los reales.

  context.renderHomeWelcomeVariant = () => {
    calls.welcome++;

    habitual.hidden = true;
    mount.hidden = false;

    context.homeCurrentVariant = "new";

    context.setHomeVariantStatus();

    return true;
  };

  context.initContinueWatching = async () => {
    calls.continuing++;

    await gates.continuing.promise;

    continueGrid.innerHTML =
      '<article class="cw-card"></article>';
  };

  context.renderHomeDashboard = async () => {
    calls.dashboard++;

    context.setHomeDashboardError(false);
    context.setHomeDashboardLoading(true);

    try {
      await gates.primary.promise;

      backlog.innerHTML =
        '<article class="backlog-card"></article>';
    } finally {
      context.setHomeDashboardLoading(false);
    }

    await gates.secondary.promise;
  };

  function finishHabitual() {
    gates.variant.resolve({
      variant: "habitual"
    });

    gates.continuing.resolve();
    gates.primary.resolve();
    gates.secondary.resolve();
  }

  return {
    context,
    gates,
    calls,
    errors,
    skeleton,
    status,
    message,
    retry,
    habitual,
    mount,
    errorState,
    continueGrid,
    backlog,
    view,
    finishHabitual
  };
}

test(
  "HOME-SKEL RUNTIME: espera carga principal sin esperar consultas secundarias",
  async () => {
    const f = fixture();

    let completed = false;

    const pending =
      f.context.refreshHomeIfActive();

    pending.then(() => {
      completed = true;
    });

    await settle();

    assert.equal(f.skeleton.hidden, false);

    assert.equal(
      f.view.attributes["aria-busy"],
      "true"
    );

    assert.equal(f.calls.variant, 1);
    assert.equal(f.calls.dashboard, 0);

    f.gates.variant.resolve({
      variant: "habitual"
    });

    await settle();

    assert.equal(f.skeleton.hidden, false);
    assert.equal(f.calls.continuing, 1);

    assert.match(
      f.continueGrid.innerHTML,
      /cw-card--skeleton/
    );

    f.gates.continuing.resolve();

    await settle();

    assert.equal(f.calls.dashboard, 1);
    assert.equal(f.skeleton.hidden, false);

    assert.match(
      f.backlog.innerHTML,
      /backlog-card--skeleton/
    );

    f.gates.primary.resolve();

    await settle();

    assert.equal(f.skeleton.hidden, true);

    assert.equal(
      f.view.attributes["aria-busy"],
      "false"
    );

    assert.equal(completed, false);

    f.gates.secondary.resolve();

    await pending;

    assert.equal(completed, true);
    assert.equal(f.errors.length, 0);
  }
);

test(
  "HOME-SKEL RUNTIME: usuario nuevo muestra bienvenida sin cargar Inicio habitual",
  async () => {
    const f = fixture();

    const pending =
      f.context.refreshHomeIfActive();

    await settle();

    assert.equal(f.skeleton.hidden, false);

    f.gates.variant.resolve({
      variant: "new"
    });

    await pending;

    assert.equal(f.skeleton.hidden, true);
    assert.equal(f.mount.hidden, false);
    assert.equal(f.habitual.hidden, true);
    assert.equal(f.calls.welcome, 1);
    assert.equal(f.calls.dashboard, 0);
    assert.equal(f.calls.continuing, 0);

    assert.equal(
      f.view.attributes["aria-busy"],
      "false"
    );

    // Una nueva lectura no reactiva el skeleton.
    await f.context.refreshHomeIfActive({
      silent: true
    });

    assert.equal(f.skeleton.hidden, true);
    assert.equal(f.mount.hidden, false);
  }
);

test(
  "HOME-SKEL RUNTIME: error de variante y reintento correcto",
  async () => {
    const f = fixture();

    const first =
      f.context.refreshHomeIfActive();

    await settle();

    f.gates.variant.reject(
      new Error("qa_variant_unavailable")
    );

    await first;

    assert.equal(f.skeleton.hidden, true);
    assert.equal(f.status.hidden, false);
    assert.equal(f.retry.hidden, false);

    assert.equal(
      f.message.textContent,
      "home_new_variant_error"
    );

    f.gates.variant = deferred();

    const second =
      f.context.refreshHomeIfActive();

    await settle();

    assert.equal(f.skeleton.hidden, false);
    assert.equal(f.retry.hidden, true);

    f.finishHabitual();

    await second;

    assert.equal(f.skeleton.hidden, true);
    assert.equal(f.habitual.hidden, false);
    assert.equal(f.status.hidden, true);
    assert.equal(f.calls.variant, 2);
    assert.equal(f.calls.dashboard, 1);
  }
);

test(
  "HOME-SKEL RUNTIME: navegar durante carga y regresar a Inicio",
  async () => {
    const f = fixture();

    const first =
      f.context.refreshHomeIfActive();

    await settle();

    f.view.classList.remove("is-active");

    f.gates.variant.resolve({
      variant: "habitual"
    });

    await first;

    assert.equal(f.calls.dashboard, 0);
    assert.equal(f.calls.continuing, 0);

    assert.equal(
      f.context.__homeRefreshInFlight,
      false
    );

    await f.context.refreshHomeIfActive();

    assert.equal(f.calls.dashboard, 0);

    f.view.classList.add("is-active");

    const returning =
      f.context.refreshHomeIfActive();

    f.finishHabitual();

    await returning;

    assert.equal(f.skeleton.hidden, true);
    assert.equal(f.habitual.hidden, false);
    assert.equal(f.calls.variant, 1);
    assert.equal(f.calls.dashboard, 1);
  }
);

test(
  "HOME-SKEL RUNTIME: refrescos posteriores no reactivan skeleton global",
  async () => {
    const f = fixture();

    const first =
      f.context.refreshHomeIfActive();

    f.finishHabitual();

    await first;

    assert.equal(f.skeleton.hidden, true);

    f.gates.primary = deferred();

    const silent =
      f.context.refreshHomeIfActive({
        silent: true
      });

    await settle();

    assert.equal(f.skeleton.hidden, true);

    f.gates.primary.resolve();

    await silent;

    assert.equal(f.skeleton.hidden, true);

    f.gates.primary = deferred();

    const ordinary =
      f.context.refreshHomeIfActive();

    await settle();

    assert.equal(f.skeleton.hidden, true);

    f.gates.primary.resolve();

    await ordinary;

    assert.equal(f.skeleton.hidden, true);
    assert.equal(f.calls.variant, 1);
    assert.equal(f.calls.dashboard, 3);
    assert.equal(f.errors.length, 0);
  }
);

test(
  "HOME-SKEL RUNTIME: rafaga de refrescos conserva una sola carga encolada",
  async () => {
    const f = fixture();

    const first =
      f.context.refreshHomeIfActive();

    await settle();

    await Promise.all([
      f.context.refreshHomeIfActive(),
      f.context.refreshHomeIfActive(),
      f.context.refreshHomeIfActive({
        silent: true
      })
    ]);

    assert.equal(f.calls.variant, 1);
    assert.equal(f.calls.dashboard, 0);

    assert.equal(
      f.context.__homeRefreshQueued,
      true
    );

    f.finishHabitual();

    await first;
    await settle();

    assert.equal(f.calls.variant, 1);
    assert.equal(f.calls.continuing, 2);
    assert.equal(f.calls.dashboard, 2);

    assert.equal(
      f.context.__homeRefreshInFlight,
      false
    );

    assert.equal(
      f.context.__homeRefreshQueued,
      false
    );

    assert.equal(f.skeleton.hidden, true);
    assert.equal(f.errors.length, 0);
  }
);

test(
  "HOME-SKEL RUNTIME: fallo excepcional previo al resumen retira skeleton",
  async () => {
    const f = fixture();

    const pending =
      f.context.refreshHomeIfActive();

    f.gates.variant.resolve({
      variant: "habitual"
    });

    await settle();

    f.gates.continuing.reject(
      new Error("qa_unexpected_continue_failure")
    );

    await pending;

    assert.equal(f.skeleton.hidden, true);
    assert.equal(f.errorState.hidden, false);
    assert.equal(f.calls.dashboard, 0);
    assert.equal(f.errors.length, 1);

    assert.equal(
      f.view.attributes["aria-busy"],
      "false"
    );

    assert.equal(
      f.context.__homeRefreshInFlight,
      false
    );
  }
);

test(
  "HOME-SKEL RUNTIME: error real de renderHomeDashboard libera skeleton",
  async () => {
    const f = fixture();

    // Ejecutar el controlador real del dashboard
    // con un fallo simulado de su API principal.
    // Una consulta secundaria permanece pendiente.

    f.context.ApiClient.getHomeStats =
      async () => {
        throw new Error(
          "qa_home_stats_unavailable"
        );
      };

    f.context.ApiClient.getLastActivityDetailed =
      async () => null;

    f.context.ApiClient.getMonthlyChallenge =
      async () => null;

    f.context.ApiClient.getBacklogItems =
      async () => [];

    f.context.refreshHomeWeeklyMetrics =
      () => f.gates.secondary.promise;

    for (const name of [
      "refreshHomeConsistencyPanel",
      "refreshHomeSeriesNews",
      "refreshHomeRecommendations",
      "refreshHomeRecentActivity"
    ]) {
      f.context[name] = async () => {};
    }

    vm.runInContext(
      extract("renderHomeDashboard"),
      f.context
    );

    f.context.homeCurrentVariant = "habitual";
    f.habitual.hidden = false;

    const pending =
      f.context.renderHomeDashboard();

    await settle();

    assert.equal(f.skeleton.hidden, true);
    assert.equal(f.errorState.hidden, false);

    assert.equal(
      f.view.attributes["aria-busy"],
      "false"
    );

    f.gates.secondary.resolve();

    await pending;

    assert.equal(f.errors.length, 1);
  }
);

test(
  "HOME-SKEL RUNTIME: conserva skeleton parcial y contenido de Backlog",
  () => {
    const f = fixture();

    f.context.renderBacklogSkeleton(3);

    const placeholder =
      f.backlog.innerHTML;

    assert.match(
      placeholder,
      /backlog-card--skeleton/
    );

    f.context.setHomeDashboardLoading(true);

    assert.equal(
      f.backlog.innerHTML,
      placeholder
    );

    f.context.setHomeDashboardLoading(false);

    const existing =
      '<article class="backlog-card">QA</article>';

    f.backlog.innerHTML = existing;

    f.context.setHomeDashboardLoading(true);

    assert.equal(
      f.backlog.innerHTML,
      existing
    );

    assert.equal(f.skeleton.hidden, true);

    f.context.setHomeDashboardLoading(false);
  }
);
