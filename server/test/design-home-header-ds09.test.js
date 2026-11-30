import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const root = new URL("../../", import.meta.url);

const html = fs.readFileSync(
  new URL("dashboard.html", root),
  "utf8"
);

const css = fs.readFileSync(
  new URL("assets/css/design-home.css", root),
  "utf8"
);

function rule(selector) {
  const marker = selector + " {";
  const start = css.indexOf(marker);

  if (start === -1) return "";

  const open = css.indexOf("{", start);
  const end = css.indexOf("}", open);

  return css.slice(open + 1, end);
}

test("DS-09.2: conserva el saludo y sus datos dinamicos", () => {
  const ids = [
    "welcomeName",
    "welcomeDayLabel",
    "welcomeSubtitle",
    "welcomeStreakChip",
    "welcomeTodayTimeChip",
    "homeBannerAvatar"
  ];

  for (const id of ids) {
    assert.equal(
      html.split(`id="${id}"`).length - 1,
      1,
      id
    );
  }

  assert.ok(
    html.includes('data-i18n="home_welcome_back"')
  );
});

test("DS-09.2: cabecera integrada con el fondo en ambos temas", () => {
  const header = rule(
    "body #view-home .welcome-banner"
  );

  assert.ok(header.includes("background: transparent;"));
  assert.ok(header.includes("border: 0;"));
  assert.ok(header.includes("box-shadow: none;"));
  assert.ok(header.includes("color: var(--q-text);"));

  const subtitle = rule(
    "body #view-home .welcome-banner .welcome-subtitle"
  );

  assert.ok(
    subtitle.includes("color: var(--q-text-2);")
  );
});

test("DS-09.2: tipografia y avatar proporcionados", () => {
  const title = rule(
    "body #view-home .welcome-text h2"
  );

  assert.ok(
    title.includes(
      "font-family: var(--q-font-display);"
    )
  );

  assert.ok(title.includes("font-size: clamp("));
  assert.ok(title.includes("overflow-wrap: anywhere;"));

  const avatar = rule(
    "body #view-home .welcome-duck"
  );

  assert.ok(avatar.includes("width: 48px;"));
  assert.ok(avatar.includes("height: 48px;"));
  assert.ok(avatar.includes("flex-shrink: 0;"));
});

test("DS-09.2: cabecera adaptable y estados protegidos", () => {
  const text = rule(
    "body #view-home .welcome-text"
  );

  assert.ok(text.includes("min-width: 0;"));

  const chips = rule(
    "body #view-home .welcome-chips-row"
  );

  assert.ok(chips.includes("flex-wrap: wrap;"));

  const header = css.split(
    "DS-09.2: cabecera de Inicio habitual"
  )[1] || "";

  assert.ok(
    header.includes("@media (max-width: 640px)")
  );

  assert.ok(
    header.includes(
      "@media (prefers-reduced-motion: reduce)"
    )
  );

  assert.ok(!header.includes("!important"));
  {
    // NEW-03B: excepcion semantica exacta.
    const semanticHiddenRule = "body #view-home #ds09NewHomeMount [hidden] {\n  display: none;\n}";

    assert.equal(
      header.split(semanticHiddenRule).length - 1,
      1,
      "Solo se admite la regla hidden autorizada"
    );

    const withoutSemanticHidden =
      header.replace(semanticHiddenRule, "");

    assert.ok(!withoutSemanticHidden.includes("display: none"));

    assert.doesNotMatch(
      withoutSemanticHidden,
      /\bdisplay\s*:\s*none\b/i,
      "No se permiten otras ocultaciones CSS"
    );
  }
});
