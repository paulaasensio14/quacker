import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
const root = new URL("../../", import.meta.url);
const read = p => fs.readFileSync(new URL(p, root), "utf8");
const source = read("assets/js/app/home-lists-ui.js");
const i18n = read("assets/js/app/i18n.js");
const css = read("assets/css/design-home.css");
const library = read("assets/js/app/library.js");
function fixture(openProgressModal) {
  const start = source.indexOf("let homeCardProgressGeneration = 0;");
  const end = source.indexOf("// HOME-02: selector de biblioteca;", start);
  assert.ok(start >= 0 && end > start);
  const states = {"view-home":new Set(["is-active"]),homeProgressPicker:new Set(),progressModal:new Set()};
  const btn = {dataset:{id:'item"1'},isConnected:true,disabled:false,attrs:{},setAttribute(k,v){this.attrs[k]=v},removeAttribute(k){delete this.attrs[k]}};
  const events={}, calls=[];
  const context={document:{getElementById(id){if (id === "btnHomeRegisterProgress") return {addEventListener(k,fn){events.picker=fn}};return states[id]?{classList:{contains:k=>states[id].has(k)}}:null},addEventListener(k,fn){events[k]=fn}},I18n:{t:k=>k},toast:o=>calls.push(o),_normalizeHomeItemId:v=>String(v??"").trim(),openProgressModal};
  context.window=context;vm.createContext(context);
  vm.runInContext(source.slice(start,end)+"\ninitHomeCardProgress();",context);
  return {btn,states,events,calls,open:()=>vm.runInContext("openHomeCardProgress(btn)",Object.assign(context,{btn})),label:type=>vm.runInContext("getHomeCardProgressLabel(type)",Object.assign(context,{type}))};
}
test("HOME-03: conserva avance rapido, guardado e historial",()=>{
  assert.match(source,/applyProgressTick\(id, btn\)/);
  assert.match(source,/applyProgressTick\(itemId, markLastActivityBtn\)/);
  assert.match(source,/retomarItem\(id, card\)/);
  assert.match(library,/async function saveProgressModal\(/);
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
test("HOME-03: cuatro acciones traducidas y fallback seguro",()=>{
  const f=fixture(async()=>true);
  for(const [type,key] of Object.entries({serie:"home_card_register_episode",book:"home_card_register_pages",game:"home_card_register_session",pelicula:"home_card_register_movie"})){
    assert.equal(f.label(type),key);assert.equal([...i18n.matchAll(new RegExp(`\\b${key}:`,"g"))].length,2);
  }
  assert.equal(f.label("constructor"),"home_progress_picker_open");
});
test("HOME-03: boton nativo independiente y adaptacion responsive",()=>{
  assert.match(source,/<button type="button" class="btn-secondary cw-register-btn" aria-haspopup="dialog" data-id="\$\{_escapeHomeAttribute\(itemId\)\}">/);
  assert.match(source,/_escapeHomeAttribute\(getHomeCardProgressLabel\(item.type\)\)/);
  assert.match(source,/querySelectorAll\("\.cw-register-btn"\)/);
  assert.match(css,/\.cw-register-btn:focus-visible/);
  assert.match(css,/HOME-03: editor por categoria/);
});
test("HOME-03: abre editor sin mutar y conserva foco; protege doble clic",async()=>{
  let resolve, opts, ids=[];const f=fixture(async(id,o)=>{ids.push(id);opts=o;return await new Promise(r=>resolve=r)});
  const pending=f.open();assert.equal(f.btn.disabled,true);assert.equal(f.btn.attrs["aria-busy"],"true");assert.equal(await f.open(),false);
  assert.deepEqual(ids,['item"1']);assert.equal(opts.lastFocusEl,f.btn);assert.equal(opts.canOpen(),true);
  resolve(true);assert.equal(await pending,true);assert.equal(f.btn.disabled,false);assert.equal(f.btn.attrs["aria-busy"],undefined);
});
test("HOME-03: cancela respuestas tardias y recupera controles ante error",async()=>{
  for(const invalidate of [f=>f.events["quacker:view-change"]({detail:{viewId:"library"}}),f=>f.events["quacker:lang-change"](),f=>f.events.picker(),f=>{f.btn.isConnected=false}]){
    let resolve,opts;const f=fixture(async(id,o)=>{opts=o;await new Promise(r=>resolve=r);return o.canOpen()});
    const pending=f.open();invalidate(f);assert.equal(opts.canOpen(),false);resolve();assert.equal(await pending,false);assert.equal(f.btn.disabled,false);
  }
  const f=fixture(async()=>{throw new Error("fixture")});assert.equal(await f.open(),false);assert.equal(f.btn.disabled,false);assert.equal(f.calls.length,1);
});
