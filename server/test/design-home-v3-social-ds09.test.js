import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const root = new URL("../../", import.meta.url);

const read = path =>
  fs.readFileSync(new URL(path, root), "utf8");

const html = read("dashboard.html");
const css = read("assets/css/design-home.css");
const logic = read("assets/js/app/home-lists-ui.js");

const updates = css.slice(
  css.indexOf("DS-09.6:"),
  css.indexOf("DS-09.7:")
);

const social = css.slice(
  css.indexOf("DS-09.7:"),
  css.indexOf("DS-09.8:")
);

function template(id) {
  const marker = `<template id="${id}">`;
  const start = html.indexOf(marker);

  assert.ok(start >= 0, id);

  const end = html.indexOf("</template>", start);

  assert.ok(end > start);

  return html.slice(start, end);
}

test("DS-09 V3.4: conserva plantillas inactivas y actividad real", () => {
  for (const id of [
    "ds09HomeUpdatesTemplate",
    "ds09HomeRecommendationsTemplate",
    "ds09HomeRecentActivityTemplate"
  ]) {
    const content = template(id);

    assert.ok(!/<(?:button|script|a)\b/i.test(content));
  }

  for (const id of [
    "btnViewAllActivity",
    "lastActivityCoverImage",
    "lastActivityTitle",
    "lastActivityTime",
    "lastActivityMeta",
    "lastActivityProgressFill",
    "lastActivityProgressLabel",
    "btnMarkLastActivity"
  ]) {
    assert.equal(
      html.split(`id="${id}"`).length - 1,
      1,
      id
    );
  }

  assert.ok(logic.includes("goToLibrary"));
  assert.ok(logic.includes(
    "applyProgressTick(itemId, markLastActivityBtn)"
  ));
  assert.ok(logic.includes("__openActivityModal()"));
});

test("DS-09 V3.4: novedades con cabecera exterior y filas compactas", () => {
  const revision = updates.split(
    "V3.4: novedades compactas"
  )[1] || "";

  for (const fragment of [
    ".ds09-updates-panel",
    "background: transparent;",
    ".ds09-updates-list",
    "background: var(--q-surface);",
    ".ds09-update-row",
    "grid-template-columns: 38px minmax(0, 1fr) auto;",
    "[data-ds09-update-action]",
    "[data-ds09-update-cover]",
    "aspect-ratio: 2 / 3;"
  ]) {
    assert.ok(revision.includes(fragment), fragment);
  }
});

test("DS-09 V3.4: recomendaciones con distribucion horizontal", () => {
  const revision = social.split(
    "V3.4: actividad social compacta"
  )[1] || "";

  for (const fragment of [
    '[aria-labelledby="ds09RecommendationsTitle"]',
    "[data-ds09-rec-avatar]",
    "[data-ds09-rec-action]",
    "[data-ds09-rec-title]",
    "grid-template-columns: 34px minmax(0, 1fr) auto;",
    "align-items: center;",
    "overflow-wrap: anywhere;"
  ]) {
    assert.ok(revision.includes(fragment), fragment);
  }
});

test("DS-09 V3.4: actividad reciente y ultima actividad diferenciadas", () => {
  const revision = social.split(
    "V3.4: actividad social compacta"
  )[1] || "";

  for (const fragment of [
    '[aria-labelledby="ds09RecentActivityTitle"]',
    "grid-template-columns: 18px minmax(0, 1fr);",
    ".ds09-social-content",
    "[data-ds09-activity-time]",
    ".ds09-last-activity-panel",
    ".last-activity-card:not(.is-empty)",
    ".last-activity-progress-footer",
    ".last-activity-actions",
    ".last-activity-card.is-clickable:focus-visible",
    "#btnMarkLastActivity:focus-visible"
  ]) {
    assert.ok(revision.includes(fragment), fragment);
  }
});

test("DS-09 V3.4: temas oficiales y adaptacion a pantallas estrechas", () => {
  const revision = (
    updates.split("V3.4: novedades compactas")[1] || ""
  ) + (
    social.split("V3.4: actividad social compacta")[1] || ""
  );

  for (const fragment of [
    "@media (max-width: 640px)",
    "@media (max-width: 380px)",
    "var(--q-surface)",
    "var(--q-border)",
    "var(--q-text-2)",
    "var(--q-info)",
    "grid-column: 2;",
    "white-space: normal;"
  ]) {
    assert.ok(revision.includes(fragment), fragment);
  }

  assert.ok(!revision.includes("!important"));
  assert.ok(!revision.includes("display: none"));
  assert.ok(!/#[0-9a-f]{3,8}\b/i.test(revision));
});
