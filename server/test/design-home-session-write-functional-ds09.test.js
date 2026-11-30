import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
const read = p => fs.readFileSync(new URL(p, import.meta.url), "utf8");
const server = read("../server.js");
const api = read("../../assets/js/data/api-client.js");
function block(s,a,b) {
  const i=s.indexOf(a),j=s.indexOf(b,i+a.length);
  assert.ok(i>=0 && j>i,a);
  return s.slice(i,j);
}
const effects = block(server,"function _applyLibraryTransitionEffects(",'app.patch("/api/library/:id"');
const route = block(server,'app.patch("/api/library/:id"','app.delete("/api/library/:id"');
const update = block(api,"  async function updateLibraryItem(","  async function deleteLibraryItem(");
const nowIso="2026-11-28T12:00:00.000Z";
function runEffects(type,payload,shouldLogActivity=true) {
  const bucket={consumptionHistory:[],activities:[]};
  let uid=0;
  const context=vm.createContext({Date,bucket,nowIso,shouldLogActivity,
    next:{id:"qa",title:"QA",type,progress:0,status:"not_started",meta:{}},
    rawPatch:payload ? {consumptionPayload:payload}: {},
    _uid:()=>`event-${++uid}`,
    resolveActivityCreatedAt:()=>nowIso,_normalizeActivityCreatedAt:v=>v,
    _normalizeActivityPayload:v=>v,
    _appendUserActivity:(b,a)=>b.activities.push(a),
    _shouldRecordAutomaticMovieWatch:()=>false,
    _shouldCreateCompletionOpinionPrompt:()=>false});
  vm.runInContext(block(server,"function _normalizeConsumptionItemSnapshot(","function _normalizeConsumptionHistory(")+effects,context);
  vm.runInContext('_applyLibraryTransitionEffects({bucket,id:"qa",prevProgress:0,prevCompleted:false,next,patch:{},rawPatch,shouldLogActivity,nowIso})',context);
  return bucket;
}
function local(type,payload,logActivity=true) {
  const state={library:[{id:"qa",title:"QA",type,source:"manual",externalId:"qa",progress:0,status:"not_started",meta:{}}],consumptionHistory:[]};
  const events=[]; let writes=0;
  const ctx=vm.createContext({Date,state,logActivity,input:{id:"qa",...(payload?{consumptionPayload:payload}:{})},
    _normalizeDataId:v=>String(v||""),_isHttp:()=>false,_safeState:()=>state,
    _normalizeCanonicalIdentity:(source,type,externalId)=>({source,type,externalId}),
    _normalizeLibraryStatus:v=>v,_makeApiError:(msg,status)=>Object.assign(new Error(msg),{status}),
    FakeBackend:{saveState(){writes++},addActivity(){}},
    addConsumptionHistoryEvent:async e=>{events.push(e);return {ok:true}},
    _maybeAddCompletionOpinionPrompt:async()=>{},_emitDataChanged(){},maybeNotifyStreak:async()=>{}});
  vm.runInContext(update,ctx);
  return {events,state,writes:()=>writes,run:()=>vm.runInContext('updateLibraryItem(input,{logActivity})',ctx)};
}
test("HOME-04B2A: conserva transiciones, registro de juego y persistencia original",()=>{
  assert.match(effects,/eventType: "read_completed"/);
  assert.match(effects,/eventType: "played"/);
  assert.match(route,/bucket\.library\[idx\] = next;\s*_writeDb\(db\)/);
  assert.match(update,/async function updateLibraryItem/);
});
test("HOME-04B2A: el servidor registra paginas aunque no cambie el porcentaje",()=>{
  const bucket=runEffects("book",{eventType:"pages_read",pages:23});
  assert.equal(bucket.consumptionHistory.length,1);
  assert.equal(bucket.consumptionHistory[0].eventType,"pages_read");
  assert.equal(bucket.consumptionHistory[0].meta.pages,23);
  assert.equal(bucket.consumptionHistory[0].occurredAt,nowIso);
  assert.equal(bucket.activities.length,0);
  assert.equal(runEffects("book",null).consumptionHistory.length,0);
  assert.equal(runEffects("book",{eventType:"pages_read",pages:23},false).consumptionHistory.length,0);
});
test("HOME-04B2A: ruta valida tipo y cantidad antes de cualquier efecto persistente",()=>{
  const start=route.indexOf('if (shouldLogActivity && rawPatch?.consumptionPayload?.eventType === "pages_read")');
  const end=route.indexOf('  // Recibo opcional;',start);
  assert.ok(start>=0&&end>start);
  const validate=Function("prev","next","rawPatch","shouldLogActivity","res",route.slice(start,end)+"\nreturn null;");
  const check=(prev,next,pages,log=true)=>validate({type:prev},{type:next},{consumptionPayload:{eventType:"pages_read",pages}},log,{status:code=>({json:body=>({code,...body})})});
  assert.equal(check("book","book",23),null);
  for(const pages of [0,-1,1.2,"23",null,Infinity]) assert.equal(check("book","book",pages).code,400);
  assert.equal(check("game","book",23).code,400);
  assert.equal(check("book","game",23).code,400);
  assert.equal(check("book","book",-1,false),null);
  assert.ok(end<route.indexOf('_writeDb(db)'));

  const effect=route.indexOf(
    '  _applyLibraryTransitionEffects({',end
  );

  assert.ok(effect>end);
  assert.ok(effect<route.indexOf('_writeDb(db)'));

  const readingMutation=route.indexOf(
    'bucket.consumptionHistory = readingPlan.history',end
  );

  if(readingMutation!==-1){
    assert.ok(readingMutation>end);
    assert.ok(readingMutation<effect);
  }
});
test("HOME-04B2A: modo local solo registra paginas explicitas validas",async()=>{
  const f=local("book",{eventType:"pages_read",pages:23});
  assert.equal((await f.run()).ok,true);
  assert.equal(f.events.length,1);
  assert.equal(f.events[0].meta.pages,23);
  assert.equal(f.state.library[0].progress,0);
  assert.equal(Object.hasOwn(f.state.library[0],"consumptionPayload"),false);
  for(const [type,pages] of [["book",0],["book","23"],["game",23]]) {
    const bad=local(type,{eventType:"pages_read",pages});
    await assert.rejects(bad.run(),/invalid_consumption_event/);
    assert.equal(bad.events.length,0);assert.equal(bad.writes(),0);
  }
  const silent=local("book",{eventType:"pages_read",pages:23},false);
  await silent.run();assert.equal(silent.events.length,0);
  const correction=local("book",null);await correction.run();assert.equal(correction.events.length,0);
});
test("HOME-04B2A: juego registra duracion explicita sin exigir aumento del porcentaje",async()=>{
  const payload={eventType:"played",durationHours:1.5};
  assert.equal(runEffects("game",payload).consumptionHistory[0].meta.durationHours,1.5);
  const f=local("game",payload);await f.run();
  assert.equal(f.events.length,1);assert.equal(f.events[0].eventType,"played");assert.equal(f.events[0].meta.durationHours,1.5);
  const silent=local("game",payload,false);await silent.run();assert.equal(silent.events.length,0);
  const noSession=local("game",null);await noSession.run();assert.equal(noSession.events.length,0);
});
