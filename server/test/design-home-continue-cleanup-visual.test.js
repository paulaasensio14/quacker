import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const root = new URL("../../", import.meta.url);

const read = path =>
  fs.readFileSync(new URL(path, root), "utf8");

const html = read("dashboard.html");
const css = read("assets/css/design-home.css");
const logic = read("assets/js/app/home-lists-ui.js");

const start = css.indexOf(
  "DS-09.3: tarjetas de progreso"
);

const end = css.indexOf(
  "DS-09.4: panel de estadisticas",
  start
);

assert.ok(start >= 0);
assert.ok(end > start);

const block = css.slice(start, end);

const revisionStart = block.indexOf(
  "V3.2: refinamiento de tarjetas y filtros"
);

assert.ok(revisionStart >= 0);

const base = block.slice(0, revisionStart);
const revision = block.slice(revisionStart);

function escapeRegex(value) {
  return value.replace(
    /[.*+?^${}()|[\]\\]/g,
    "\\$&"
  );
}

function rules(source, selector) {
  const pattern = new RegExp(
    "^\\s*" +
      escapeRegex(selector) +
      "\\s*\\{([^{}]*)\\}",
    "gm"
  );

  return Array.from(
    source.matchAll(pattern),
    match => match[1]
  );
}

function rule(source, selector) {
  const matches = rules(source, selector);

  assert.ok(
    matches.length > 0,
    `Regla no localizada: ${selector}`
  );

  return matches[0];
}

function mediaBlocks(source, query) {
  const marker = `@media (${query})`;
  const result = [];
  let cursor = 0;

  while (true) {
    const index = source.indexOf(marker, cursor);

    if (index < 0) break;

    const open = source.indexOf(
      "{",
      index + marker.length
    );

    assert.ok(open >= 0);

    let depth = 1;
    let end = open + 1;

    while (end < source.length && depth > 0) {
      if (source[end] === "{") depth++;
      if (source[end] === "}") depth--;
      end++;
    }

    assert.equal(depth, 0);

    result.push(
      source.slice(open + 1, end - 1)
    );

    cursor = end;
  }

  return result.join("\n");
}

function requireDeclarations(source, declarations) {
  for (const [property, value] of declarations) {
    const pattern = new RegExp(
      "(?:^|;)\\s*" +
        escapeRegex(property) +
        "\\s*:\\s*" +
        escapeRegex(value) +
        "\\s*(?:;|$)"
    );

    assert.match(
      source,
      pattern,
      `${property}: ${value}`
    );
  }
}

const panelSelector =
  "body #view-home .home-continue-panel";

const headerSelector =
  "body #view-home .home-continue-header";

const filtersSelector =
  "body #view-home .home-continue-filters";

const pillsSelector =
  "body #view-home .home-continue-pills";

const buttonSelector =
  `${pillsSelector} .pill-filter-sm`;

const gridSelector =
  "body #view-home .home-continue-grid";

const cardSelector =
  "body #view-home .cw-card";

const coverSelector =
  "body #view-home .cw-cover";

test(
  "HOME-CONTINUE VISUAL RED 01: titulo y contador agrupados",
  () => {
    const header = rule(base, headerSelector);

    requireDeclarations(header, [
      ["flex-direction", "column"],
      ["align-items", "flex-start"],
      ["justify-content", "flex-start"],
      ["min-width", "0"]
    ]);

    assert.match(
      html,
      /class="home-panel-header home-continue-header"[\s\S]*?<h3\b[\s\S]*?id="continueCountLabel"[\s\S]*?<\/div>\s*<\/div>/
    );
  }
);

test(
  "HOME-CONTINUE VISUAL RED 02: filtros adaptables",
  () => {
    const filters = rule(base, filtersSelector);
    const pills = rule(base, pillsSelector);
    const button = rule(revision, buttonSelector);

    requireDeclarations(filters, [
      ["min-width", "0"],
      ["max-width", "100%"]
    ]);

    requireDeclarations(pills, [
      ["min-width", "0"],
      ["max-width", "100%"],
      ["flex-wrap", "wrap"]
    ]);

    requireDeclarations(button, [
      ["min-width", "0"],
      ["max-width", "100%"],
      ["white-space", "normal"],
      ["overflow-wrap", "anywhere"]
    ]);
  }
);

test(
  "HOME-CONTINUE VISUAL RED 03: filtros tactiles en movil",
  () => {
    const mobile = mediaBlocks(
      block,
      "max-width: 640px"
    );

    const button = rule(
      mobile,
      buttonSelector
    );

    requireDeclarations(button, [
      ["min-height", "44px"]
    ]);

    const grid = rule(
      mobile,
      gridSelector
    );

    requireDeclarations(grid, [
      ["grid-template-columns", "minmax(0, 1fr)"]
    ]);
  }
);

test(
  "HOME-CONTINUE VISUAL RED 04: elimina estilos de etiqueta obsoleta",
  () => {
    assert.ok(
      !block.includes(".home-continue-filter-label"),
      "La etiqueta Tipo ya no existe en Continuar"
    );

    assert.ok(
      !block.includes(".cw-status-pill")
    );

    assert.ok(
      !block.includes("#btnGoLibraryFromContinue")
    );
  }
);

test(
  "HOME-CONTINUE VISUAL CONTROL 01: conserva distribucion de escritorio",
  () => {
    const panel = rule(base, panelSelector);

    requireDeclarations(panel, [
      ["background", "transparent"],
      ["border", "0"],
      ["box-shadow", "none"]
    ]);

    const desktop = mediaBlocks(
      revision,
      "min-width: 1180px"
    );

    const desktopPanel = rule(
      desktop,
      panelSelector
    );

    const desktopHeader = rule(
      desktop,
      headerSelector
    );

    const desktopFilters = rule(
      desktop,
      filtersSelector
    );

    const desktopGrid = rule(
      desktop,
      gridSelector
    );

    requireDeclarations(desktopPanel, [
      ["display", "grid"]
    ]);

    assert.match(
      desktopPanel,
      /grid-template-columns\s*:/
    );

    requireDeclarations(desktopHeader, [
      ["flex-direction", "column"],
      ["align-items", "flex-start"]
    ]);

    requireDeclarations(desktopFilters, [
      ["align-items", "flex-end"]
    ]);

    requireDeclarations(desktopGrid, [
      ["grid-column", "1 / -1"]
    ]);
  }
);

test(
  "HOME-CONTINUE VISUAL CONTROL 02: conserva cuadricula y tarjetas",
  () => {
    const grid = rule(base, gridSelector);
    const card = rule(base, cardSelector);
    const cover = rule(base, coverSelector);

    requireDeclarations(grid, [
      ["display", "grid"],
      [
        "grid-template-columns",
        "repeat(auto-fit, minmax(min(100%, max(270px, 45%)), 1fr))"
      ],
      ["min-width", "0"]
    ]);

    requireDeclarations(card, [
      ["grid-template-columns", "76px minmax(0, 1fr)"],
      ["min-height", "148px"],
      ["background", "var(--q-surface)"]
    ]);

    requireDeclarations(cover, [
      ["aspect-ratio", "2 / 3"],
      ["height", "auto"],
      ["min-height", "0"]
    ]);

    assert.match(
      html,
      /id="continueGrid"/
    );
  }
);

test(
  "HOME-CONTINUE VISUAL CONTROL 03: conserva temas y foco",
  () => {
    const focus = rule(
      revision,
      `${buttonSelector}:focus-visible`
    );

    requireDeclarations(focus, [
      ["outline", "2px solid var(--q-info)"],
      ["outline-offset", "2px"]
    ]);

    const active = rule(
      revision,
      `${buttonSelector}.active`
    );

    requireDeclarations(active, [
      ["background", "var(--q-surface)"],
      ["color", "var(--q-text)"]
    ]);

    assert.ok(
      revision.includes("body:not(.dark-theme)")
    );

    assert.ok(
      revision.includes(":not(.cw-card--completed)")
    );

    assert.ok(
      revision.includes("::-webkit-progress-value")
    );

    assert.ok(
      revision.includes("::-moz-progress-bar")
    );

    assert.ok(!block.includes("!important"));
    assert.ok(!block.includes("display: none"));
  }
);

test(
  "HOME-CONTINUE VISUAL CONTROL 04: conserva skeleton progreso y acciones",
  () => {
    const skeleton = rule(
      base,
      "body #view-home .cw-card--skeleton .cw-body"
    );

    requireDeclarations(skeleton, [
      ["display", "flex"],
      ["flex-direction", "column"]
    ]);

    for (const fragment of [
      "function renderContinueSkeleton(",
      "cw-card--skeleton",
      "cw-progress-summary",
      "cw-progress-percent",
      "cw-progress-fill",
      "cw-register-btn",
      "cw-tick-btn",
      "applyProgressTick(id, btn)"
    ]) {
      assert.ok(
        logic.includes(fragment),
        fragment
      );
    }

    assert.match(
      logic,
      /const CONTINUE_LIMIT\s*=\s*4\s*;/
    );

    assert.ok(
      block.includes("grid-column: 1 / -1;")
    );

    assert.ok(
      block.includes('data-kind="serie"')
    );

    assert.ok(
      block.includes('data-kind="pelicula"')
    );

    assert.ok(
      block.includes('data-kind="book"')
    );

    assert.ok(
      block.includes('data-kind="game"')
    );
  }
);
