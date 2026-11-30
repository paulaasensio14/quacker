import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const root = new URL("../../", import.meta.url);

const read = path =>
  fs.readFileSync(new URL(path, root), "utf8");

const html = read("dashboard.html");
const css = read("assets/css/design-home.css");
const logic = read("assets/js/app/home-lists-ui.js");
const i18n = read("assets/js/app/i18n.js");

function deferred() {
  let resolve;
  let reject;

  const promise = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });

  return { promise, resolve, reject };
}

class FakeNode {
  constructor() {
    this.children = [];
    this.fields = new Map();
    this.attributes = {};
    this.dataset = {};
    this.listeners = {};
    this.hidden = false;
    this.disabled = false;
    this.textContent = "";
  }

  querySelector(selector) {
    if (this.fields.has(selector)) {
      return this.fields.get(selector);
    }

    for (const child of this.children) {
      if (child.id && selector === `#${child.id}`) {
        return child;
      }

      if (
        child.className &&
        selector === `.${child.className}`
      ) {
        return child;
      }

      const nested = child.querySelector?.(selector);

      if (nested) return nested;
    }

    return null;
  }

  append(...nodes) {
    this.children.push(...nodes);
  }

  replaceChildren(...nodes) {
    this.children = nodes;
  }

  replaceWith(node) {
    this.replacement = node;
  }

  setAttribute(key, value) {
    this.attributes[key] = value;
  }

  removeAttribute(key) {
    delete this.attributes[key];
  }

  addEventListener(name, callback) {
    this.listeners[name] = callback;
  }

  focus() {
    this.focused = true;
  }

  closest() {
    return this;
  }
}

function fixture({
  getState = async () => ({ variant: "new" }),
  getUser = async () => ({ name: "QA Usuario" }),
  skip = async () => ({ variant: "habitual" })
} = {}) {
  const start = logic.indexOf(
    "let homeVariantGeneration = 0;"
  );

  const end = logic.indexOf(
    "// FIN NEW-02: controlador de variante.",
    start
  );

  assert.ok(start >= 0 && end > start);

  const habitual = new FakeNode();
  const mount = new FakeNode();
  const status = new FakeNode();
  const message = new FakeNode();
  const retry = new FakeNode();
  const heading = new FakeNode();

  habitual.hidden = true;
  mount.hidden = true;

  const calls = {
    state: 0,
    user: 0,
    skip: 0,
    refresh: 0,
    clones: 0
  };

  let lastLayout;

  const template = {
    content: {
      cloneNode() {
        calls.clones++;

        const fragment = new FakeNode();
        const header = new FakeNode();
        const greeting = new FakeNode();
        const layout = new FakeNode();

        header.fields.set(
          "[data-ds09-new-greeting]",
          greeting
        );

        fragment.fields.set(
          ".ds09-new-header",
          header
        );

        fragment.fields.set(
          ".ds09-new-layout",
          layout
        );

        fragment.append(header);
        fragment.append(layout);

        lastLayout = layout;

        return fragment;
      }
    }
  };

  const nodes = {
    ds09HabitualHomeMount: habitual,
    ds09NewHomeMount: mount,
    ds09HomeVariantStatus: status,
    ds09HomeVariantMessage: message,
    ds09HomeVariantRetry: retry,
    ds09NewHomeTemplate: template,
    welcomeName: heading
  };

  const context = vm.createContext({
    console,

    document: {
      getElementById: id => nodes[id] || null,

      querySelector(selector) {
        assert.equal(selector, "#view-home");

        return {
          classList: {
            contains: () => true
          }
        };
      },

      createElement() {
        return new FakeNode();
      }
    },

    window: {
      I18n: {
        applyTranslations() {},

        t(key) {
          const translations = {
            home_new_personal_greeting:
              "Hola, {name}. {title}.",

            home_ds09_new_title:
              "Empecemos por tu biblioteca",

            home_new_skip:
              "Saltar bienvenida"
          };

          return translations[key] || key;
        }
      }
    },

    ApiClient: {
      async getHomeOnboardingState() {
        calls.state++;

        return getState();
      },

      async getUser() {
        calls.user++;

        return getUser();
      },

      async skipHomeOnboarding() {
        calls.skip++;

        return skip();
      }
    },

    async refreshHomeIfActive() {
      calls.refresh++;
    }
  });

  vm.runInContext(
    logic.slice(start, end),
    context
  );

  return {
    habitual,
    mount,
    status,
    message,
    retry,
    heading,
    calls,

    layout: () => lastLayout,

    resolve: () =>
      context.resolveHomeVariant(),

    leave: () =>
      context.leaveHomeWelcome(),

    button: () =>
      mount.querySelector("#ds09WelcomeSkip"),

    feedback: () =>
      mount.querySelector(".ds09-welcome-feedback"),

    greeting: () =>
      mount.querySelector("[data-ds09-new-greeting]")
  };
}

test(
  "NEW-02: conserva Inicio habitual y plantilla original",
  () => {
    for (const id of [
      "view-home",
      "welcomeName",
      "continueGrid",
      "backlogList",
      "homeDashboardRetry",
      "ds09NewHomeTemplate"
    ]) {
      assert.equal(
        html.split(`id="${id}"`).length - 1,
        1
      );
    }

    assert.match(logic, /ApiClient.getHomeStats\(\)/);

    assert.match(
      logic,
      /function refreshHomeIfActive\(/
    );
  }
);

test(
  "NEW-02: seleccion previa y saludo seguro sin acciones ficticias",
  async () => {
    const dangerous = '<img src=x onerror="alert(1)"> $&';

    const f = fixture({
      getUser: async () => ({
        name: dangerous
      })
    });

    assert.match(
      html,
      /id="ds09HabitualHomeMount" hidden/
    );

    assert.match(
      html,
      /id="ds09NewHomeMount" hidden/
    );

    assert.equal(f.habitual.hidden, true);
    assert.equal(f.mount.hidden, true);

    assert.equal(await f.resolve(), false);

    assert.equal(f.habitual.hidden, true);
    assert.equal(f.mount.hidden, false);

    assert.equal(
      f.greeting().textContent,
      `Hola, ${dangerous}. Empecemos por tu biblioteca.`
    );

    assert.equal(f.button().type, "button");

    assert.equal(
      f.button().textContent,
      "Saltar bienvenida"
    );

    assert.equal(
      f.layout().replacement.hidden,
      true
    );

    assert.equal(f.calls.clones, 1);

    await f.resolve();

    assert.equal(f.calls.clones, 1);

    assert.match(
      logic,
      /const habitualVariant = await resolveHomeVariant\(\);/
    );

    const refreshStart = logic.indexOf(
      "async function refreshHomeIfActive("
    );

    assert.ok(
      logic.indexOf(
        "const habitualVariant = await resolveHomeVariant();",
        refreshStart
      ) <
      logic.indexOf(
        "await initContinueWatching();",
        refreshStart
      )
    );
  }
);

test(
  "NEW-02: cuentas habituales y errores de lectura diferenciados",
  async () => {
    const habitual = fixture({
      getState: async () => ({
        variant: "habitual"
      })
    });

    assert.equal(await habitual.resolve(), true);

    assert.equal(habitual.habitual.hidden, false);
    assert.equal(habitual.mount.hidden, true);

    assert.equal(habitual.calls.user, 0);
    assert.equal(habitual.calls.clones, 0);

    await habitual.resolve();

    assert.equal(habitual.calls.state, 1);

    let fail = true;

    const recovery = fixture({
      getState: async () => {
        if (fail) throw new Error("qa_network");

        return { variant: "new" };
      }
    });

    await recovery.resolve();

    assert.equal(recovery.habitual.hidden, true);
    assert.equal(recovery.mount.hidden, true);
    assert.equal(recovery.retry.hidden, false);

    assert.equal(
      recovery.message.textContent,
      "home_new_variant_error"
    );

    fail = false;

    await recovery.resolve();

    assert.equal(recovery.mount.hidden, false);
    assert.equal(recovery.status.hidden, true);

    fail = true;

    await recovery.resolve();

    // Conservar el acceso a saltar bienvenida
    // si falla una lectura posterior.
    assert.equal(recovery.mount.hidden, false);
    assert.equal(recovery.button().disabled, false);
  }
);

test(
  "NEW-02: saltar invalida una lectura antigua y no reactiva bienvenida",
  async () => {
    const oldResponse = deferred();

    let requests = 0;

    const f = fixture({
      getState: () => {
        requests++;

        return requests === 1
          ? Promise.resolve({ variant: "new" })
          : oldResponse.promise;
      }
    });

    await f.resolve();

    const stale = f.resolve();

    assert.equal(await f.leave(), true);

    assert.equal(f.mount.hidden, true);
    assert.equal(f.habitual.hidden, false);
    assert.equal(f.heading.focused, true);
    assert.equal(f.calls.skip, 1);
    assert.equal(f.calls.refresh, 1);

    oldResponse.resolve({ variant: "new" });

    await stale;

    assert.equal(f.mount.hidden, true);
    assert.equal(f.habitual.hidden, false);

    assert.equal(await f.resolve(), true);

    assert.equal(f.calls.state, 2);

    assert.equal(await f.leave(), false);

    assert.equal(f.calls.skip, 1);
  }
);

test(
  "NEW-02: salida duplicada, guardado fallido y traducciones protegidos",
  async () => {
    const pending = deferred();

    const f = fixture({
      skip: () => pending.promise
    });

    await f.resolve();

    const first = f.leave();

    assert.equal(f.button().disabled, true);

    assert.equal(await f.leave(), false);

    assert.equal(f.calls.skip, 1);

    pending.reject(new Error("qa_network"));

    assert.equal(await first, false);

    assert.equal(f.mount.hidden, false);
    assert.equal(f.habitual.hidden, true);
    assert.equal(f.button().disabled, false);

    assert.equal(
      f.feedback().textContent,
      "home_new_skip_error"
    );

    assert.equal(f.calls.refresh, 0);

    const namePending = deferred();

    const nameRace = fixture({
      getUser: () => namePending.promise
    });

    const initial = nameRace.resolve();

    await new Promise(resolve => setImmediate(resolve));

    assert.ok(nameRace.button());

    assert.equal(await nameRace.leave(), true);

    namePending.resolve({ name: "Nombre antiguo" });

    await initial;

    assert.equal(nameRace.mount.hidden, true);
    assert.equal(nameRace.habitual.hidden, false);

    for (const key of [
      "home_new_personal_greeting",
      "home_new_skip",
      "home_new_skip_saving",
      "home_new_skip_error",
      "home_new_variant_error"
    ]) {
      assert.equal(
        (i18n.match(new RegExp(`${key}:`, "g")) || []).length,
        2
      );
    }

    const start = logic.indexOf(
      "let homeVariantGeneration = 0;"
    );

    const end = logic.indexOf(
      "// FIN NEW-02: controlador de variante.",
      start
    );

    assert.doesNotMatch(
      logic.slice(start, end),
      /innerHTML|insertAdjacentHTML|localStorage|sessionStorage/
    );

    assert.match(
      css,
      /NEW-02: seleccion de variante/
    );
  }
);
