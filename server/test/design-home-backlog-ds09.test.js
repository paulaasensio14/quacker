import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const root = new URL("../../", import.meta.url);

const read = path =>
  fs.readFileSync(new URL(path, root), "utf8");

const html = read("dashboard.html");
const css = read("assets/css/design-home.css");
const logic = read("assets/js/app/home-lists-ui.js");
const api = read("assets/js/data/api-client.js");

function rule(selector) {
  const start = css.indexOf(selector + " {");

  if (start < 0) return "";

  const open = css.indexOf("{", start);
  const end = css.indexOf("}", open);

  return css.slice(open + 1, end);
}

test("DS-09.8: conserva seleccion, progreso y acciones reales del backlog", () => {
  assert.equal(
    html.split('id="backlogList"').length - 1,
    1
  );

  for (const fragment of [
    "ApiClient.getBacklogItems(6,1)",
    "backlogUnique",
    "seenIds",
    "seenKeys",
    "getCanonicalContentKey",
    "daysSinceLast",
    "backlog-card-progress-fill",
    "btn-retomar",
    "retomarItem(id, card)",
    "btnBacklogGoLibrary",
    "btnBacklogGoExplore",
    "function renderBacklogSkeleton("
  ]) {
    assert.ok(logic.includes(fragment), fragment);
  }

  assert.ok(api.includes(
    "async function getBacklogItems("
  ));
});

test("DS-09.8: panel ligero y cuadricula de portadas", () => {
  const panel = rule(
    "body:is(.dark-theme, :not(.dark-theme)) #view-home .home-backlog"
  );

  assert.ok(panel.includes("background: transparent;"));
  assert.ok(panel.includes("border: 0;"));
  assert.ok(panel.includes("box-shadow: none;"));

  const grid = rule(
    "body #view-home .backlog-grid"
  );

  assert.ok(grid.includes("display: grid;"));

  assert.ok(grid.includes(
    "repeat(auto-fill, minmax(min(100%, 145px), 1fr))"
  ));
});

test("DS-09.8: portadas verticales y contenido compacto", () => {
  const card = rule(
    "body #view-home .backlog-card"
  );

  assert.ok(card.includes("min-width: 0;"));
  assert.ok(card.includes("max-width: none;"));
  assert.ok(card.includes("box-shadow: none;"));

  const cover = rule(
    "body #view-home .backlog-card-cover"
  );

  assert.ok(cover.includes("aspect-ratio: 2 / 3;"));
  assert.ok(cover.includes("height: auto;"));

  const title = rule(
    "body #view-home .backlog-card-title"
  );

  assert.ok(title.includes("overflow-wrap: anywhere;"));
});

test("DS-09.8: progreso, inactividad y accion retomar accesible", () => {
  const button = rule(
    "body #view-home .backlog-card .btn-retomar"
  );

  assert.ok(button.includes("min-height: 36px;"));
  assert.ok(button.includes("background: var(--q-surface);"));
  assert.ok(button.includes("color: var(--q-text);"));

  const focus = rule(
    "body #view-home .backlog-card .btn-retomar:focus-visible"
  );

  assert.ok(focus.includes(
    "outline: 2px solid var(--q-info);"
  ));

  const section = css.split(
    "DS-09.8: backlog olvidado"
  )[1] || "";

  assert.ok(section.includes(".chip-warm"));
  assert.ok(section.includes(".chip-hot"));
  assert.ok(section.includes("var(--q-warning)"));
  assert.ok(section.includes("var(--q-danger)"));
  assert.ok(section.includes("::-webkit-progress-value"));
  assert.ok(section.includes("::-moz-progress-bar"));
});

test("DS-09.8: conserva estados vacios, carga y movimiento reducido", () => {
  const section = css.split(
    "DS-09.8: backlog olvidado"
  )[1] || "";

  assert.ok(section.includes(".home-backlog-empty"));
  assert.ok(section.includes("grid-column: 1 / -1;"));
  assert.ok(section.includes(".backlog-card--skeleton"));
  assert.ok(section.includes(".backlog-card.is-removing"));

  assert.ok(section.includes(
    "@media (prefers-reduced-motion: reduce)"
  ));

  assert.ok(section.includes(
    "@media (max-width: 380px)"
  ));

  assert.ok(!section.includes("!important"));
  {
    // NEW-03B: excepcion semantica exacta.
    const semanticHiddenRule = "body #view-home #ds09NewHomeMount [hidden] {\n  display: none;\n}";

    assert.equal(
      section.split(semanticHiddenRule).length - 1,
      1,
      "Solo se admite la regla hidden autorizada"
    );

    const withoutSemanticHidden =
      section.replace(semanticHiddenRule, "");

    assert.ok(!withoutSemanticHidden.includes("display: none"));

    assert.doesNotMatch(
      withoutSemanticHidden,
      /\bdisplay\s*:\s*none\b/i,
      "No se permiten otras ocultaciones CSS"
    );
  }
});
