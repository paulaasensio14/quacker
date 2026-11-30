import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const root = new URL("../../", import.meta.url);

const read = path =>
  fs.readFileSync(new URL(path, root), "utf8");

const html = read("dashboard.html");
const css = read("assets/css/design-home.css");

const home = html.slice(
  html.indexOf('id="ds09HabitualHomeMount"'),
  html.indexOf('id="view-explore"')
);

test("QA-DS09: actividad integrada en la columna principal", () => {
  const main = home.indexOf(
    'class="ds09-home-main"'
  );

  const aside = home.indexOf(
    'class="ds09-home-aside"'
  );

  const row = home.indexOf(
    'class="ds09-home-activity-row"'
  );

  const recent = home.indexOf(
    'id="ds09HomeRecentActivityMount"'
  );

  const last = home.indexOf(
    'id="lastActivityTitle"'
  );

  assert.ok(main >= 0);
  assert.ok(row > main);
  assert.ok(recent > row);
  assert.ok(last > recent);
  assert.ok(aside > last);

  assert.ok(
    home.indexOf('id="ds09WeeklyMetrics"') > aside
  );

  assert.ok(
    home.indexOf('id="challengeTitle"') > aside
  );

  assert.ok(
    home.indexOf('id="ds09HomeRecommendationsMount"') > aside
  );

  assert.match(
    css,
    /#ds09HabitualHomeMount \.ds09-home-activity-row\s*\{[^}]*display:\s*grid/
  );

  assert.match(
    css,
    /repeat\(auto-fit,\s*minmax\(min\(100%,\s*300px\),\s*1fr\)\)/
  );
});

test("QA-DS09: cabecera de escritorio con avatar de 84 pixeles", () => {
  const marker = "/* QA-1433: equilibrio del Inicio habitual */";

  assert.equal(css.split(marker).length, 2);

  const block = css.split(marker)[1];

  assert.match(
    block,
    /@media \(min-width: 1180px\)/
  );

  assert.match(
    block,
    /#ds09HabitualHomeMount \.welcome-banner\s*\{[^}]*grid-template-columns:\s*84px minmax\(0,\s*1fr\)/
  );

  assert.match(
    block,
    /#ds09HabitualHomeMount \.welcome-duck\s*\{[^}]*width:\s*84px;[^}]*height:\s*84px;/
  );

  assert.match(
    block,
    /\.welcome-text\s*\{[^}]*grid-column:\s*2;/
  );

  assert.doesNotMatch(
    block,
    /!important|display:\s*none|#[0-9a-f]{3,8}\b/i
  );
});

test("QA-DS09: conserva todos los controles funcionales", () => {
  for (const id of [
    "homeBannerAvatar",
    "welcomeName",
    "btnHomeRegisterProgress",
    "continueGrid",
    "backlogList",
    "ds09WeeklyMetrics",
    "challengeTitle",
    "ds09HomeRecommendationsMount",
    "ds09HomeRecentActivityMount",
    "lastActivityTitle",
    "lastActivityCoverImage",
    "lastActivityProgressFill",
    "btnViewAllActivity",
    "btnOpenLastActivityLibrary",
    "btnMarkLastActivity"
  ]) {
    assert.equal(
      html.split(`id="${id}"`).length - 1,
      1,
      id
    );
  }
});

test("QA-1434: fecha sin etiqueta redundante y avatar alineado", () => {
  const start = home.indexOf(
    '<div class="welcome-banner">'
  );

  const end = home.indexOf(
    '<div class="ds09-home-layout">',
    start
  );

  assert.ok(start >= 0);
  assert.ok(end > start);

  const header = home.slice(start, end);

  assert.doesNotMatch(
    header,
    /class="welcome-badge" data-i18n="nav_home"/
  );

  for (const id of [
    "welcomeDayLabel",
    "welcomeGreeting",
    "welcomeName",
    "welcomeSubtitle",
    "homeBannerAvatar",
    "btnHomeRegisterProgress"
  ]) {
    assert.equal(
      header.split(`id="${id}"`).length - 1,
      1
    );
  }

  const styles = css.split(
    "/* QA-1433: equilibrio del Inicio habitual */"
  )[1];

  assert.ok(styles);

  assert.match(
    styles,
    /#ds09HabitualHomeMount \.welcome-duck\s*\{[^}]*width:\s*84px;[^}]*height:\s*84px;[^}]*align-self:\s*end;/
  );
});
