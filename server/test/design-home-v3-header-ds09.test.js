import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const root = new URL("../../", import.meta.url);

const read = path =>
  fs.readFileSync(new URL(path, root), "utf8");

const html = read("dashboard.html");
const css = read("assets/css/design-home.css");
const logic = read("assets/js/app/home-lists-ui.js");

const start = css.indexOf(
  "DS-09.2: cabecera de Inicio habitual"
);

const end = css.indexOf(
  "DS-09.3: tarjetas de progreso"
);

assert.ok(start >= 0);
assert.ok(end > start);

const header = css.slice(start, end);

function rule(selector) {
  const start = header.indexOf(selector + " {");

  if (start < 0) return "";

  const open = header.indexOf("{", start);
  const end = header.indexOf("}", open);

  return header.slice(open + 1, end);
}

test("DS-09 V3.1: conserva datos y controles dinamicos", () => {
  for (const id of [
    "welcomeDayLabel",
    "welcomeName",
    "welcomeSubtitle",
    "welcomeStreakChip",
    "welcomeTodayTimeChip",
    "homeBannerAvatar"
  ]) {
    assert.equal(
      html.split(`id="${id}"`).length - 1,
      1,
      id
    );
  }

  assert.ok(logic.includes(
    "async function renderHomeDashboard()"
  ));

  assert.ok(logic.includes(
    "welcomeDayLabel.textContent"
  ));

  assert.ok(logic.includes(
    "welcomeTodayTimeChip.textContent"
  ));
});

test("DS-09 V3.1: cabecera compacta integrada en ambos temas", () => {
  assert.ok(header.includes(
    "V3.1: refinamiento de cabecera"
  ));

  const banner = rule(
    "body #view-home .welcome-banner"
  );

  assert.ok(banner.includes("padding: 4px 0;"));
  assert.ok(banner.includes("margin-bottom: 16px;"));
  assert.ok(banner.includes("background: transparent;"));
  assert.ok(banner.includes("box-shadow: none;"));

  assert.ok(header.includes(
    "font-size: clamp(23px, 2.1vw, 30px);"
  ));
});

test("DS-09 V3.1: indicadores agrupados en escritorio", () => {
  const revision = header.split(
    "V3.1: refinamiento de cabecera"
  )[1] || "";

  for (const fragment of [
    "@media (min-width: 1180px)",
    ".welcome-text",
    "display: grid;",
    "grid-template-columns: minmax(0, 1fr) auto;",
    ".welcome-badge-row",
    ".welcome-chips-row",
    "grid-column: 2;",
    "grid-row: 1;",
    "justify-self: end;",
    "grid-column: 1 / -1;"
  ]) {
    assert.ok(revision.includes(fragment), fragment);
  }
});

test("DS-09 V3.1: conserva adaptacion y jerarquia del saludo", () => {
  const revision = header.split(
    "V3.1: refinamiento de cabecera"
  )[1] || "";

  assert.ok(revision.includes(
    ".welcome-subtitle strong"
  ));

  assert.ok(revision.includes(
    "color: var(--q-text);"
  ));

  assert.ok(header.includes(
    "@media (max-width: 640px)"
  ));

  assert.ok(header.includes(
    "prefers-reduced-motion"
  ));

  assert.ok(!revision.includes("!important"));
  assert.ok(!revision.includes("display: none"));
  assert.ok(!/#[0-9a-f]{3,8}\b/i.test(revision));
});
