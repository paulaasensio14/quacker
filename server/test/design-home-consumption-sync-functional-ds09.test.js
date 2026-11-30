import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
const read = p => fs.readFileSync(new URL(p,import.meta.url),"utf8");
const library=read("../../assets/js/app/library.js");
const translations=read("../../assets/js/app/i18n.js");
const core=read("../../assets/js/app/app-core.js");
function block(source,a,b) {
  const i=source.indexOf(a),j=source.indexOf(b,i+a.length);
  assert.ok(i>=0&&j>i,a);return source.slice(i,j);
}
const render=block(library,"function renderBookConsumptionHistory(","function renderGameConsumptionHistory(");
function fixture() {
  const context=vm.createContext({
    formatConsumptionHistoryDate: v=>Number.isFinite(Date.parse(v)) ? v : "",
    _escapeLibraryHtml: v=>String(v).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll('"',"&quot;"),
    _libraryHtmlT:(key,params={})=>key+":"+Object.values(params).join(",")
  });
  vm.runInContext(render,context);
  return history=>{context.history=history;return vm.runInContext("renderBookConsumptionHistory(history)",context)};
}
const event=(pages,overrides={})=>({contentType:"book",eventType:"pages_read",occurredAt:"2026-11-27T12:00:00Z",meta:{pages},...overrides});
const complete={contentType:"book",eventType:"read_completed",occurredAt:"2026-11-26T12:00:00Z",meta:{}};
function refresh(kind) {
  const calls=[];
  const context=vm.createContext({kind,scheduleHomeRefresh:()=>calls.push("home"),scheduleNotificationsRefresh:()=>calls.push("notifications")});
  vm.runInContext(block(core,"    const affectsHome =","    // 1.b)"),context);
  return calls;
}
test("HOME-04B3A: conserva lecturas completas, editor y refrescos anteriores",()=>{
  const html=fixture()([complete]);
  assert.match(html,/library_history_book_reads:1/);
  assert.match(html,/library_history_book_read:/);
  assert.match(library,/renderBookConsumptionHistory\(consumptionHistory\)/);
  assert.deepEqual(refresh("library"),["home","notifications"]);
  assert.deepEqual(refresh("activities"),["home","notifications"]);
  assert.deepEqual(refresh("user"),[]);
});
test("HOME-04B3A: muestra sesiones validas ordenadas sin aumentar lecturas completas",()=>{
  const html=fixture()([complete,event(25)]);
  assert.match(html,/library_history_book_session_pages:25/);
  assert.match(html,/library_history_book_reads:1/);
  assert.ok(html.indexOf("library_history_book_session_pages:25")<html.indexOf("library_history_book_read:"));
  assert.match(fixture()([event(7)]),/library_history_book_reads:0/);
});
test("HOME-04B3A: descarta datos invalidos sin insertar HTML de usuario",()=>{
  const html=fixture()([event(12),event(-3),event(1.5),event("30"),event(99,{contentType:"game"}),event(98,{occurredAt:"<img>"}),event(97,{meta:null})]);
  assert.match(html,/library_history_book_session_pages:12/);
  assert.equal((html.match(/library_history_book_session_pages:/g)||[]).length,1);
  assert.doesNotMatch(html,/<img>/);
});
test("HOME-04B3A: traducciones ES y EN de sesion",()=>{
  assert.equal(translations.split("library_history_book_session_pages:").length-1,2);
  assert.match(translations,/library_history_book_session_pages: "Sesión de lectura: \{pages\} páginas"/);
  assert.match(translations,/library_history_book_session_pages: "Reading session: \{pages\} pages"/);
});
test("HOME-04B3A: cambios de historial disparan solo el refresco de Inicio existente",()=>{
  assert.deepEqual(refresh("consumptionHistory"),["home"]);
  assert.deepEqual(refresh("library"),["home","notifications"]);
  assert.deepEqual(refresh("opinions"),[]);
  assert.match(core,/function scheduleHomeRefresh\(/);
});
