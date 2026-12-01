import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const root = new URL("../../", import.meta.url);

const read = path => fs.readFileSync(
  new URL(path, root),
  "utf8"
);

const html = read("dashboard.html");

const logic = read(
  "assets/js/app/home-lists-ui.js"
);

const i18n = read(
  "assets/js/app/i18n.js"
);

const sections = [
  ...html.matchAll(
    /<section\b[^>]*>[\s\S]*?<\/section>/g
  )
].map(match => match[0]);

const panel = sections.find(
  section => section.includes('id="continueGrid"')
) || "";

const renderStart = logic.indexOf(
  "function renderContinueWatching()"
);

const renderEnd = logic.indexOf(
  "function initContinueWatching(",
  renderStart
);

assert.ok(panel);
assert.ok(renderStart >= 0);
assert.ok(renderEnd > renderStart);

const render = logic.slice(
  renderStart,
  renderEnd
);

function typeButtons() {
  return [
    ...panel.matchAll(
      /<button\b[^>]*\bcw-type-pill\b[^>]*>[\s\S]*?<\/button>/g
    )
  ].map(match => match[0]);
}

function typeValues() {
  return typeButtons().map(
    button => button.match(
      /data-type="([^"]+)"/
    )?.[1]
  );
}

// Nuevos requisitos del rework.

test("HOME-CONTINUE RED 01: elimina Ver todo y su controlador", () => {
  assert.doesNotMatch(
    panel,
    /btnGoLibraryFromContinue|home_continue_view_all/
  );

  assert.doesNotMatch(
    logic,
    /\bbtnGoLibraryFromContinue\b/
  );
});

test("HOME-CONTINUE RED 02: elimina filtros de estado y listeners", () => {
  assert.doesNotMatch(
    panel,
    /cw-status-pill|home_filter_status|data-status=/
  );

  assert.doesNotMatch(
    logic,
    /\bcwStatusButtons\b|\.cw-status-pill\b/
  );
});

test("HOME-CONTINUE RED 03: elimina etiqueta redundante Tipo", () => {
  assert.doesNotMatch(
    panel,
    /home-continue-filter-label|home_filter_type/
  );
});

test("HOME-CONTINUE RED 04: orden y nombres de la maqueta", () => {
  assert.deepEqual(
    typeValues(),
    ["all", "serie", "book", "game", "pelicula"]
  );

  const game = typeButtons().find(
    button => button.includes('data-type="game"')
  );

  assert.ok(game);

  assert.match(
    game,
    /data-i18n="home_continue_filter_games"/
  );

  assert.match(
    game,
    />\s*Juegos\s*<\/button>/
  );

  assert.match(
    i18n,
    /home_continue_filter_games:\s*"Juegos"/
  );

  assert.match(
    i18n,
    /home_continue_filter_games:\s*"Games"/
  );
});

test("HOME-CONTINUE RED 05: estado fijo en progreso real", () => {
  assert.doesNotMatch(
    logic,
    /\bcwStatusFilter\b/
  );

  assert.match(
    render,
    /pct\s*>\s*0\s*&&\s*pct\s*<\s*100/
  );

  assert.match(
    render,
    /statusMatches\(item,\s*"in_progress"\)/
  );

  assert.match(
    render,
    /cwTypeFilter\s*!==\s*"all"/
  );
});

test("HOME-CONTINUE RED 06: contador y mensajes coherentes", () => {
  for (const key of [
    "home_continue_count_singular",
    "home_continue_count_plural"
  ]) {
    assert.match(
      i18n,
      new RegExp(
        key + ':\\s*"en curso"'
      )
    );

    assert.match(
      i18n,
      new RegExp(
        key + ':\\s*"in progress"'
      )
    );

    assert.ok(render.includes(key));
  }

  assert.match(
    i18n,
    /home_continue_empty_filtered_text:\s*"Prueba a cambiar el tipo para ver otros contenidos\."/
  );

  assert.match(
    i18n,
    /home_continue_empty_filtered_text:\s*"Try changing the type to see other content\."/
  );

  assert.doesNotMatch(
    i18n,
    /home_continue_empty_filtered_text:[^\n]*(tipo o el estado|type or status)/
  );
});

// Contratos que deben mantenerse.

test("HOME-CONTINUE CONTROL 01: conserva titulo contador y grid", () => {
  for (const fragment of [
    'data-i18n="home_continue_title"',
    'id="continueCountLabel"',
    'id="continueGrid"'
  ]) {
    assert.ok(panel.includes(fragment), fragment);

    assert.equal(
      panel.split(fragment).length - 1,
      1
    );
  }
});

test("HOME-CONTINUE CONTROL 02: conserva cinco tipos disponibles", () => {
  assert.equal(typeButtons().length, 5);

  assert.deepEqual(
    typeValues().sort(),
    ["all", "serie", "book", "game", "pelicula"].sort()
  );

  const active = typeButtons().filter(
    button => /\bactive\b/.test(button)
  );

  assert.equal(active.length, 1);

  assert.ok(
    active[0].includes('data-type="all"')
  );

  assert.match(
    logic,
    /cwTypeButtons\.forEach/
  );

  assert.match(
    logic,
    /cwTypeFilter = btn\.dataset\.type/
  );
});

test("HOME-CONTINUE CONTROL 03: biblioteca conserva sus estados", () => {
  const libraryButtons = [
    ...html.matchAll(
      /<button\b[^>]*\blib-status-pill\b[^>]*>/g
    )
  ].map(match => match[0]);

  const states = libraryButtons.map(
    button => button.match(
      /data-status="([^"]+)"/
    )?.[1]
  );

  assert.deepEqual(
    states.sort(),
    [
      "all",
      "in_progress",
      "not_started",
      "completed"
    ].sort()
  );
});

test("HOME-CONTINUE CONTROL 04: conserva progreso acciones y limite", () => {
  assert.match(
    logic,
    /const CONTINUE_LIMIT\s*=\s*4\b/
  );

  for (const fragment of [
    "applyProgressTick(id, btn)",
    "cw-progress-fill",
    "cw-progress-summary",
    "cw-progress-percent",
    "btnContinueResetFilters",
    "btnContinueGoLibrary",
    "btnContinueGoExplore",
    "items.slice(0, CONTINUE_LIMIT)"
  ]) {
    assert.ok(render.includes(fragment), fragment);
  }

  assert.match(
    logic,
    /function renderContinueSkeleton\(/
  );

  assert.match(
    render,
    /items\.sort/
  );
});
