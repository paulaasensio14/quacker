import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const root = new URL("../../", import.meta.url);

const read = path =>
  fs.readFileSync(new URL(path, root), "utf8");

const html = read("dashboard.html");
const css = read("assets/css/design-home.css");
const i18n = read("assets/js/app/i18n.js");

const logic = read("assets/js/app/home-lists-ui.js");

function getTemplate() {
  const marker = '<template id="ds09HomeUpdatesTemplate">';
  const start = html.indexOf(marker);

  if (start < 0) return "";

  const end = html.indexOf("</template>", start);

  assert.ok(end > start);

  return html.slice(start + marker.length, end);
}

function rule(selector) {
  const start = css.indexOf(selector + " {");

  if (start < 0) return "";

  const open = css.indexOf("{", start);
  const end = css.indexOf("}", open);

  return css.slice(open + 1, end);
}

test("DS-09.6: conserva los paneles funcionales existentes", () => {
  for (const id of [
    "continueGrid",
    "backlogList",
    "challengeTitle",
    "metricWeeklyTime",
    "lastActivityTitle"
  ]) {
    assert.equal(
      html.split(`id="${id}"`).length - 1,
      1
    );
  }

  assert.ok(logic.includes("ApiClient.getHomeStats()"));
  assert.ok(logic.includes("ApiClient.getMonthlyChallenge()"));
});

test("DS-09.6: plantilla funcional entre progreso y backlog", () => {
  const marker = '<template id="ds09HomeUpdatesTemplate">';

  const position = html.indexOf(marker);

  assert.equal(html.split(marker).length - 1, 1);

  assert.ok(position > html.indexOf('id="continueGrid"'));

  assert.ok(position < html.indexOf('id="backlogList"'));

  assert.ok(getTemplate().includes("ds09-updates-panel"));

  assert.equal(
    html.split('class="ds09-updates-panel"').length - 1,
    1
  );

  // HOME-06B: conservar el molde inerte y activar su contenido real.
  assert.equal(
    html.split('id="ds09HomeUpdatesMount"').length - 1,
    1
  );

  const mountPosition = html.indexOf('id="ds09HomeUpdatesMount"');

  assert.ok(mountPosition > position);
  assert.ok(mountPosition < html.indexOf('id="backlogList"'));

  assert.ok(logic.includes(
    'document.getElementById("ds09HomeUpdatesTemplate")'
  ));

  assert.ok(logic.includes(
    'document.getElementById("ds09HomeUpdatesMount")'
  ));

  assert.ok(logic.includes(
    "template.content.cloneNode(true)"
  ));

  assert.ok(logic.includes(
    "ApiClient.getHomeSeriesNews()"
  ));

  assert.ok(logic.includes(
    "mount.replaceChildren(fragment)"
  ));

  assert.ok(logic.includes(
    "const seriesNewsTask = refreshHomeSeriesNews();"
  ));
});

test("DS-09.6: componente preparado sin datos ni acciones ficticias", () => {
  const template = getTemplate();

  for (const field of [
    "cover",
    "title",
    "description",
    "date",
    "status",
    "action"
  ]) {
    assert.ok(
      template.includes(`data-ds09-update-${field}`),
      field
    );
  }

  assert.ok(template.includes("<ul"));
  assert.ok(template.includes("<li"));

  assert.ok(!template.includes("<button"));
  assert.ok(!template.includes("<script"));
  assert.ok(!template.includes("<a "));
  assert.ok(!template.includes("<img"));
  assert.ok(!template.includes("http://"));
  assert.ok(!template.includes("https://"));

  for (const field of [
    "title",
    "description",
    "date",
    "status",
    "action"
  ]) {
    assert.ok(
      template.includes(`data-ds09-update-${field}></`),
      `Campo no vacio: ${field}`
    );
  }
});

test("DS-09.6: encabezado disponible en espanol e ingles", () => {
  assert.ok(getTemplate().includes(
    'data-i18n="home_followed_updates_title"'
  ));

  assert.ok(i18n.includes(
    'home_followed_updates_title: "Novedades de lo que sigues"'
  ));

  assert.ok(i18n.includes(
    'home_followed_updates_title: "Updates from what you follow"'
  ));

  assert.equal(
    i18n.split("home_followed_updates_title:").length - 1,
    2
  );
});

test("DS-09.6: filas compactas, temas oficiales y responsive", () => {
  const panel = rule(
    "body #view-home .ds09-updates-panel"
  );

  assert.ok(panel.includes("background: var(--q-surface);"));
  assert.ok(panel.includes("color: var(--q-text);"));

  const row = rule(
    "body #view-home .ds09-update-row"
  );

  assert.ok(row.includes("display: grid;"));
  assert.ok(row.includes("minmax(0, 1fr)"));

  const section = css.split(
    "DS-09.6: novedades y estrenos"
  )[1] || "";

  assert.ok(section.includes("@media (max-width: 640px)"));
  assert.ok(section.includes("overflow-wrap: anywhere;"));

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
