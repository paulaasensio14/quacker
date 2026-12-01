import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const root = new URL("../../", import.meta.url);

const read = path =>
  fs.readFileSync(new URL(path, root), "utf8");

const html = read("dashboard.html");
const css = read("assets/css/design-home.css");
const logic = read("assets/js/app/home-lists-ui.js");

const render = logic.slice(
  logic.indexOf("function renderContinueWatching()"),
  logic.indexOf("function initContinueWatching(")
);

const block = css.slice(
  css.indexOf("DS-09.3: tarjetas de progreso"),
  css.indexOf("DS-09.4: panel de estadisticas")
);

test("DS-09 V3.2: conserva filtros y acciones reales", () => {
  for (const type of [
    "all", "serie", "pelicula", "book", "game"
  ]) {
    assert.ok(html.includes(`data-type="${type}"`));
  }

  for (const state of [
    "in_progress", "not_started", "completed"
  ]) {
    assert.ok(html.includes(`data-status="${state}"`));
  }

  assert.ok(render.includes("applyProgressTick(id, btn)"));
  assert.ok(render.includes("if (btn.disabled) return"));
  assert.ok(render.includes('btn.dataset.busy === "1"'));
  assert.ok(render.includes('statusMatches(item, "in_progress")'));
  assert.ok(render.includes("pct > 0 && pct < 100"));
  assert.ok(!render.includes("cwStatusFilter"));
  assert.ok(!html.includes("cw-status-pill"));
  assert.ok(!html.includes('id="btnGoLibraryFromContinue"'));
  assert.ok(logic.includes("function renderContinueSkeleton("));
});

test("DS-09 V3.2: cuadricula sin columnas vacias y tarjetas compactas", () => {
  assert.ok(block.includes(
    "repeat(auto-fit, minmax(min(100%, max(270px, 45%)), 1fr))"
  ));

  assert.ok(block.includes(
    "grid-template-columns: 76px minmax(0, 1fr);"
  ));

  assert.ok(block.includes("min-height: 148px;"));
  assert.ok(block.includes("aspect-ratio: 2 / 3;"));
});

test("DS-09 V3.2: etiqueta de tipo dentro del cuerpo de la tarjeta", () => {
  assert.match(
    render,
    /<div class="cw-body">\s*<span class="cw-cover-type-badge"/
  );

  assert.ok(render.includes(
    'data-kind="${_escapeHomeAttribute(item.type)}"'
  ));

  assert.ok(render.includes(
    '${_escapeHomeAttribute(typeIconLabel)}</span>'
  ));

  for (const type of ["serie", "pelicula", "book", "game"]) {
    assert.ok(block.includes(`[data-kind="${type}"]`));
  }
});

test("DS-09 V3.2: porcentaje agrupado con progreso", () => {
  assert.ok(render.includes(
    'class="cw-progress-label cw-progress-summary"'
  ));

  assert.ok(render.includes(
    'class="cw-progress-percent"'
  ));

  assert.ok(render.includes(
    '${_escapeHomeAttribute(footerLabel)}</span>'
  ));

  assert.ok(!render.includes(
    '<span>${footerLabel}</span>'
  ));

  assert.ok(render.includes('max="100"'));
  assert.ok(render.includes('aria-label="${progressPercentLabel}"'));
});

test("DS-09 V3.2: filtros integrados y temas protegidos", () => {
  const revision = block.split(
    "V3.2: refinamiento de tarjetas y filtros"
  )[1] || "";

  for (const fragment of [
    "@media (min-width: 1180px)",
    ".home-continue-header",
    ".home-continue-filters",
    ".pill-filter-sm.active",
    ":focus-visible",
    "grid-column: 1 / -1;",
    "body:not(.dark-theme)",
    ":not(.cw-card--completed)",
    "::-webkit-progress-value",
    "::-moz-progress-bar",
    "@media (max-width: 640px)"
  ]) {
    assert.ok(revision.includes(fragment), fragment);
  }

  assert.ok(!revision.includes("!important"));
  assert.ok(!revision.includes("display: none"));
});
