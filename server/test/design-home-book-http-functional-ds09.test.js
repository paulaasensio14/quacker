import assert from "node:assert/strict";
import {
  spawn
} from "node:child_process";
import {
  once
} from "node:events";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  fileURLToPath
} from "node:url";

import {
  createVerificationMailbox,
  registerVerifiedUser
} from "./helpers/verified-registration.js";

const SERVER_PATH = fileURLToPath(
  new URL("../server.js", import.meta.url)
);

const SERVER_DIRECTORY =
  path.dirname(SERVER_PATH);

function createTemporaryDirectory() {
  return fs.mkdtempSync(
    path.join(
      os.tmpdir(),
      "quacker-book-runtime-"
    )
  );
}

function getAvailablePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();

    server.once("error", reject);

    server.listen(
      0,
      "127.0.0.1",
      () => {
        const address = server.address();
        const port =
          typeof address === "object" &&
          address
            ? address.port
            : null;

        server.close((error) => {
          if (error) {
            reject(error);
            return;
          }

          if (!port) {
            reject(
              new Error(
                "No se pudo reservar un puerto temporal."
              )
            );
            return;
          }

          resolve(port);
        });
      }
    );
  });
}

function startTestServer({
  dbPath,
  sessionStorePath,
  port,
  mailboxEnv = {}
}) {
  return new Promise((resolve, reject) => {
    let stdout = "";
    let stderr = "";
    let ready = false;

    const child = spawn(
      process.execPath,
      [SERVER_PATH],
      {
        cwd: SERVER_DIRECTORY,
        env: {
          ...process.env,
          NODE_ENV: "test",
          PORT: String(port),
          QUACKER_DB_PATH: dbPath,
          QUACKER_SESSION_STORE_PATH:
            sessionStorePath,
          ...mailboxEnv
        },
        stdio: [
          "ignore",
          "pipe",
          "pipe"
        ]
      }
    );

    const timeout = setTimeout(() => {
      if (ready) return;

      child.kill("SIGKILL");

      reject(
        new Error(
          `El servidor temporal no arrancó.\nSTDOUT:\n${stdout}\nSTDERR:\n${stderr}`
        )
      );
    }, 8000);

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");

    child.stdout.on("data", (chunk) => {
      stdout += chunk;

      if (
        !ready &&
        stdout.includes(
          `Quacker server running: http://127.0.0.1:${port}`
        )
      ) {
        ready = true;
        clearTimeout(timeout);
        resolve(child);
      }
    });

    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });

    child.once("error", (error) => {
      if (ready) return;

      clearTimeout(timeout);
      reject(error);
    });

    child.once(
      "exit",
      (code, signal) => {
        if (ready) return;

        clearTimeout(timeout);

        reject(
          new Error(
            `El servidor temporal terminó antes de arrancar (${code ?? signal}).\nSTDOUT:\n${stdout}\nSTDERR:\n${stderr}`
          )
        );
      }
    );
  });
}

async function stopTestServer(child) {
  if (
    !child ||
    child.exitCode !== null ||
    child.signalCode !== null
  ) {
    return;
  }

  const gracefulExit = once(
    child,
    "exit"
  );

  child.kill("SIGTERM");

  const exitedGracefully =
    await Promise.race([
      gracefulExit.then(() => true),
      new Promise((resolve) => {
        setTimeout(
          () => resolve(false),
          2000
        );
      })
    ]);

  if (
    exitedGracefully ||
    child.exitCode !== null ||
    child.signalCode !== null
  ) {
    return;
  }

  const forcedExit = once(
    child,
    "exit"
  );

  child.kill("SIGKILL");
  await forcedExit;
}

function requestText(url) {
  return new Promise(
    (resolve, reject) => {
      const request = http.get(
        url,
        {
          headers: {
            Accept: "application/json"
          }
        },
        (response) => {
          let body = "";

          response.setEncoding("utf8");

          response.on(
            "data",
            (chunk) => {
              body += chunk;
            }
          );

          response.on(
            "end",
            () => {
              resolve({
                statusCode:
                  response.statusCode,
                body
              });
            }
          );
        }
      );

      request.setTimeout(
        3000,
        () => {
          request.destroy(
            new Error(
              "Timeout HTTP en servidor temporal."
            )
          );
        }
      );

      request.once("error", reject);
    }
  );
}

function requestJson(
  url,
  {
    method = "GET",
    body = null,
    cookie = null
  } = {}
) {
  return new Promise(
    (resolve, reject) => {
      const serializedBody =
        body === null
          ? null
          : JSON.stringify(body);

      const headers = {
        Accept: "application/json",
        Origin: new URL(url).origin
      };

      if (serializedBody !== null) {
        headers["Content-Type"] =
          "application/json";
        headers["Content-Length"] =
          Buffer.byteLength(
            serializedBody
          );
      }

      if (cookie) {
        headers.Cookie = cookie;
      }

      const request = http.request(
        url,
        {
          method,
          headers
        },
        (response) => {
          let text = "";

          response.setEncoding("utf8");

          response.on(
            "data",
            (chunk) => {
              text += chunk;
            }
          );

          response.on(
            "end",
            () => {
              let json = null;

              if (text) {
                try {
                  json =
                    JSON.parse(text);
                } catch {
                  json = null;
                }
              }

              resolve({
                statusCode:
                  response.statusCode,
                headers:
                  response.headers,
                text,
                json
              });
            }
          );
        }
      );

      request.setTimeout(
        3000,
        () => {
          request.destroy(
            new Error(
              "Timeout HTTP en servidor temporal."
            )
          );
        }
      );

      request.once(
        "error",
        reject
      );

      if (serializedBody !== null) {
        request.write(
          serializedBody
        );
      }

      request.end();
    }
  );
}


import vm from "node:vm";

const apiSource = fs.readFileSync(
  new URL(
    "../../assets/js/data/api-client.js",
    import.meta.url
  ),
  "utf8"
);

function weeklyStats(history) {
  const marker =
    "function _buildHomeWeeklyConsumptionStats(";

  const start = apiSource.indexOf(marker);
  const end = apiSource.indexOf("\n  }", start);

  assert.ok(start >= 0 && end > start);

  const context = vm.createContext({});

  vm.runInContext(
    apiSource.slice(start, end + 4),
    context
  );

  return context._buildHomeWeeklyConsumptionStats(history);
}

test("QA-1437I: semana sin registros muestra cero paginas", () => {
  assert.equal(weeklyStats([]).pagesRead, 0);

  assert.equal(
    weeklyStats([{
      id: "legacy-completed",
      itemId: "book-legacy",
      contentType: "book",
      eventType: "read_completed",
      occurredAt: new Date().toISOString(),
      meta: {}
    }]).pagesRead,
    null
  );
});

test(
  "QA-1437I HTTP: lectura, correcciones, persistencia y deshacer",
  { timeout: 60000 },
  async () => {
    const directory = createTemporaryDirectory();

    const dbPath = path.join(directory, "db.json");
    const sessionStorePath = path.join(directory, "sessions");

    fs.writeFileSync(dbPath, JSON.stringify({ users: {} }));

    let child = null;
    let mailbox = null;

    try {
      const port = await getAvailablePort();

      assert.notEqual(port, 3000);
      assert.notEqual(port, 33009);

      mailbox = await createVerificationMailbox(directory);

      child = await startTestServer({
        dbPath,
        sessionStorePath,
        port,
        mailboxEnv: mailbox.env
      });

      const baseUrl = `http://127.0.0.1:${port}`;

      const registration = await registerVerifiedUser({
        baseUrl,
        mailbox,
        email: "qa-book-http@example.test",
        password: "qa-book-runtime-123",
        name: "QA Book Runtime",
        language: "es"
      });

      const cookie = registration.cookie;

      assert.ok(cookie);

      async function request(route, method = "GET", body = null) {
        return requestJson(`${baseUrl}/api${route}`, {
          method,
          body,
          cookie
        });
      }

      async function success(route, method = "GET", body = null) {
        const response = await request(route, method, body);

        assert.ok(
          response.statusCode >= 200 &&
          response.statusCode < 300,
          `${method} ${route}: ${response.statusCode} ${response.text}`
        );

        return response.json;
      }

      async function createBook(title, externalId) {
        const response = await success("/library", "POST", {
          title,
          type: "book",
          source: "manual",
          externalId,
          status: "not_started",
          progress: 0,
          meta: {
            pagesRead: 0,
            totalPages: 260
          }
        });

        const item = response.item || response;

        assert.ok(item.id);
        assert.equal(item.type, "book");

        return item;
      }

      let item = await createBook(
        "QA Lectura principal",
        "12345678-1234-4234-8234-123456789abc"
      );

      const other = await createBook(
        "QA Otro libro",
        "12345678-1234-4234-8234-123456789abd"
      );

      const route = `/library/${encodeURIComponent(item.id)}`;

      async function history() {
        const response = await success("/consumption-history");
        assert.ok(Array.isArray(response.consumptionHistory));
        return response.consumptionHistory;
      }

      function bookPages(events, id = item.id) {
        return events
          .filter(event =>
            event.itemId === id &&
            event.eventType === "pages_read"
          )
          .reduce((sum, event) => sum + event.meta.pages, 0);
      }

      async function save(pages, extra = {}) {
        const response = await success(route, "PATCH", {
          bookProgressMode: "absolute",
          expectedUpdatedAt: item.updatedAt,
          includeUndoReceipt: true,
          meta: { pagesRead: pages, totalPages: 260 },
          ...extra
        });

        assert.ok(response.item);

        item = response.item;

        assert.equal(item.meta.pagesRead, pages);
        assert.equal(item.progress, (pages / 260) * 100);
        assert.equal(
          item.status,
          pages === 260
            ? "completed"
            : pages === 0
              ? "not_started"
              : "reading"
        );

        assert.match(
          response.undoReceipt?.token || "",
          /^[a-f0-9]{64}$/
        );

        assert.ok(
          !Object.hasOwn(response.undoReceipt, "readingUndo"),
          "el snapshot privado no debe salir del servidor"
        );

        const persisted = await success(route);

        assert.equal(persisted.meta.pagesRead, pages);
        assert.equal(persisted.progress, item.progress);

        return response;
      }

      const anonymous = await requestJson(
        `${baseUrl}/api${route}`,
        {
          method: "PATCH",
          body: {
            bookProgressMode: "absolute",
            meta: { pagesRead: 50, totalPages: 260 }
          }
        }
      );

      assert.equal(anonymous.statusCode, 401);

      console.log("OK: escritura anonima rechazada");

      for (const value of [50, 100, 80, 80, 120, 0]) {
        const oldHistory = await history();

        const repeated = item.meta.pagesRead === value;

        await save(value);

        const events = await history();

        assert.equal(bookPages(events), value);

        if (repeated) {
          assert.deepEqual(events, oldHistory);
        }

        assert.equal(weeklyStats(events).pagesRead, value);

        console.log(
          `OK: ${value}/260 paginas, semana ${value}`
        );
      }

      await save(100);

      const beforeCorrection = await history();

      const corrected = await save(80);

      assert.equal(bookPages(await history()), 80);

      const undo = await success(`${route}/undo`, "POST", {
        token: corrected.undoReceipt.token
      });

      assert.equal(undo.ok, true);
      assert.equal(undo.item.meta.pagesRead, 100);

      item = undo.item;

      const restored = await history();

      assert.equal(bookPages(restored), 100);

      const sort = events =>
        [...events].sort((a, b) => a.id.localeCompare(b.id));

      assert.deepEqual(
        sort(restored),
        sort(beforeCorrection)
      );

      console.log("OK: deshacer recupera el historial exacto");

      const duplicateUndo = await request(
        `${route}/undo`,
        "POST",
        { token: corrected.undoReceipt.token }
      );

      assert.equal(duplicateUndo.statusCode, 409);

      await success(
        `/library/${encodeURIComponent(other.id)}`,
        "PATCH",
        {
          bookProgressMode: "absolute",
          meta: { pagesRead: 25, totalPages: 260 }
        }
      );

      await save(0);

      const isolated = await history();

      assert.equal(bookPages(isolated), 0);
      assert.equal(bookPages(isolated, other.id), 25);
      assert.equal(weeklyStats(isolated).pagesRead, 25);

      console.log("OK: otros libros intactos");

      const snapshot = await history();

      for (const pages of [-1, 1.5, "50", 261]) {
        const invalid = await request(route, "PATCH", {
          bookProgressMode: "absolute",
          meta: { pagesRead: pages, totalPages: 260 }
        });

        assert.equal(invalid.statusCode, 400);
        assert.equal(invalid.json.error, "invalid_book_progress");
      }

      const stale = await request(route, "PATCH", {
        bookProgressMode: "absolute",
        expectedUpdatedAt: "old-version",
        meta: { pagesRead: 50, totalPages: 260 }
      });

      assert.equal(stale.statusCode, 409);
      assert.equal(stale.json.error, "stale_library_update");

      assert.deepEqual(await history(), snapshot);

      console.log("OK: errores invalidos sin modificar historial");

      await save(260);

      assert.equal(
        (await history()).filter(event =>
          event.itemId === item.id &&
          event.eventType === "read_completed"
        ).length,
        1
      );

      await save(240);

      const completionCorrected = await history();

      assert.equal(bookPages(completionCorrected), 240);

      assert.equal(
        completionCorrected.filter(event =>
          event.itemId === item.id &&
          event.eventType === "read_completed"
        ).length,
        0
      );

      console.log("OK: finalizacion incorrecta rectificada");

      await save(0);

      assert.equal(bookPages(await history()), 0);


      // AUD-DS09: corregir total sin inventar consumo.
      await save(260);

      const beforeTotalCorrection = await history();

      async function saveAbsolute(pages, totalPages) {
        const response = await success(route, "PATCH", {
          bookProgressMode: "absolute",
          expectedUpdatedAt: item.updatedAt,
          includeUndoReceipt: true,
          meta: { pagesRead: pages, totalPages }
        });

        item = response.item;

        assert.equal(item.meta.pagesRead, pages);
        assert.equal(item.meta.totalPages, totalPages);
        assert.equal(item.progress, pages / totalPages * 100);

        assert.equal(
          item.status,
          pages === totalPages
            ? "completed"
            : pages === 0
              ? "not_started"
              : "reading"
        );

        assert.match(
          response.undoReceipt?.token || "",
          /^[a-f0-9]{64}$/
        );

        assert.ok(!Object.hasOwn(
          response.undoReceipt,
          "readingUndo"
        ));

        assert.deepEqual(await success(route), item);

        return response;
      }

      function completionCount(events, id = item.id) {
        return events.filter(event =>
          event.itemId === id &&
          event.eventType === "read_completed"
        ).length;
      }

      const totalCorrection = await saveAbsolute(260, 520);

      assert.equal(item.progress, 50);
      assert.equal(item.status, "reading");
      assert.equal(bookPages(await history()), 260);
      assert.equal(completionCount(await history()), 0);

      const undoTotal = await success(
        `${route}/undo`,
        "POST",
        { token: totalCorrection.undoReceipt.token }
      );

      assert.equal(undoTotal.ok, true);

      item = undoTotal.item;

      assert.equal(item.meta.totalPages, 260);
      assert.equal(item.progress, 100);
      assert.equal(item.status, "completed");

      assert.deepEqual(
        sort(await history()),
        sort(beforeTotalCorrection)
      );

      console.log("OK: HTTP deshacer recupera total e historial");

      await saveAbsolute(260, 520);
      await saveAbsolute(200, 520);

      assert.equal(bookPages(await history()), 200);
      assert.equal(completionCount(await history()), 0);
      assert.equal(bookPages(await history(), other.id), 25);

      console.log("OK: HTTP rectificacion posterior sin duplicados");

      // Ejecutar las funciones reales del cliente API contra
      // el servidor temporal mediante un puente HTTP de pruebas.
      function extractClientFunction(name) {
        const start = apiSource.indexOf(
          "  async function " + name + "("
        );

        const end = apiSource.indexOf("\n  }", start);

        assert.ok(start >= 0 && end > start, name);

        return apiSource.slice(start, end + 4);
      }

      const client = vm.createContext({
        _normalizeDataId: value => String(value ?? "").trim(),
        _t: (_key, _values, fallback) => fallback || "",
        _isHttp: () => true,

        getLibraryItemById: async () => success(route),

        updateLibraryItem: async payload => {
          const response = await success(route, "PATCH", payload);

          return {
            ok: true,
            item: response.item || response,
            undoToken: response.undoReceipt?.token
          };
        },

        _httpJson: async (method, path, payload = null) =>
          success(path, method, payload),

        _extractLibraryMutationItem: response =>
          response.item || response,

        _emitDataChanged: () => {},
        maybeNotifyStreak: async () => {},
        console
      });

      vm.runInContext(
        extractClientFunction("applyQuickProgress") + "\n" +
        extractClientFunction("completeLibraryItem"),
        client
      );

      const quick = await client.applyQuickProgress(item.id, {
        includeUndoReceipt: true
      });

      assert.equal(quick.ok, true);
      assert.match(quick.undoToken, /^[a-f0-9]{64}$/);

      item = await success(route);

      assert.equal(item.meta.pagesRead, 220);
      assert.equal(item.meta.totalPages, 520);
      assert.equal(bookPages(await history()), 220);

      const undoQuick = await success(route + "/undo", "POST", {
        token: quick.undoToken
      });

      assert.equal(undoQuick.ok, true);

      item = undoQuick.item;

      assert.equal(item.meta.pagesRead, 200);
      assert.equal(bookPages(await history()), 200);

      console.log("OK: HTTP avance rapido y deshacer");

      const beforeComplete = await history();

      const completed = await client.completeLibraryItem(item.id, {
        includeUndoReceipt: true
      });

      assert.equal(completed.ok, true);
      assert.match(completed.undoToken, /^[a-f0-9]{64}$/);

      item = await success(route);

      assert.equal(item.meta.pagesRead, 520);
      assert.equal(item.progress, 100);
      assert.equal(item.status, "completed");
      assert.equal(bookPages(await history()), 520);
      assert.equal(completionCount(await history()), 1);

      const undoComplete = await success(route + "/undo", "POST", {
        token: completed.undoToken
      });

      assert.equal(undoComplete.ok, true);

      item = undoComplete.item;

      assert.equal(item.meta.pagesRead, 200);
      assert.equal(item.status, "reading");

      assert.deepEqual(
        sort(await history()),
        sort(beforeComplete)
      );

      console.log("OK: HTTP completar y deshacer exacto");

      // Simular un libro registrado con el contrato anterior.
      const legacy = await createBook(
        "QA Lectura antigua",
        "12345678-1234-4234-8234-123456789abe"
      );

      const legacyRoute =
        `/library/${encodeURIComponent(legacy.id)}`;

      await success(legacyRoute, "PATCH", {
        progress: 100,
        status: "completed"
      });

      const legacyItem = await success(legacyRoute);

      assert.equal(legacyItem.meta.pagesRead, 0);

      const beforeMetadata = await history();

      assert.equal(completionCount(beforeMetadata, legacy.id), 1);
      assert.equal(bookPages(beforeMetadata, legacy.id), 0);

      const enriched = await success(legacyRoute, "PATCH", {
        bookProgressMode: "absolute",
        expectedUpdatedAt: legacyItem.updatedAt,
        includeUndoReceipt: true,
        meta: { pagesRead: 260, totalPages: 260 }
      });

      assert.equal(enriched.item.meta.pagesRead, 260);
      assert.equal(enriched.item.progress, 100);

      assert.deepEqual(
        sort(await history()),
        sort(beforeMetadata)
      );

      assert.equal(bookPages(await history(), legacy.id), 0);
      assert.equal(bookPages(await history(), other.id), 25);

      console.log("OK: HTTP metadatos antiguos sin consumo inventado");

      console.log("OK: validacion HTTP integral superada");
    } finally {
      try {
        await stopTestServer(child);
      } finally {
        try {
          if (mailbox) await mailbox.close();
        } finally {
          fs.rmSync(directory, {
            recursive: true,
            force: true
          });
        }
      }
    }
  }
);
