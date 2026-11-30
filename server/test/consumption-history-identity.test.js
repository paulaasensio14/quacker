import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const serverSource = fs.readFileSync(
  new URL("../server.js", import.meta.url),
  "utf8"
);

const apiSource = fs.readFileSync(
  new URL("../../assets/js/data/api-client.js", import.meta.url),
  "utf8"
);

function extractFunction(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start);

  assert.notEqual(start, -1, `No se encontró ${startMarker}`);
  assert.notEqual(end, -1, `No se encontró ${endMarker}`);

  return source.slice(start, end);
}

test("el evento canónico conserva itemSnapshot normalizado y acepta eventos legacy", () => {
  const helperSource = extractFunction(
    serverSource,
    "function _normalizeConsumptionItemSnapshot",
    "function _normalizeConsumptionEvent"
  );

  const eventSource = extractFunction(
    serverSource,
    "function _normalizeConsumptionEvent",
    "function _normalizeConsumptionHistory"
  );

  const normalize = new Function(`
    ${helperSource}
    ${eventSource}
    return _normalizeConsumptionEvent;
  `)();

  const withSnapshot = normalize({
    id: "evt_1",
    itemId: "item_1",
    contentType: "pelicula",
    eventType: "watched",
    occurredAt: "2026-09-14T12:00:00.000Z",
    itemSnapshot: {
      title: "  Arrival  ",
      source: "tmdb",
      externalId: "329865"
    },
    meta: {}
  });

  assert.deepEqual(withSnapshot.itemSnapshot, {
    title: "Arrival",
    source: "tmdb",
    externalId: "329865"
  });

  const legacy = normalize({
    id: "evt_legacy",
    itemId: "item_legacy",
    contentType: "pelicula",
    eventType: "watched",
    occurredAt: "2026-09-14T12:00:00.000Z",
    meta: {}
  });

  assert.ok(legacy);
  assert.equal(legacy.itemSnapshot, null);
});

test("POST deriva itemSnapshot del elemento real de Library", () => {
  const start = serverSource.indexOf(
    'app.post("/api/consumption-history"'
  );

  const end = serverSource.indexOf(
    'app.delete("/api/consumption-history"',
    start
  );

  assert.notEqual(start, -1);
  assert.notEqual(end, -1);

  const block = serverSource.slice(start, end);

  assert.match(
    block,
    /itemSnapshot:\s*_buildConsumptionItemSnapshot\(libraryItem\)/
  );

  assert.doesNotMatch(
    block,
    /req\.body\?\.itemSnapshot/
  );
});

test("los eventos automáticos del servidor guardan itemSnapshot", () => {
  const matches = serverSource.match(
    /itemSnapshot:\s*_buildConsumptionItemSnapshot\(/g
  ) || [];

  assert.ok(
    matches.length >= 3,
    `Se esperaban al menos 3 usos del snapshot y hay ${matches.length}`
  );
});

test("el modo local deriva itemSnapshot del item real y no del payload", () => {
  const start = apiSource.indexOf(
    "async function addConsumptionHistoryEvent"
  );

  const end = apiSource.indexOf(
    "async function undoConsumptionHistoryForItemSince",
    start
  );

  assert.notEqual(start, -1);
  assert.notEqual(end, -1);

  const block = apiSource.slice(start, end);

  assert.match(block, /itemSnapshot:/);
  assert.match(block, /title:\s*String\(item\.title/);
  assert.match(block, /source:\s*String\(item\.source/);
  assert.match(block, /externalId:\s*String\(item\.externalId/);

  assert.doesNotMatch(
    block,
    /itemSnapshot:\s*payload\.itemSnapshot/
  );
});

test("borrar de Library no elimina consumptionHistory", () => {
  const marker = 'app.delete("/api/library/:id"';
  const start = serverSource.indexOf(marker);

  assert.notEqual(start, -1);
  assert.equal(start, serverSource.lastIndexOf(marker));

  // Delimitar exclusivamente el registro de esta ruta.
  // La operacion independiente de deshacer no forma parte
  // del controlador que elimina un titulo.
  const closing = /\r?\n\}\);(?=\r?\n|$)/.exec(
    serverSource.slice(start)
  );

  assert.ok(closing, "No se encontro el cierre de DELETE");

  const end =
    start + closing.index + closing[0].length;

  const block = serverSource.slice(start, end);

  assert.match(
    block,
    /res\.json\(\{\s*ok:\s*true,\s*deleted:\s*1\s*\}\)/
  );

  assert.doesNotMatch(
    block,
    /_restoreLibraryUndoOperation|app\.post\(|\/api\/library\/:id\/undo/
  );

  // Mantener integramente la proteccion original.
  assert.doesNotMatch(
    block,
    /consumptionHistory\s*=|consumptionHistory\.splice|consumptionHistory\.filter/
  );

  // Ejecutar el controlador real con datos aislados.
  const history = [
    {
      id: "event-1",
      itemId: "target",
      contentType: "pelicula",
      eventType: "watched",
      itemSnapshot: { title: "Test movie" }
    },
    {
      id: "event-2",
      itemId: "other",
      contentType: "serie",
      eventType: "episode_watched"
    }
  ];

  const historyBefore =
    JSON.parse(JSON.stringify(history));

  const bucket = {
    library: [
      { id: "target", title: "Test movie" },
      { id: "other", title: "Other title" }
    ],
    lists: [{
      id: "list-1",
      items: ["target", { id: "other" }],
      itemsCount: 2
    }],
    consumptionHistory: history
  };

  const db = { users: { "test-user": bucket } };
  const auth = () => {};

  let handler = null;
  let registrations = 0;
  let writes = 0;

  const app = {
    delete(path, middleware, callback) {
      registrations++;
      assert.equal(path, "/api/library/:id");
      assert.equal(middleware, auth);
      handler = callback;
    }
  };

  const register = new Function(
    "app",
    "_requireAuth",
    "_readDb",
    "_getUserBucket",
    "_writeDb",
    block
  );

  register(
    app,
    auth,
    () => db,
    (database, userId) => {
      assert.equal(database, db);
      assert.equal(userId, "test-user");
      return bucket;
    },
    database => {
      assert.equal(database, db);
      writes++;
    }
  );

  assert.equal(registrations, 1);
  assert.equal(typeof handler, "function");

  function remove(id) {
    const response = {
      statusCode: 200,
      body: null,

      status(code) {
        this.statusCode = code;
        return this;
      },

      json(body) {
        this.body = body;
        return this;
      }
    };

    handler(
      {
        params: { id },
        session: { userId: "test-user" }
      },
      response
    );

    return response;
  }

  const removed = remove("target");

  assert.equal(removed.statusCode, 200);
  assert.deepEqual(removed.body, {
    ok: true,
    deleted: 1
  });

  assert.equal(writes, 1);
  assert.deepEqual(bucket.library, [
    { id: "other", title: "Other title" }
  ]);

  assert.deepEqual(
    bucket.lists[0].items,
    [{ id: "other" }]
  );

  assert.equal(bucket.lists[0].itemsCount, 1);

  // Conservar incluso el historial del titulo eliminado.
  assert.equal(bucket.consumptionHistory, history);
  assert.deepEqual(bucket.consumptionHistory, historyBefore);

  const afterDelete = JSON.parse(JSON.stringify(bucket));

  const missing = remove("target");

  assert.equal(missing.statusCode, 404);
  assert.equal(missing.body.error, "not_found");

  assert.equal(writes, 1);
  assert.deepEqual(bucket, afterDelete);

  assert.equal(bucket.consumptionHistory, history);
  assert.deepEqual(bucket.consumptionHistory, historyBefore);
});
