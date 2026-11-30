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

function rule(selector) {
  const start = css.indexOf(selector + " {");

  if (start < 0) return "";

  const open = css.indexOf("{", start);
  const end = css.indexOf("}", open);

  return css.slice(open + 1, end);
}

test("DS-09.4: conserva metricas reales y contratos existentes", () => {
  for (const id of [
    "metricWeeklyTime",
    "metricWeeklyTodayPill",
    "metricInProgress",
    "metricCompletedYear",
    "metricCompletedTodayPill",
    "metricStreak"
  ]) {
    assert.equal(
      html.split(`id="${id}"`).length - 1,
      1,
      id
    );

    assert.ok(logic.includes(id));
  }

  for (const fragment of [
    "ApiClient.getHomeStats()",
    "stats.weeklyMinutes",
    "stats.inProgressCount",
    "stats.completedThisYear",
    "stats.currentStreak", "ApiClient.getHomeConsistencyStats()",
    "setMetricLoading"
  ]) {
    assert.ok(logic.includes(fragment), fragment);
  }
});

test("DS-09.4: panel identificado y traducido", () => {
  const heading =
    'class="ds09-metrics-title" data-i18n="home_summary"';

  assert.equal(html.split(heading).length - 1, 1);

  assert.equal(
    html.split('id="ds09MetricsTitle"').length - 1,
    1
  );

  assert.ok(
    html.includes('aria-labelledby="ds09MetricsTitle"')
  );

  assert.ok(i18n.includes(
    'home_summary: "Resumen de tu actividad en Quacker"'
  ));

  assert.ok(i18n.includes(
    'home_summary: "Summary of your activity in Quacker"'
  ));
});

test("DS-09.4: resumen compacto con dos columnas", () => {
  const panel = rule(
    "body #view-home .ds09-home-aside .home-metrics-row"
  );

  assert.ok(panel.includes("display: grid;"));
  assert.ok(panel.includes(
    "grid-template-columns: repeat(2, minmax(0, 1fr));"
  ));

  assert.ok(panel.includes(
    "background: var(--q-surface);"
  ));

  assert.ok(panel.includes(
    "border: 1px solid var(--q-border);"
  ));

  assert.ok(rule(
    "body #view-home .ds09-metrics-title"
  ).includes("grid-column: 1 / -1;"));
});

test("DS-09.4: tarjetas sin sombras ni movimiento innecesario", () => {
  const card = rule(
    "body #view-home .home-metrics-row .metric-card"
  );

  assert.ok(card.includes("flex-direction: column;"));
  assert.ok(card.includes("box-shadow: none;"));
  assert.ok(card.includes("transform: none;"));
  assert.ok(card.includes("background: var(--q-surface-2);"));

  const value = rule(
    "body #view-home .home-metrics-row .metric-value:not(.is-skeleton)"
  );

  assert.ok(value.includes("color: var(--q-text);"));
  assert.ok(value.includes("overflow-wrap: anywhere;"));
  assert.ok(value.includes("font-variant-numeric: tabular-nums;"));
});

test("DS-09.4: protege skeletons y adapta pantallas estrechas", () => {
  const section = css.split(
    "DS-09.4: panel de estadisticas"
  )[1] || "";

  assert.ok(section.includes(
    "@media (max-width: 380px)"
  ));

  assert.ok(section.includes(
    ".metric-value.is-skeleton"
  ));

  assert.ok(section.includes(
    "grid-template-columns: minmax(0, 1fr);"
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
