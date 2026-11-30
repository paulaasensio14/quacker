import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const root = new URL("../../", import.meta.url);

const read = path =>
  fs.readFileSync(new URL(path, root), "utf8");

const home = read("assets/js/app/home-lists-ui.js");
const lists = read("assets/js/app/lists.js");
const html = read("dashboard.html");

const plain = value =>
  JSON.parse(JSON.stringify(value));

function extract(source, first, last) {
  const start = source.indexOf(first);

  assert.ok(start >= 0, first);

  const end = source.indexOf(last, start + first.length);

  assert.ok(end > start, last);

  return source.slice(start, end);
}

class Node {
  constructor(tag = "div") {
    this.tagName = tag.toUpperCase();
    this.className = "";
    this.hidden = false;
    this.disabled = false;
    this.textContent = "";
    this.value = "";
    this.innerHTML = "";
    this.dataset = {};
    this.attrs = {};
    this.children = [];
    this.parent = null;
    this.listeners = {};

    this.classList = {
      contains: name =>
        this.className.split(" ").includes(name),

      add: name => {
        if (!this.classList.contains(name)) {
          this.className =
            `${this.className} ${name}`.trim();
        }
      },

      remove: name => {
        this.className = this.className
          .split(" ")
          .filter(value => value !== name)
          .join(" ");
      }
    };
  }

  get childNodes() {
    return this.children;
  }

  setAttribute(key, value) {
    this.attrs[key] = String(value);
  }

  getAttribute(key) {
    return this.attrs[key] ?? null;
  }

  removeAttribute(key) {
    delete this.attrs[key];
  }

  append(...nodes) {
    for (const node of nodes) {
      if (node.parent) {
        node.parent.children =
          node.parent.children.filter(
            child => child !== node
          );
      }

      node.parent = this;
      this.children.push(node);
    }
  }

  replaceWith(next) {
    const parent = this.parent;

    assert.ok(parent);

    const index = parent.children.indexOf(this);

    parent.children[index] = next;
    next.parent = parent;
    this.parent = null;
  }

  contains(node) {
    return this === node ||
      this.children.some(child => child.contains(node));
  }

  addEventListener(name, callback) {
    this.listeners[name] = callback;
  }

  querySelector(selector) {
    for (const child of this.children) {
      if (
        selector.startsWith(".") &&
        child.classList.contains(selector.slice(1))
      ) return child;

      const match =
        /^([a-z]+)?\[([^=\]]+)(?:="([^"]+)")?\]$/
          .exec(selector);

      if (
        match &&
        (!match[1] ||
          child.tagName === match[1].toUpperCase()) &&
        Object.hasOwn(child.attrs, match[2]) &&
        (match[3] === undefined ||
          child.attrs[match[2]] === match[3])
      ) return child;

      const found = child.querySelector(selector);

      if (found) return found;
    }

    return null;
  }
}

function fixture(withHome = true) {
  const mount = new Node();
  const layout = new Node();
  const aside = new Node();
  const slot = new Node();
  const panel = new Node("section");
  const action = new Node("span");
  const icon = new Node("span");
  const label = new Node("span");
  const view = new Node("section");
  const modal = new Node();
  const visibility = new Node("select");
  const name = new Node("input");
  const description = new Node("textarea");
  const save = new Node("button");
  const cancel = new Node("button");
  const close = new Node("button");
  const title = new Node("h3");

  view.className = "is-active";
  layout.className = "ds09-new-layout";
  aside.className = "ds09-new-aside";

  slot.setAttribute(
    "data-ds09-new-slot",
    "collaboration"
  );

  slot.hidden = true;

  panel.className = "ds09-new-collaboration-panel";

  action.className = "ds09-new-collaboration-action";

  action.setAttribute(
    "data-ds09-new-collaboration-action",
    ""
  );

  icon.setAttribute("aria-hidden", "true");

  label.setAttribute(
    "data-i18n",
    "home_ds09_new_collaboration_action"
  );

  label.textContent = "Crear lista compartida";

  action.append(icon, label);
  panel.append(action);
  slot.append(panel);
  aside.append(slot);
  layout.append(aside);
  mount.append(layout);

  visibility.options = [
    { value: "private" },
    { value: "public" },
    { value: "collab" }
  ];

  modal.setAttribute("aria-hidden", "true");

  const ids = {
    ds09NewHomeMount: mount,
    "view-home": view,
    listModal: modal,
    lm_visibility: visibility,
    lm_name: name,
    lm_desc: description,
    saveListModal: save,
    cancelListModal: cancel,
    closeListModal: close,
    listModalTitle: title
  };

  const listeners = new Map();
  const events = [];
  const writes = [];

  let previousFocus = null;
  let opens = 0;
  let errors = [];

  const document = {
    activeElement: null,

    createElement(tag) {
      const node = new Node(tag);

      node.focus = () => {
        document.activeElement = node;
      };

      return node;
    },

    getElementById: id => ids[id] || null,

    querySelector(selector) {
      if (selector === "#view-home") return view;

      if (selector === ".modal-overlay.is-open") {
        return modal.classList.contains("is-open")
          ? modal
          : null;
      }

      return null;
    },

    addEventListener(event, callback) {
      listeners.set(event, callback);
    },

    dispatchEvent(event) {
      events.push(event);
      listeners.get(event.type)?.(event);
      return true;
    }
  };

  name.focus = () => {
    document.activeElement = name;
  };

  const context = vm.createContext({
    document,

    console: {
      error() {}
    },

    CustomEvent: class {
      constructor(type, options = {}) {
        this.type = type;
        this.detail = options.detail;
      }
    },

    window: {
      I18n: {
        t: key => key
      },

      UIModal: {
        open(element, options) {
          assert.equal(element, modal);

          assert.equal(
            options.initialFocusSelector,
            "#lm_name"
          );

          previousFocus = document.activeElement;
          opens++;

          modal.classList.add("is-open");
          modal.setAttribute("aria-hidden", "false");

          name.focus();
        },

        close(element) {
          assert.equal(element, modal);

          modal.classList.remove("is-open");
          modal.setAttribute("aria-hidden", "true");

          previousFocus?.focus?.();
        }
      }
    },

    ApiClient: {
      async createList(payload) {
        writes.push(plain(payload));
        return { id: "new-list" };
      },

      async updateList(id, payload) {
        writes.push({ id, ...plain(payload) });
        return { ok: true };
      }
    },

    t: key => key,

    _normalizeId: value =>
      String(value ?? "").trim(),

    allLists: [{
      id: "existing",
      name: "Original",
      description: "Description",
      visibility: "public"
    }],

    editingListId: null,
    __returnToAddToListItemId: null,

    hideListErrors() {
      errors = [];
    },

    showListErrors(message) {
      errors.push(message);
    },

    getListModalErrorMessage: () => "error",

    assertListWithId(value) {
      assert.ok(value.id);
      return value;
    },

    assertListMutationOk: value => value,

    load: async () => {},

    homeWelcomeExited: false,
    homeWelcomeSkipBusy: false,
    homeCurrentVariant: "new",

    homeStepsIsActive: () =>
      view.classList.contains("is-active"),

    homeVariantElements: () => ({
      mount,
      status: { hidden: true }
    })
  });

  vm.runInContext(
    extract(
      lists,
      "function openListModal(",
      "function showListErrors("
    ),
    context
  );

  vm.runInContext(
    extract(
      lists,
      "async function saveListFromModal(",
      "function _showConfirmDeleteErrors("
    ),
    context
  );

  if (lists.includes("// NEW-06: acceso colaborativo desde Inicio.")) {
    vm.runInContext(
      extract(
        lists,
        "// NEW-06: acceso colaborativo desde Inicio.",
        "// FIN NEW-06: acceso colaborativo desde Inicio."
      ),
      context
    );
  }

  vm.runInContext(
    extract(
      lists,
      'document.addEventListener("quacker:lists-create-request", (e) => {',
      "requestAnimationFrame(() => {"
    ),
    context
  );

  if (withHome) {
    vm.runInContext(
      extract(
        home,
        "// NEW-06: colaboracion de bienvenida.",
        "// FIN NEW-06: colaboracion de bienvenida."
      ),
      context
    );
  }

  return {
    context,
    document,
    mount,
    slot,
    panel,
    modal,
    visibility,
    name,
    description,
    save,
    view,
    icon,
    label,
    writes,
    events,
    errors: () => errors,
    opens: () => opens,

    activate() {
      context.activateHomeNewCollaboration();

      return panel.querySelector(
        "button[data-ds09-new-collaboration-action]"
      );
    },

    close() {
      context.closeListModal();
    },

    request(detail) {
      document.dispatchEvent({
        type: "quacker:lists-create-request",
        detail
      });
    }
  };
}

test("NEW-06: creacion habitual privada y edicion conservada", () => {
  const f = fixture(false);

  f.context.openListModal(null);

  assert.equal(f.visibility.value, "private");
  assert.equal(f.visibility.disabled, false);

  f.close();

  f.context.openListModal("existing");

  assert.equal(f.visibility.value, "public");
  assert.equal(f.name.value, "Original");
  assert.equal(f.description.value, "Description");

  assert.equal(f.writes.length, 0);
});

test("NEW-06: activacion semantica sin duplicar botones", () => {
  const f = fixture();

  const button = f.activate();

  assert.ok(button);
  assert.equal(button.tagName, "BUTTON");
  assert.equal(button.type, "button");
  assert.equal(f.slot.hidden, false);

  assert.equal(button.children[0], f.icon);
  assert.equal(button.children[1], f.label);

  assert.equal(f.activate(), button);

  assert.equal(f.opens(), 0);
  assert.equal(f.writes.length, 0);
});

test("NEW-06: apertura colaborativa y recuperacion del foco", () => {
  const f = fixture();
  const button = f.activate();

  button.listeners.click();

  assert.equal(f.opens(), 1);
  assert.equal(f.visibility.value, "collab");
  assert.equal(f.visibility.disabled, false);

  assert.equal(
    f.document.activeElement,
    f.name
  );

  assert.equal(f.writes.length, 0);

  f.close();

  assert.equal(
    f.document.activeElement,
    button
  );
});

test("NEW-06: cancelar no deja visibilidad colaborativa residual", () => {
  const f = fixture();
  const button = f.activate();

  button.listeners.click();

  assert.equal(f.visibility.value, "collab");

  f.close();

  f.context.openListModal(null);

  assert.equal(f.visibility.value, "private");
  assert.equal(f.writes.length, 0);
});

test("NEW-06: guardar respeta la eleccion explicita del usuario", async () => {
  for (const chosen of ["collab", "private", "public"]) {
    const f = fixture();
    const button = f.activate();

    button.listeners.click();

    assert.equal(f.writes.length, 0);

    await f.context.saveListFromModal();

    assert.equal(f.writes.length, 0);
    assert.ok(f.errors().length);

    f.name.value = "Lista de prueba";
    f.visibility.value = chosen;

    await f.context.saveListFromModal();

    assert.equal(f.writes.length, 1);

    assert.deepEqual(f.writes[0], {
      name: "Lista de prueba",
      description: "",
      visibility: chosen,
      items: []
    });

    assert.equal(
      f.events.some(event =>
        event.type === "quacker:lists-created"
      ),
      false
    );
  }
});

test("NEW-06: no sustituye un formulario ya abierto", () => {
  const f = fixture();
  const button = f.activate();

  f.context.openListModal("existing");

  f.name.value = "Edicion sin guardar";

  button.listeners.click();

  assert.equal(f.opens(), 1);

  assert.equal(
    f.name.value,
    "Edicion sin guardar"
  );

  assert.equal(f.visibility.value, "public");
  assert.equal(f.writes.length, 0);
});

test("NEW-06: rechaza acciones antiguas fuera de bienvenida", () => {
  const f = fixture();
  const button = f.activate();

  f.view.classList.remove("is-active");

  button.listeners.click();

  assert.equal(f.opens(), 0);

  f.view.classList.add("is-active");

  f.context.homeWelcomeSkipBusy = true;

  button.listeners.click();

  assert.equal(f.opens(), 0);

  f.context.homeWelcomeSkipBusy = false;
  f.context.homeWelcomeExited = true;
  f.context.homeCurrentVariant = "habitual";

  button.listeners.click();

  assert.equal(f.opens(), 0);
  assert.equal(f.writes.length, 0);
});

test("NEW-06: error de apertura recuperable y sin escrituras", () => {
  const f = fixture();
  const button = f.activate();

  f.context.window.UIModal.open = () => {};

  button.listeners.click();

  const feedback = f.panel.querySelector(
    ".ds09-new-collaboration-feedback"
  );

  assert.equal(
    feedback.textContent,
    "home_new_steps_action_error"
  );

  assert.equal(f.writes.length, 0);

  f.context.window.UIModal.open = modal => {
    modal.classList.add("is-open");
  };

  button.listeners.click();

  assert.equal(feedback.textContent, "");
  assert.equal(f.visibility.value, "collab");
});

test("NEW-06: solicitud anterior desde Biblioteca conserva su contexto", () => {
  const f = fixture(false);

  f.request({
    returnToAddToListItemId: "library-item"
  });

  assert.equal(f.visibility.value, "private");

  assert.equal(
    f.context.__returnToAddToListItemId,
    "library-item"
  );

  assert.equal(f.writes.length, 0);
});

test("NEW-06: contexto antiguo de Biblioteca no pasa a Inicio", () => {
  const f = fixture();
  const button = f.activate();

  f.context.__returnToAddToListItemId = "old-item";

  button.listeners.click();

  assert.equal(f.visibility.value, "collab");

  assert.equal(
    f.context.__returnToAddToListItemId,
    null
  );
});

test("NEW-06: solicitud colaborativa sin boton valido se rechaza", () => {
  const f = fixture();

  f.request({
    origin: "home-onboarding",
    triggerEl: null
  });

  assert.equal(f.opens(), 0);
  assert.equal(f.writes.length, 0);
});

test("NEW-06: integracion sin crear listas directamente desde Inicio", () => {
  const block = extract(
    home,
    "// NEW-06: colaboracion de bienvenida.",
    "// FIN NEW-06: colaboracion de bienvenida."
  );

  assert.match(
    block,
    /quacker:lists-create-request/
  );

  assert.doesNotMatch(
    block,
    /ApiClient|innerHTML|inviteListMember|createListLinkInvite/
  );

  assert.match(
    home,
    /activateHomeNewCollaboration\(\);/
  );

  const template = extract(
    html,
    '<template id="ds09NewHomeTemplate">',
    "</template>"
  );

  assert.doesNotMatch(
    template,
    /<button|<script/
  );
});
