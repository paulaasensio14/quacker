import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
const read = p => fs.readFileSync(new URL(p,import.meta.url),"utf8");
const library=read("../../assets/js/app/library.js");
const translations=read("../../assets/js/app/i18n.js");
function block(a,b) {
  const i=library.indexOf(a),j=b?library.indexOf(b,i+a.length):library.length;
  assert.ok(i>=0&&j>i,a);return library.slice(i,j);
}
function fixture() {
  const ctx=vm.createContext({t:k=>k,Number});
  vm.runInContext(block("function readProgressSessionAmount(","function wireLiveProgressValidation("),ctx);
  return {
    amount:(value,badInput=false)=>{ctx.input={value,validity:{badInput}};return vm.runInContext("readProgressSessionAmount({querySelector:()=>input})",ctx)},
    payload:(type,amount)=>{ctx.type=type;ctx.amount=amount;return vm.runInContext("buildProgressSessionPayload(type,amount)",ctx)},
    validate:(type,amount)=>{ctx.type=type;ctx.amount=amount;return vm.runInContext('validateProgress({type},{pagesRead:20,totalPages:100,progress:10,hoursPlayed:2,sessionAmount:amount})',ctx)},
  };
}
test("HOME-04B2B: conserva formulario, historial y guardado originales",()=>{
  assert.match(library,/async function openProgressModal\(itemId,/);
  assert.match(library,/renderBookConsumptionHistory\(consumptionHistory\)/);
  assert.match(library,/renderGameConsumptionHistory\(consumptionHistory\)/);
  assert.match(library,/await ApiClient\.updateLibraryItem\(updatedItem, \{ logActivity: true \}\)/);
});
test("HOME-04B2B: lectura sencilla y sesion de juego accesible", async () => {
  const fs = await import("node:fs");

  const source = fs.readFileSync(
    new URL("../../assets/js/app/library.js", import.meta.url),
    "utf8"
  );

  const translations = fs.readFileSync(
    new URL("../../assets/js/app/i18n.js", import.meta.url),
    "utf8"
  );

  const start = source.indexOf("async function openProgressModal(");
  const end = source.indexOf("function closeProgressModal(", start);

  assert.ok(start >= 0 && end > start);

  const editor = source.slice(start, end);

  const bookStart = editor.indexOf('if (item.type === "book")');
  const bookEnd = editor.indexOf('} else if (item.type === "serie")', bookStart);

  assert.ok(bookStart >= 0 && bookEnd > bookStart);

  const book = editor.slice(bookStart, bookEnd);

  assert.match(book, /for="pm_pagesRead"/);
  assert.match(book, /for="pm_totalPages"/);
  assert.match(book, /name="pagesRead"/);
  assert.match(book, /name="totalPages"/);
  assert.doesNotMatch(book, /pm_sessionPages|name="sessionAmount"/);

  assert.match(book, /aria-live="polite"/);

  const gameStart = editor.indexOf('} else if (item.type === "game")');
  const gameEnd = editor.indexOf('} else if (item.type === "pelicula")', gameStart);

  assert.ok(gameStart >= 0 && gameEnd > gameStart);

  const game = editor.slice(gameStart, gameEnd);

  assert.match(game, /for="pm_sessionHours"/);
  assert.match(game, /name="sessionAmount"/);
  assert.match(game, /min="0" step="any"/);
  assert.match(game, /aria-describedby="pm_sessionHoursHint"/);
  assert.match(game, /id="pm_sessionHoursHint"/);
  assert.match(game, /library_session_hours_label/);
  assert.match(game, /library_session_amount_hint/);

  for (const key of [
    "library_session_hours_label",
    "library_session_amount_hint",
    "library_session_hours_invalid",
    "library_progress_pages_read",
    "library_progress_total_pages",
    "library_progress_auto_percent"
  ]) {
    assert.equal(translations.split(key + ":").length - 1, 2);
  }
});
test("HOME-04B2B: ausencia de sesion, validacion estricta y errores de entrada",()=>{
  const f=fixture();
  assert.equal(f.amount(""),null);assert.equal(f.amount("25"),25);assert.equal(f.amount("1.5"),1.5);
  assert.ok(Number.isNaN(f.amount("",true)));assert.ok(Number.isNaN(f.amount("invalid")));
  for(const type of ["book","game"]) assert.equal(f.validate(type,null).length,0);
  for(const amount of [0,-1,1.5,NaN,Infinity,"25",Number.MAX_SAFE_INTEGER+1]) assert.ok(f.validate("book",amount).includes("library_session_pages_invalid"));
  for(const amount of [0,-1,NaN,Infinity,"1.5"]) assert.ok(f.validate("game",amount).includes("library_session_hours_invalid"));
  assert.equal(f.validate("book",25).length,0);assert.equal(f.validate("game",1.5).length,0);
});
test("HOME-04B2B: payload explicito independiente del acumulado",()=>{
  const f=fixture();
  assert.deepEqual(JSON.parse(JSON.stringify(f.payload("book",25))),{eventType:"pages_read",pages:25});
  assert.deepEqual(JSON.parse(JSON.stringify(f.payload("game",1.5))),{eventType:"played",durationHours:1.5});
  for(const type of ["book","game","serie","pelicula"]) assert.equal(f.payload(type,null),null);
  assert.equal(f.payload("serie",25),null);assert.equal(f.payload("pelicula",1.5),null);
});
test("HOME-04B2B: validacion en vivo y guardado unico sin copiar sesiones previas",()=>{
  const live=block("function wireLiveProgressValidation(","function formatConsumptionHistoryDate(");
  const save=block("async function saveProgressModal() {",null);
  assert.match(live,/sessionAmount: readProgressSessionAmount\(body\)/);
  assert.match(save,/sessionAmount: readProgressSessionAmount\(body\)/);
  assert.ok(save.indexOf("const errors = validateProgress(item, values)")<save.indexOf("buildProgressSessionPayload(item.type, values.sessionAmount)"));
  assert.match(save,/delete item\.consumptionPayload;\s*delete item\.bookProgressMode;\s*if \(item\.type === "book"\) \{\s*item\.bookProgressMode = "absolute";\s*if \(modal\.dataset\.bookProgressUpdatedAt\) \{\s*item\.expectedUpdatedAt = modal\.dataset\.bookProgressUpdatedAt;\s*\}\s*\} else if \(sessionPayload\) \{\s*item\.consumptionPayload = sessionPayload;\s*\}\s*await saveLibraryItem\(item\);/);
  assert.equal((save.match(/await saveLibraryItem\(/g)||[]).length,1);
  assert.doesNotMatch(save,/addConsumptionHistoryEvent\(/);
});
