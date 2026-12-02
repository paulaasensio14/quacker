import assert from "node:assert/strict";
import test, { before, after } from "node:test";

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import http from "node:http";
import net from "node:net";

import { spawn } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";

import {
  createVerificationMailbox,
  registerVerifiedUser
} from "./helpers/verified-registration.js";

import {
  SECURITY_HEADERS
} from "../lib/security-headers.js";

const serverPath = fileURLToPath(
  new URL("../server.js", import.meta.url)
);

const serverDir = path.dirname(serverPath);
const projectDir = path.dirname(serverDir);

const css = "/assets/css/design-home.css";
const js = "/assets/js/data/api-client.js";
const image = "/assets/img/logo-quacker.png";

let directory;
let trace;
let mailbox;
let child;
let origin;
let account;

const sleep = ms => new Promise(
  resolve => setTimeout(resolve, ms)
);

function availablePort() {

  return new Promise((resolve, reject) => {

    const listener = net.createServer();

    listener.once("error", reject);

    listener.listen(0, "127.0.0.1", () => {

      const port = listener.address().port;

      listener.close(error => {

        if (error) reject(error);
        else resolve(port);

      });

    });

  });

}

function request(target, options = {}) {

  return new Promise((resolve, reject) => {

    const base = new URL(origin);

    const headers = {
      Origin: origin,
      ...options.headers
    };

    if (options.cookie) {

      headers.Cookie = options.cookie;

    }

    const req = http.request({
      hostname: "127.0.0.1",
      port: Number(base.port),
      path: target,
      method: options.method || "GET",
      headers
    }, res => {

      const chunks = [];

      res.on("data", chunk => chunks.push(chunk));

      res.on("error", reject);

      res.on("end", () => resolve({
        status: res.statusCode,
        headers: res.headers,
        body: Buffer.concat(chunks)
      }));

    });

    req.setTimeout(75000, () => {

      req.destroy(
        new Error("HTTP_TIMEOUT")
      );

    });

    req.on("error", reject);

    req.end();

  });

}

function traceRows() {

  const rows = fs.readFileSync(
    trace, "utf8"
  ).split("\n").filter(Boolean);

  for (const row of rows) {

    assert.match(
      row,
      /^(start|end):(get|set|touch|destroy)$/
    );

  }

  return rows;

}

async function settleStore() {

  const deadline = Date.now() + 30000;

  while (Date.now() < deadline) {

    const rows = traceRows();

    const pending = {};

    for (const row of rows) {

      const [event, name] = row.split(":");

      pending[name] =
        (pending[name] || 0) +
        (event === "start" ? 1 : -1);

      assert.ok(pending[name] >= 0);

    }

    if (
      Object.values(pending)
        .every(value => value === 0)
    ) {

      return;

    }

    await sleep(20);

  }

  throw new Error(
    "STORE_OPERATIONS_NOT_SETTLED"
  );

}

function operations() {

  return traceRows()
    .filter(row => row.startsWith("start:"))
    .map(row => row.slice(6));

}

function checkSecurity(
  response,
  { allowFinalNotFound = false } = {}
) {

  for (const [name, value] of
    Object.entries(SECURITY_HEADERS)) {

    const actual =
      response.headers[name.toLowerCase()];

    // Express finalhandler puede establecer su propia
    // CSP para respuestas HTML finales de error.
    // No se admite esta excepcion en respuestas normales.
    if (
      name === "Content-Security-Policy" &&
      allowFinalNotFound &&
      response.status === 404 &&
      actual === "default-src 'none'"
    ) {

      assert.match(
        response.headers["content-type"] || "",
        /^text\/html(?:;|$)/i,
        "La excepcion CSP solo corresponde a errores HTML"
      );

      continue;

    }

    assert.equal(
      actual,
      value,
      "Cabecera de seguridad conservada: " + name
    );

  }

}

function checkBytes(response, resource) {

  const expected = fs.readFileSync(
    path.join(projectDir, resource.slice(1))
  );

  assert.ok(
    response.body.equals(expected),
    "Contenido publico identico al original"
  );

}

async function checkPublicWithoutSessionWork(
  target,
  options = {},
  expectedStatus = 200
) {

  // No permitir que operaciones de una prueba
  // anterior contaminen la prueba actual.
  await settleStore();

  const start = operations().length;

  const response = await request(target, {
    ...options,
    cookie: account.cookie
  });

  await settleStore();

  assert.equal(response.status, expectedStatus);

  checkSecurity(response);

  if (
    expectedStatus === 304 ||
    options.method === "HEAD"
  ) {

    assert.equal(response.body.length, 0);

  } else {

    checkBytes(response, target);

  }

  const actual = {
    operations: operations().slice(start),

    renewedCookie: Boolean(
      response.headers["set-cookie"]
    )
  };

  assert.deepEqual(actual, {
    operations: [],
    renewedCookie: false
  }, "PUBLIC_ASSET_MUST_NOT_PROCESS_SESSION");

}

before(async () => {

  directory = fs.mkdtempSync(
    path.join(
      os.tmpdir(),
      "quacker-public-assets-http-"
    )
  );

  fs.chmodSync(directory, 0o700);

  trace = path.join(
    directory, "session-operations.txt"
  );

  fs.writeFileSync(trace, "", {
    mode: 0o600
  });

  // Instrumentacion exclusiva del servidor de pruebas.
  // No se registran cookies, usuarios ni IDs de sesion.
  const preload = path.join(
    directory, "trace-store.cjs"
  );

  fs.writeFileSync(preload, String.raw`
    "use strict";

    const assert = require("node:assert/strict");
    const fs = require("node:fs");
    const { registerHooks } = require("node:module");
    const { pathToFileURL } = require("node:url");

    assert.equal(process.env.NODE_ENV, "test");

    const target = fs.realpathSync(
      process.env.QUACKER_TEST_SERVER_PATH
    );

    const targetUrl = pathToFileURL(target).href;

    assert.ok(
      target.endsWith("/server/server.js")
    );

    const tracePath =
      process.env.QUACKER_TEST_STORE_TRACE;

    assert.ok(tracePath);

    const symbol = Symbol.for(
      "quacker.test.instrument-session-store"
    );

    let instrumented = false;

    function record(event, name) {

      fs.appendFileSync(
        tracePath,
        event + ":" + name + "\n",
        { mode: 0o600 }
      );

    }

    globalThis[symbol] = function (store) {

      assert.equal(instrumented, false);

      instrumented = true;

      for (const name of [
        "get", "set", "touch", "destroy"
      ]) {

        const original = store[name];

        assert.equal(
          typeof original,
          "function",
          "Missing store operation: " + name
        );

        store[name] = function (...values) {

          const callback =
            values[values.length - 1];

          assert.equal(
            typeof callback,
            "function",
            "Missing store callback: " + name
          );

          record("start", name);

          let completed = false;

          function finish() {

            if (completed) return;

            completed = true;

            record("end", name);

          }

          values[values.length - 1] =
            function (...result) {

              try {

                return callback.apply(
                  this, result
                );

              } finally {

                finish();

              }

            };

          try {

            return original.apply(
              this, values
            );

          } catch (error) {

            finish();

            throw error;

          }

        };

      }

      console.log(
        "OK: instancia sessionStore instrumentada"
      );

    };

    registerHooks({

      load(url, context, nextLoad) {

        const result = nextLoad(url, context);

        // No intervenir ninguna otra dependencia.
        if (url !== targetUrl) {

          return result;

        }

        assert.equal(result.format, "module");

        assert.ok(result.source);

        const code = typeof result.source === "string"

          ? result.source

          : Buffer.from(
              result.source
            ).toString("utf8");

        assert.equal(
          code,
          fs.readFileSync(target, "utf8")
        );

        const anchor = [
          "const sessionStore = new FileStore({",
          "  path: SESSION_STORE_PATH,",
          "  ttl: SESSION_TTL_SECONDS,",
          "  retries: 5,",
          "  reapInterval: 60 * 60,",
          "  reapAsync: false,",
          "  secret: sessionSecret,",
          "  logFn: () => {}",
          "});"
        ].join("\n");

        assert.equal(
          code.split(anchor).length,
          2,
          "sessionStore anchor mismatch"
        );

        const insertion =
          "\n" +
          "globalThis[Symbol.for(" +
          JSON.stringify(
            "quacker.test.instrument-session-store"
          ) +
          ")](sessionStore);\n";

        const instrumentedSource = code.replace(
          anchor,
          anchor + insertion
        );

        assert.equal(
          instrumentedSource.replace(
            insertion,
            ""
          ),
          code
        );

        return {
          ...result,
          source: instrumentedSource
        };

      }

    });

  `, { mode: 0o600 });

  mailbox = await createVerificationMailbox(
    directory
  );

  const port = await availablePort();

  origin = "http://127.0.0.1:" + port;

  let startupOutput = "";

  child = spawn(
    process.execPath,
    ["--require", preload, serverPath],
    {
      cwd: serverDir,

      env: {
        PATH: process.env.PATH,
        HOME: directory,
        TMPDIR: directory,

        NODE_ENV: "test",
        PORT: String(port),

        QUACKER_DB_PATH:
          path.join(directory, "db.json"),

        QUACKER_SESSION_STORE_PATH:
          path.join(directory, "sessions"),

        QUACKER_TEST_SERVER_PATH: serverPath,

        QUACKER_TEST_STORE_TRACE: trace,

        ...mailbox.env
      },

      stdio: ["ignore", "pipe", "pipe"]
    }
  );

  let spawnFailed = false;

  child.on("error", () => {
    spawnFailed = true;
  });

  child.stdout.on("data", chunk => {

    startupOutput += chunk.toString();

    // Limitar el contenido conservado.
    startupOutput = startupOutput.slice(-65536);

  });

  // Consumir stderr sin publicar datos de sesion.
  child.stderr.on("data", () => {});

  const deadline = Date.now() + 15000;

  while (
    !startupOutput.includes(
      "Quacker server running: " + origin
    )
  ) {

    if (
      spawnFailed ||
      child.exitCode !== null ||
      Date.now() > deadline
    ) {

      throw new Error(
        "Servidor HTTP sintetico no disponible"
      );

    }

    await sleep(50);

  }

  assert.ok(
    startupOutput.includes(
      "OK: instancia sessionStore instrumentada"
    ),
    "La instancia real debe estar instrumentada"
  );

  console.log(
    "OK: instancia real instrumentada en memoria"
  );

  const health = await request("/api/health");

  assert.equal(health.status, 200);

  account = await registerVerifiedUser({
    baseUrl: origin,
    mailbox,
    email: "public-assets-perf@example.test",
    password: "Public-Assets-Test-123!",
    name: "Synthetic Assets User",
    language: "es"
  });

  assert.ok(account.cookie);
  assert.ok(account.user.id);

  await settleStore();

  // Control positivo de la instrumentacion.
  const start = operations().length;

  const authenticated = await request(
    "/api/auth/me",
    { cookie: account.cookie }
  );

  assert.equal(authenticated.status, 200);

  await settleStore();

  assert.ok(
    operations().slice(start).includes("get"),
    "La instrumentacion detecta una lectura real"
  );

  console.log(
    "OK: servidor real aislado y sesion sintetica"
  );

  console.log(
    "OK: control positivo de instrumentacion"
  );

});

after(async () => {

  try {

    if (
      child?.pid &&
      child.exitCode === null &&
      child.signalCode === null
    ) {

      const ended = once(child, "exit");

      child.kill("SIGKILL");

      await ended;

    }

  } finally {

    try {

      if (mailbox) await mailbox.close();

    } finally {

      if (directory) {

        fs.rmSync(directory, {
          recursive: true,
          force: true
        });

      }

    }

  }

});

test("PERF09-G01: recurso anonimo seguro e identico",
  async () => {

    await settleStore();

    const start = operations().length;

    const response = await request(css);

    await settleStore();

    assert.equal(response.status, 200);

    checkBytes(response, css);
    checkSecurity(response);

    assert.ok(response.headers.etag);

    assert.equal(
      Boolean(response.headers["set-cookie"]),
      false
    );

    assert.deepEqual(
      operations().slice(start),
      []
    );

  }
);

test("PERF09-G02: API privada conserva autenticacion",
  async () => {

    const denied = await request(
      "/api/library"
    );

    assert.equal(denied.status, 401);

    await settleStore();

    const start = operations().length;

    const allowed = await request(
      "/api/auth/me",
      { cookie: account.cookie }
    );

    await settleStore();

    assert.equal(allowed.status, 200);

    const payload = JSON.parse(
      allowed.body.toString("utf8")
    );

    assert.equal(
      payload.user.id,
      account.user.id
    );

    assert.ok(
      operations().slice(start).includes("get")
    );

    assert.equal(
      Boolean(allowed.headers["set-cookie"]),
      true
    );

    checkSecurity(allowed);

  }
);

test("PERF09-R01: CSS no procesa sesiones",
  async () => {

    await checkPublicWithoutSessionWork(css);

  }
);

test("PERF09-R02: JavaScript no procesa sesiones",
  async () => {

    await checkPublicWithoutSessionWork(js);

  }
);

test("PERF09-R03: imagen publica no procesa sesiones",
  async () => {

    await checkPublicWithoutSessionWork(image);

  }
);

test("PERF09-R04: HEAD no procesa sesiones",
  async () => {

    await checkPublicWithoutSessionWork(
      css,
      { method: "HEAD" }
    );

  }
);

test("PERF09-R05: HTTP 304 no procesa sesiones",
  async () => {

    const reference = await request(css);

    assert.equal(reference.status, 200);

    assert.ok(reference.headers.etag);

    await checkPublicWithoutSessionWork(
      css,
      {
        headers: {
          "If-None-Match":
            reference.headers.etag
        }
      },
      304
    );

  }
);

test("PERF09-G03: archivos privados e inexistentes protegidos",
  async () => {

    for (const target of [
      "/server/db.json",
      "/server/server.js",
      "/server/.sessions/",
      "/.git/config",
      "/.env",
      "/assets/.env",
      "/assets/../server/db.json",
      "/assets/%2e%2e/server/db.json",
      "/assets/quacker-nonexistent-fixture.css"
    ]) {

      const response = await request(target, {
        cookie: account.cookie
      });

      await settleStore();

      assert.ok(
        [400, 403, 404].includes(response.status),
        "Ruta no publica protegida: " + target
      );

      checkSecurity(response, { allowFinalNotFound: true });

    }

  }
);

test("PERF09-G04: POST no entrega recursos estaticos",
  async () => {

    const response = await request(css, {
      method: "POST",
      cookie: account.cookie
    });

    await settleStore();

    assert.ok(
      [403, 404, 405].includes(response.status)
    );

    checkSecurity(response, { allowFinalNotFound: true });

  }
);

test("PERF09-G05: logout invalida la sesion",
  async () => {

    await settleStore();

    const start = operations().length;

    const logout = await request(
      "/api/auth/logout",
      {
        method: "POST",
        cookie: account.cookie
      }
    );

    assert.equal(logout.status, 200);

    await settleStore();

    assert.ok(
      operations().slice(start)
        .includes("destroy")
    );

    const denied = await request(
      "/api/auth/me",
      { cookie: account.cookie }
    );

    await settleStore();

    assert.equal(denied.status, 401);

    checkSecurity(denied);

  }
);
