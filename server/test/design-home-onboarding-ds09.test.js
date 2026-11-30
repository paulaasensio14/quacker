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
const appCore = read("assets/js/app/app-core.js");

const marker = '<template id="ds09NewHomeTemplate">';

function getTemplate() {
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

test("DS-09.9: conserva Inicio habitual y recuperacion de errores", () => {
  for (const id of [
    "view-home",
    "homeDashboardError",
    "homeDashboardRetry",
    "welcomeName",
    "welcomeSubtitle",
    "continueGrid",
    "backlogList",
    "metricWeeklyTime",
    "challengeTitle",
    "lastActivityTitle"
  ]) {
    assert.equal(
      html.split(`id="${id}"`).length - 1,
      1,
      id
    );
  }

  assert.ok(html.includes('class="ds09-home-layout"'));
  assert.ok(logic.includes("function refreshHomeIfActive("));
  assert.ok(logic.includes("setHomeDashboardError"));
});

test("DS-09.9: variante independiente y funcional dentro de Inicio", () => {
  const start = html.indexOf(marker);

  assert.equal(html.split(marker).length - 1, 1);

  assert.ok(start > html.indexOf('id="view-home"'));
  assert.ok(start > html.indexOf('id="homeDashboardRetry"'));
  assert.ok(start < html.indexOf('id="welcomeName"'));
  assert.ok(start < html.indexOf('id="view-explore"'));

  assert.ok(getTemplate().includes(
    'class="ds09-new-home"'
  ));

  assert.equal(
    html.split('class="ds09-new-home"').length - 1,
    1
  );

  assert.ok(logic.includes(
    'document.getElementById("ds09NewHomeTemplate")'
  ));

  assert.equal(
    html.split('id="ds09NewHomeMount"').length - 1,
    1
  );

  assert.ok(logic.includes(
    "ApiClient.getHomeOnboardingState()"
  ));
  assert.ok(!appCore.includes("ds09NewHomeTemplate"));
});

test("DS-09.9: bienvenida y cuatro espacios independientes", () => {
  const template = getTemplate();

  assert.ok(template.includes("ds09-new-header"));
  assert.ok(template.includes("ds09-new-layout"));

  const main = template.indexOf(
    'class="ds09-new-main"'
  );

  const aside = template.indexOf(
    'class="ds09-new-aside"'
  );

  assert.ok(main >= 0);
  assert.ok(aside > main);

  for (const slot of ["steps", "popular"]) {
    const position = template.indexOf(
      `data-ds09-new-slot="${slot}"`
    );

    assert.ok(position > main);
    assert.ok(position < aside);
  }

  for (const slot of ["progress", "collaboration"]) {
    assert.ok(
      template.indexOf(`data-ds09-new-slot="${slot}"`) > aside
    );
  }

  assert.ok(!template.includes("<button"));
  assert.ok(!template.includes("<script"));
  assert.ok(!template.includes("<a "));
  assert.ok(!template.includes('id="welcomeName"'));
});

test("DS-09.9: textos de bienvenida en espanol e ingles", () => {
  const template = getTemplate();

  for (const key of [
    "home_ds09_new_eyebrow",
    "home_ds09_new_title",
    "home_ds09_new_subtitle"
  ]) {
    assert.ok(template.includes(`data-i18n="${key}"`));

    assert.equal(
      i18n.split(`${key}:`).length - 1,
      2
    );
  }

  for (const value of [
    "Bienvenida",
    "Welcome",
    "Empecemos por tu biblioteca",
    "Let’s start with your library",
    "Cuatro pasos rápidos",
    "Four quick steps"
  ]) {
    assert.ok(i18n.includes(value), value);
  }
});

test("DS-09.9: estructura responsive y temas oficiales", () => {
  const layout = rule(
    "body #view-home .ds09-new-layout"
  );

  assert.ok(layout.includes("display: grid;"));

  assert.ok(layout.includes(
    "grid-template-columns: minmax(0, 1fr);"
  ));

  const title = rule(
    "body #view-home .ds09-new-header h2"
  );

  assert.ok(title.includes("font-size: clamp("));
  assert.ok(title.includes("color: var(--q-text);"));
  assert.ok(title.includes("overflow-wrap: anywhere;"));

  const section = css.split(
    "DS-09.9: Inicio recien registrado"
  )[1] || "";

  assert.ok(section.includes(
    "@media (min-width: 1180px)"
  ));

  assert.ok(section.includes(
    "minmax(0, 2.3fr) minmax(260px, 1fr)"
  ));

  assert.ok(section.includes(
    "@media (max-width: 640px)"
  ));

  assert.ok(!section.includes("!important"));
  // NEW-03B: permitir exclusivamente ocultacion semantica.
  const semanticHiddenRule =
    "body #view-home #ds09NewHomeMount [hidden] {\n" +
    "  display: none;\n" +
    "}";

  assert.equal(
    section.split(semanticHiddenRule).length - 1,
    1,
    "La ocultacion debe limitarse al atributo hidden"
  );

  const withoutSemanticHidden =
    section.replace(semanticHiddenRule, "");

  assert.ok(
    !withoutSemanticHidden.includes("display: none"),
    "No se permite ocultar otros elementos del diseno"
  );

  assert.doesNotMatch(
    withoutSemanticHidden,
    /\bdisplay\s*:\s*none\b/i,
    "No se permiten otras variantes de ocultacion"
  );
});
