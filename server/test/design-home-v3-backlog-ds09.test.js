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

const block = css.slice(
  css.indexOf("DS-09.8:"),
  css.indexOf("DS-09.9:")
);

const marker = "backlogContainer.innerHTML = backlogUnique";
const start = logic.indexOf(marker);
const end = logic.indexOf('.join("");', start);

assert.ok(start >= 0);
assert.ok(end > start);

const renderer = logic.slice(
  start, end + '.join("");'.length
);

function extractFunction(name) {
  const start = logic.indexOf(`function ${name}(`);

  assert.ok(start >= 0, name);

  const end = logic.indexOf("\n}", start);

  assert.ok(end > start, name);

  return logic.slice(start, end + 2);
}

const helpers = [
  "_normalizeHomeItemId",
  "_normalizeHomeCoverUrl",
  "_escapeHomeAttribute",
  "formatMetaLine"
].map(extractFunction).join("\n");

function renderItem(overrides = {}, options = {}) {
  const item = {
    id: "fixture-1",
    type: "book",
    title: "Libro de prueba",
    progressPercent: 40,
    progressLabel: "40 / 100 paginas",
    daysSinceLast: 18,
    cover: "https://example.invalid/cover.jpg",
    meta: {
      pagesRead: 40,
      totalPages: 100
    },
    ...overrides
  };

  const container = {
    innerHTML: ""
  };

  const context = {
    backlogContainer: container,
    backlogUnique: [item],
    window: {
      I18n: {
        t: key => {
          if (key === "home_pages") {
            return options.pagesLabel || "paginas";
          }

          return key;
        }
      },
      typeLabel: () => options.typeLabel || "Libro"
    },
    getTypeIconSvg: () => '<svg aria-hidden="true"></svg>'
  };

  vm.runInNewContext(
    helpers + "\n" + renderer,
    context,
    { timeout: 1000 }
  );

  return container.innerHTML;
}

test("DS-09 V3.5: conserva contratos y accion Retomar", () => {
  assert.ok(html.includes('id="backlogList"'));

  assert.ok(logic.includes(
    "ApiClient.getBacklogItems(6,1)"
  ));

  assert.ok(logic.includes(
    "retomarItem(id, card)"
  ));

  assert.ok(logic.includes(
    "async function retomarItem(itemId, card)"
  ));

  assert.ok(logic.includes(
    "function renderBacklogSkeleton("
  ));

  const result = renderItem();

  for (const fragment of [
    'class="backlog-card"',
    'class="btn-retomar"',
    'data-id="fixture-1"',
    'value="40"',
    'max="100"',
    'chip-hot',
    'home_backlog_resume'
  ]) {
    assert.ok(result.includes(fragment), fragment);
  }

  assert.ok(renderItem({
    id: ""
  }) === "");
});

test("DS-09 V3.5: escapa titulo y texto de progreso", () => {
  const result = renderItem({
    title: "<b>Titulo</b> & contenido",
    progressLabel: "<i>Progreso</i>"
  });

  assert.ok(result.includes(
    "&lt;b&gt;Titulo&lt;/b&gt; &amp; contenido"
  ));

  assert.ok(result.includes(
    "&lt;i&gt;Progreso&lt;/i&gt;"
  ));

  assert.ok(!result.includes("<b>Titulo</b>"));
  assert.ok(!result.includes("<i>Progreso</i>"));
});

test("DS-09 V3.5: escapa atributos y conserva proteccion de portadas", () => {
  const result = renderItem({
    id: 'item" data-fixture="unexpected',
    type: 'book" data-other="unexpected',
    cover: "javascript:void(0)"
  });

  assert.ok(result.includes(
    'data-id="item&quot; data-fixture=&quot;unexpected"'
  ));

  assert.ok(result.includes(
    'data-type="book&quot; data-other=&quot;unexpected"'
  ));

  assert.ok(!result.includes(
    'data-fixture="unexpected"'
  ));

  assert.ok(!result.includes(
    'data-other="unexpected"'
  ));

  assert.ok(!result.includes('src="javascript:'));

  const valid = renderItem({
    cover: "https://example.invalid/a.jpg?x=1&y=2"
  });

  assert.ok(valid.includes(
    "https://example.invalid/a.jpg?x=1&amp;y=2"
  ));
});

test("DS-09 V3.5: protege tambien etiquetas y metadatos", () => {
  const result = renderItem({}, {
    typeLabel: "<b>Tipo</b>",
    pagesLabel: "<i>Paginas</i>"
  });

  assert.ok(result.includes(
    "&lt;b&gt;Tipo&lt;/b&gt;"
  ));

  assert.ok(result.includes(
    "40 / 100 &lt;i&gt;Paginas&lt;/i&gt;"
  ));

  assert.ok(!result.includes("<b>Tipo</b>"));
  assert.ok(!result.includes("<i>Paginas</i>"));
});

test("DS-09 V3.5: portadas compactas y cuadricula adaptable", () => {
  const revision = block.split(
    "V3.5: backlog compacto"
  )[1] || "";

  for (const fragment of [
    "repeat(auto-fit,",
    "max(128px, 22%)",
    ".backlog-card-cover",
    "aspect-ratio: 2 / 3;",
    ".backlog-card-title",
    ".backlog-card-progress-text",
    ".btn-retomar",
    ":focus-visible",
    ".backlog-card--skeleton",
    "grid-column: 1 / -1;",
    "@media (max-width: 640px)",
    "@media (max-width: 380px)",
    "prefers-reduced-motion"
  ]) {
    assert.ok(revision.includes(fragment), fragment);
  }

  assert.ok(!revision.includes("!important"));
  assert.ok(!revision.includes("display: none"));
  assert.ok(!/#[0-9a-f]{3,8}\b/i.test(revision));
});
