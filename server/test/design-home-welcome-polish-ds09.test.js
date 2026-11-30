import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const root = new URL("../../", import.meta.url);

const read = path =>
  fs.readFileSync(new URL(path, root), "utf8");

test("DS-09 QA: refinamientos visuales de bienvenida", () => {
  const css = read("assets/css/design-home.css");
  const i18n = read("assets/js/app/i18n.js");

  assert.ok(i18n.includes(
    'home_new_progress_empty: "Registra lo que ves, lees y juegas para descubrir tu progreso semanal."'
  ));

  assert.ok(i18n.includes(
    'home_new_progress_empty: "Track what you watch, read and play to discover your weekly progress."'
  ));

  const marker = "/* QA-1420: refinamiento de bienvenida */";

  assert.equal(css.split(marker).length, 2);

  const block = css.split(marker)[1];

  for (const pseudo of [
    "::-webkit-progress-value",
    "::-moz-progress-bar"
  ]) {
    const start = block.indexOf(pseudo);

    assert.ok(start >= 0);

    const end = block.indexOf("}", start);
    const rule = block.slice(start, end);

    assert.ok(rule.includes(
      "background: var(--q-brand);"
    ));
  }

  assert.ok(block.includes(
    "@media (min-width: 641px)"
  ));

  assert.ok(block.includes(
    ".ds09-new-home"
  ));

  assert.ok(block.includes(
    ".ds09-new-header"
  ));

  assert.doesNotMatch(
    block,
    /display:\s*none|!important/
  );
});
