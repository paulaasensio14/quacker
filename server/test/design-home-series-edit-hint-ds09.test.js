import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const root = new URL("../../", import.meta.url);

const read = file =>
  fs.readFileSync(new URL(file, root), "utf8");

const library = read("assets/js/app/library.js");
const i18n = read("assets/js/app/i18n.js");

function renderSeries(source, externalId) {
  const startModal = library.indexOf(
    "async function openProgressModal("
  );

  assert.ok(startModal >= 0);

  const start = library.indexOf(
    '} else if (item.type === "serie") {',
    startModal
  );

  const end = library.indexOf(
    '} else if (item.type === "game") {',
    start
  );

  assert.ok(start > startModal);
  assert.ok(end > start);

  const block = library.slice(
    library.indexOf("{", start) + 1,
    end
  );

  const context = {
    item: {
      type: "serie",
      source,
      externalId,
      progress: 20,
      meta: {
        season: 1,
        episode: 2
      }
    },

    body: { innerHTML: "" },

    seriesConsumptionSummary: {},

    _safeNumberInputValue:
      (value, fallback) => value ?? fallback,

    _libraryHtmlT: key => key,

    renderSeriesConsumptionHistory:
      () => "<section>HISTORY</section>"
  };

  vm.runInNewContext(block, context);

  return context.body.innerHTML;
}

test("QA-DS09-02: explica la diferencia entre posicion e historial", () => {
  const html = renderSeries("tmdb", "1399");

  assert.match(
    html,
    /library_progress_series_position_hint/
  );

  assert.match(
    html,
    /library_progress_series_unwatch_hint/
  );

  assert.match(html, /progress-modal-hint/);
  assert.match(html, /id="pm_season"/);
  assert.match(html, /id="pm_episode"/);
  assert.match(html, /id="pm_percent"/);
  assert.match(html, /<section>HISTORY<\/section>/);
});

test("QA-DS09-02: series sin ficha externa no reciben instrucciones inaplicables", () => {
  for (const [source, id] of [
    ["manual", ""],
    ["tmdb", ""],
    ["", ""]
  ]) {
    const html = renderSeries(source, id);

    assert.match(
      html,
      /library_progress_series_position_hint/
    );

    assert.doesNotMatch(
      html,
      /library_progress_series_unwatch_hint/
    );
  }
});

test("QA-DS09-02: textos disponibles en ES y EN", () => {
  for (const key of [
    "library_progress_series_position_hint",
    "library_progress_series_unwatch_hint"
  ]) {
    assert.equal(i18n.split(`${key}:`).length - 1, 2);
  }
});
