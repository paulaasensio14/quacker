import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const root = new URL("../../", import.meta.url);

const read = file =>
  fs.readFileSync(new URL(file, root), "utf8");

const css = read("assets/css/design-home.css");
const logic = read("assets/js/app/home-lists-ui.js");
const html = read("dashboard.html");

const startMarker = "DS-09.3: tarjetas de progreso";
const endMarker = "DS-09.4: panel de estadisticas";

const start = css.indexOf(startMarker);
const end = css.indexOf(endMarker, start);

assert.ok(start >= 0);
assert.ok(end > start);

const block = css.slice(start, end);

const revisionMarker =
  "V3.2: refinamiento de tarjetas y filtros";

const revisionIndex = block.indexOf(revisionMarker);

assert.ok(revisionIndex >= 0);

const base = block.slice(0, revisionIndex);
const revision = block.slice(revisionIndex);

function escapeRegex(value) {
  return value.replace(
    /[.*+?^${}()|[\]\\]/g,
    "\\$&"
  );
}

function mediaBlocks(source, condition) {
  const pattern = new RegExp(
    "@media\\s*\\(" +
    escapeRegex(condition) +
    "\\)\\s*\\{",
    "g"
  );

  const blocks = [];

  for (const match of source.matchAll(pattern)) {
    const opening = match.index + match[0].length - 1;

    let depth = 1;
    let index = opening + 1;

    for (; index < source.length; index++) {
      if (source[index] === "{") depth++;
      if (source[index] === "}") depth--;

      if (depth === 0) break;
    }

    assert.equal(depth, 0);

    blocks.push(
      source.slice(opening + 1, index)
    );
  }

  return blocks.join("\n");
}

function rule(source, selector) {
  const pattern = new RegExp(
    "^\\s*" +
    escapeRegex(selector) +
    "\\s*\\{([^{}]*)\\}",
    "m"
  );

  const result = source.match(pattern);

  assert.ok(result, `Regla no localizada: ${selector}`);

  return result[1];
}

function declaration(body, property, expected) {
  const pattern = new RegExp(
    "(?:^|;)\\s*" +
    escapeRegex(property) +
    "\\s*:\\s*([^;]+);"
  );

  const result = body.match(pattern);

  assert.ok(result, `Declaracion ausente: ${property}`);

  assert.equal(
    result[1].trim().replace(/\s+/g, " "),
    expected,
    property
  );
}

const mobile = mediaBlocks(
  block,
  "max-width: 640px"
);

const desktop = mediaBlocks(
  revision,
  "min-width: 1180px"
);

const allMobile = mediaBlocks(
  css,
  "max-width: 640px"
);

const pills = "body #view-home .home-continue-pills";
const filter = `${pills} .pill-filter-sm`;

const realCard =
  "body #view-home .cw-card:not(.cw-card--skeleton)";

const realBody = `${realCard} > .cw-body`;
const footer = `${realBody} > .cw-footer-row`;

// Ejecutar el fragmento original de renderizado,
// sin peticiones HTTP ni acceso a datos reales.

const renderStart = logic.indexOf(
  "continueGrid.innerHTML = visibleItems"
);

assert.ok(renderStart >= 0);

const renderEnd = logic.indexOf(
  '.join("");',
  renderStart
);

assert.ok(renderEnd > renderStart);

const renderSource = logic.slice(
  renderStart,
  renderEnd + '.join("");'.length
);

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderCard(overrides = {}, lang = "es") {
  const item = {
    id: "qa-mobile-test",
    type: "serie",
    title: "Contenido sintetico",
    platform: "",
    cover: "",
    progressPercent: 20,
    progressLabel: "T1 · E3 · 20%",
    meta: "",
    ...overrides
  };

  const continueGrid = {
    innerHTML: ""
  };

  const context = {
    continueGrid,
    visibleItems: [item],
    window: {
      I18n: {
        getLang: () => lang,
        t: key => key
      },
      LibraryUI: {
        renderLibraryTypeIcon: () => "<svg></svg>"
      }
    },
    _normalizeHomeItemId: id => id,
    _normalizeHomeCoverUrl: value => value || "",
    _escapeHomeAttribute: escapeHtml,
    getTypeIconSvg: () => "<svg></svg>",
    typeLabel: type => type,
    formatMetaLine: current => current.meta || "",
    getHomeCardProgressLabel: type => `register_${type}`
  };

  vm.runInNewContext(
    renderSource,
    context,
    { timeout: 1000 }
  );

  assert.ok(continueGrid.innerHTML);

  return {
    markup: continueGrid.innerHTML,
    item
  };
}

function normalizedText(text) {
  return text.replace(/\s+/g, " ").trim();
}

function progressLabels(markup) {
  const match = markup.match(
    /<div class="cw-progress-label cw-progress-summary">\s*<span>([\s\S]*?)<\/span>\s*<span class="cw-progress-percent">([\s\S]*?)<\/span>\s*<\/div>/
  );

  assert.ok(match, "Etiquetas de progreso no localizadas");

  return {
    detail: normalizedText(match[1]),
    percent: normalizedText(match[2])
  };
}

// REQUISITOS NUEVOS

test(
  "HOME-MOBILE RED 01: filtros equilibrados 3 mas 2",
  () => {
    const group = rule(mobile, pills);

    declaration(group, "display", "grid");

    declaration(
      group,
      "grid-template-columns",
      "repeat(6, minmax(0, 1fr))"
    );

    declaration(group, "width", "100%");

    const button = rule(mobile, filter);

    declaration(button, "grid-column", "span 2");
    declaration(button, "min-height", "44px");

    const lastTwo = rule(
      mobile,
      `${filter}:nth-last-child(-n+2)`
    );

    declaration(lastTwo, "grid-column", "span 3");
  }
);

test(
  "HOME-MOBILE RED 02: acciones de ancho completo",
  () => {
    const body = rule(mobile, realBody);

    declaration(body, "display", "contents");

    const cover = rule(
      mobile,
      `${realCard} > .cw-cover`
    );

    declaration(cover, "grid-column", "1");
    declaration(cover, "grid-row", "1 / span 5");

    const content = rule(
      mobile,
      `${realBody} > :not(.cw-footer-row)`
    );

    declaration(content, "grid-column", "2");
    declaration(content, "min-width", "0");

    const actions = rule(mobile, footer);

    declaration(actions, "grid-column", "1 / -1");
    declaration(actions, "flex-wrap", "wrap");

    const buttons = rule(
      mobile,
      `${footer} > button`
    );

    declaration(buttons, "flex", "1 1 auto");
    declaration(buttons, "min-width", "0");
    declaration(buttons, "max-width", "100%");
    declaration(buttons, "min-height", "44px");
    declaration(buttons, "white-space", "normal");
    declaration(buttons, "overflow-wrap", "anywhere");
  }
);

test(
  "HOME-MOBILE RED 03: porcentaje unico en series",
  () => {
    const cases = [
      ["T1 · E3 · 20%", "T1 · E3", "es"],
      ["T1 · E4 · 30 %", "T1 · E4", "es"],
      ["S1 · E3 · 20%", "S1 · E3", "en"]
    ];

    for (const [label, expected, lang] of cases) {
      const result = renderCard({
        progressLabel: label,
        progressPercent: label.includes("30") ? 30 : 20
      }, lang);

      const labels = progressLabels(result.markup);

      assert.equal(labels.detail, expected);

      assert.match(labels.percent, /^(20|30)\s*%$/);

      assert.equal(result.item.progressLabel, label);
    }
  }
);

test(
  "HOME-MOBILE RED 04: porcentaje unico y datos conservados",
  () => {
    const cases = [
      {
        type: "book",
        label: "42 / 200 páginas · 21 %",
        expected: "42 / 200 páginas",
        pct: 21,
        lang: "es"
      },
      {
        type: "book",
        label: "42 / 200 pages · 21%",
        expected: "42 / 200 pages",
        pct: 21,
        lang: "en"
      },
      {
        type: "game",
        label: "3 h · 12,5\u00a0%",
        expected: "3 h",
        pct: 12.5,
        lang: "es"
      },
      {
        type: "game",
        label: "3 h · 12.5%",
        expected: "3 h",
        pct: 12.5,
        lang: "en"
      },
      {
        type: "pelicula",
        label: "20%",
        expected: "",
        pct: 20,
        lang: "es"
      },
      {
        type: "book",
        label: "42 páginas",
        expected: "42 páginas",
        pct: 21,
        lang: "es"
      }
    ];

    for (const item of cases) {
      const result = renderCard({
        type: item.type,
        progressLabel: item.label,
        progressPercent: item.pct
      }, item.lang);

      const labels = progressLabels(result.markup);

      assert.equal(
        labels.detail,
        item.expected,
        item.label
      );

      const expectedPercent = new Intl.NumberFormat(
        item.lang === "en" ? "en-US" : "es-ES",
        {
          style: "percent",
          maximumFractionDigits: 1
        }
      ).format(item.pct / 100);

      assert.equal(
        labels.percent,
        normalizedText(expectedPercent)
      );

      assert.equal(
        result.item.progressLabel,
        item.label
      );

      assert.equal(
        result.item.progressPercent,
        item.pct
      );
    }
  }
);

// CONTROLES DE CONSERVACION

test(
  "HOME-MOBILE CONTROL 01: filtros y accesibilidad",
  () => {
    const filterTypes = [
      ...html.matchAll(
        /<button\b[^>]*\bcw-type-pill\b[^>]*>/g
      )
    ].map(match => {
      const button = match[0];

      assert.match(
        button,
        /aria-pressed="(?:true|false)"/
      );

      return button.match(/data-type="([^"]+)"/)[1];
    });

    assert.deepEqual(filterTypes, [
      "all",
      "serie",
      "book",
      "game",
      "pelicula"
    ]);

    declaration(
      rule(mobile, filter),
      "min-height",
      "44px"
    );

    declaration(
      rule(revision, `${filter}:focus-visible`),
      "outline",
      "2px solid var(--q-info)"
    );
  }
);

test(
  "HOME-MOBILE CONTROL 02: escritorio conservado",
  () => {
    const panel = rule(
      desktop,
      "body #view-home .home-continue-panel"
    );

    declaration(panel, "display", "grid");

    declaration(
      panel,
      "grid-template-columns",
      "minmax(0, 1fr) minmax(0, 1.6fr)"
    );

    declaration(
      rule(base, "body #view-home .cw-card"),
      "grid-template-columns",
      "76px minmax(0, 1fr)"
    );

    declaration(
      rule(base, "body #view-home .home-continue-grid"),
      "grid-template-columns",
      "repeat(auto-fit, minmax(min(100%, max(270px, 45%)), 1fr))"
    );
  }
);

test(
  "HOME-MOBILE CONTROL 03: precision y accesibilidad del progreso",
  () => {
    const result = renderCard({
      progressPercent: 99.96,
      progressLabel: "S1 · E9"
    }, "en");

    const labels = progressLabels(result.markup);

    assert.equal(labels.detail, "S1 · E9");
    assert.equal(labels.percent, "99.9%");

    assert.match(
      result.markup,
      /<progress\s+class="cw-progress-fill"\s+value="99\.96"\s+max="100"\s+aria-label="99\.9%"/
    );

    assert.equal(result.item.progressPercent, 99.96);

    assert.doesNotMatch(
      result.markup,
      /cw-card--completed/
    );
  }
);

test(
  "HOME-MOBILE CONTROL 04: acciones reales y skeleton",
  () => {
    const result = renderCard();

    assert.match(
      result.markup,
      /class="btn-secondary cw-register-btn" aria-haspopup="dialog"/
    );

    assert.match(
      result.markup,
      /class="cw-tick-btn" data-id="qa-mobile-test"/
    );

    assert.ok(
      logic.includes("openHomeCardProgress(btn)")
    );

    assert.ok(
      logic.includes("applyProgressTick(id, btn)")
    );

    assert.ok(
      logic.includes("const CONTINUE_LIMIT = 4;")
    );

    declaration(
      rule(
        base,
        "body #view-home .cw-card--skeleton .cw-body"
      ),
      "display",
      "flex"
    );

    assert.ok(
      allMobile.includes(".cw-register-btn")
    );

    assert.ok(
      allMobile.includes(".cw-tick-btn")
    );
  }
);
