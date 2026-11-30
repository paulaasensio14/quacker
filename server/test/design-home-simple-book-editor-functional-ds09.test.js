import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const root = new URL("../../", import.meta.url);

const read = path =>
  fs.readFileSync(new URL(path, root), "utf8");

const library = read("assets/js/app/library.js");
const api = read("assets/js/data/api-client.js");

function block(startMarker, endMarker) {
  const start = library.indexOf(startMarker);
  const end = library.indexOf(endMarker, start + startMarker.length);

  assert.ok(start >= 0 && end > start);

  return library.slice(start, end);
}

test("QA-1437G: libro sin campo de sesion", () => {
  const editor = block(
    "async function openProgressModal(",
    "function closeProgressModal("
  );

  const start = editor.indexOf('if (item.type === "book")');
  const end = editor.indexOf('} else if (item.type === "serie")', start);

  assert.ok(start >= 0 && end > start);

  const book = editor.slice(start, end);

  assert.match(book, /for="pm_pagesRead"/);
  assert.match(book, /for="pm_totalPages"/);

  assert.match(book, /name="pagesRead"/);
  assert.match(book, /name="totalPages"/);

  assert.doesNotMatch(book, /name="sessionAmount"/);
  assert.doesNotMatch(book, /pm_sessionPages/);

  assert.match(book, /id="pm_bookProgressPreview"/);
  assert.match(book, /id="pm_bookProgressBar"/);

  assert.match(book, /<details/);
  assert.doesNotMatch(book, /<details[^>]*\bopen\b/);
});

test("QA-1437G: porcentaje automatico localizado", () => {
  const start = library.indexOf(
    "function formatBookProgressPreview("
  );

  assert.ok(start >= 0);

  const end = library.indexOf("\n}", start) + 2;

  const context = vm.createContext({ Intl });

  vm.runInContext(
    library.slice(start, end),
    context
  );

  const format = (pages, total, lang) =>
    context.formatBookProgressPreview(pages, total, lang)
      .replace(/\s/g, " ");

  assert.equal(format(80, 260, "es"), "30,8 %");
  assert.equal(format(80, 260, "en"), "30.8%");
  assert.equal(format(0, 260, "es"), "0 %");
  assert.equal(format(260, 260, "es"), "100 %");
  assert.equal(format(9999, 10000, "en"), "99.9%");

  assert.equal(format(80, "", "es"), "—");
  assert.equal(format(-1, 260, "es"), "—");
  assert.equal(format(2.5, 260, "es"), "—");
  assert.equal(format(261, 260, "es"), "—");
});

test("QA-1437G: guardado absoluto y controles anteriores", () => {
  const save = block(
    "async function saveProgressModal()",
    "\n}"
  );

  assert.match(save, /item\.bookProgressMode = "absolute"/);
  assert.match(save, /delete item\.consumptionPayload/);
  assert.match(save, /expectedUpdatedAt/);
  assert.match(save, /await saveLibraryItem\(item\)/);

  assert.equal(
    save.split("await saveLibraryItem(item)").length - 1,
    1
  );

  assert.match(save, /else if \(sessionPayload\)/);
  assert.match(api, /bookProgressMode/);
});
