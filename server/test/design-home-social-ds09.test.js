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

function getTemplate(id) {
  const marker = `<template id="${id}">`;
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

test("DS-09.7: conserva ultima actividad, historial y recomendaciones existentes", () => {
  for (const id of [
    "lastActivityTitle",
    "lastActivityMeta",
    "lastActivityTime",
    "lastActivityProgressFill",
    "lastActivityProgressLabel",
    "lastActivityCoverImage",
    "lastActivityTypeIcon",
    "btnViewAllActivity",
    "btnMarkLastActivity",
    "activityModal"
  ]) {
    assert.equal(
      html.split(`id="${id}"`).length - 1,
      1,
      id
    );
  }

  assert.ok(logic.includes(
    "ApiClient.getRecentActivitiesDetailed("
  ));

  assert.ok(api.includes(
    "async function getRecommendations()"
  ));

  assert.ok(api.includes(
    "async function resolveRecommendation("
  ));
});

test("DS-09.7: recomendaciones y actividad funcionales", () => {
  const rec = "ds09HomeRecommendationsTemplate";
  const activity = "ds09HomeRecentActivityTemplate";

  for (const id of [rec, activity]) {
    assert.equal(
      html.split(`<template id="${id}">`).length - 1,
      1
    );

    assert.ok(getTemplate(id).length > 0);
    if (id === rec) {
      assert.ok(logic.includes(rec));

      assert.equal(
        html.split('id="ds09HomeRecommendationsMount"').length - 1,
        1
      );

      assert.ok(
        html.indexOf('id="ds09HomeRecommendationsMount"') >
        html.indexOf(`id="${rec}"`)
      );

      assert.ok(
        html.indexOf('id="ds09HomeRecommendationsMount"') >
        html.indexOf(`id="${activity}"`)
      );

      assert.ok(logic.includes("template.content.cloneNode(true)"));
      assert.ok(logic.includes("ApiClient.getHomeRecommendations()"));
      assert.ok(logic.includes("const recommendationsTask = refreshHomeRecommendations();"));
      assert.ok(logic.includes("await recommendationsTask;"));
      assert.ok(logic.includes("ApiClient.resolveRecommendation("));
    } else {
      assert.ok(logic.includes(activity));

      assert.equal(
        html.split('id="ds09HomeRecentActivityMount"').length - 1,
        1
      );

      assert.ok(
        html.indexOf('id="ds09HomeRecentActivityMount"') >
        html.indexOf(`id="${activity}"`)
      );

      assert.ok(
        html.indexOf('id="ds09HomeRecentActivityMount"') <
        html.indexOf('id="lastActivityTitle"')
      );

      assert.ok(logic.includes("ApiClient.getHomeRecentActivity()"));

      assert.ok(logic.includes(
        "const recentActivityTask = refreshHomeRecentActivity();"
      ));

      assert.ok(logic.includes("await recentActivityTask;"));

      assert.ok(api.includes(
        "async function getHomeRecentActivity("
      ));
    }
  }

  const aside = html.indexOf(
    'class="ds09-home-aside"'
  );

  const recPosition = html.indexOf(
    `id="${rec}"`
  );

  const activityPosition = html.indexOf(
    `id="${activity}"`
  );

  assert.ok(aside >= 0);
  assert.ok(recPosition > aside);
  const main = html.indexOf(
    'class="ds09-home-main"'
  );

  assert.ok(main >= 0);
  assert.ok(activityPosition > main);
  assert.ok(activityPosition < aside);
  assert.ok(activityPosition < recPosition);

  assert.ok(
    activityPosition <
    html.indexOf('id="lastActivityTitle"')
  );
});

test("DS-09.7: componentes preparados sin acciones ni datos ficticios", () => {
  const rec = getTemplate(
    "ds09HomeRecommendationsTemplate"
  );

  const activity = getTemplate(
    "ds09HomeRecentActivityTemplate"
  );

  for (const fragment of [
    "data-ds09-rec-avatar",
    "data-ds09-rec-sender",
    "data-ds09-rec-title",
    "data-ds09-rec-message",
    "data-ds09-rec-action"
  ]) {
    assert.ok(rec.includes(fragment), fragment);
    assert.ok(rec.includes(fragment + "></"));
  }

  for (const fragment of [
    "data-ds09-activity-icon",
    "data-ds09-activity-title",
    "data-ds09-activity-meta",
    "data-ds09-activity-time",
    "data-ds09-activity-action"
  ]) {
    assert.ok(activity.includes(fragment), fragment);
    assert.ok(activity.includes(fragment + "></"));
  }

  for (const template of [rec, activity]) {
    assert.ok(template.includes("<ul"));
    assert.ok(template.includes("<li"));
    assert.ok(!template.includes("<button"));
    assert.ok(!template.includes("<script"));
    assert.ok(!template.includes("<img"));
    assert.ok(!template.includes("<a "));
  }
});

test("DS-09.7: traducciones espanol e ingles", () => {
  for (const fragment of [
    'home_ds09_recommendations_title: "Te recomiendan"',
    'home_ds09_recommendations_title: "Recommended for you"',
    'home_ds09_recent_activity_title: "Actividad reciente"',
    'home_ds09_recent_activity_title: "Recent activity"'
  ]) {
    assert.ok(i18n.includes(fragment));
  }

  assert.ok(getTemplate(
    "ds09HomeRecommendationsTemplate"
  ).includes(
    'data-i18n="home_ds09_recommendations_title"'
  ));

  assert.ok(getTemplate(
    "ds09HomeRecentActivityTemplate"
  ).includes(
    'data-i18n="home_ds09_recent_activity_title"'
  ));
});

test("DS-09.7: tarjetas compactas y ultima actividad adaptable", () => {
  assert.ok(html.includes(
    'class="home-panel ds09-last-activity-panel"'
  ));

  const panel = rule(
    "body #view-home .ds09-social-panel"
  );

  assert.ok(panel.includes(
    "background: var(--q-surface);"
  ));

  assert.ok(panel.includes(
    "color: var(--q-text);"
  ));

  const card = rule(
    "body #view-home .ds09-last-activity-panel .last-activity-card"
  );

  assert.ok(card.includes("display: grid;"));
  assert.ok(card.includes("grid-template-columns:"));
  assert.ok(card.includes("minmax(0, 1fr)"));

  const section = css.split(
    "DS-09.7: recomendaciones y actividad"
  )[1] || "";

  assert.ok(section.includes(
    "@media (max-width: 380px)"
  ));

  assert.ok(section.includes(
    "@media (prefers-reduced-motion: reduce)"
  ));

  assert.ok(section.includes(
    "overflow-wrap: anywhere;"
  ));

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
