import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
const root = new URL("../../", import.meta.url);
const read = path => fs.readFileSync(new URL(path, root), "utf8");
const source = read("assets/js/app/home-lists-ui.js");
const translations = read("assets/js/app/i18n.js");
const html = read("dashboard.html");
function fixture(lang = "es") {
  const elements = new Map();
  for (const id of ["welcomeDayLabel", "welcomeGreeting", "welcomeSubtitle", "welcomeInProgress", "welcomeName"]) {
    const attrs = {};
    let value = "";
    elements.set(id, {
      attrs, dataset: {},
      get textContent() { return value; },
      set textContent(v) { value = String(v); },
      get innerHTML() { return value; },
      set innerHTML(v) { value = String(v); },
      append(v) { value += String(v); },
      setAttribute(k, v) { attrs[k] = v; },
    });
  }
  elements.get("welcomeName").textContent = "Nombre QA";
  const document = {
    documentElement: { dataset: {} },
    querySelector(sel) { return elements.get(sel.slice(1)) || null; },
    querySelectorAll() { return []; },
    getElementById(id) { return elements.get(id) || null; },
    addEventListener() {}, dispatchEvent() {},
  };
  const context = { document, localStorage: {getItem: () => lang, setItem() {}}, console, CustomEvent: class {}, Intl, Date };
  context.window = context;
  vm.createContext(context);
  vm.runInContext(translations, context);
  vm.runInContext(source, context);
  const run = code => vm.runInContext(code, context);
  return { elements, run, get: id => elements.get(id).textContent };
}
test("HOME-01: conserva nombre y cabecera existentes", () => {
  assert.match(html, /id="welcomeName"/);
  assert.match(html, /id="welcomeSubtitle"/);
  assert.match(html, /id="welcomeDayLabel"/);
});
test("HOME-01: saludo por hora local y nombre intacto", () => {
  const f = fixture();
  for (const [hour, expected] of [[0,"¡Buenas noches,"],[6,"¡Buenos días,"],[11,"¡Buenos días,"],[12,"¡Buenas tardes,"],[19,"¡Buenas tardes,"],[20,"¡Buenas noches,"]]) {
    f.run(`updateHomeGreeting(new Date(2026,10,28,${hour}))`);
    assert.equal(f.get("welcomeGreeting"), expected);
  }
  assert.equal(f.get("welcomeName"), "Nombre QA");
});
test("HOME-01: fecha completa y traduccion dinamica ES EN", () => {
  const f = fixture();
  f.run("updateHomeGreeting(new Date(2026,10,28,9))");
  assert.equal(f.get("welcomeDayLabel"), "sábado, 28 de noviembre de 2026");
  f.run('I18n.setLang("en"); updateHomeGreeting(new Date(2026,10,28,9))');
  assert.equal(f.get("welcomeDayLabel"), "Saturday, 28 November 2026");
  assert.equal(f.get("welcomeGreeting"), "Good morning,");
});
test("HOME-01: resumen real singular plural y completados", () => {
  const f = fixture();
  f.run("updateHomeGreetingSummary({inProgressCount:1,completedToday:0})");
  assert.match(f.get("welcomeSubtitle"), /1 contenido/);
  f.run("updateHomeGreetingSummary({inProgressCount:4,completedToday:2})");
  assert.match(f.get("welcomeSubtitle"), /4 contenidos/);
  assert.match(f.get("welcomeSubtitle"), /Hoy has completado 2 contenidos/);
  f.run("updateHomeGreetingSummary({inProgressCount:0,completedToday:1})");
  assert.equal(f.get("welcomeSubtitle"), "Hoy has completado 1 contenido.");
});
test("HOME-01: ausencia de datos no equivale a biblioteca vacia", () => {
  const f = fixture();
  f.run("updateHomeGreetingSummary({inProgressCount:0,completedToday:0})");
  assert.match(f.get("welcomeSubtitle"), /No tienes contenidos/);
  for (const data of ["null", "{}", "{inProgressCount:-1}", "{inProgressCount:NaN}", '{inProgressCount:"0"}']) {
    f.run(`updateHomeGreetingSummary(${data})`);
    assert.equal(f.get("welcomeSubtitle"), "");
  }
  assert.match(source, /function setHomeDashboardLoading[\s\S]*?updateHomeGreetingSummary\(null\)/);
  assert.match(source, /function setHomeDashboardError[\s\S]*?updateHomeGreetingSummary\(null\)/);
});
