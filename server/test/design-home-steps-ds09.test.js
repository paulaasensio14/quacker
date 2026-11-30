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

const marker = '<template id="ds09NewHomeTemplate">';

function getTemplate() {
  const start = html.indexOf(marker);

  assert.ok(start >= 0);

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

test("DS-09.10: conserva ambas variantes y sus espacios", () => {
  const template = getTemplate();

  for (const slot of [
    "steps",
    "popular",
    "progress",
    "collaboration"
  ]) {
    assert.equal(
      template.split(
        `data-ds09-new-slot="${slot}"`
      ).length - 1,
      1
    );
  }

  assert.equal(
    html.split('id="welcomeName"').length - 1,
    1
  );

  assert.equal(
    html.split('id="continueGrid"').length - 1,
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
});

test("DS-09.10: cuatro tareas independientes dentro de bienvenida", () => {
  const template = getTemplate();

  assert.ok(template.includes(
    'class="ds09-steps-panel"'
  ));

  assert.ok(template.includes(
    'aria-labelledby="ds09StepsTitle"'
  ));

  const order = [
    "email",
    "library",
    "import",
    "privacy"
  ];

  let previous = -1;

  for (const step of order) {
    const marker = `data-ds09-step="${step}"`;

    assert.equal(
      template.split(marker).length - 1,
      1
    );

    const current = template.indexOf(marker);

    assert.ok(current > previous);

    previous = current;
  }

  assert.ok(template.includes(
    'data-ds09-step-optional="true"'
  ));

  assert.ok(template.includes("<ol"));
});

test("DS-09.10: progreso preparado sin estados ficticios", () => {
  const template = getTemplate();

  const progress = template.match(
    /<progress[^>]*data-ds09-steps-progress[^>]*>/
  );

  assert.ok(progress);

  assert.ok(progress[0].includes('max="4"'));

  assert.ok(!progress[0].includes('value="'));

  assert.ok(template.includes(
    "data-ds09-steps-count></"
  ));

  assert.equal(
    template.split("data-ds09-step-action=").length - 1,
    4
  );

  assert.ok(!template.includes('data-state="completed"'));
  assert.ok(!template.includes("<button"));
  assert.ok(!template.includes("<script"));
  assert.ok(!template.includes("<a "));
  assert.ok(!template.includes("25%"));
  assert.ok(!template.includes("1 de 4"));
});

test("DS-09.10: traducciones completas en ambos idiomas", () => {
  const template = getTemplate();

  for (const key of [
    "home_ds09_steps_title",
    "home_ds09_steps_progress",
    "home_ds09_step_email",
    "home_ds09_step_library",
    "home_ds09_step_import",
    "home_ds09_step_privacy",
    "home_ds09_step_verify_action",
    "home_ds09_step_add_action",
    "home_ds09_step_review_action",
    "home_ds09_step_optional"
  ]) {
    assert.ok(template.includes(`"${key}"`), key);

    assert.equal(
      i18n.split(`${key}:`).length - 1,
      2,
      key
    );
  }

  assert.ok(template.includes(
    'data-i18n="library_import_cta"'
  ));
});

test("DS-09.10: diseno adaptable y estados visuales diferenciados", () => {
  const panel = rule(
    "body #view-home .ds09-steps-panel"
  );

  assert.ok(panel.includes(
    "background: var(--q-surface);"
  ));

  assert.ok(panel.includes(
    "color: var(--q-text);"
  ));

  const row = rule(
    "body #view-home .ds09-step-row"
  );

  assert.ok(row.includes("display: grid;"));
  assert.ok(row.includes("minmax(0, 1fr)"));

  const section = css.split(
    "DS-09.10: primeros pasos"
  )[1] || "";

  for (const fragment of [
    '[data-state="completed"]',
    "text-decoration: line-through;",
    "var(--q-success)",
    "var(--q-brand)",
    "::-webkit-progress-value",
    "::-moz-progress-bar",
    "@media (max-width: 640px)",
    "overflow-wrap: anywhere;"
  ]) {
    assert.ok(section.includes(fragment), fragment);
  }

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
