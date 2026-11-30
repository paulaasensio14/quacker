import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const source = fs.readFileSync(
  new URL("../../assets/js/app/home-lists-ui.js", import.meta.url),
  "utf8"
);

function loadContext(extra = {}) {
  const start = source.indexOf(
    "function createHomeCivilDayWatcher("
  );

  const end = source.indexOf(
    "window.HomeUI = {",
    start
  );

  assert.ok(start >= 0 && end > start);

  const context = vm.createContext({
    Date,
    ...extra
  });

  vm.runInContext(
    source.slice(start, end),
    context
  );

  return context;
}

function fixture(
  date = new Date(2026, 10, 29, 23, 59, 59, 900),
  initiallyActive = true
) {
  let clock = date.getTime();
  let active = initiallyActive;
  let refreshes = 0;
  let sequence = 0;

  const timers = new Map();

  const context = loadContext();

  const watcher = context.createHomeCivilDayWatcher({
    now: () => new Date(clock),

    isActive: () => active,

    refresh: () => {
      refreshes++;
    },

    setTimer(callback, delay) {
      const id = ++sequence;

      timers.set(id, {
        callback,
        delay
      });

      return id;
    },

    clearTimer(id) {
      timers.delete(id);
    }
  });

  return {
    timers,

    check: options => watcher.check(options),

    suspend: () => watcher.suspend(),

    advance: ms => { clock += ms; },

    setDate: value => { clock = value.getTime(); },

    setActive: value => { active = value; },

    refreshes: () => refreshes,

    tick() {
      assert.equal(timers.size, 1);

      const [id, timer] = timers.entries().next().value;

      timers.delete(id);

      timer.callback();
    }
  };
}

test(
  "HOME-05D: conserva calendario y refresco oficial anteriores",
  () => {
    assert.match(
      source,
      /async function refreshHomeIfActive\(/
    );

    assert.match(
      source,
      /async function renderHomeDashboard\(/
    );

    assert.match(
      source,
      /async function refreshHomeWeeklyMetrics\(/
    );

    assert.match(
      source,
      /async function refreshHomeConsistencyPanel\(/
    );

    assert.match(
      source,
      /quacker:home-refresh/
    );
  }
);

test(
  "HOME-05D: cambio de domingo a lunes refresca una sola vez",
  () => {
    const f = fixture();

    assert.equal(f.check(), false);
    assert.equal(f.refreshes(), 0);
    assert.equal(f.timers.size, 1);

    const timer = f.timers.values().next().value;

    assert.ok(timer.delay >= 250);
    assert.ok(timer.delay <= 1000);

    f.advance(500);
    f.tick();

    assert.equal(f.refreshes(), 1);
    assert.equal(f.timers.size, 1);

    f.check();
    f.check();

    assert.equal(f.refreshes(), 1);
    assert.equal(f.timers.size, 1);

    f.advance(60000);
    f.tick();

    assert.equal(f.refreshes(), 1);
  }
);

test(
  "HOME-05D: pestaña oculta y navegacion suspenden comprobaciones",
  () => {
    const f = fixture();

    f.check();

    f.setActive(false);
    f.check();

    assert.equal(f.timers.size, 0);

    f.advance(86400000);

    assert.equal(f.check(), false);
    assert.equal(f.refreshes(), 0);
    assert.equal(f.timers.size, 0);

    // Volver a una pestaña visible de Inicio.
    f.setActive(true);

    assert.equal(f.check(), true);
    assert.equal(f.refreshes(), 1);

    // Navegar fuera de Inicio y regresar otro dia.
    f.setActive(false);
    f.check();

    f.advance(86400000);

    f.setActive(true);

    assert.equal(
      f.check({ coveredByRefresh: true }),
      true
    );

    // El refresco normal de navegacion cubre este cambio.
    assert.equal(f.refreshes(), 1);
    assert.equal(f.timers.size, 1);

    f.suspend();

    assert.equal(f.timers.size, 0);
  }
);

test(
  "HOME-05D: cambios de ano, horario y reloj sin peticiones innecesarias",
  () => {
    for (const date of [
      new Date(2026, 11, 31, 23, 59, 59, 900),
      new Date(2026, 2, 29, 23, 59, 59, 900),
      new Date(2026, 9, 25, 23, 59, 59, 900),
      new Date(2026, 2, 8, 23, 59, 59, 900),
      new Date(2026, 10, 1, 23, 59, 59, 900)
    ]) {
      const f = fixture(date);

      f.check();
      f.advance(500);
      f.tick();

      assert.equal(f.refreshes(), 1);
      assert.equal(f.timers.size, 1);
    }

    const f = fixture(new Date(2026, 10, 28, 12));

    f.check();

    for (let i = 0; i < 30; i++) {
      f.advance(60000);
      f.tick();
    }

    assert.equal(f.refreshes(), 0);
    assert.equal(f.timers.size, 1);

    f.setDate(new Date(2026, 10, 27, 12));
    f.check();

    assert.equal(f.refreshes(), 1);
  }
);

test(
  "HOME-05D: ciclo de vida conectado y un solo temporizador",
  () => {
    let clock = new Date(
      2026, 10, 29, 23, 59, 59, 900
    ).getTime();

    class TestDate extends Date {
      constructor(...args) {
        super(...(args.length ? args : [clock]));
      }

      static now() {
        return clock;
      }
    }

    const docEvents = new Map();
    const winEvents = new Map();
    const timers = new Map();

    let id = 0;
    let active = true;
    let refreshes = 0;

    const document = {
      visibilityState: "visible",

      querySelector(selector) {
        assert.equal(selector, "#view-home");

        return {
          classList: {
            contains: () => active
          }
        };
      },

      addEventListener(name, callback) {
        assert.ok(!docEvents.has(name));
        docEvents.set(name, callback);
      }
    };

    const window = {
      addEventListener(name, callback) {
        assert.ok(!winEvents.has(name));
        winEvents.set(name, callback);
      },

      setTimeout(callback, delay) {
        const key = ++id;
        timers.set(key, { callback, delay });
        return key;
      },

      clearTimeout(key) {
        timers.delete(key);
      }
    };

    const context = loadContext({
      Date: TestDate,
      document,
      window,

      refreshHomeIfActive(options) {
        assert.equal(options.silent, true);
        refreshes++;
      }
    });

    context.initHomeCivilDayWatcher();

    assert.equal(timers.size, 1);
    assert.equal(refreshes, 0);

    assert.ok(docEvents.has("visibilitychange"));
    assert.ok(docEvents.has("quacker:view-change"));
    assert.ok(winEvents.has("focus"));
    assert.ok(winEvents.has("pagehide"));
    assert.ok(winEvents.has("pageshow"));

    document.visibilityState = "hidden";
    docEvents.get("visibilitychange")();

    assert.equal(timers.size, 0);

    clock += 500;

    document.visibilityState = "visible";
    docEvents.get("visibilitychange")();
    winEvents.get("focus")();

    assert.equal(refreshes, 1);
    assert.equal(timers.size, 1);

    winEvents.get("pagehide")();

    assert.equal(timers.size, 0);

    winEvents.get("focus")();

    assert.equal(timers.size, 0);

    clock += 86400000;
    winEvents.get("pageshow")();

    assert.equal(refreshes, 2);
    assert.equal(timers.size, 1);

    active = false;

    docEvents.get("quacker:view-change")({
      detail: { viewId: "library" }
    });

    assert.equal(timers.size, 0);

    clock += 86400000;
    active = true;

    docEvents.get("quacker:view-change")({
      detail: { viewId: "home" }
    });

    assert.equal(refreshes, 2);
    assert.equal(timers.size, 1);

    assert.match(
      source,
      /window\.HomeUI\._inited = true;\s*initHomeProgressPicker\(\);\s*initHomeCivilDayWatcher\(\);/
    );

    assert.match(
      source,
      /const weeklyMetricsTask = refreshHomeWeeklyMetrics\(\)/
    );

    assert.match(
      source,
      /const consistencyTask = refreshHomeConsistencyPanel\(\)/
    );
  }
);
