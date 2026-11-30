import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const root = new URL("../../", import.meta.url);

const read = path =>
  fs.readFileSync(new URL(path, root), "utf8");

const html = read("dashboard.html");
const css = read("assets/css/design-home.css");
const i18n = read("assets/js/app/i18n.js");
const lists = read("assets/js/app/lists.js");
const logic = read("assets/js/app/home-lists-ui.js");

function getTemplate() {
  const marker = '<template id="ds09NewHomeTemplate">';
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

test("DS-09.12: conserva bienvenida y creacion de listas existente", () => {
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

  assert.ok(template.includes("ds09-steps-panel"));
  assert.ok(template.includes("ds09-popular-panel"));

  assert.ok(lists.includes(
    "quacker:lists-create-request"
  ));

  assert.ok(lists.includes(
    "openListModal(null)"
  ));

  assert.ok(html.includes(
    'value="collab" data-i18n="lists_visibility_collab"'
  ));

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

test("DS-09.12: dos tarjetas independientes en columna secundaria", () => {
  const template = getTemplate();

  const aside = template.indexOf(
    'class="ds09-new-aside"'
  );

  const progress = template.indexOf(
    'class="ds09-new-progress-panel"'
  );

  const collab = template.indexOf(
    'class="ds09-new-collaboration-panel"'
  );

  assert.ok(aside >= 0);
  assert.ok(progress > aside);
  assert.ok(collab > progress);

  assert.ok(template.includes(
    'aria-labelledby="ds09NewProgressTitle"'
  ));

  assert.ok(template.includes(
    'aria-labelledby="ds09NewCollaborationTitle"'
  ));
});

test("DS-09.12: ilustracion decorativa y acciones inactivas", () => {
  const template = getTemplate();

  const illustration = template.match(
    /<svg[^>]*class="ds09-progress-illustration"[^>]*>/
  );

  assert.ok(illustration);

  assert.ok(illustration[0].includes(
    'aria-hidden="true"'
  ));

  assert.ok(illustration[0].includes(
    'focusable="false"'
  ));

  assert.equal(
    template.split(
      'data-ds09-new-collaboration-action'
    ).length - 1,
    1
  );

  assert.ok(!template.includes("<button"));
  assert.ok(!template.includes("<script"));
  assert.ok(!template.includes("<img"));
  assert.ok(!template.includes("<a "));
  assert.ok(!template.includes('id="metricWeeklyTime"'));
});

test("DS-09.12: cinco traducciones en espanol e ingles", () => {
  const template = getTemplate();

  for (const key of [
    "home_ds09_new_progress_title",
    "home_ds09_new_progress_text",
    "home_ds09_new_collaboration_title",
    "home_ds09_new_collaboration_text",
    "home_ds09_new_collaboration_action"
  ]) {
    assert.ok(
      template.includes(`data-i18n="${key}"`),
      key
    );

    assert.equal(
      i18n.split(`${key}:`).length - 1,
      2,
      key
    );
  }
});

test("DS-09.12: diseno adaptable mediante tokens oficiales", () => {
  const section = css.split(
    "DS-09.12: progreso y colaboracion"
  )[1] || "";

  assert.ok(section.length > 0);

  const progress = rule(
    "body #view-home .ds09-new-progress-panel"
  );

  assert.ok(progress.includes("text-align: center;"));

  assert.ok(progress.includes(
    "background: var(--q-surface);"
  ));

  const collab = rule(
    "body #view-home .ds09-new-collaboration-panel"
  );

  assert.ok(collab.includes(
    "background: var(--q-surface);"
  ));

  for (const fragment of [
    "var(--q-brand)",
    "var(--q-text)",
    "var(--q-book)",
    "var(--q-series)",
    "overflow-wrap: anywhere;",
    "@media (max-width: 640px)",
    ":focus-visible"
  ]) {
    assert.ok(section.includes(fragment), fragment);
  }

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
