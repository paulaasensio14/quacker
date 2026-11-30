import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const root = new URL("../../", import.meta.url);

const html = fs.readFileSync(
  new URL("dashboard.html", root),
  "utf8"
);

const logic = fs.readFileSync(
  new URL("assets/js/app/home-lists-ui.js", root),
  "utf8"
);

test("DS-09 QA: ilustracion abstracta conserva contrato funcional", () => {
  const start = html.indexOf(
    'data-ds09-new-slot="progress"'
  );

  assert.ok(start >= 0);

  const end = html.indexOf("</section>", start);

  assert.ok(end > start);

  const section = html.slice(start, end);

  const illustrations = section.match(
    /<svg\b[\s\S]*?<\/svg>/g
  ) || [];

  assert.equal(illustrations.length, 1);

  const svg = illustrations[0];

  assert.match(
    svg,
    /class="ds09-progress-illustration"/
  );

  assert.match(
    logic,
    /\.ds09-progress-illustration/
  );

  assert.match(
    svg,
    /data-ds09-progress-art="analytics"/
  );

  assert.match(svg, /aria-hidden="true"/);
  assert.match(svg, /focusable="false"/);

  assert.match(svg, /<circle\b/);
  assert.match(svg, /<rect\b/);
  assert.match(svg, /<path\b/);

  assert.match(svg, /currentColor/);
  assert.match(svg, /var\(--q-brand\)/);

  assert.doesNotMatch(
    svg,
    /duck|pato|mascot|mascota|beak|wing/i
  );

  assert.doesNotMatch(
    svg,
    /<text\b|<script\b|<image\b|<a\b|<foreignObject\b/
  );

  assert.doesNotMatch(
    svg,
    /\sstyle=|\son\w+=|\stabindex=/i
  );

  assert.doesNotMatch(
    svg,
    /#[0-9a-f]{3,8}\b/i
  );
});
