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
const api = read("assets/js/data/api-client.js");
const explore = read("assets/js/app/explore.js");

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

test("DS-09.11: conserva bienvenida y funciones existentes de catalogo", () => {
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

  assert.ok(api.includes(
    "async function getWeeklyFeaturedExploreFeed("
  ));

  assert.ok(api.includes(
    "async function getExploreFeed("
  ));

  assert.ok(api.includes(
    "async function createLibraryItem("
  ));

  assert.ok(explore.includes(
    "ApiClient.getWeeklyFeaturedExploreFeed("
  ));

  assert.ok(explore.includes(
    "ApiClient.createLibraryItem("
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

test("DS-09.11: panel situado despues de primeros pasos", () => {
  const template = getTemplate();

  const steps = template.indexOf(
    'data-ds09-new-slot="steps"'
  );

  const popular = template.indexOf(
    'data-ds09-new-slot="popular"'
  );

  const panel = template.indexOf(
    'class="ds09-popular-panel"'
  );

  const aside = template.indexOf(
    'class="ds09-new-aside"'
  );

  assert.ok(popular > steps);
  assert.ok(panel > popular);
  assert.ok(panel < aside);

  assert.ok(template.includes(
    'aria-labelledby="ds09PopularTitle"'
  ));
});

test("DS-09.11: tarjeta reutilizable sin contenido ni acciones ficticias", () => {
  const template = getTemplate();

  assert.equal(
    template.split('class="ds09-popular-card"').length - 1,
    1
  );

  for (const field of [
    "cover",
    "type",
    "title",
    "year",
    "action"
  ]) {
    assert.ok(
      template.includes(
        `data-ds09-popular-${field}></`
      ),
      field
    );
  }

  assert.ok(template.includes("<ul"));
  assert.ok(template.includes(
    'class="ds09-popular-card"'
  ));

  assert.ok(!template.includes("<button"));
  assert.ok(!template.includes("<img"));
  assert.ok(!template.includes("<script"));
  assert.ok(!template.includes("<a "));
  assert.ok(!template.includes("https://"));
});

test("DS-09.11: traducciones espanol e ingles", () => {
  const template = getTemplate();

  for (const key of [
    "home_ds09_popular_title",
    "home_ds09_popular_subtitle"
  ]) {
    assert.ok(template.includes(
      `data-i18n="${key}"`
    ));

    assert.equal(
      i18n.split(`${key}:`).length - 1,
      2
    );
  }

  assert.ok(i18n.includes(
    'home_ds09_popular_title: "Populares esta semana"'
  ));

  assert.ok(i18n.includes(
    'home_ds09_popular_title: "Popular this week"'
  ));
});

test("DS-09.11: portadas verticales y cuadricula adaptable", () => {
  const panel = rule(
    "body #view-home .ds09-popular-panel"
  );

  assert.ok(panel.includes(
    "background: var(--q-surface);"
  ));

  const grid = rule(
    "body #view-home .ds09-popular-grid"
  );

  assert.ok(grid.includes("display: grid;"));

  assert.ok(grid.includes(
    "repeat(auto-fill, minmax(min(100%, 94px), 1fr))"
  ));

  const cover = rule(
    "body #view-home .ds09-popular-cover"
  );

  assert.ok(cover.includes("aspect-ratio: 2 / 3;"));

  const action = rule(
    "body #view-home .ds09-popular-action"
  );

  assert.ok(action.includes("background: var(--q-brand);"));

  const section = css.split(
    "DS-09.11: populares esta semana"
  )[1] || "";

  assert.ok(section.includes(
    "@media (max-width: 380px)"
  ));

  assert.ok(section.includes("overflow-wrap: anywhere;"));
  assert.ok(section.includes(":focus-visible"));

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
