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
      "quacker-recommendations-runtime-"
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
          SESSION_SECRET: "qa-home07-isolated-session-secret-0123456789abcdef",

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


async function registerUser(
  baseUrl,
  mailbox,
  {
    email,
    name,
    handle
  }
) {
  const account = await registerVerifiedUser({
    baseUrl,
    mailbox,
    email,
    password: "runtime-pass-123",
    name,
    language: "es"
  });

  const cookie = account.cookie;
  const userId = account.user.id;

  assert.ok(cookie);
  assert.ok(userId);

  const profileUpdate =
    await requestJson(
      `${baseUrl}/api/user`,
      {
        method: "PATCH",
        cookie,
        body: {
          handle
        }
      }
    );

  assert.equal(
    profileUpdate.statusCode,
    200
  );

  const privacyUpdate =
    await requestJson(
      `${baseUrl}/api/user/privacy`,
      {
        method: "PATCH",
        cookie,
        body: {
          profile: true
        }
      }
    );

  assert.equal(
    privacyUpdate.statusCode,
    200
  );

  return {
    cookie,
    userId
  };
}


test(
  "HOME-07A HTTP: bloquear despues de recomendar protege lectura y acciones",
  { timeout: 60000 },
  async () => {
    const directory = createTemporaryDirectory();

    const dbPath = path.join(directory, "db.json");
    const sessionStorePath = path.join(
      directory,
      "sessions"
    );

    fs.writeFileSync(
      dbPath,
      JSON.stringify({ users: {} }),
      "utf8"
    );

    const port = await getAvailablePort();

    let child = null;
    let mailbox = null;

    try {
      mailbox = await createVerificationMailbox(directory);

      child = await startTestServer({
        dbPath,
        sessionStorePath,
        port,
        mailboxEnv: mailbox.env
      });

      const baseUrl = `http://127.0.0.1:${port}`;

      const sender = await registerUser(
        baseUrl,
        mailbox,
        {
          email: "home07-sender@example.test",
          name: "QA Sender",
          handle: "@home07_sender"
        }
      );

      const receiver = await registerUser(
        baseUrl,
        mailbox,
        {
          email: "home07-receiver@example.test",
          name: "QA Receiver",
          handle: "@home07_receiver"
        }
      );

      const call = (
        route,
        method,
        cookie,
        body
      ) => requestJson(
        `${baseUrl}${route}`,
        {
          method,
          cookie,
          ...(body === undefined ? {} : { body })
        }
      );

      assert.equal(
        (await call(
          "/api/user/following/home07_receiver",
          "POST",
          sender.cookie
        )).statusCode,
        201
      );

      assert.equal(
        (await call(
          "/api/user/following/home07_sender",
          "POST",
          receiver.cookie
        )).statusCode,
        201
      );

      const sent = await call(
        "/api/user/recommendations/home07_receiver",
        "POST",
        sender.cookie,
        {
          contentType: "movie",
          source: "tmdb",
          externalId: "603",
          itemSnapshot: {
            title: "QA Matrix",
            cover: ""
          },
          message: "QA HOME-07"
        }
      );

      assert.equal(sent.statusCode, 201);

      const inbox = () => call(
        "/api/user/recommendations",
        "GET",
        receiver.cookie
      );

      const initial = await inbox();

      assert.equal(initial.statusCode, 200);
      assert.equal(
        initial.json.recommendations.length,
        1
      );

      const id = initial.json.recommendations[0].id;

      const action = status => call(
        `/api/user/recommendations/${encodeURIComponent(id)}`,
        "PATCH",
        receiver.cookie,
        { status }
      );

      async function verifyBlocked() {
        const blockedInbox = await inbox();

        assert.equal(blockedInbox.statusCode, 200);

        assert.deepEqual(
          blockedInbox.json.recommendations,
          []
        );

        for (const status of [
          "added",
          "consumed",
          "dismissed"
        ]) {
          const denied = await action(status);

          assert.equal(denied.statusCode, 404);
          assert.equal(
            denied.json.error,
            "recommendation_not_found"
          );
        }

        // Solo se consulta la base de datos temporal de QA.
        const persisted = JSON.parse(
          fs.readFileSync(dbPath, "utf8")
        );

        const bucket = persisted.users[receiver.userId];

        assert.equal(bucket.library.length, 0);

        assert.equal(
          bucket.recommendations.find(
            entry => entry.id === id
          )?.status,
          "pending"
        );
      }

      // Bloqueo del receptor hacia el remitente.
      assert.equal(
        (await call(
          "/api/user/blocks/home07_sender",
          "POST",
          receiver.cookie
        )).statusCode,
        201
      );

      await verifyBlocked();

      assert.equal(
        (await call(
          "/api/user/blocks/home07_sender",
          "DELETE",
          receiver.cookie
        )).statusCode,
        200
      );

      // Bloqueo del remitente hacia el receptor.
      assert.equal(
        (await call(
          "/api/user/blocks/home07_receiver",
          "POST",
          sender.cookie
        )).statusCode,
        201
      );

      await verifyBlocked();

      assert.equal(
        (await call(
          "/api/user/blocks/home07_receiver",
          "DELETE",
          sender.cookie
        )).statusCode,
        200
      );

      // La recomendacion original no se ha eliminado.
      const restored = await inbox();

      assert.equal(
        restored.json.recommendations[0].id,
        id
      );

      // Resolver con el flujo oficial, sin crear duplicados.
      const added = await action("added");

      assert.equal(added.statusCode, 200);
      assert.equal(
        added.json.recommendation.status,
        "added"
      );

      assert.ok(added.json.item?.id);

      assert.deepEqual(
        (await inbox()).json.recommendations,
        []
      );

      assert.equal(
        (await action("added")).statusCode,
        409
      );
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
