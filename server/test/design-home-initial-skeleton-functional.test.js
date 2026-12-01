import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

function read(path) {
  return fs.readFileSync(
    new URL(`../../${path}`, import.meta.url),
    "utf8"
  );
}

const html = read("dashboard.html");

const source = read(
  "assets/js/app/home-lists-ui.js"
);

const css = read(
  "assets/css/design-home-skeleton.css"
);

const feedback = read(
  "assets/css/design-feedback.css"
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

function fixture(variant = "loading") {
  const skeleton = { hidden: false };

  const status = { hidden: false };

  const message = {
    textContent: "",
    dataset: {}
  };

  const retry = { hidden: true };

  const habitual = { hidden: true };
  const mount = { hidden: true };

  const attributes = {};

  const view = {
    classList: {
      toggle() {}
    },

    setAttribute(name, value) {
      attributes[name] = value;
    }
  };

  const elements = {
    ds09HomeSkeleton: skeleton,
    ds09HomeVariantStatus: status,
    ds09HomeVariantMessage: message,
    ds09HomeVariantRetry: retry,
    ds09HabitualHomeMount: habitual,
    ds09NewHomeMount: mount,
    "view-home": view
  };

  const context = vm.createContext({
    homeCurrentVariant: variant,

    window: {
      I18n: {
        t: key => key
      }
    },

    document: {
      getElementById(id) {
        return elements[id] || null;
      },

      querySelector() {
        return null;
      }
    },

    $: () => null,

    updateLastActivityNavigation() {},
    updateHomeGreeting() {},
    updateHomeGreetingSummary() {}
  });

  for (const name of [
    "homeVariantElements",
    "setHomeVariantStatus",
    "setHomeDashboardLoading"
  ]) {
    vm.runInContext(
      extract(name),
      context
    );
  }

  return {
    context,
    skeleton,
    status,
    message,
    retry,
    habitual,
    mount,
    attributes
  };
}

test(
  "HOME-SKEL: skeleton visible desde el HTML inicial",
  () => {
    const opening = html.match(
      /<div\b[^>]*\bid="ds09HomeSkeleton"[^>]*>/i
    );

    assert.ok(
      opening,
      "Falta el skeleton global de Inicio"
    );

    assert.match(
      opening[0],
      /aria-hidden="true"/
    );

    assert.doesNotMatch(
      opening[0],
      /\s+hidden(?:\s|=|>)/
    );
  }
);

test(
  "HOME-SKEL: estilos propios con tokens y movimiento reducido",
  () => {
    const marker =
      "/* DS-09: Inicio skeleton */";

    const start = css.indexOf(marker);

    assert.ok(
      start >= 0,
      "Faltan estilos del skeleton global"
    );

    const block = css.slice(start);

    assert.match(
      block,
      /var\(--q-skeleton-base\)/
    );

    assert.match(
      block,
      /var\(--q-skeleton-highlight\)/
    );

    assert.match(
      block,
      /#ds09HomeSkeleton\[hidden\]\s*\{[^}]*display:\s*none\s*!important/
    );

    assert.match(
      block,
      /@media\s*\(prefers-reduced-motion:\s*reduce\)/
    );

    const links = [...html.matchAll(
      /href="([^"]+)"/g
    )].map(match => match[1]);

    const skeletonPath =
      "assets/css/design-home-skeleton.css";

    const homePath =
      "assets/css/design-home.css";

    assert.equal(
      links.filter(path => path === skeletonPath).length,
      1
    );

    assert.equal(
      links.indexOf(skeletonPath) + 1,
      links.indexOf(homePath)
    );

    assert.ok(
      links.indexOf(homePath) <
      links.indexOf("assets/css/design-feedback.css")
    );

    // Las ocultaciones se limitan a los estados
    // de carga y al movimiento reducido.

    const allowedRules = [
      "#ds09HomeSkeleton[hidden] {\n" +
        "  display: none !important;\n}",

      "#view-home #ds09HomeSkeleton:not([hidden]) ~ #ds09HabitualHomeMount,\n" +
        "#view-home #ds09HomeSkeleton:not([hidden]) ~ #ds09NewHomeMount {\n" +
        "  display: none !important;\n}",

      "#view-home .ds09-skeleton-shape::after {\n" +
        "    animation: none;\n" +
        "    transform: none;\n" +
        "    display: none;\n" +
        "  }"
    ];

    let remaining = block;

    for (const rule of allowedRules) {
      assert.equal(
        remaining.split(rule).length - 1,
        1,
        "Regla semantica ausente o duplicada"
      );

      remaining = remaining.replace(rule, "");
    }

    assert.doesNotMatch(
      remaining,
      /!important/
    );

    assert.doesNotMatch(
      remaining,
      /\bdisplay\s*:\s*none\b/i
    );
  }
);

test(
  "HOME-SKEL: error de variante retira skeleton y permite reintentar",
  () => {
    const f = fixture();

    f.context.setHomeVariantStatus(
      "home_new_variant_error",
      true
    );

    assert.equal(f.status.hidden, false);
    assert.equal(f.retry.hidden, false);

    assert.equal(
      f.message.textContent,
      "home_new_variant_error"
    );

    assert.equal(
      f.skeleton.hidden,
      true,
      "El skeleton no debe permanecer tras un error"
    );
  }
);

test(
  "HOME-SKEL: bienvenida nueva retira skeleton general",
  () => {
    const f = fixture("new");

    f.mount.hidden = false;

    f.context.setHomeVariantStatus();

    assert.equal(f.status.hidden, true);
    assert.equal(f.retry.hidden, true);
    assert.equal(f.mount.hidden, false);

    assert.equal(
      f.skeleton.hidden,
      true,
      "La bienvenida debe sustituir al skeleton"
    );
  }
);

test(
  "HOME-SKEL: fin de carga habitual retira skeleton",
  () => {
    const f = fixture("habitual");

    f.context.setHomeDashboardLoading(false);

    assert.equal(
      f.attributes["aria-busy"],
      "false"
    );

    assert.equal(
      f.skeleton.hidden,
      true,
      "El skeleton debe desaparecer al cargar Inicio"
    );
  }
);

test(
  "HOME-SKEL control: esperar datos habituales sin retirar skeleton",
  () => {
    const f = fixture("habitual");

    f.context.setHomeVariantStatus();

    assert.equal(f.status.hidden, true);

    assert.equal(
      f.skeleton.hidden,
      false
    );
  }
);

test(
  "HOME-SKEL control: conserva sistema de carga DS-07",
  () => {
    assert.match(
      feedback,
      /--q-skeleton-base:\s*#e7e3da/
    );

    assert.match(
      feedback,
      /--q-skeleton-base:\s*#292e38/
    );

    assert.match(
      feedback,
      /@keyframes qSkeletonShimmer/
    );

    assert.match(
      source,
      /function renderContinueSkeleton\(/
    );

    assert.match(
      source,
      /function renderBacklogSkeleton\(/
    );
  }
);
