import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const root = new URL("../../", import.meta.url);

const read = path =>
  fs.readFileSync(new URL(path, root), "utf8");

const html = read("dashboard.html");
const css = read("assets/css/design-home.css");
const logic = read("assets/js/app/home-lists-ui.js");

function rule(selector) {
  const start = css.indexOf(selector + " {");

  if (start < 0) return "";

  const open = css.indexOf("{", start);
  const end = css.indexOf("}", open);

  return css.slice(open + 1, end);
}

test("DS-09.5: conserva objetivo, progreso y recompensa reales", () => {
  for (const id of [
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

    assert.ok(logic.includes(id), id);
  }

  for (const fragment of [
    "ApiClient.getMonthlyChallenge()",
    "challenge.current",
    "challenge.target",
    "challenge.daysRemaining",
    "challenge.rewardLabel",
    "challenge-card--completed",
    "barFill.value = pct"
  ]) {
    assert.ok(logic.includes(fragment), fragment);
  }
});

test("DS-09.5: panel independiente con superficie de marca", () => {
  assert.equal(
    html.split(
      'class="home-panel ds09-challenge-panel"'
    ).length - 1,
    1
  );

  const panel = rule(
    "body #view-home .ds09-challenge-panel"
  );

  assert.ok(panel.includes("background: color-mix("));
  assert.ok(panel.includes("var(--q-brand)"));
  assert.ok(panel.includes("var(--q-surface)"));
  assert.ok(panel.includes("color: var(--q-text);"));
  assert.ok(panel.includes("box-shadow: none;"));

  const card = rule(
    "body #view-home .ds09-challenge-panel .challenge-card"
  );

  assert.ok(card.includes("background: transparent;"));
  assert.ok(card.includes("border: 0;"));
});

test("DS-09.5: progreso visible y estado completado diferenciado", () => {
  const track = rule(
    "body #view-home .ds09-challenge-panel .challenge-progress-bar"
  );

  assert.ok(track.includes("height: 8px;"));

  const section = css.split(
    "DS-09.5: reto mensual"
  )[1] || "";

  assert.ok(section.includes("::-webkit-progress-value"));
  assert.ok(section.includes("::-moz-progress-bar"));
  assert.ok(section.includes(".challenge-card--completed"));
  assert.ok(section.includes("background: var(--q-success);"));
  assert.ok(section.includes("color: var(--q-success);"));
});

test("DS-09.5: textos adaptables y movimiento reducido", () => {
  const section = css.split(
    "DS-09.5: reto mensual"
  )[1] || "";

  assert.ok(section.includes("overflow-wrap: anywhere;"));
  assert.ok(section.includes("flex-wrap: wrap;"));

  assert.ok(section.includes(
    "@media (prefers-reduced-motion: reduce)"
  ));

  assert.ok(section.includes("animation: none;"));
  assert.ok(section.includes("transition: none;"));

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
