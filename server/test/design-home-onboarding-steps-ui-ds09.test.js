import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const root = new URL("../../", import.meta.url);

const read = path =>
  fs.readFileSync(new URL(path, root), "utf8");

const home = read("assets/js/app/home-lists-ui.js");
const profile = read("assets/js/app/profile.js");
const tabs = read("assets/js/app/profile-tabs.js");
const i18n = read("assets/js/app/i18n.js");
const css = read("assets/css/design-home.css");

function extract(source, first, last) {
  const start = source.indexOf(first);
  assert.ok(start >= 0, first);

  const end = source.indexOf(
    last,
    start + first.length
  );

  assert.ok(end > start, last);

  return source.slice(start, end);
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

class Node {
  constructor() {
    this.fields = new Map();
    this.children = [];
    this.dataset = {};
    this.attributes = {};
    this.listeners = {};
    this.hidden = false;
    this.disabled = false;
    this.textContent = "";
    this.className = "";
    this.classes = new Set();

    this.classList = {
      contains: key => this.classes.has(key),
      add: key => this.classes.add(key),
      remove: key => this.classes.delete(key)
    };
  }

  querySelector(selector) {
    return this.fields.get(selector) || null;
  }

  querySelectorAll(selector) {
    return this.fields.get(selector) || [];
  }

  append(...nodes) {
    this.children.push(...nodes);
  }

  addEventListener(name, callback) {
    (this.listeners[name] ||= []).push(callback);
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }

  getAttribute(name) {
    return this.attributes[name] ?? null;
  }

  removeAttribute(name) {
    delete this.attributes[name];

    if (name === "value") {
      delete this.value;
    }
  }

  click() {
    if (this.disabled) return;

    this.clicks = (this.clicks || 0) + 1;

    for (const callback of this.listeners.click || []) {
      callback({ target: this });
    }
  }

  focus() {
    this.focused = true;
  }

  contains(node) {
    return this === node ||
      this.children.some(child => child.contains(node));
  }
}

const initialState = () => ({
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

function fixture() {
  const mount = new Node();
  const panel = new Node();
  const pending = new Node();
  const layout = new Node();
  const aside = new Node();
  const list = new Node();
  const progress = new Node();
  const count = new Node();

  const homeView = new Node();
  const profileView = new Node();
  const libraryView = new Node();
  const exploreView = new Node();

  const profileLayout = new Node();
  const profileTab = new Node();
  const privacyTab = new Node();
  const importer = new Node();
  const importModal = new Node();

  profileTab.dataset.profileTab = "perfil";
  privacyTab.dataset.profileTab = "privacidad";

  profileView.fields.set(
    ".profile-layout",
    profileLayout
  );

  profileView.fields.set(
    "[data-profile-tab]",
    [profileTab, privacyTab]
  );

  importer.addEventListener("click", () => {
    importModal.classList.add("is-open");
  });

  const views = {
    home: homeView,
    profile: profileView,
    library: libraryView,
    explore: exploreView
  };

  homeView.classList.add("is-active");

  const slots = {};

  for (const key of [
    "popular",
    "progress",
    "collaboration"
  ]) {
    slots[key] = new Node();

    mount.fields.set(
      `[data-ds09-new-slot="${key}"]`,
      slots[key]
    );
  }

  pending.hidden = true;

  mount.fields.set(".ds09-steps-panel", panel);
  mount.fields.set("[data-ds09-new-pending]", pending);
  mount.fields.set(".ds09-new-layout", layout);
  mount.fields.set(".ds09-new-aside", aside);

  panel.fields.set(".ds09-steps-list", list);
  panel.fields.set("[data-ds09-steps-progress]", progress);
  panel.fields.set("[data-ds09-steps-count]", count);

  for (const key of [
    "email", "library", "import", "privacy"
  ]) {
    const row = new Node();
    const action = new Node();
    const content = new Node();

    action.className =
      key === "library"
        ? "ds09-step-action ds09-step-action--primary"
        : "ds09-step-action";

    row.fields.set(
      `[data-ds09-step-action="${key}"]`,
      action
    );

    row.fields.set(".ds09-step-content", content);

    row.append(content, action);
    list.append(row);

    panel.fields.set(
      `[data-ds09-step="${key}"]`,
      row
    );
  }

  const navigations = [];
  const events = new Map();

  let getSteps = async () => initialState();
  let habitual = false;

  const translations = {
    home_new_steps_count:
      "{count} de {total} completados",

    home_new_steps_library_count:
      "{count} de {total} títulos"
  };

  const document = {
    activeElement: null,

    createElement: () => new Node(),

    getElementById(id) {
      if (id === "view-profile") return profileView;
      if (id === "btnImportLibrary") return importer;
      if (id === "importLibraryModal") return importModal;
      return null;
    },

    querySelector(selector) {
      if (selector === "#view-profile .profile-layout") {
        return profileLayout;
      }

      if (
        selector ===
        '#view-profile [data-profile-tab="privacidad"]'
      ) {
        return privacyTab;
      }

      return views[selector.replace("#view-", "")] || null;
    },

    addEventListener(name, callback) {
      const listeners = events.get(name) || [];
      listeners.push(callback);
      events.set(name, listeners);
    }
  };

  const emit = (name, detail) => {
    for (const callback of events.get(name) || []) {
      callback({ detail });
    }
  };

  const context = vm.createContext({
    console,
    document,

    homeVariantGeneration: 0,
    homeWelcomeExited: false,
    homeWelcomeSkipBusy: false,
    homeCurrentVariant: "new",

    homeVariantElements: () => ({ mount }),

    showHabitualHomeVariant() {
      habitual = true;
      context.homeWelcomeExited = true;
      context.homeCurrentVariant = "habitual";
    },

    ApiClient: {
      getHomeOnboardingSteps: () => getSteps()
    },

    window: {
      I18n: {
        t: key => translations[key] || key
      },

      Router: {
        showView(view) {
          navigations.push(view);

          for (const node of Object.values(views)) {
            node.classList.remove("is-active");
          }

          views[view].classList.add("is-active");

          emit("quacker:view-change", {
            viewId: view
          });
        }
      }
    },

    refreshHomeIfActive: async () => {}
  });

  // Ejecutar el controlador real de pestanas,
  // no sustituirlo por una activacion ficticia.
  vm.runInContext(tabs, context);

  vm.runInContext(
    extract(
      home,
      "// NEW-03B: primeros pasos funcionales.",
      "// FIN NEW-03B: primeros pasos funcionales."
    ),
    context
  );

  context.initHomeStepsControls();

  return {
    panel, pending, progress, count,
    list, slots, aside, navigations,
    importer, importModal,
    privacyTab, profileLayout,
    translations, context,

    elements: () =>
      context.ensureHomeStepsPanel(),

    refresh: () =>
      context.refreshHomeWelcomeSteps(),

    action: key =>
      context.openHomeStepsAction(key),

    getSteps(fn) {
      getSteps = fn;
    },

    navigate(view) {
      context.window.Router.showView(view);
    },

    skip() {
      context.homeWelcomeSkipBusy = true;
      context.homeVariantGeneration++;
    },

    habitual: () => habitual
  };
}

test("NEW-03B: solo primeros pasos con datos reales", async () => {
  const f = fixture();

  await f.refresh();

  const e = f.elements();

  assert.equal(f.pending.hidden, false);
  assert.equal(f.aside.hidden, true);

  for (const slot of Object.values(f.slots)) {
    assert.equal(slot.hidden, true);
  }

  assert.equal(f.progress.value, 1);
  assert.equal(f.count.textContent, "1 de 4 completados");
  assert.equal(e.rows.email.row.dataset.state, "completed");
  assert.equal(e.rows.email.button, null);
  assert.equal(e.rows.library.row.dataset.state, "pending");
  assert.equal(e.rows.library.button.hidden, false);
  assert.equal(f.list.hidden, false);
});

test("NEW-03B: progreso real y objetivo opcional", async () => {
  const f = fixture();

  f.getSteps(async () => ({
    ...initialState(),
    libraryCount: 7,

    steps: {
      email: true,
      library: true,
      import: false,
      privacy: true
    },

    completed: 3,
    requiredComplete: true
  }));

  await f.refresh();

  const e = f.elements();

  assert.equal(f.progress.value, 3);
  assert.equal(e.rows.library.button.hidden, true);
  assert.equal(e.rows.import.button.hidden, false);
  assert.equal(e.rows.privacy.button.hidden, true);

  assert.equal(
    e.feedback.textContent,
    "home_new_steps_ready"
  );

  f.getSteps(async () => ({
    ...initialState(),
    libraryCount: 4
  }));

  await f.refresh();

  assert.equal(f.progress.value, 1);
  assert.equal(e.rows.library.button.hidden, false);
  assert.equal(
    e.rows.library.detail.textContent,
    "4 de 5 títulos"
  );
});

test("NEW-03B: errores recuperables sin datos ficticios", async () => {
  const f = fixture();

  await f.refresh();

  f.getSteps(async () => {
    throw new Error("qa_network");
  });

  await f.refresh();

  const e = f.elements();

  assert.equal(f.list.hidden, true);
  assert.equal(f.count.hidden, true);
  assert.equal(f.progress.hidden, true);
  assert.equal(e.retry.hidden, false);

  assert.equal(await f.action("library"), false);

  f.getSteps(async () => initialState());

  await f.refresh();

  assert.equal(f.progress.value, 1);
  assert.equal(f.list.hidden, false);
  assert.equal(e.retry.hidden, true);
});

test("NEW-03B: respuestas antiguas descartadas", async () => {
  const f = fixture();
  const old = deferred();

  f.getSteps(() => old.promise);

  const first = f.refresh();

  f.getSteps(async () => ({
    ...initialState(),
    libraryCount: 3
  }));

  await f.refresh();

  old.resolve(initialState());

  await first;

  assert.equal(
    f.elements().rows.library.detail.textContent,
    "3 de 5 títulos"
  );
});

test("NEW-03B: abandonar Inicio o saltar invalida lecturas", async () => {
  for (const exit of [
    f => f.skip(),
    f => f.navigate("profile")
  ]) {
    const f = fixture();
    const old = deferred();

    f.getSteps(() => old.promise);

    const pending = f.refresh();

    exit(f);
    old.resolve(initialState());

    await pending;

    assert.equal(f.progress.value, undefined);
  }
});

test("NEW-03B: estado habitual no reactiva bienvenida", async () => {
  const f = fixture();

  f.getSteps(async () => ({
    variant: "habitual"
  }));

  await f.refresh();

  assert.equal(f.habitual(), true);
  assert.equal(f.progress.value, undefined);
});

test("NEW-03B: navegar a Explorar sin completar tareas", async () => {
  const f = fixture();

  await f.refresh();

  assert.equal(await f.action("library"), true);
  assert.deepEqual(f.navigations, ["explore"]);
  assert.equal(f.progress.value, 1);
});

test("NEW-03B: reutiliza importador existente", async () => {
  const f = fixture();

  await f.refresh();

  assert.equal(await f.action("import"), true);
  assert.deepEqual(f.navigations, ["library"]);
  assert.equal(f.importer.clicks, 1);
  assert.equal(f.importModal.classList.contains("is-open"), true);
  assert.equal(f.progress.value, 1);
});

test("NEW-03B: activa privacidad con controlador real", async () => {
  const f = fixture();

  await f.refresh();

  assert.equal(await f.action("privacy"), true);
  assert.deepEqual(f.navigations, ["profile"]);

  assert.equal(
    f.profileLayout.dataset.activeProfileTab,
    "privacidad"
  );

  assert.equal(
    f.privacyTab.getAttribute("aria-pressed"),
    "true"
  );

  assert.equal(f.privacyTab.focused, true);
  assert.equal(f.progress.value, 1);
});

test("NEW-03B: bloquea acciones completadas y obsoletas", async () => {
  const f = fixture();

  await f.refresh();

  assert.equal(await f.action("email"), false);

  f.skip();

  assert.equal(await f.action("library"), false);
  assert.equal(f.navigations.length, 0);
});

test("NEW-03B: textos dinamicos cambian de idioma", async () => {
  const f = fixture();

  await f.refresh();

  f.translations.home_new_steps_count =
    "{count} of {total} completed";

  f.translations.home_new_steps_library_count =
    "{count} of {total} titles";

  await f.refresh();

  assert.equal(
    f.count.textContent,
    "1 of 4 completed"
  );

  assert.equal(
    f.elements().rows.library.detail.textContent,
    "0 of 5 titles"
  );
});

function privacyFixture({
  review = true,
  failLoad = false,
  failSave = false
} = {}) {
  const form = new Node();
  const save = new Node();
  const visibility = new Node();

  const PRIVACY_FIELDS = [
    "activity",
    "library",
    "lists",
    "reviews",
    "stats",
    "favorites"
  ];

  const fields = Object.fromEntries(
    PRIVACY_FIELDS.map(key => [key, new Node()])
  );

  let writes = 0;

  const context = vm.createContext({
    console,

    initialPrivacy: null,
    privacyReviewAvailable: false,
    privacyLoading: false,
    privacySaving: false,
    privacyLoadGeneration: 0,

    PRIVACY_FIELDS,

    $: selector => ({
      "#profilePrivacyForm": form,
      "#profilePrivacySaveBtn": save
    }[selector] || null),

    document: {
      querySelector(selector) {
        if (selector.includes("profileVisibility")) {
          return visibility;
        }

        return fields[
          selector.match(/"([^"]+)"/)?.[1]
        ] || null;
      },

      querySelectorAll() {
        return [
          visibility,
          ...Object.values(fields)
        ];
      }
    },

    showPrivacyErrors() {},

    t: key => key,

    window: {},

    ApiClient: {
      async getUserPrivacy() {
        if (failLoad) throw new Error("qa_read");

        return {
          profileVisibility: "hidden",
          ...Object.fromEntries(
            PRIVACY_FIELDS.map(key => [key, false])
          )
        };
      },

      async getHomeOnboardingSteps() {
        return review
          ? initialState()
          : { variant: "habitual" };
      },

      async updateUserPrivacy(payload) {
        writes++;

        if (failSave) throw new Error("qa_write");

        return payload;
      }
    }
  });

  vm.runInContext(
    extract(
      profile,
      "function getPrivacyFormData()",
      "function resolveAvatarSrc("
    ),
    context
  );

  vm.runInContext(
    extract(
      profile,
      "function bindPrivacyForm(",
      "function bindOpinionsNavigation("
    ),
    context
  );

  context.bindPrivacyForm();

  return {
    save,
    visibility,
    fields,

    load: () =>
      context.loadPrivacyIntoForm(),

    submit: () =>
      form.listeners.submit[0]({
        preventDefault() {}
      }),

    writes: () => writes
  };
}

test("NEW-03B: confirma privacidad intacta solo si esta pendiente", async () => {
  const f = privacyFixture();

  await f.load();

  assert.equal(f.save.disabled, false);
  assert.equal(f.visibility.value, "hidden");

  for (const field of Object.values(f.fields)) {
    assert.equal(field.checked, false);
  }

  await f.submit();

  assert.equal(f.writes(), 1);
  assert.equal(f.save.disabled, true);

  const habitual = privacyFixture({
    review: false
  });

  await habitual.load();

  assert.equal(habitual.save.disabled, true);

  await habitual.submit();

  assert.equal(habitual.writes(), 0);

  habitual.visibility.value = "friends";

  for (const callback of habitual.visibility.listeners.change) {
    callback();
  }

  assert.equal(habitual.save.disabled, false);

  await habitual.submit();

  assert.equal(habitual.writes(), 1);
});

test("NEW-03B: no guarda privacidad antes de lectura valida", async () => {
  const f = privacyFixture({
    failLoad: true
  });

  await f.load();
  await f.submit();

  assert.equal(f.save.disabled, true);
  assert.equal(f.visibility.disabled, true);
  assert.equal(f.writes(), 0);
});

test("NEW-03B: error de guardado permite reintentar", async () => {
  const f = privacyFixture({
    failSave: true
  });

  await f.load();
  await f.submit();

  assert.equal(f.writes(), 1);
  assert.equal(f.save.disabled, false);
  assert.equal(f.visibility.disabled, false);
});

test("NEW-03B: guardados simultaneos no se duplican", async () => {
  const f = privacyFixture();

  await f.load();

  await Promise.all([
    f.submit(),
    f.submit()
  ]);

  assert.equal(f.writes(), 1);
});

test("NEW-03B: traducciones y contratos de integracion", () => {
  for (const key of [
    "home_new_steps_count",
    "home_new_steps_library_count",
    "home_new_steps_completed",
    "home_new_steps_loading",
    "home_new_steps_error",
    "home_new_steps_retry",
    "home_new_steps_ready",
    "home_new_steps_action_error"
  ]) {
    assert.equal(
      i18n.split(`${key}:`).length - 1,
      2,
      key
    );
  }

  const block = extract(
    home,
    "// NEW-03B: primeros pasos funcionales.",
    "// FIN NEW-03B: primeros pasos funcionales."
  );

  assert.doesNotMatch(
    block,
    /innerHTML|localStorage|sessionStorage/
  );

  assert.match(
    home,
    /await refreshHomeWelcomeSteps\(\)/
  );

  assert.match(
    home,
    /initHomeStepsControls\(\);/
  );

  assert.match(
    css,
    /NEW-03B: primeros pasos activos/
  );
});
