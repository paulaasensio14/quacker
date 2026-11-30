import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const root = new URL("../../", import.meta.url);

const read = path =>
  fs.readFileSync(new URL(path, root), "utf8");

const html = read("dashboard.html");
const css = read("assets/css/design-home.css");
const logic = read("assets/js/app/home-lists-ui.js");

const metrics = css.slice(
  css.indexOf("DS-09.4:"),
  css.indexOf("DS-09.5:")
);

const challenge = css.slice(
  css.indexOf("DS-09.5:"),
  css.indexOf("DS-09.6:")
);

function rule(text, selector) {
  const start = text.indexOf(selector + " {");

  if (start < 0) return "";

  const open = text.indexOf("{", start);
  const end = text.indexOf("}", open);

  return text.slice(open + 1, end);
}

test("DS-09 V3.3: conserva metricas y reto reales", () => {
  for (const id of [
    "metricWeeklyTime",
    "metricWeeklyTodayPill",
    "metricInProgress",
    "metricCompletedYear",
    "metricCompletedTodayPill",
    "metricStreak",
    "challengeTitle",
    "challengeDescription",
    "challengeProgressFill",
    "challengeCount",
    "challengeDays",
    "challengeReward"
  ]) {
    assert.equal(
      html.split(`id="${id}"`).length - 1,
      1,
      id
    );
  }

  assert.ok(logic.includes("ApiClient.getHomeStats("));
  assert.ok(logic.includes("ApiClient.getMonthlyChallenge("));

  assert.ok(logic.includes(
    'classList.toggle("challenge-card--completed", isCompleted)'
  ));

  assert.ok(logic.includes(
    'classList.add("is-skeleton")'
  ));
});

test("DS-09 V3.3: metricas integradas en un unico panel", () => {
  assert.ok(metrics.includes(
    "V3.3: resumen integrado"
  ));

  const card = rule(
    metrics,
    "body #view-home .ds09-home-aside .home-metrics-row > .metric-card"
  );

  for (const fragment of [
    "background: transparent;",
    "border: 0;",
    "box-shadow: none;",
    "padding: 0;",
    "grid-template-columns: 18px minmax(0, 1fr);"
  ]) {
    assert.ok(card.includes(fragment), fragment);
  }
});

test("DS-09 V3.3: valores legibles y colores con significado real", () => {
  const revision = metrics.split(
    "V3.3: resumen integrado"
  )[1] || "";

  for (const fragment of [
    ":has(#metricWeeklyTime)",
    ":has(#metricInProgress)",
    ":has(#metricCompletedYear)",
    ":has(#metricStreak)",
    "var(--q-info)",
    "var(--q-series)",
    "var(--q-success)",
    "var(--q-warning)",
    ".metric-value:not(.is-skeleton)",
    "font-variant-numeric: tabular-nums;",
    "overflow-wrap: anywhere;"
  ]) {
    assert.ok(revision.includes(fragment), fragment);
  }
});

test("DS-09 V3.3: reto compacto con icono lateral", () => {
  assert.ok(challenge.includes(
    "V3.3: reto mensual compacto"
  ));

  const header = rule(
    challenge,
    "body #view-home .ds09-home-aside .ds09-challenge-panel .challenge-header"
  );

  assert.ok(header.includes(
    "flex-direction: row-reverse;"
  ));

  assert.ok(header.includes(
    "align-items: flex-start;"
  ));

  assert.ok(challenge.includes(
    "color-mix(in srgb, var(--q-brand) 25%, var(--q-surface))"
  ));
});

test("DS-09 V3.3: temas y estado completado protegidos", () => {
  const revision = challenge.split(
    "V3.3: reto mensual compacto"
  )[1] || "";

  for (const fragment of [
    "body:not(.dark-theme)",
    "body.dark-theme",
    ":not(.challenge-card--completed)",
    "::-webkit-progress-value",
    "::-moz-progress-bar",
    "background: var(--q-text);",
    "background: var(--q-brand);",
    "@media (max-width: 640px)"
  ]) {
    assert.ok(revision.includes(fragment), fragment);
  }

  assert.ok(!revision.includes("!important"));
  assert.ok(!revision.includes("display: none"));
});
