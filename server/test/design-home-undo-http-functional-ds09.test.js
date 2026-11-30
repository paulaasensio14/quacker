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
      "quacker-library-concurrency-runtime-"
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
  mailboxEnv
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
          PATH: process.env.PATH,
          HOME: path.dirname(dbPath),
          SESSION_SECRET: "qa-ds09-isolated-test-secret-not-production",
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



test(
  "HOME-04B3B.5 HTTP: guardar, deshacer exacto, aislamiento y conflictos",
  { timeout: 60000 },
  async () => {
    const directory = createTemporaryDirectory();

    const dbPath = path.join(directory, "db.json");
    const sessionStorePath = path.join(
      directory,
      "sessions"
    );

    let child = null;
    let mailbox = null;

    try {
      fs.writeFileSync(
        dbPath,
        JSON.stringify({ users: {} }),
        { encoding: "utf8", mode: 0o600 }
      );

      const port = await getAvailablePort();

      assert.notEqual(port, 3000);

      mailbox = await createVerificationMailbox(
        directory
      );

      child = await startTestServer({
        dbPath,
        sessionStorePath,
        port,
        mailboxEnv: mailbox.env
      });

      const baseUrl = `http://127.0.0.1:${port}`;

      const owner = await registerVerifiedUser({
        baseUrl,
        mailbox,
        email: "ds09-undo-owner@example.test",
        password: "runtime-pass-123",
        name: "Undo QA Owner",
        language: "es"
      });

      const other = await registerVerifiedUser({
        baseUrl,
        mailbox,
        email: "ds09-undo-other@example.test",
        password: "runtime-pass-456",
        name: "Undo QA Other",
        language: "es"
      });

      assert.ok(owner.cookie);
      assert.ok(other.cookie);

      assert.notEqual(
        owner.user.id,
        other.user.id
      );

      const request = (
        endpoint,
        method = "GET",
        body = null,
        cookie = owner.cookie
      ) => requestJson(
        `${baseUrl}/api${endpoint}`,
        { method, body, cookie }
      );

      async function expect(
        endpoint,
        method,
        body,
        status,
        cookie = owner.cookie
      ) {
        const result = await request(
          endpoint,
          method,
          body,
          cookie
        );

        assert.equal(
          result.statusCode,
          status,
          `${method} ${endpoint}: ${
            result.json?.error || result.statusCode
          }`
        );

        return result.json;
      }

      async function history(id) {
        const result = await expect(
          `/consumption-history?itemId=${encodeURIComponent(id)}`,
          "GET",
          null,
          200
        );

        assert.ok(
          Array.isArray(result.consumptionHistory)
        );

        return result.consumptionHistory;
      }

      async function activities(id) {
        const result = await expect(
          `/activities?itemId=${encodeURIComponent(id)}`,
          "GET",
          null,
          200
        );

        assert.ok(Array.isArray(result.activities));

        return result.activities;
      }

      const ids = entries =>
        entries.map(entry => entry.id).sort();

      const original = await expect(
        "/library",
        "POST",
        {
          title: "Libro de prueba DS09",
          type: "book",
          source: "manual",
          externalId:
            "d9500000-0000-4000-8000-000000000001",
          status: "in_progress",
          progress: 20,
          meta: {
            pagesRead: 20,
            totalPages: 100
          }
        },
        200
      );

      assert.ok(original.id);

      const itemId = original.id;

      const itemPath =
        `/library/${encodeURIComponent(itemId)}`;

      const undoPath = `${itemPath}/undo`;

      const baselineHistory = await history(itemId);
      const baselineActivities = await activities(itemId);

      // 1. Guardado de una sesion de lectura real.
      const saved = await expect(
        itemPath,
        "PATCH",
        {
          expectedUpdatedAt: original.updatedAt,
          progress: 45,
          status: "in_progress",
          meta: {
            pagesRead: 45,
            totalPages: 100
          },
          consumptionPayload: {
            eventType: "pages_read",
            pages: 25
          },
          includeUndoReceipt: true,
          logActivity: true
        },
        200
      );

      assert.equal(saved.item.id, itemId);
      assert.equal(saved.item.progress, 45);

      assert.equal(
        saved.item.meta.pagesRead,
        45
      );

      const receipt = saved.undoReceipt;

      assert.ok(receipt);

      assert.equal(
        receipt.itemId,
        itemId
      );

      assert.equal(
        receipt.updatedAt,
        saved.item.updatedAt
      );

      assert.match(
        receipt.token,
        /^[a-f0-9]{64}$/
      );

      assert.equal(
        receipt.consumptionIds.length,
        1
      );

      assert.equal(
        receipt.activityIds.length,
        1
      );

      const firstHistory = await history(itemId);

      const firstSession = firstHistory.find(
        event =>
          event.id === receipt.consumptionIds[0]
      );

      assert.ok(firstSession);

      assert.equal(
        firstSession.eventType,
        "pages_read"
      );

      assert.equal(
        firstSession.meta.pages,
        25
      );

      // 2. Crear otra sesion independiente.
      const independent = await expect(
        "/consumption-history",
        "POST",
        {
          itemId,
          eventType: "pages_read",
          occurredAt: new Date().toISOString(),
          meta: {
            pages: 7
          }
        },
        201
      );

      assert.ok(independent.event.id);

      assert.notEqual(
        independent.event.id,
        firstSession.id
      );

      const beforeUndo = await history(itemId);

      assert.equal(
        beforeUndo.length,
        baselineHistory.length + 2
      );

      const token = receipt.token;

      // 3. Peticion sin autenticacion.
      await expect(
        undoPath,
        "POST",
        { token },
        401,
        null
      );

      // 4. Peticion de otro usuario.
      await expect(
        undoPath,
        "POST",
        { token },
        409,
        other.cookie
      );

      // 5. Token manipulado.
      const forged =
        (token[0] === "a" ? "b" : "a") +
        token.slice(1);

      await expect(
        undoPath,
        "POST",
        { token: forged },
        409
      );

      assert.deepEqual(
        ids(await history(itemId)),
        ids(beforeUndo)
      );

      const unchanged = await expect(
        itemPath,
        "GET",
        null,
        200
      );

      assert.equal(unchanged.progress, 45);

      // 6. Deshacer exacto.
      // Los datos adicionales del cliente deben ignorarse.
      const undone = await expect(
        undoPath,
        "POST",
        {
          token,
          consumptionIds: [
            independent.event.id
          ],
          previousItem: {
            progress: 99
          }
        },
        200
      );

      assert.equal(undone.ok, true);

      assert.equal(
        undone.item.progress,
        20
      );

      assert.equal(
        undone.item.meta.pagesRead,
        20
      );

      assert.equal(
        undone.removed.consumption,
        1
      );

      assert.equal(
        undone.removed.activities,
        1
      );

      assert.ok(
        Date.parse(undone.item.updatedAt) >
        Date.parse(saved.item.updatedAt)
      );

      const restored = await expect(
        itemPath,
        "GET",
        null,
        200
      );

      assert.equal(restored.progress, 20);
      assert.equal(restored.meta.pagesRead, 20);

      const remaining = await history(itemId);

      assert.deepEqual(
        ids(remaining),
        ids([
          ...baselineHistory,
          independent.event
        ])
      );

      assert.ok(
        remaining.some(
          event =>
            event.id === independent.event.id &&
            event.meta.pages === 7
        )
      );

      assert.equal(
        remaining.some(
          event =>
            event.id === firstSession.id
        ),
        false
      );

      assert.deepEqual(
        ids(await activities(itemId)),
        ids(baselineActivities)
      );

      // 7. El token no puede reutilizarse.
      await expect(
        undoPath,
        "POST",
        { token },
        409
      );

      // 8. Una actualizacion posterior bloquea el deshacer.
      const second = await expect(
        itemPath,
        "PATCH",
        {
          progress: 30,
          meta: {
            pagesRead: 30
          },
          consumptionPayload: {
            eventType: "pages_read",
            pages: 10
          },
          includeUndoReceipt: true,
          logActivity: true
        },
        200
      );

      assert.match(
        second.undoReceipt.token,
        /^[a-f0-9]{64}$/
      );

      // Cliente antiguo: respuesta sin recibo.
      const later = await expect(
        itemPath,
        "PATCH",
        {
          progress: 60,
          meta: {
            pagesRead: 60
          },
          logActivity: false
        },
        200
      );

      assert.equal(later.id, itemId);
      assert.equal(later.progress, 60);

      assert.equal(
        later.undoReceipt,
        undefined
      );

      const finalHistory = await history(itemId);

      await expect(
        undoPath,
        "POST",
        {
          token: second.undoReceipt.token
        },
        409
      );

      const afterConflict = await expect(
        itemPath,
        "GET",
        null,
        200
      );

      assert.equal(
        afterConflict.progress,
        60
      );

      assert.equal(
        afterConflict.meta.pagesRead,
        60
      );

      assert.deepEqual(
        ids(await history(itemId)),
        ids(finalHistory)
      );

      // 9. Comprobar aislamiento del segundo usuario.
      const otherLibrary = await expect(
        "/library",
        "GET",
        null,
        200,
        other.cookie
      );

      assert.deepEqual(otherLibrary, []);

      const otherHistory = await expect(
        "/consumption-history",
        "GET",
        null,
        200,
        other.cookie
      );

      assert.deepEqual(
        otherHistory.consumptionHistory,
        []
      );

      console.log(
        "OK HTTP: guardado real de lectura"
      );

      console.log(
        "OK HTTP: autenticacion y token manipulado"
      );

      console.log(
        "OK HTTP: sesion independiente conservada"
      );

      console.log(
        "OK HTTP: restauracion y token de un solo uso"
      );

      console.log(
        "OK HTTP: conflicto posterior y aislamiento"
      );

      console.log(
        "OK HTTP: respuesta anterior compatible"
      );
    } finally {
      try {
        await stopTestServer(child);
      } finally {
        try {
          if (mailbox) {
            await mailbox.close();
          }
        } finally {
          fs.rmSync(
            directory,
            {
              recursive: true,
              force: true
            }
          );
        }
      }
    }
  }
);
