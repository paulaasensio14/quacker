import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const root = new URL("../../", import.meta.url);

const read = path =>
  fs.readFileSync(new URL(path, root), "utf8");

const home = read("assets/js/app/home-lists-ui.js");
const library = read("assets/js/app/library.js");
const i18n = read("assets/js/app/i18n.js");

test("QA-DS09-06: porcentaje legible en ES y EN", () => {
  const expressions = [
    ...home.matchAll(
      /const progressPercentLabel = ([\s\S]*?);/g
    )
  ];

  assert.equal(expressions.length, 2);

  const raw = 20 / 260 * 100;

  for (const expression of expressions) {
    const format = (pct, lang) =>
      vm.runInNewContext(expression[1], {
        pct,
        Intl,
        window: {
          I18n: { getLang: () => lang }
        }
      }).replace(/\s/g, " ");

    assert.equal(format(raw, "es"), "7,7 %");
    assert.equal(format(raw, "en"), "7.7%");
    assert.equal(format(30, "es"), "30 %");
    assert.equal(format(30, "en"), "30%");
    assert.equal(format(0, "es"), "0 %");
    assert.equal(format(100, "en"), "100%");

    assert.equal(format(99.99, "en"), "99.9%");
  }

  assert.match(
    home,
    /const footerLabel = [^\n]+: progressPercentLabel;/
  );

  assert.ok(
    home.includes(
      '${progressPercentLabel} · ${item.progressLabel'
    )
  );
});

test("QA-DS09-05: posicion sencilla y estadisticas automaticas", () => {
  assert.ok(i18n.includes(
    'library_progress_pages_read: "Páginas leídas"'
  ));

  assert.ok(i18n.includes(
    'library_progress_pages_read: "Pages read"'
  ));

  assert.ok(i18n.includes(
    "El porcentaje y tus estadísticas se actualizan automáticamente."
  ));

  assert.ok(i18n.includes(
    "Your percentage and statistics update automatically."
  ));
});

test("QA-DS09: conserva precision interna y sesiones explicitas", () => {
  assert.ok(
    home.split('value="${pct}"').length - 1 >= 2
  );

  assert.match(
    home,
    /pct > 0 && pct < 100/
  );

  assert.match(
    library,
    /item\.progress = total > 0 \? \(read \/ total\) \* 100 : 0/
  );

  assert.match(
    library,
    /return \{ eventType: "pages_read", pages: amount \}/
  );

  assert.match(
    library,
    /sessionAmount: readProgressSessionAmount\(body\)/
  );
});
