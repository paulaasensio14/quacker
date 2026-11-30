import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const source = fs.readFileSync(new URL("../../assets/js/data/api-client.js", import.meta.url), "utf8");
const now = new Date(2026, 10, 28, 12, 0);
const monday = new Date(2026, 10, 23, 0, 0);
const nextMonday = new Date(2026, 10, 30, 0, 0);
const event = (id, contentType, eventType, at = monday, meta = {}) => ({
  id, itemId: "fixture-item", contentType, eventType, occurredAt: at.toISOString(), meta
});
function fixture({ response, failure, local = false, history = [] } = {}) {
  const start = source.indexOf("  function _buildHomeWeeklyConsumptionStats(");
  const end = source.indexOf("  async function getHomeStats() {", start);
  assert.ok(start >= 0 && end > start, "HOME-04A helper disponible");
  const calls = [];
  const context = {
    Date, now, history, _isHttp: () => !local, _safeState: () => ({ consumptionHistory: history }),
    _httpJson: async (...args) => {
      calls.push(args);
      if (failure) throw failure;
      return response;
    }
  };
  vm.createContext(context);
  vm.runInContext(source.slice(start, end), context);
  const normalize = value => JSON.parse(JSON.stringify(value));
  return {
    calls,
    build: () => normalize(vm.runInContext("_buildHomeWeeklyConsumptionStats(history, now)", context)),
    read: async () => normalize(await vm.runInContext("getHomeWeeklyConsumptionStats(now)", context))
  };
}
test("HOME-04A: conserva estadisticas anteriores e historial existente", () => {
  assert.match(source, /async function getHomeStats\(\)/);
  assert.match(source, /async function getConsumptionHistory\(/);
  assert.match(source, /async function undoConsumptionHistoryForItemSince\(/);
});
test("HOME-04A: semana civil local, limites y futuro excluidos", () => {
  const f = fixture({ history: [
    event("before", "pelicula", "watched", new Date(monday.getTime() - 1)),
    event("start", "pelicula", "watched"),
    event("now", "pelicula", "watched", now),
    event("future", "pelicula", "watched", new Date(now.getTime() + 1)),
    event("next", "pelicula", "watched", nextMonday)
  ] });
  const stats = f.build();
  assert.equal(stats.weekStart, monday.toISOString());
  assert.equal(stats.weekEndExclusive, nextMonday.toISOString());
  assert.equal(stats.moviesWatched, 2);
});
test("HOME-04A: solo consumo explicito, duplicados y datos invalidos", () => {
  const ep = event("ep", "serie", "episode_watched", monday, { season: 1, episode: 2 });
  const movie = event("movie", "pelicula", "watched");
  const history = [ep, ep, movie, movie,
    event("ep2", "serie", "episode_watched", now, { season: 1, episode: 3 }),
    event("game", "game", "played", now, { durationHours: 1.5 }),
    event("game2", "game", "played", now, { durationHours: 0.25 }),
    event("book", "book", "read_completed", now, { pagesRead: 500 }),
    event("progress", "game", "progress", now, { progress: 50 }),
    event("invalid", "serie", "episode_watched", now, { season: 0, episode: 2 }),
    { ...movie, id: "invalid-date", occurredAt: "bad" }, null];
  const stats = fixture({ history }).build();
  assert.equal(stats.episodesWatched, 2);
  assert.equal(stats.moviesWatched, 1);
  assert.equal(stats.gameHours, 1.75);
  assert.equal(stats.pagesRead, null);
});
test("HOME-04A: cero registrado frente a paginas o duracion desconocidas", () => {
  const empty = fixture().build();
  assert.equal(empty.episodesWatched, 0);
  assert.equal(empty.moviesWatched, 0);
  assert.equal(empty.gameHours, 0);
  assert.equal(empty.pagesRead, 0);
  const stats = fixture({ history: [
    event("known", "game", "played", now, { durationHours: 2 }),
    event("unknown", "game", "played", now),
    event("invalid", "game", "played", now, { durationHours: -1 })
  ] }).build();
  assert.equal(stats.gameHours, null);
  assert.equal(stats.knownGameHours, 2);
  assert.equal(stats.gameSessionsWithoutDuration, 2);
});
test("HOME-04A: consulta estricta, sin falso cero ni llamadas de escritura", async () => {
  assert.match(source, /\bgetHomeWeeklyConsumptionStats,/);
  const history = [event("movie", "pelicula", "watched")];
  for (const response of [history, { consumptionHistory: history }]) {
    const f = fixture({ response });
    assert.equal((await f.read()).moviesWatched, 1);
    assert.deepEqual(f.calls, [["GET", "/consumption-history"]]);
  }
  const local = fixture({ local: true, history });
  assert.equal((await local.read()).moviesWatched, 1);
  assert.deepEqual(local.calls, []);
  await assert.rejects(fixture({ response: {} }).read(), /invalid_consumption_history_response/);
  await assert.rejects(fixture({ failure: new Error("fixture network") }).read(), /fixture network/);
});
