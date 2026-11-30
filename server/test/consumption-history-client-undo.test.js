import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const apiClientSource = fs.readFileSync(
  new URL("../../assets/js/data/api-client.js", import.meta.url),
  "utf8"
);

const librarySource = fs.readFileSync(
  new URL("../../assets/js/app/library.js", import.meta.url),
  "utf8"
);

test(
  "ApiClient expone undoConsumptionHistoryForItemSince y usa DELETE con itemId + since",
  () => {
    assert.match(
      apiClientSource,
      /async function undoConsumptionHistoryForItemSince\s*\(/,
      "debe existir undoConsumptionHistoryForItemSince"
    );

    assert.match(
      apiClientSource,
      /DELETE[\s\S]*\/consumption-history\?itemId=/,
      "debe llamar a DELETE /consumption-history por itemId"
    );

    assert.match(
      apiClientSource,
      /since=\$\{encodeURIComponent\(safeSinceIso\)\}/,
      "debe enviar since codificado"
    );

    const exportStart = apiClientSource.lastIndexOf("return {");
    const exportBlock = apiClientSource.slice(exportStart);

    assert.match(
      exportBlock,
      /undoConsumptionHistoryForItemSince/,
      "debe exportarse en ApiClient"
    );
  }
);

test(
  "el progreso rapido solicita recibo y utiliza restauracion exacta",
  () => {
    const start = librarySource.indexOf(
      "async function applyQuickProgressWithUndo"
    );

    const end = librarySource.indexOf(
      "async function markAsCompletedWithUndo",
      start
    );

    assert.ok(start >= 0 && end > start);

    const block = librarySource.slice(start, end);

    assert.match(
      block,
      /nextItem\.includeUndoReceipt\s*=\s*true/
    );

    assert.match(
      block,
      /createLibraryQuickUndo\(\s*normalizedItemId,\s*mutation\.undoToken/
    );

    assert.doesNotMatch(
      block,
      /undoActivitiesForItemSince|undoConsumptionHistoryForItemSince|sinceIso/
    );
  }
);

test(
  "completar contenido utiliza un recibo exacto sin borrado por fechas",
  () => {
    const start = librarySource.indexOf(
      "async function markAsCompletedWithUndo"
    );

    const end = librarySource.indexOf(
      "\n  function bind()",
      start
    );

    assert.ok(start >= 0 && end > start);

    const block = librarySource.slice(start, end);

    assert.match(
      block,
      /completeLibraryItem\(\s*normalizedItemId,\s*\{\s*includeUndoReceipt:\s*true\s*\}/
    );

    assert.match(
      block,
      /createLibraryQuickUndo\(\s*normalizedItemId,\s*res\.undoToken/
    );

    assert.doesNotMatch(
      block,
      /undoActivitiesForItemSince|undoConsumptionHistoryForItemSince|sinceIso/
    );

    const helperStart = librarySource.indexOf(
      "function createLibraryQuickUndo("
    );

    const helperEnd = librarySource.indexOf(
      "async function applyQuickProgressWithUndo",
      helperStart
    );

    assert.ok(
      helperStart >= 0 &&
      helperEnd > helperStart
    );

    assert.match(
      librarySource.slice(helperStart, helperEnd),
      /ApiClient\.undoLibraryUpdate\(itemId, token\)/
    );
  }
);
