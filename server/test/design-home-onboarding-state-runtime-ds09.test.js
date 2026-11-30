import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import net from "node:net";
import { fileURLToPath } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";

import {
  createPendingRegistration
} from "../lib/email-verification.js";

import {
  createInitialDb,
  validateDb
} from "../lib/db-schema.js";

import {
  writeJsonFileAtomic
} from "../lib/json-db.js";

const SERVER_PATH = fileURLToPath(
  new URL("../server.js", import.meta.url)
);

async function freePort() {
  return new Promise((resolve, reject) => {
    const listener = net.createServer();

    listener.once("error", reject);

    listener.listen(0, "127.0.0.1", () => {
      const port = listener.address().port;

      listener.close(error =>
        error ? reject(error) : resolve(port)
      );
    });
  });
}

test(
  "NEW-01 HTTP: bienvenida persistida tras verificar correo",
  { timeout: 20000 },
  async () => {
    const dir = fs.mkdtempSync(
      path.join(os.tmpdir(), "quacker-confirm-email-")
    );

    let child;

    try {
      const dbPath = path.join(dir, "db.json");
      const email = "verified@example.test";
      const password = "Verification-Test-123!";
      const salt = crypto.randomBytes(16).toString("hex");

      const hash = crypto.scryptSync(
        password,
        salt,
        64
      ).toString("hex");

      const db = createInitialDb();

      const pending = createPendingRegistration({
        db,
        email,
        name: "Usuario verificado",
        language: "es",
        passwordSalt: salt,
        passwordHash: hash
      });

      validateDb(db);
      writeJsonFileAtomic(dbPath, db);

      const port = await freePort();
      const origin = `http://127.0.0.1:${port}`;

      child = spawn(process.execPath, [SERVER_PATH], {
        cwd: path.dirname(SERVER_PATH),
        env: {
          PATH: process.env.PATH,
          HOME: dir,
          SESSION_SECRET: "qa-new01-isolated-session-secret-0123456789abcdef",
          NODE_ENV: "test",
          PORT: String(port),
          QUACKER_DB_PATH: dbPath,
          QUACKER_SESSION_STORE_PATH:
            path.join(dir, "sessions"),
          SMTP_HOST: "",
          SMTP_USER: "",
          SMTP_PASS: "",
          CONTACT_TO: ""
        },
        stdio: ["ignore", "pipe", "pipe"]
      });

      let stdout = "";
      let stderr = "";

      child.stdout.on("data", data => {
        stdout += data.toString();
      });

      child.stderr.on("data", data => {
        stderr += data.toString();
      });

      let ready = false;

      for (let attempt = 0; attempt < 100; attempt++) {
        if (stdout.includes(
          `Quacker server running: ${origin}`
        )) {
          ready = true;
          break;
        }

        if (child.exitCode !== null) break;

        await sleep(100);
      }

      assert.ok(
        ready,
        `Servidor no disponible: ${stderr.slice(-500)}`
      );

      const request = (endpoint, body) => fetch(
        `${origin}${endpoint}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Origin: origin
          },
          body: JSON.stringify(body)
        }
      );

      // La solicitud existe, pero aún no hay cuenta activa.
      const before = JSON.parse(
        fs.readFileSync(dbPath, "utf8")
      );

      assert.equal(
        Object.keys(before.users).length,
        0
      );

      assert.equal(
        Object.keys(before.pendingRegistrations).length,
        1
      );

      const confirmation = await request(
        "/api/auth/email-verification/confirm",
        { token: pending.token }
      );

      assert.equal(
        confirmation.status,
        200,
        "La ruta debe confirmar el correo"
      );

      const confirmationBody = await confirmation.json();

      assert.equal(confirmationBody.ok, true);
      assert.equal(confirmationBody.email, email);
      assert.equal(confirmationBody.user, undefined);

      // Confirmar no debe iniciar sesión automáticamente.
      assert.equal(
        confirmation.headers.get("set-cookie"),
        null
      );

      const saved = JSON.parse(
        fs.readFileSync(dbPath, "utf8")
      );

      const users = Object.values(saved.users);

      assert.equal(users.length, 1);
      assert.equal(users[0].profile.email, email);

      assert.deepEqual(
        users[0].ui.homeOnboarding,
        {
          version: 1,
          status: "pending"
        }
      );

      assert.equal(
        Object.keys(saved.pendingRegistrations).length,
        0
      );

      const repeated = await request(
        "/api/auth/email-verification/confirm",
        { token: pending.token }
      );

      assert.equal(repeated.status, 400);

      const login = await request(
        "/api/auth/login",
        { email, password }
      );

      assert.equal(login.status, 200);

      const loggedIn = await login.json();

      assert.equal(loggedIn.user.email, email);

      assert.ok(
        login.headers.get("set-cookie"),
        "El inicio de sesión debe devolver la cookie"
      );

      const endpoint =
        `${origin}/api/user/ui/home-onboarding`;

      const unauthorized = await fetch(
        endpoint,
        {
          headers: { Origin: origin }
        }
      );

      assert.equal(unauthorized.status, 401);

      const cookie = login.headers
        .get("set-cookie")
        .split(";")[0];

      const authenticated = await fetch(
        endpoint,
        {
          headers: {
            Origin: origin,
            Cookie: cookie
          }
        }
      );

      assert.equal(authenticated.status, 200);

      assert.match(
        authenticated.headers.get("cache-control") || "",
        /no-store/
      );

      assert.deepEqual(
        await authenticated.json(),
        { variant: "new" }
      );

      // Otra peticion conserva la misma variante.
      const repeatedState = await fetch(
        endpoint,
        {
          headers: {
            Origin: origin,
            Cookie: cookie
          }
        }
      );

      assert.equal(repeatedState.status, 200);

      assert.deepEqual(
        await repeatedState.json(),
        { variant: "new" }
      );

      // Simular inicio de sesion desde otro navegador,
      // sin reutilizar la primera cookie.
      const secondLogin = await request(
        "/api/auth/login",
        { email, password }
      );

      assert.equal(secondLogin.status, 200);

      const secondCookie = secondLogin.headers
        .get("set-cookie")
        .split(";")[0];

      const secondState = await fetch(
        endpoint,
        {
          headers: {
            Origin: origin,
            Cookie: secondCookie
          }
        }
      );

      assert.equal(secondState.status, 200);

      assert.deepEqual(
        await secondState.json(),
        { variant: "new" }
      );

      const finalDb = JSON.parse(
        fs.readFileSync(dbPath, "utf8")
      );

      const finalUser = Object.values(
        finalDb.users
      )[0];

      assert.deepEqual(
        finalUser.ui.homeOnboarding,
        {
          version: 1,
          status: "pending"
        }
      );

      assert.equal(finalUser.library.length, 0);

      // NEW-03A: consultar el estado real del servidor.
      const stepsEndpoint =
        `${origin}/api/user/ui/home-onboarding/steps`;

      const anonymousSteps = await fetch(
        stepsEndpoint,
        { headers: { Origin: origin } }
      );

      assert.equal(anonymousSteps.status, 401);

      const readSteps = async () => {
        const result = await fetch(
          stepsEndpoint,
          {
            headers: {
              Origin: origin,
              Cookie: cookie
            }
          }
        );

        assert.equal(result.status, 200);

        assert.equal(
          result.headers.get("cache-control"),
          "no-store"
        );

        return result.json();
      };

      assert.deepEqual(await readSteps(), {
        variant: "new",
        steps: {
          email: true,
          library: false,
          import: false,
          privacy: false
        },
        libraryCount: 0,
        completed: 1,
        total: 4,
        requiredComplete: false
      });

      // Guardar la configuracion privada predeterminada
      // tambien constituye una revision valida.
      const privacyConfirmation = await fetch(
        `${origin}/api/user/privacy`,
        {
          method: "PATCH",
          headers: {
            Origin: origin,
            Cookie: cookie,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            profileVisibility: "hidden"
          })
        }
      );

      assert.equal(
        privacyConfirmation.status,
        200
      );

      const reviewedSteps = await readSteps();

      assert.equal(
        reviewedSteps.steps.privacy,
        true
      );

      assert.equal(reviewedSteps.completed, 2);

      const persistedStepsDb = JSON.parse(
        fs.readFileSync(dbPath, "utf8")
      );

      assert.equal(
        Object.values(persistedStepsDb.users)[0]
          .ui.homeOnboarding.privacyReviewed,
        true
      );

      console.log(
        "OK: primeros pasos reales persistidos por HTTP"
      );

      // NEW-01B: salida voluntaria desde una sesion
      // y persistencia en la segunda sesion existente.

      function skipRequest(cookieValue, body) {
        return fetch(endpoint, {
          method: "PATCH",
          headers: {
            Origin: origin,
            "Content-Type": "application/json",
            ...(cookieValue
              ? { Cookie: cookieValue }
              : {})
          },
          body: JSON.stringify(body)
        });
      }

      const anonymousSkip = await skipRequest(
        null,
        { action: "skip" }
      );

      assert.equal(anonymousSkip.status, 401);

      const invalidAction = await skipRequest(
        cookie,
        { action: "pending" }
      );

      assert.equal(invalidAction.status, 400);

      const skipped = await skipRequest(
        cookie,
        { action: "skip" }
      );

      assert.equal(skipped.status, 200);

      assert.match(
        skipped.headers.get("cache-control") || "",
        /no-store/
      );

      assert.deepEqual(
        await skipped.json(),
        { variant: "habitual" }
      );

      const skippedDb = JSON.parse(
        fs.readFileSync(dbPath, "utf8")
      );

      const skippedUser =
        Object.values(skippedDb.users)[0];

      const savedState = skippedUser.ui.homeOnboarding;

      assert.equal(savedState.version, 1);
      assert.equal(savedState.status, "completed");
      assert.equal(savedState.reason, "skipped");

      assert.ok(
        Number.isFinite(
          new Date(savedState.completedAt).getTime()
        )
      );

      // Saltar con Biblioteca vacia esta permitido.
      assert.equal(skippedUser.library.length, 0);

      // El segundo navegador debe recibir Inicio habitual.
      const otherSession = await fetch(endpoint, {
        headers: {
          Origin: origin,
          Cookie: secondCookie
        }
      });

      assert.equal(otherSession.status, 200);

      assert.deepEqual(
        await otherSession.json(),
        { variant: "habitual" }
      );

      // Repetir no debe modificar la salida original.
      const repeatedSkip = await skipRequest(
        secondCookie,
        { action: "skip" }
      );

      assert.equal(repeatedSkip.status, 200);

      assert.deepEqual(
        await repeatedSkip.json(),
        { variant: "habitual" }
      );

      const forbidden = await skipRequest(
        secondCookie,
        {
          action: "reset",
          status: "pending"
        }
      );

      assert.equal(forbidden.status, 400);

      // Un nuevo inicio de sesion tampoco reactiva la bienvenida.
      const thirdLogin = await request(
        "/api/auth/login",
        { email, password }
      );

      assert.equal(thirdLogin.status, 200);

      const thirdCookie = thirdLogin.headers
        .get("set-cookie")
        .split(";")[0];

      const thirdState = await fetch(endpoint, {
        headers: {
          Origin: origin,
          Cookie: thirdCookie
        }
      });

      assert.equal(thirdState.status, 200);

      assert.deepEqual(
        await thirdState.json(),
        { variant: "habitual" }
      );

      const persistedAfterSkip = Object.values(
        JSON.parse(
          fs.readFileSync(dbPath, "utf8")
        ).users
      )[0];

      assert.deepEqual(
        persistedAfterSkip.ui.homeOnboarding,
        savedState
      );

      assert.equal(
        persistedAfterSkip.library.length,
        0
      );

      console.log(
        "OK: bienvenida omitida permanentemente en tres sesiones"
      );

      assert.deepEqual(
        await readSteps(),
        { variant: "habitual" }
      );

      console.log(
        "OK: primeros pasos no reactivan bienvenida"
      );



      console.log(
        "OK: correo confirmado, cuenta activa y token consumido"
      );
    } finally {
      if (child) {
        child.kill("SIGTERM");

        for (let attempt = 0; attempt < 30; attempt++) {
          if (
            child.exitCode !== null ||
            child.signalCode !== null
          ) break;

          await sleep(100);
        }

        if (
          child.exitCode === null &&
          child.signalCode === null
        ) {
          child.kill("SIGKILL");
        }
      }

      fs.rmSync(dir, {
        recursive: true,
        force: true
      });

      console.log("OK: entorno temporal retirado");
    }
  }
);
