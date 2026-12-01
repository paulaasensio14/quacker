import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const root = new URL("../../", import.meta.url);

function read(path) {
  return fs.readFileSync(
    new URL(path, root),
    "utf8"
  );
}

const html = read("dashboard.html");

const css = read(
  "assets/css/design-home.css"
);

const logic = read(
  "assets/js/app/home-lists-ui.js"
);

function rule(selector) {
  const marker = selector + " {";

  const start = css.indexOf(marker);

  if (start < 0) return "";

  const open = css.indexOf("{", start);
  const end = css.indexOf("}", open);

  return css.slice(open + 1, end);
}

test("DS-09.3: conserva filtros, progreso y estados existentes", () => {
  for (const id of [
    "continueGrid",
    "continueCountLabel"
  ]) {
    assert.equal(
      html.split(`id="${id}"`).length - 1,
      1
    );
  }

  assert.ok(html.includes("cw-type-pill"));
  assert.ok(!html.includes("cw-status-pill"));
  assert.ok(!html.includes('id="btnGoLibraryFromContinue"'));
  assert.ok(!logic.includes("btnGoLibraryFromContinue"));
  assert.ok(!logic.includes("cwStatusFilter"));

  for (const fragment of [
    "function renderContinueWatching()",
    "function renderContinueSkeleton(",
    "cw-card--skeleton",
    "cw-card--completed",
    "cw-tick-btn",
    "cw-progress-fill",
    "applyProgressTick(id, btn)",
    "home_continue_empty_filtered_title"
  ]) {
    assert.ok(
      logic.includes(fragment),
      fragment
    );
  }
});

test("DS-09.3: panel ligero y cuadricula adaptable", () => {
  const panel = rule(
    "body #view-home .home-continue-panel"
  );

  assert.ok(panel.includes("background: transparent;"));
  assert.ok(panel.includes("border: 0;"));
  assert.ok(panel.includes("box-shadow: none;"));

  const grid = rule(
    "body #view-home .home-continue-grid"
  );

  assert.ok(grid.includes("display: grid;"));

  assert.ok(
    grid.includes(
      "repeat(auto-fit, minmax(min(100%, max(270px, 45%)), 1fr))"
    )
  );
});

test("DS-09.3: tarjetas compactas con portada y texto legibles", () => {
  const card = rule(
    "body #view-home .cw-card"
  );

  assert.ok(card.includes("min-height: 148px;"));
  assert.ok(card.includes("grid-template-columns:"));
  assert.ok(card.includes("minmax(0, 1fr)"));
  assert.ok(card.includes("background: var(--q-surface);"));

  const cover = rule(
    "body #view-home .cw-cover"
  );

  assert.ok(cover.includes("height: auto;"));
  assert.ok(cover.includes("min-height: 0;"));

  const title = rule(
    "body #view-home .cw-title"
  );

  assert.ok(title.includes("overflow-wrap: anywhere;"));
  assert.ok(title.includes("-webkit-line-clamp: 2;"));
});

test("DS-09.3: controles secundarios y foco accesible", () => {
  const action = rule(
    "body #view-home .cw-tick-btn:not(:disabled)"
  );

  assert.ok(action.includes("min-height: 36px;"));
  assert.ok(action.includes("background: var(--q-surface);"));
  assert.ok(action.includes("color: var(--q-text);"));

  const focus = rule(
    "body #view-home .cw-tick-btn:focus-visible"
  );

  assert.ok(
    focus.includes("outline: 2px solid var(--q-info);")
  );
});

test("DS-09.3: conserva carga, errores y adaptacion movil", () => {
  const section = css.split(
    "DS-09.3: tarjetas de progreso"
  )[1] || "";

  assert.ok(section.length > 0);

  assert.ok(
    section.includes("@media (max-width: 640px)")
  );

  assert.ok(
    section.includes(".cw-card--skeleton .cw-body")
  );

  assert.ok(
    section.includes("grid-column: 1 / -1;")
  );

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
