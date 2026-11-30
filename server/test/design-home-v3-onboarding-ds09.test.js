import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const root = new URL("../../", import.meta.url);

const read = path =>
  fs.readFileSync(new URL(path, root), "utf8");

const html = read("dashboard.html");
const css = read("assets/css/design-home.css");

const template = html.match(
  /<template id="ds09NewHomeTemplate">([\s\S]*?)<\/template>/
)?.[1] || "";

function revision(marker, next) {
  const start = css.indexOf(marker);

  if (start < 0) return "";

  const end = next
    ? css.indexOf(next, start)
    : css.length;

  assert.ok(end > start);

  return css.slice(start, end);
}

test("DS-09 V3.6: conserva variante inactiva sin datos ficticios", () => {
  assert.ok(template);

  for (const name of [
    "ds09-new-layout",
    "ds09-steps-panel",
    "ds09-popular-panel",
    "ds09-new-progress-panel",
    "ds09-new-collaboration-panel"
  ]) {
    assert.ok(template.includes(name), name);
  }

  assert.ok(!/<(?:button|a|script|img)\b/i.test(template));

  assert.ok(!template.includes(
    'data-state="completed"'
  ));

  const progress = template.match(/<progress\b[^>]*>/)?.[0];

  assert.ok(progress);
  assert.ok(progress.includes('max="4"'));
  assert.ok(!/\bvalue\s*=/.test(progress));
});

test("DS-09 V3.6: bienvenida compacta y adaptable", () => {
  const block = revision(
    "V3.6: bienvenida compacta",
    "DS-09.10:"
  );

  for (const fragment of [
    ".ds09-new-header",
    "font-size: clamp(23px, 2.1vw, 30px);",
    "line-height: 1.18;",
    "overflow-wrap: anywhere;",
    ".ds09-new-main",
    ".ds09-new-aside"
  ]) {
    assert.ok(block.includes(fragment), fragment);
  }
});

test("DS-09 V3.6: primeros pasos y progreso en ambos temas", () => {
  const block = revision(
    "V3.6: primeros pasos compactos",
    "DS-09.11:"
  );

  for (const fragment of [
    ".ds09-steps-panel",
    "body:not(.dark-theme)",
    "body.dark-theme",
    "[data-ds09-steps-progress][value]",
    "background: var(--q-text);",
    "background: var(--q-brand);",
    "[data-ds09-step-action]",
    "[data-ds09-step]:last-child"
  ]) {
    assert.ok(block.includes(fragment), fragment);
  }

  const steps = [...template.matchAll(
    /data-ds09-step="([^"]+)"/g
  )].map(match => match[1]).sort();

  assert.deepEqual(
    steps,
    ["email", "import", "library", "privacy"]
  );
});

test("DS-09 V3.6: populares con portadas y cuadricula adaptable", () => {
  const block = revision(
    "V3.6: populares sin columnas vacias",
    "DS-09.12:"
  );

  for (const fragment of [
    "repeat(auto-fit,",
    "max(86px, 15%)",
    ".ds09-popular-card",
    "[data-ds09-popular-cover]",
    "aspect-ratio: 2 / 3;",
    "[data-ds09-popular-action]",
    "repeat(3, minmax(0, 1fr))",
    "repeat(2, minmax(0, 1fr))",
    "@media (max-width: 640px)",
    "@media (max-width: 380px)"
  ]) {
    assert.ok(block.includes(fragment), fragment);
  }
});

test("DS-09 V3.6: progreso y colaboracion compactos", () => {
  const block = revision(
    "V3.6: progreso y colaboracion compactos"
  );

  for (const fragment of [
    ".ds09-new-progress-panel",
    ".ds09-new-collaboration-panel",
    "width: min(136px, 100%);",
    "max-height: 100px;",
    ".ds09-new-collaboration-action",
    "var(--q-text-2)",
    "prefers-reduced-motion"
  ]) {
    assert.ok(block.includes(fragment), fragment);
  }

  assert.ok(!block.includes("!important"));
  {
    // NEW-03B: excepcion semantica exacta.
    const semanticHiddenRule = "body #view-home #ds09NewHomeMount [hidden] {\n  display: none;\n}";

    assert.equal(
      block.split(semanticHiddenRule).length - 1,
      1,
      "Solo se admite la regla hidden autorizada"
    );

    const withoutSemanticHidden =
      block.replace(semanticHiddenRule, "");

    assert.ok(!/display:\s*none/.test(withoutSemanticHidden));

    assert.doesNotMatch(
      withoutSemanticHidden,
      /\bdisplay\s*:\s*none\b/i,
      "No se permiten otras ocultaciones CSS"
    );
  }
});
