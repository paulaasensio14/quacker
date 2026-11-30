import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
const read = path => fs.readFileSync(new URL(path, import.meta.url), "utf8");
const server = read("../server.js");
const api = read("../../assets/js/data/api-client.js");
function extract(s, start, end) {
  const i = s.indexOf(start), j = s.indexOf(end, i + start.length);
  assert.ok(i >= 0 && j > i);
  return s.slice(i, j);
}
const normalizer = Function(extract(server, "function _normalizeConsumptionItemSnapshot(", "function _normalizeConsumptionHistory(") + "\nreturn _normalizeConsumptionEvent;")();
const now = new Date(2026, 10, 28, 12);
const monday = new Date(2026, 10, 23);
const event = (id, pages, extra = {}) => ({ id, itemId: "book", contentType: "book", eventType: "pages_read", occurredAt: monday.toISOString(), meta: { pages, ignored: 999 }, ...extra });
function weekly(history) {
  const context = vm.createContext({ now, history, Date });
  vm.runInContext(extract(api, "  function _buildHomeWeeklyConsumptionStats(", "  async function getHomeStats() {"), context);
  return vm.runInContext("_buildHomeWeeklyConsumptionStats(history, now)", context);
}
function client({ http = false, type = "book" } = {}) {
  const state = { library: [{ id: "book", title: "QA", type }], consumptionHistory: [] };
  const calls = [];
  const context = vm.createContext({ Date, state, _safeState: () => state,
    _normalizeDataId: v => String(v || "").trim(), _isHttp: () => http,
    _httpJson: async (...args) => { calls.push(args); return { event: args[2] }; },
    _emitDataChanged() {}, FakeBackend: { saveState() {} } });
  vm.runInContext(extract(api, "  async function addConsumptionHistoryEvent({", "  async function undoConsumptionHistoryForItemSince("), context);
  return { state, calls, add: (pages) => {
    context.payload = { itemId: "book", eventType: "pages_read", occurredAt: monday.toISOString(), meta: { pages, ignored: 123 } };
    return vm.runInContext("addConsumptionHistoryEvent(payload)", context);
  } };
}
test("HOME-04B1: conserva eventos historicos y contratos anteriores", () => {
  assert.equal(normalizer(event("old", 500, { eventType: "read_completed" })).eventType, "read_completed");
  assert.equal(weekly([event("old", 500, { eventType: "read_completed" })]).pagesRead, null);
  assert.match(server, /app\.post\("\/api\/consumption-history", _requireAuth/);
  assert.match(api, /async function undoConsumptionHistoryForItemSince\(/);
});
test("HOME-04B1: backend valida paginas explicitas y conserva solo meta permitida", () => {
  assert.deepEqual(normalizer(event("p", 25)).meta, { pages: 25 });
  for (const value of [0, -1, 1.5, "25", null, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(normalizer(event("invalid", value)), null);
  }
  for (const type of ["game", "serie", "pelicula"]) {
    assert.equal(normalizer(event("invalid", 25, { contentType: type })), null);
  }
});
test("HOME-04B1: modo local e HTTP validan y no escriben cantidades invalidas", async () => {
  const f = client();
  assert.equal((await f.add(25)).ok, true);
  assert.equal(f.state.consumptionHistory.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(f.state.consumptionHistory[0].meta)), { pages: 25 });
  assert.equal((await f.add("25")).ok, false);
  assert.equal(f.state.consumptionHistory.length, 1);
  assert.equal((await client({ type: "game" }).add(25)).ok, false);
  const h = client({ http: true });
  assert.equal((await h.add(-1)).ok, false);
  assert.equal(h.calls.length, 0);
  assert.equal((await h.add(10)).ok, true);
  assert.equal(h.calls.length, 1);
  assert.equal(h.calls[0][0], "POST");
  assert.equal(h.calls[0][1], "/consumption-history");
  assert.deepEqual(JSON.parse(JSON.stringify(h.calls[0][2].meta)), { pages: 10 });
});
test("HOME-04B1: suma solo paginas registradas de la semana sin duplicados", () => {
  const first = event("p1", 25);
  assert.equal(weekly([first, first, event("p2", 15), event("old", 500, { eventType: "read_completed" }), event("invalid", "100"), event("before", 200, { occurredAt: new Date(monday.getTime()-1).toISOString() }), event("future", 80, { occurredAt: new Date(now.getTime()+1).toISOString() })]).pagesRead, 40);
  assert.equal(weekly([]).pagesRead, 0);
  assert.equal(weekly([event("max", Number.MAX_SAFE_INTEGER), event("overflow", 1)]).pagesRead, null);
});
test("HOME-04B1: el nuevo evento sobrevive a la normalizacion de almacenamiento", () => {
  const clean = normalizer(event("p", 12));
  assert.ok(clean);
  const normalizeHistory = Function("_normalizeConsumptionEvent", extract(server, "function _normalizeConsumptionHistory(", "function _normalizeOpinion(") + "\nreturn _normalizeConsumptionHistory;")(normalizer);
  assert.deepEqual(normalizeHistory(JSON.parse(JSON.stringify([clean]))), [clean]);
  assert.equal(weekly([clean]).pagesRead, 12);
});
