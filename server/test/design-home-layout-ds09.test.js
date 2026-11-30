import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const html = fs.readFileSync(
  new URL("../../dashboard.html", import.meta.url),
  "utf8"
);

const cssUrl = new URL(
  "../../assets/css/design-home.css",
  import.meta.url
);

const css = fs.existsSync(cssUrl)
  ? fs.readFileSync(cssUrl, "utf8")
  : "";

const start = html.indexOf('id="view-home"');
const end = html.indexOf('id="view-explore"', start);

const home = html.slice(start, end);

test("DS-09.1: conserva los controles existentes de Inicio", () => {
  assert.ok(start >= 0);
  assert.ok(end > start);

  const ids = [
    "welcomeName",
    "welcomeSubtitle",
    "homeDashboardError",
    "homeDashboardRetry",
    "metricWeeklyTime",
    "metricInProgress",
    "metricCompletedYear",
    "metricStreak",
    "continueGrid",
    "continueCountLabel",
    "btnGoLibraryFromContinue",
    "lastActivityTitle",
    "btnViewAllActivity",
    "btnMarkLastActivity",
    "challengeTitle",
    "challengeProgressFill",
    "backlogList"
  ];

  for (const id of ids) {
    const occurrences =
      home.match(new RegExp(`id="${id}"`, "g")) || [];

    assert.equal(
      occurrences.length,
      1,
      `Identificador perdido o duplicado: ${id}`
    );
  }

  for (const type of [
    "all", "serie", "pelicula", "book", "game"
  ]) {
    assert.ok(home.includes(`data-type="${type}"`));
  }

  for (const status of [
    "in_progress", "not_started", "completed"
  ]) {
    assert.ok(home.includes(`data-status="${status}"`));
  }
});

test("DS-09.1: hoja propia despues de navegacion y antes de feedback", () => {
  const links = Array.from(
    html.matchAll(/href="([^"]+)"/g),
    match => match[1]
  ).filter(
    href => href.startsWith("assets/css/")
      && href.endsWith(".css")
  );

  const navigation = links.indexOf(
    "assets/css/design-navigation.css"
  );

  const homeStyles = links.indexOf(
    "assets/css/design-home.css"
  );

  const feedback = links.indexOf(
    "assets/css/design-feedback.css"
  );

  assert.ok(fs.existsSync(cssUrl));
  assert.ok(navigation >= 0);
  assert.ok(homeStyles > navigation);
  assert.ok(feedback > homeStyles);

  assert.equal(
    links.filter(
      link => link === "assets/css/design-home.css"
    ).length,
    1
  );

  assert.equal(
    links.at(-1),
    "assets/css/design-feedback.css"
  );
});

test("DS-09.1: dispone de columna principal y columna secundaria", () => {
  const layout = home.indexOf(
    'class="ds09-home-layout"'
  );

  const main = home.indexOf(
    'class="ds09-home-main"'
  );

  const side = home.indexOf(
    'class="ds09-home-aside"'
  );

  assert.ok(layout >= 0);
  assert.ok(main > layout);
  assert.ok(side > main);

  assert.ok(
    home.indexOf('id="welcomeName"') < layout
  );

  assert.ok(
    home.indexOf('id="homeDashboardError"') < layout
  );
});

test("DS-09.1: coloca Continue y Backlog en la columna principal", () => {
  const main = home.indexOf(
    'class="ds09-home-main"'
  );

  const side = home.indexOf(
    'class="ds09-home-aside"'
  );

  const continueGrid = home.indexOf(
    'id="continueGrid"'
  );

  const backlog = home.indexOf(
    'id="backlogList"'
  );

  assert.ok(main >= 0);
  assert.ok(continueGrid > main);
  assert.ok(backlog > continueGrid);
  assert.ok(side > backlog);
});

test("DS-09.1: metricas y reto en secundaria, actividad en principal", () => {
  const main = home.indexOf(
    'class="ds09-home-main"'
  );

  const side = home.indexOf(
    'class="ds09-home-aside"'
  );

  const metrics = home.indexOf(
    'id="metricWeeklyTime"'
  );

  const challenge = home.indexOf(
    'id="challengeTitle"'
  );

  const activity = home.indexOf(
    'id="lastActivityTitle"'
  );

  const recent = home.indexOf(
    'id="ds09HomeRecentActivityMount"'
  );

  assert.ok(main >= 0);
  assert.ok(side > main);

  assert.ok(metrics > side);
  assert.ok(challenge > metrics);

  assert.ok(recent > main);
  assert.ok(activity > recent);
  assert.ok(side > activity);
});

test("DS-09.1: estructura responsive y reglas limitadas a Inicio", () => {
  assert.match(
    css,
    /#view-home \.ds09-home-layout\s*\{[^}]*display:\s*grid/
  );

  assert.match(
    css,
    /grid-template-columns:\s*minmax\(0,\s*1fr\)/
  );

  assert.match(
    css,
    /@media\s*\(min-width:\s*1180px\)/
  );

  assert.match(
    css,
    /grid-template-columns:\s*minmax\(0,\s*2\.3fr\)\s+minmax\(260px,\s*1fr\)/
  );

  assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b/i);
  assert.doesNotMatch(css, /!important/);
  {
    // NEW-03B: excepcion semantica exacta.
    const semanticHiddenRule = "body #view-home #ds09NewHomeMount [hidden] {\n  display: none;\n}";

    assert.equal(
      css.split(semanticHiddenRule).length - 1,
      1,
      "Solo se admite la regla hidden autorizada"
    );

    const withoutSemanticHidden =
      css.replace(semanticHiddenRule, "");

    assert.doesNotMatch(withoutSemanticHidden, /display:\s*none/);

    assert.doesNotMatch(
      withoutSemanticHidden,
      /\bdisplay\s*:\s*none\b/i,
      "No se permiten otras ocultaciones CSS"
    );
  }
});
