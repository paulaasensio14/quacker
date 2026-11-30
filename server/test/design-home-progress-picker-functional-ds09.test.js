import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
const root = new URL("../../", import.meta.url);
const read = p => fs.readFileSync(new URL(p, root), "utf8");
const source = read("assets/js/app/home-lists-ui.js");
const library = read("assets/js/app/library.js");
const html = read("dashboard.html");
const i18n = read("assets/js/app/i18n.js");
const css = read("assets/css/design-home.css");
const deferred = () => { let resolve; const promise = new Promise(r => {resolve=r}); return {promise,resolve}; };
function fixture(getLibrary, openProgressModal = async () => true) {
  const start = source.indexOf("function initHomeProgressPicker() {");
  assert.ok(start >= 0);
  const end = source.indexOf("\nwindow.HomeUI = {", start);
  assert.ok(end > start);
  function node() {
    const handlers = {}, classes = new Set();
    return { handlers, disabled: true, value: "", textContent: "", children: [],
      classList: { contains: k => classes.has(k), add: k => classes.add(k), remove: k => classes.delete(k) },
      addEventListener(k,fn) {handlers[k]=fn},
      replaceChildren() {this.children=[];this.value=""}, append(child){this.children.push(child)},
      fire(k){return handlers[k]?.({target:this})} };
  }
  const trigger=node(), modal=node(), select=node(), confirm=node(), status=node();
  const elements = {btnHomeRegisterProgress:trigger,homeProgressPicker:modal,homeProgressPickerSelect:select,confirmHomeProgressPicker:confirm,homeProgressPickerStatus:status};
  let policy;
  const closes=[]; const documentEvents={};
  const context={
    document: {getElementById:id=>elements[id],createElement:()=>node(),addEventListener(k,fn){documentEvents[k]=fn}},
    ApiClient:{getLibrary}, openProgressModal, _normalizeHomeItemId:v=>String(v??"").trim(),
    I18n:{t:k=>k},typeLabel:v=>v,
    UIModal:{bind(id,p){policy=p},open(m){m.classList.add("is-open")},close(m,o){m.classList.remove("is-open");closes.push(o)}}
  };
  context.window=context;
  vm.runInNewContext(source.slice(start,end)+"\ninitHomeProgressPicker();",context);
  return {trigger,modal,select,confirm,status,closes,documentEvents,
    dismiss(){modal.classList.remove("is-open");policy.onDismiss()},
    choose(id){select.value=id;select.fire("change")}};
}
const item=(id,title,type="book")=>({id,title,type});
test("HOME-02: conserva editor, guardado e historial existentes",()=>{
  assert.match(html,/id="progressModal"/);
  assert.match(library,/async function saveProgressModal\(/);
  assert.match(library,/ApiClient\.updateLibraryItem\(updatedItem, \{ logActivity: true \}\)/);
  const saveStart = library.indexOf(
    "async function saveLibraryItem(updatedItem)"
  );
  const saveEnd = library.indexOf(
    "function deleteLibraryItemAnimated(",
    saveStart
  );

  assert.ok(saveStart >= 0 && saveEnd > saveStart);

  const saveBlock = library.slice(saveStart, saveEnd);

  assert.match(
    saveBlock,
    /includeUndoReceipt:\s*true/
  );

  assert.match(
    saveBlock,
    /ApiClient\.undoLibraryUpdate\(\s*updatedItem\.id,\s*undoToken/
  );

  assert.doesNotMatch(
    saveBlock,
    /undoActivitiesForItemSince|undoConsumptionHistoryForItemSince|sinceIso/
  );
});
test("HOME-02: CTA y selector accesibles con traducciones y estilo",()=>{
  assert.match(html,/<button[^>]*id="btnHomeRegisterProgress"[^>]*aria-haspopup="dialog"[^>]*disabled/);
  assert.match(html,/for="homeProgressPickerSelect"/);
  assert.match(html,/<select id="homeProgressPickerSelect" disabled><\/select>/);
  assert.match(html,/id="homeProgressPickerStatus" role="status"/);
  assert.match(source,/window\.HomeUI\._inited = true;\s*initHomeProgressPicker\(\);/);
  assert.match(css,/HOME-02: registrar progreso/);
  for (const key of ["home_register_progress","home_progress_picker_label","home_progress_picker_placeholder","home_progress_picker_open","home_progress_picker_unavailable","home_progress_picker_error"]) {
    assert.equal([...i18n.matchAll(new RegExp(`\\b${key}:`,"g"))].length,2,key);
  }
});
test("HOME-02: seleccion real, sin duplicados, sin HTML de usuario y foco original",async()=>{
  const calls=[];
  const f=fixture(async()=>[item("a","<b>Libro</b>"),item("a","Duplicado"),item("b","Serie","serie"),item("c","Pelicula","pelicula"),item("d","Juego","game"),item("e","Desconocido","other")],async(id,opts)=>{calls.push({id,opts});return opts.canOpen()});
  assert.equal(f.trigger.disabled,false);
  await f.trigger.fire("click");
  assert.equal(f.select.children.length,5);
  assert.equal(f.select.children[1].textContent,"<b>Libro</b> · book");
  assert.equal(f.confirm.disabled,true);
  f.choose("invalid"); await f.confirm.fire("click"); assert.equal(calls.length,0);
  f.choose("b"); assert.equal(f.confirm.disabled,false);
  await f.confirm.fire("click");
  assert.equal(calls.length,1); assert.equal(calls[0].id,"b"); assert.equal(calls[0].opts.lastFocusEl,f.trigger);
  assert.equal(f.modal.classList.contains("is-open"),false);
  assert.equal(f.closes[0].restoreFocus,false);
});
test("HOME-02: carga, coleccion no disponible y editor fallido sin confirmar mutaciones",async()=>{
  const d=deferred(); const f=fixture(()=>d.promise);
  const p=f.trigger.fire("click"); assert.equal(f.confirm.disabled,true);assert.equal(f.status.textContent,"home_loading");
  d.resolve([]); await p;
  assert.equal(f.select.disabled,true);assert.equal(f.status.textContent,"home_progress_picker_unavailable");
  const bad=fixture(async()=>{throw Error("network")}); await bad.trigger.fire("click");
  assert.equal(bad.confirm.disabled,true);assert.equal(bad.status.textContent,"home_progress_picker_unavailable");
  const missing=fixture(async()=>[item("a","Libro")],async()=>false);
  await missing.trigger.fire("click");missing.choose("a");await missing.confirm.fire("click");
  assert.equal(missing.modal.classList.contains("is-open"),true);assert.equal(missing.confirm.disabled,false);assert.equal(missing.status.textContent,"home_progress_picker_error");
});
test("HOME-02: descarta respuestas antiguas y cancela apertura del editor tras cierre",async()=>{
  const d=deferred();let n=0;const f=fixture(()=>++n===1?d.promise:Promise.resolve([item("new","Nuevo")]));
  const p=f.trigger.fire("click"); f.dismiss(); await f.trigger.fire("click");d.resolve([item("old","Antiguo")]);await p;
  assert.equal(f.select.children[1].value,"new");
  const e=deferred();let opened=false;
  const g=fixture(async()=>[item("a","Libro")],async(id,opts)=>{await e.promise;opened=opts.canOpen();return opened});
  await g.trigger.fire("click");g.choose("a");const pending=g.confirm.fire("click");g.dismiss();e.resolve();await pending;assert.equal(opened,false);
  // Ejecutar el comienzo del editor real: cancelar durante una consulta de historial
  // no debe escribir ni el ID ni el titulo del modal compartido.
  const start=library.indexOf("async function openProgressModal(itemId,");
  assert.ok(start>=0);
  const end=library.indexOf("\nfunction closeProgressModal()",start);
  assert.ok(end>start);
  const history=deferred();const historyStarted=deferred(); let active=true;
  const modal={dataset:{itemId:""}}, title={textContent:""};
  const ctx={document:{getElementById:id=>({progressModal:modal,progressModalBody:{},progressModalTitle:title}[id])},
    __progressModalLastFocus:null,_normalizeLibraryItemId:v=>v,getLibraryItemById:async()=>item("a","Libro"),
    normalizeProgressModalMeta:v=>v||{},ApiClient:{getConsumptionHistory:()=>{historyStarted.resolve();return history.promise}},
    UIModal:{open(){throw Error("no debe abrir")}},t:k=>k,console};ctx.window=ctx;ctx.canOpen=()=>active;
  vm.createContext(ctx);vm.runInContext(library.slice(start,end),ctx);
  const result=vm.runInContext('openProgressModal("a", {canOpen})',ctx);
  await historyStarted.promise;active=false;history.resolve([]);
  assert.equal(await result,false);assert.equal(modal.dataset.itemId,"");assert.equal(title.textContent,"");
});
