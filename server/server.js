import { applySeriesWatchMutation } from "./series-watch-mutations.js";
import express from "express";

import {
  unexpectedErrorHandler
} from "./lib/unexpected-error-handler.js";

import {
  getAllowedRequestOrigins,
  isRequestOriginAllowed
} from "./lib/request-origin-security.js";

import session from "express-session";
import sessionFileStore from "session-file-store";
import cookieParser from "cookie-parser";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import { fileURLToPath } from "url";
import {
 searchTmdb,
 getTmdbDetail,
 getTmdbSeasonDetail,
 getTmdbSeriesLifecycle,
 getWeeklyTrendingTmdbByType
} from "./adapters/tmdb.js";
import {
 searchOpenLibrary,
 getOpenLibraryBookDetail,
 getWeeklyFeaturedOpenLibrary
} from "./adapters/open-library.js";
import {
 searchRawg,
 getRawgDetail,
 getWeeklyFeaturedRawg
} from "./adapters/rawg.js";
import {
  searchWikipediaGames,
  getWikipediaGameDetail
} from "./adapters/wikipedia-game.js";
import nodemailer from "nodemailer";
import { ENV } from "./config/env.js";
import {
  commitVerifiedRegistration
} from "./lib/email-verification-commit.js";
import {
  createPendingRegistration
} from "./lib/email-verification.js";
import {
  buildContactEmail,
  buildWelcomeEmail,
  buildPasswordResetEmail,
  buildEmailVerificationEmail
} from "./lib/email-messages.js";

import {
  readJsonFile,
  writeJsonFileAtomic
} from "./lib/json-db.js";
import {
  checkJsonDatabaseReadiness
} from "./lib/readiness.js";
import {
  createInitialDb,
  validateDb
} from "./lib/db-schema.js";

import {
  normalizeContentIdentity,
  sameContentIdentity
} from "./lib/content-identity.js";

import {
  buildLibraryImportPreview
} from "./lib/library-import-preview.js";

import {
  hydrateLibraryImportMeta
} from "./lib/library-import-series-hydration.js";

import {
  buildExploreFallbackItems
} from "./lib/explore-fallback.js";

import {
  buildExploreDedupKey
} from "./lib/explore-dedup.js";
import {
  buildProviderDiagnostic
} from "./lib/provider-diagnostics.js";

import {
  createUniqueAccountHandle,
  isAccountEmailInUse,
  isAccountHandleInUse,
  validateAccountEmail,
  validateAccountName,
  validateRegistrationAccount,
  validateRegistrationPassword
} from "./lib/account-validation.js";

import {
  normalizeProfilePrivacy,
  PROFILE_VISIBILITIES
} from "./lib/profile-privacy.js";

import {
  addFavorite,
  moveFavorite,
  normalizeFavorites,
  removeFavorite,
  replaceFavorite
} from "./lib/favorites.js";

import {
  addFollowing,
  normalizeFollowing,
  removeFollowing
} from "./lib/following.js";

import {
  addUserBlock,
  areUsersBlocked,
  normalizeBlockedUserIds,
  removeUserBlock
} from "./lib/user-blocks.js";

import {
  addFollowRequest,
  normalizeFollowRequests,
  removeFollowRequest
} from "./lib/follow-requests.js";

import {
  addRecommendation,
  normalizeRecommendations,
  resolveRecommendation
} from "./lib/recommendations.js";

import {
  acceptCollaborativeListInvite,
  addCollaborativeListCollaborator,
  getCollaborativeListRole,
  removeCollaborativeListCollaborator,
  addCollaborativeListInvite,
  normalizeCollaborativeList,
  normalizeCollaborativeLists,
  removeCollaborativeListInvite
} from "./lib/collaborative-lists.js";

import {
  createCollaborativeListInviteToken,
  isCollaborativeListInviteExpired,
  verifyCollaborativeListInviteToken
} from "./lib/collaborative-list-link-invites.js";

import {
  canInviteToCollaborativeList
} from "./lib/list-invite-privacy-policy.js";

import {
  castCollaborativeListPollVote,
  closeCollaborativeListPoll,
  finalizeCollaborativeListPollIfExpired,
  getCollaborativeListPollResults,
  normalizeCollaborativeListPoll
} from "./lib/collaborative-list-polls.js";

import {
  getPublicProfileByUsername,
  getPublicSocialGraphByUsername,
  normalizePublicIdentity,
  normalizePublicUsername
} from "./lib/public-profile.js";

import {
  searchCommunityUsers
} from "./lib/community-search.js";

import {
  resolveActivityCreatedAt
} from "./lib/activity-timestamp.js";

import {
  SESSION_COOKIE_NAME,
  createSessionClearCookieOptions,
  createSessionCookieOptions,
  destroyRequestSession,
  getAuthenticatedUserId,
  regenerateAuthenticatedSession
} from "./lib/auth-session.js";

import {
  createAuthRateLimiters
} from "./lib/auth-rate-limit.js";

import {
  createSocialRateLimiters
} from "./lib/social-rate-limit.js";

import {
  isModeratorUserId
} from "./lib/moderator-access.js";

import {
  applyModerationDecision
} from "./lib/moderation-decisions.js";

import {
  createSlidingWindowRateLimiter
} from "./lib/rate-limit.js";

import {
  addModerationReport
} from "./lib/moderation-reports.js";

import {
  PASSWORD_RESET_TOKEN_TTL_MS,
  applyPasswordCredentialReset,
  createPasswordResetToken,
  createPasswordResetUrl,
  findPasswordResetUserId,
  storePasswordResetChallenge
} from "./lib/password-recovery.js";

import {
  blockSensitiveStaticPaths
} from "./lib/static-path-security.js";

import {
  createPublicNotFoundHandler
} from "./lib/public-not-found.js";

import {
  applySecurityHeaders
} from "./lib/security-headers.js";

import {
  getWhatsNewDisplayState,
  getWhatsNewReleaseContent,
  normalizeWhatsNewUiState,
  resolveWhatsNewRelease
} from "./lib/whats-new.js";

function logProviderFailure(provider, operation, error) {
  console.error(
    "[Provider]",
    buildProviderDiagnostic({
      provider,
      operation,
      error
    })
  );
}

// Protect runtime files containing session or user data.
process.umask(0o077);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PACKAGE_JSON_PATH =
  path.join(__dirname, "package.json");

const APP_VERSION =
  JSON.parse(
    fs.readFileSync(
      PACKAGE_JSON_PATH,
      "utf8"
    )
  ).version;

// Raíz del proyecto = carpeta padre de /server
const PROJECT_ROOT = path.resolve(__dirname, "..");
const DB_PATH =
  (
    process.env.NODE_ENV === "test"
      ? String(
          process.env.QUACKER_DB_PATH || ""
        ).trim()
      : ""
  ) ||
  path.join(__dirname, "db.json");

const INDEX_HTML_PATH =
  path.join(PROJECT_ROOT, "index.html");

const DASHBOARD_HTML_PATH =
  path.join(PROJECT_ROOT, "dashboard.html");

const PUBLIC_PROFILE_HTML_PATH =
  path.join(PROJECT_ROOT, "public-profile.html");

const NOT_FOUND_HTML_PATH =
  path.join(PROJECT_ROOT, "404.html");

const PUBLIC_ASSETS_ROOT =
  path.join(PROJECT_ROOT, "assets");

const app = express();

app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(applySecurityHeaders);

// ===== DEBUG SESIÓN (DEV) =====
// Loguea si llega cookie, cuál es el sessionID y si hay userId en la sesión.
// Esto nos dirá si el problema es: (a) cookie no llega, (b) session store se pierde, (c) userId desaparece.
app.use(express.json({ limit: "2mb" }));
app.use(cookieParser());

const isProduction =
  process.env.NODE_ENV === "production";

const configuredSessionSecret = String(
  process.env.SESSION_SECRET || ""
).trim();

if (
  isProduction &&
  configuredSessionSecret.length < 32
) {
  const error = new Error(
    "SESSION_SECRET debe tener al menos 32 caracteres en producción."
  );

  error.code = "INVALID_SESSION_SECRET";

  throw error;
}

const sessionSecret =
  configuredSessionSecret ||
  "dev-secret-fallback";

const FileStore = sessionFileStore(session);
const SESSION_STORE_PATH =
  (
    process.env.NODE_ENV === "test"
      ? String(
          process.env.QUACKER_SESSION_STORE_PATH || ""
        ).trim()
      : ""
  ) ||
  path.resolve(__dirname, ".sessions");
const SESSION_TTL_SECONDS = 24 * 60 * 60;

const sessionCookieOptions =
  createSessionCookieOptions({
    isProduction,
    ttlSeconds: SESSION_TTL_SECONDS
  });

const sessionClearCookieOptions =
  createSessionClearCookieOptions({
    isProduction
  });

fs.mkdirSync(SESSION_STORE_PATH, {
  recursive: true,
  mode: 0o700
});

fs.chmodSync(SESSION_STORE_PATH, 0o700);

const sessionStore = new FileStore({
  path: SESSION_STORE_PATH,
  ttl: SESSION_TTL_SECONDS,
  retries: 5,
  reapInterval: 60 * 60,
  reapAsync: false,
  secret: sessionSecret,
  logFn: () => {}
});

const CONTACT_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const CONTACT_RATE_LIMIT_MAX = 3;

const contactRateLimit = new Map();

const authRateLimits =
  createAuthRateLimiters();

const socialRateLimits =
  createSocialRateLimiters();

const communitySearchRateLimit =
  createSlidingWindowRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxAttempts: 30,
    maxEntries: 5000
  });

const moderationReportRateLimit =
  createSlidingWindowRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxAttempts: 5,
    maxEntries: 5000
  });

const moderationReportAttemptRateLimit =
  createSlidingWindowRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxAttempts: 30,
    maxEntries: 5000
  });

let mailTransporter = null;

// Los recursos publicos existentes no necesitan leer ni renovar sesiones.
// Mantener las cabeceras de seguridad y el fallback habitual de Express.
app.use(
  "/assets",
  express.static(
    PUBLIC_ASSETS_ROOT,
    {
      dotfiles: "deny",
      index: false,
      redirect: false
    }
  )
);

app.use(
  session({
    name: SESSION_COOKIE_NAME,
    store: sessionStore,
    secret: sessionSecret,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: sessionCookieOptions
  })
);

const REQUEST_ORIGINS = getAllowedRequestOrigins({
  environment: process.env.NODE_ENV,
  port: Number.parseInt(process.env.PORT || "3000", 10)
});

app.use("/api", (req, res, next) => {
  const protocol =
    process.env.NODE_ENV === "production"
      ? "https:"
      : "http:";

  const host = String(
    req.headers.host || ""
  ).trim().toLowerCase();

  const targetOrigin = `${protocol}//${host}`;

  const allowed = isRequestOriginAllowed({
    method: req.method,
    origin: req.headers.origin,
    targetOrigin,
    fetchSite: req.headers["sec-fetch-site"],
    allowedOrigins: REQUEST_ORIGINS
  });

  if (!allowed) {
    return res.status(403).json({
      error: "invalid_request_origin"
    });
  }

  return next();
});

// ===== Helpers DB =====
function _readDb() {
  return readJsonFile(DB_PATH, {
    createDefault: createInitialDb,
    validate: validateDb
  });
}

function _writeDb(db) {
  validateDb(db);

  writeJsonFileAtomic(
    DB_PATH,
    db,
    {
      backupPrevious: true,
      backupLimit: 5
    }
  );
}

function _uid() {
  return `u_${Date.now()}_${Math.random().toString(16).slice(2)}`;
}

function _normalizeContentText(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function _normalizeContactName(value) {
  return String(value || "")
    .replace(/[\r\n]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function _normalizeContactMessage(value) {
  return String(value || "")
    .replace(/\r\n?/g, "\n")
    .trim();
}

function _isValidContactEmail(value) {
  const email = String(value || "").trim();

  return (
    email.length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  );
}

function _escapeContactHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function _consumeContactRateLimit(ip) {
  const now = Date.now();
  const key = String(ip || "unknown");

  const recentAttempts = (contactRateLimit.get(key) || [])
    .filter((timestamp) => now - timestamp < CONTACT_RATE_LIMIT_WINDOW_MS);

  if (recentAttempts.length >= CONTACT_RATE_LIMIT_MAX) {
    contactRateLimit.set(key, recentAttempts);
    return false;
  }

  recentAttempts.push(now);
  contactRateLimit.set(key, recentAttempts);

  if (contactRateLimit.size > 1000) {
    for (const [storedIp, timestamps] of contactRateLimit.entries()) {
      const fresh = timestamps.filter(
        (timestamp) => now - timestamp < CONTACT_RATE_LIMIT_WINDOW_MS
      );

      if (fresh.length) {
        contactRateLimit.set(storedIp, fresh);
      } else {
        contactRateLimit.delete(storedIp);
      }
    }
  }

  return true;
}

function _getMailTransporter() {
  const missingConfig = [
    ["SMTP_HOST", ENV.SMTP_HOST],
    ["SMTP_PORT", ENV.SMTP_PORT],
    ["SMTP_USER", ENV.SMTP_USER],
    ["SMTP_PASS", ENV.SMTP_PASS]
  ]
    .filter(([, value]) => !value)
    .map(([key]) => key);

  if (missingConfig.length) {
    const error = new Error("mail_not_configured");
    error.code = "mail_not_configured";
    error.missingConfig = missingConfig;
    throw error;
  }

  if (!mailTransporter) {
    mailTransporter = nodemailer.createTransport({
      host: ENV.SMTP_HOST,
      port: ENV.SMTP_PORT,
      secure: ENV.SMTP_SECURE,
      requireTLS: !ENV.SMTP_SECURE,
      auth: {
        user: ENV.SMTP_USER,
        pass: ENV.SMTP_PASS
      },
      tls: {
        minVersion: "TLSv1.2"
      },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000
    });
  }

  return mailTransporter;
}

async function _sendContactEmail({ name, email, message, language }) {
  if (!ENV.CONTACT_TO) {
    const error = new Error("contact_mail_not_configured");
    error.code = "contact_mail_not_configured";
    error.missingConfig = ["CONTACT_TO"];
    throw error;
  }

  const transporter = _getMailTransporter();

  const mail = buildContactEmail({
    name,
    email,
    message,
    language
  });

  await transporter.sendMail({
    from: {
      name: "Quacker",
      address: ENV.SMTP_USER
    },
    to: ENV.CONTACT_TO,
    replyTo: {
      name,
      address: email
    },
    subject: mail.subject,
    text: mail.text,
    html: mail.html
  });
}

async function _sendWelcomeEmail({ name, email, language }) {
  const transporter = _getMailTransporter();

  const mail = buildWelcomeEmail({
    name: _normalizeContactName(name),
    language
  });

  await transporter.sendMail({
    from: {
      name: "Quacker",
      address: ENV.SMTP_USER
    },
    to: email,
    replyTo: ENV.CONTACT_TO || ENV.SMTP_USER,
    subject: mail.subject,
    text: mail.text,
    html: mail.html
  });
}

async function _sendEmailVerificationEmail({
  name,
  email,
  language,
  token
}) {
  if (
    typeof token !== "string" ||
    !/^[A-Za-z0-9_-]{43}$/.test(token)
  ) {
    throw new TypeError("invalid_email_verification_token");
  }

  const transporter = _getMailTransporter();

  const verificationUrl =
    `https://quacker.es/?verify_token=${encodeURIComponent(token)}`;

  const mail = buildEmailVerificationEmail({
    name: _normalizeContactName(name),
    language,
    verificationUrl,
    expiryHours: 24
  });

  await transporter.sendMail({
    from: {
      name: "Quacker",
      address: ENV.SMTP_USER
    },
    to: email,
    replyTo: ENV.CONTACT_TO || ENV.SMTP_USER,
    subject: mail.subject,
    text: mail.text,
    html: mail.html
  });
}

async function _sendPasswordResetEmail({
  name,
  email,
  language,
  token
}) {
  const transporter = _getMailTransporter();

  const resetUrl = createPasswordResetUrl(token);

  const expiryMinutes = Math.max(
    1,
    Math.round(
      PASSWORD_RESET_TOKEN_TTL_MS / (60 * 1000)
    )
  );

  const mail = buildPasswordResetEmail({
    name: _normalizeContactName(name),
    language,
    resetUrl,
    expiryMinutes
  });

  await transporter.sendMail({
    from: {
      name: "Quacker",
      address: ENV.SMTP_USER
    },
    to: email,
    replyTo: ENV.CONTACT_TO || ENV.SMTP_USER,
    subject: mail.subject,
    text: mail.text,
    html: mail.html
  });
}

function _normalizeCanonicalIdentity(source, type, externalId) {
  const identity = normalizeContentIdentity({
    source,
    type,
    externalId
  });

  if (!identity.ok) {
    return {
      source: identity.source || "",
      type: identity.type || "",
      externalId: "",
      key: "",
      error: identity.error
    };
  }

  return identity;
}

function _hasCanonicalIdentity(item) {
  return normalizeContentIdentity(item).ok;
}

function _isSameLibraryIdentity(a, b) {
  return sameContentIdentity(a, b);
}

function _sanitizeLibraryMeta(meta) {
  const allowedMetaKeys = new Set([
    "totalEpisodes",
    "totalSeasons",
    "totalPages",
    "totalChapters",
    "year",
    "platform",
    "author",
    "season",
    "episode",
    "episodeSeenMap",
    "episodeTrackingVersion",
    "hoursPlayed",
    "pagesRead",
    "seasonBreakdown",
    "lastAirDate",
    "seriesStatus",
    "inProduction",
    "lastEpisodeToAir",
    "nextEpisodeToAir"
  ]);

  const sanitizedMeta = {};

  if (!meta || typeof meta !== "object" || Array.isArray(meta)) {
    return sanitizedMeta;
  }

  for (const key of Object.keys(meta)) {
    if (allowedMetaKeys.has(key)) {
      sanitizedMeta[key] = key === "episodeSeenMap"
        ? _sanitizeEpisodeSeenMap(meta[key])
        : (
            key === "lastEpisodeToAir" ||
            key === "nextEpisodeToAir"
          )
          ? _sanitizeSeriesEpisodePointer(meta[key])
          : meta[key];
    }
  }

  return sanitizedMeta;
}

function _sanitizeSeriesEpisodePointer(value) {
  if (value == null) return null;

  if (
    typeof value !== "object" ||
    Array.isArray(value)
  ) {
    return null;
  }

  const season = Math.max(
    0,
    Number(value.season || 0) || 0
  );
  const episode = Math.max(
    0,
    Number(value.episode || 0) || 0
  );

  if (season <= 0 || episode <= 0) {
    return null;
  }

  return {
    season,
    episode,
    airDate: String(value.airDate || "").trim()
  };
}

function _sanitizeEpisodeSeenMap(value) {
  const safeMap = {};

  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return safeMap;
  }

  for (const [rawKey, rawIso] of Object.entries(value)) {
    const match = String(rawKey || "").trim().match(/^(\d+):(\d+)$/);
    if (!match) continue;

    const season = Math.max(0, Number(match[1] || 0) || 0);
    const episode = Math.max(0, Number(match[2] || 0) || 0);
    const normalizedIso = _normalizeActivityCreatedAt(rawIso);

    if (season <= 0 || episode <= 0 || !normalizedIso) {
      continue;
    }

    safeMap[`${season}:${episode}`] = normalizedIso;
  }

  return safeMap;
}

function _normalizeActivityType(type) {
  const safeType = String(type || "").trim().toLowerCase();
  if (safeType === "completed") return "completed";
  if (safeType === "progress") return "progress";
  return "";
}

function _normalizeActivityCreatedAt(value) {
  const safeValue = String(value || "").trim();
  if (!safeValue) return "";

  const parsed = new Date(safeValue);
  if (Number.isNaN(parsed.getTime())) return "";

  return parsed.toISOString();
}

function _shouldRecordAutomaticMovieWatch({
  contentType,
  prevCompleted,
  nextCompleted,
  shouldLogActivity
} = {}) {
  return (
    contentType === "pelicula" &&
    prevCompleted === false &&
    nextCompleted === true &&
    shouldLogActivity === true
  );
}

function _normalizeConsumptionItemSnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) {
    return null;
  }

  const title = String(snapshot.title || "").trim().slice(0, 120);

  if (!title) {
    return null;
  }

  return {
    title,
    source: String(snapshot.source || "").trim().slice(0, 80),
    externalId: String(snapshot.externalId || "").trim().slice(0, 200)
  };
}

function _buildConsumptionItemSnapshot(item) {
  if (!item || typeof item !== "object") return null;

  return _normalizeConsumptionItemSnapshot({
    title: item.title,
    source: item.source,
    externalId: item.externalId
  });
}

function _normalizeConsumptionEvent(event) {
  if (!event || typeof event !== "object") return null;

  const id = String(event.id || "").trim();
  const itemId = String(event.itemId || "").trim();
  const contentType = String(event.contentType || "").trim();
  const eventType = String(event.eventType || "").trim();
  const rawOccurredAt = String(event.occurredAt || "").trim();

  if (!id || !itemId || !rawOccurredAt) return null;

  const allowedEventsByContent = {
    pelicula: new Set(["watched"]),
    serie: new Set(["episode_watched"]),
    book: new Set(["read_completed", "pages_read"]),
    game: new Set(["played", "completed"])
  };

  const allowedEvents = allowedEventsByContent[contentType];

  if (!allowedEvents || !allowedEvents.has(eventType)) {
    return null;
  }

  const occurredAtDate = new Date(rawOccurredAt);

  if (Number.isNaN(occurredAtDate.getTime())) {
    return null;
  }

  const meta = {};

  if (contentType === "serie") {
    const season = Number(event?.meta?.season);
    const episode = Number(event?.meta?.episode);

    if (
      !Number.isInteger(season) ||
      season <= 0 ||
      !Number.isInteger(episode) ||
      episode <= 0
    ) {
      return null;
    }

    meta.season = season;
    meta.episode = episode;
  }

  if (contentType === "book" && eventType === "pages_read") {
    const pages = event?.meta?.pages;
    if (!Number.isSafeInteger(pages) || pages <= 0) return null;
    meta.pages = pages;
  }

  if (contentType === "game" && eventType === "played") {
    const durationHours = Number(event?.meta?.durationHours);

    if (Number.isFinite(durationHours) && durationHours > 0) {
      meta.durationHours = durationHours;
    }
  }

  return {
    id,
    itemId,
    contentType,
    eventType,
    occurredAt: occurredAtDate.toISOString(),
    itemSnapshot: _normalizeConsumptionItemSnapshot(event.itemSnapshot),
    meta
  };
}

function _normalizeConsumptionHistory(history) {
  if (!Array.isArray(history)) return [];

  return history
    .map((event) => _normalizeConsumptionEvent(event))
    .filter(Boolean);
}

function _normalizeOpinion(opinion) {
  if (
    !opinion ||
    typeof opinion !== "object" ||
    Array.isArray(opinion)
  ) {
    return null;
  }

  const itemId = String(opinion.itemId || "").trim();
  const contentType = String(
    opinion.contentType || ""
  ).trim();

  const allowedContentTypes = new Set([
    "pelicula",
    "serie",
    "book",
    "game"
  ]);

  if (
    !itemId ||
    !allowedContentTypes.has(contentType)
  ) {
    return null;
  }

  const rating =
    typeof opinion.rating === "number" &&
    Number.isInteger(opinion.rating) &&
    opinion.rating >= 1 &&
    opinion.rating <= 5
      ? opinion.rating
      : null;

  const allowedTags = new Set([
    "masterpiece",
    "casual",
    "surprised_me",
    "made_me_cry",
    "made_me_laugh",
    "comfort",
    "thought_provoking",
    "overrated",
    "underrated",
    "would_rewatch",
    "highly_recommended"
  ]);

  const tags = Array.isArray(opinion.tags)
    ? [
        ...new Set(
          opinion.tags
            .map((tag) =>
              String(tag || "")
                .trim()
                .toLowerCase()
            )
            .filter((tag) =>
              allowedTags.has(tag)
            )
        )
      ]
    : [];

  const normalizeDate = (value) => {
    const safeValue = String(value || "").trim();

    if (!safeValue) return "";

    const parsed = new Date(safeValue);

    if (Number.isNaN(parsed.getTime())) {
      return "";
    }

    return parsed.toISOString();
  };

  const createdAt = normalizeDate(
    opinion.createdAt
  );

  const updatedAt = normalizeDate(
    opinion.updatedAt
  );

  if (!createdAt || !updatedAt) {
    return null;
  }

  let review = null;

  if (
    opinion.review &&
    typeof opinion.review === "object" &&
    !Array.isArray(opinion.review)
  ) {
    const text = String(
      opinion.review.text || ""
    ).trim();

    if (text) {
      review = {
        text,
        privacy:
          opinion.review.privacy === "public"
            ? "public"
            : "private",
        spoiler:
          opinion.review.spoiler === true,
        createdAt:
          normalizeDate(
            opinion.review.createdAt
          ) || createdAt,
        updatedAt:
          normalizeDate(
            opinion.review.updatedAt
          ) || updatedAt
      };
    }
  }

  if (
    rating === null &&
    tags.length === 0 &&
    review === null
  ) {
    return null;
  }

  return {
    itemId,
    contentType,
    itemSnapshot:
      _normalizeConsumptionItemSnapshot(
        opinion.itemSnapshot
      ),
    rating,
    tags,
    review,
    createdAt,
    updatedAt
  };
}

function _normalizeOpinions(opinions) {
  if (!Array.isArray(opinions)) return [];

  const canonical = new Map();

  for (const rawOpinion of opinions) {
    const opinion =
      _normalizeOpinion(rawOpinion);

    if (!opinion) continue;

    const key =
      `${opinion.contentType}::${opinion.itemId}`;

    const current = canonical.get(key);

    if (
      !current ||
      new Date(opinion.updatedAt).getTime() >=
        new Date(current.updatedAt).getTime()
    ) {
      canonical.set(key, opinion);
    }
  }

  return [...canonical.values()];
}

function _normalizeActivityPayload(payload) {
  if (!payload || typeof payload !== "object") return null;

  const season = Math.max(0, Number(payload.season || 0) || 0);
  const episode = Math.max(0, Number(payload.episode || 0) || 0);
  const rawProgress = Number(payload.progress);
  const hasProgress = Number.isFinite(rawProgress);
  const progress = hasProgress
    ? Math.max(0, Math.min(100, rawProgress))
    : null;

  const normalized = {};

  if (season > 0 && episode > 0) {
    normalized.season = season;
    normalized.episode = episode;
  }

  if (hasProgress) {
    normalized.progress = progress;
  }

  return Object.keys(normalized).length > 0 ? normalized : null;
}

function _appendUserActivity(bucket, activity) {
  bucket.activities = Array.isArray(bucket.activities) ? bucket.activities : [];

  const createdAt = _normalizeActivityCreatedAt(activity?.createdAt) || new Date().toISOString();
  const targetId = String(activity?.targetId || "").trim();
  const type = _normalizeActivityType(activity?.type) || "progress";
  const payload = _normalizeActivityPayload(activity?.payload);

  if (!targetId) return null;

  const nextActivity = {
    id: _uid(),
    type,
    targetType: "library_item",
    targetId,
    minutes: Number.isFinite(Number(activity?.minutes))
      ? Math.max(0, Number(activity.minutes))
      : 0,
    createdAt,
    payload
  };

  bucket.activities.unshift(nextActivity);

  if (bucket.activities.length > 500) {
    bucket.activities = bucket.activities.slice(0, 500);
  }

  return nextActivity;
}

function _normalizeNotificationId(value) {
  return String(value || "").trim();
}

function _normalizeNotificationCreatedAt(value) {
  const safeValue = String(value || "").trim();
  if (!safeValue) return "";

  const parsed = new Date(safeValue);
  if (Number.isNaN(parsed.getTime())) return "";

  return parsed.toISOString();
}

function _normalizeUserNotification(entry) {
  if (!entry || typeof entry !== "object") return null;

  const title = String(entry.title || "").trim();
  const createdAt = _normalizeNotificationCreatedAt(entry.createdAt) || new Date().toISOString();
  const notificationId = _normalizeNotificationId(entry.id) || _uid();

  if (!title) return null;

  const action = String(entry.action || "").trim();
  const itemId = String(entry.itemId || "").trim();
  const contentType = String(entry.contentType || "").trim();

  const allowedActions = new Set(["rate_content"]);
  const allowedContentTypes = new Set([
    "pelicula",
    "serie",
    "book",
    "game"
  ]);

  const hasActionContext =
    allowedActions.has(action) &&
    Boolean(itemId) &&
    allowedContentTypes.has(contentType);

  return {
    id: notificationId,
    title,
    text: String(entry.text || "").trim(),
    color: String(entry.color || "").trim() || "#2563eb",
    icon: String(entry.icon || "").trim() || "check",
    ...(hasActionContext ? { action, itemId, contentType } : {}),
    createdAt
  };
}

function _normalizeUserNotificationsList(list) {
  const seen = new Set();

  return (Array.isArray(list) ? list : [])
    .map((entry) => _normalizeUserNotification(entry))
    .filter((entry) => {
      if (!entry || seen.has(entry.id)) return false;
      seen.add(entry.id);
      return true;
    })
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .slice(0, 200);
}


function _appendUserNotification(bucket, entry) {
  if (
    !bucket ||
    typeof bucket !== "object" ||
    Array.isArray(bucket)
  ) {
    return null;
  }

  const notification =
    _normalizeUserNotification(entry);

  if (!notification) {
    return null;
  }

  bucket.notifications =
    _normalizeUserNotificationsList([
      notification,
      ...(Array.isArray(bucket.notifications)
        ? bucket.notifications
        : [])
    ]);

  return notification;
}


function _shouldCreateCompletionOpinionPrompt({
  prevCompleted,
  nextCompleted,
  opinions,
  notifications,
  itemId,
  contentType
} = {}) {
  if (prevCompleted || !nextCompleted) return false;

  const normalizedItemId = String(itemId || "").trim();
  const normalizedContentType = String(contentType || "").trim();
  const allowedContentTypes = new Set([
    "pelicula",
    "serie",
    "book",
    "game"
  ]);

  if (
    !normalizedItemId ||
    !allowedContentTypes.has(normalizedContentType)
  ) {
    return false;
  }

  const hasRating = (Array.isArray(opinions) ? opinions : [])
    .some((opinion) => {
      const rating = opinion?.rating;

      return (
        String(opinion?.itemId || "").trim() === normalizedItemId &&
        String(opinion?.contentType || "").trim() === normalizedContentType &&
        Number.isInteger(rating) &&
        rating >= 1 &&
        rating <= 5
      );
    });

  if (hasRating) return false;

  const alreadyPending = (Array.isArray(notifications) ? notifications : [])
    .some((notification) => (
      String(notification?.action || "").trim() === "rate_content" &&
      String(notification?.itemId || "").trim() === normalizedItemId &&
      String(notification?.contentType || "").trim() === normalizedContentType
    ));

  return !alreadyPending;
}


function _normalizeExploreUiState(ui) {
  const safeUi = ui && typeof ui === "object" && !Array.isArray(ui) ? ui : {};

  return {
    typeFilter: typeof safeUi.typeFilter === "string" ? safeUi.typeFilter : "all",
    sortMode: typeof safeUi.sortMode === "string" ? safeUi.sortMode : "recent",
    searchTerm: typeof safeUi.searchTerm === "string" ? safeUi.searchTerm : ""
  };
}

function _normalizeLibraryUiState(ui) {
  const safeUi = ui && typeof ui === "object" && !Array.isArray(ui) ? ui : {};

  return {
    sortMode: typeof safeUi.sortMode === "string" ? safeUi.sortMode : "recent",
    typeFilter: typeof safeUi.typeFilter === "string" ? safeUi.typeFilter : "all",
    statusFilter: typeof safeUi.statusFilter === "string" ? safeUi.statusFilter : "all",
    searchTerm: typeof safeUi.searchTerm === "string" ? safeUi.searchTerm : ""
  };
}

function _normalizeListsUiState(ui) {
  const safeUi = ui && typeof ui === "object" && !Array.isArray(ui) ? ui : {};
  const safeListsViewMode = String(safeUi.listsViewMode || "").trim();

  return {
    visibilityFilter: typeof safeUi.visibilityFilter === "string" ? safeUi.visibilityFilter : "all",
    searchTerm: typeof safeUi.searchTerm === "string" ? safeUi.searchTerm : "",
    listsViewMode: safeListsViewMode === "list" ? "list" : "cards",
    detailSearch: typeof safeUi.detailSearch === "string" ? safeUi.detailSearch : "",
    detailType: typeof safeUi.detailType === "string" ? safeUi.detailType : "all",
    detailStatus: typeof safeUi.detailStatus === "string" ? safeUi.detailStatus : "all"
  };
}

function _normalizeExploreDismissedIds(list) {
  const seen = new Set();

  return (Array.isArray(list) ? list : [])
    .map((entry) => String(entry || "").trim())
    .filter((entry) => {
      if (!entry || seen.has(entry)) return false;
      seen.add(entry);
      return true;
    })
    .slice(0, 500);
}

function _normalizeLibraryCover(item) {
  const cover = String(item?.cover || "").trim().slice(0, 500);
  const source = String(item?.source || "").trim().toLowerCase();
  const id = String(item?.id || "").trim();

  if (
    source === "open_library" &&
    id &&
    /^https:\/\/books\.google\.com\/books\/content(?:\?|$)/i.test(cover)
  ) {
    return `/api/library/${encodeURIComponent(id)}/legacy-cover`;
  }

  return cover;
}

function _getDefaultLibraryStatus(type) {
  return type === "book"
    ? "reading"
    : type === "game"
      ? "playing"
      : type === "serie"
        ? "watching"
        : "watching";
}

function _normalizeLibraryStatus(status, type, progress, fallbackStatus = "") {
  const safeStatus = String(status || "").trim().toLowerCase();
  const safeType = String(type || "").trim().toLowerCase();
  const safeProgress = Number.isFinite(Number(progress))
    ? Math.max(0, Math.min(100, Number(progress)))
    : 0;
  const defaultStatus = _getDefaultLibraryStatus(safeType);

  if (safeProgress >= 100) {
    return "completed";
  }

  if (!safeStatus && safeProgress <= 0 && !fallbackStatus) {
    return "not_started";
  }

  if (!safeStatus) {
    return String(fallbackStatus || defaultStatus).trim() || defaultStatus;
  }

  if (safeProgress <= 0) {
    if (safeStatus === "pending" || safeStatus === "not_started") {
      return "not_started";
    }

    if (safeStatus === "completed") {
      return "not_started";
    }

    if (safeStatus === "in_progress") {
      return defaultStatus;
    }

    if (safeStatus === "watching" || safeStatus === "reading" || safeStatus === "playing") {
      return safeStatus;
    }

    return String(fallbackStatus || defaultStatus).trim() || defaultStatus;
  }

  if (safeStatus === "pending" || safeStatus === "not_started") {
    return defaultStatus;
  }

  if (safeStatus === "in_progress") {
    return defaultStatus;
  }

  if (safeStatus === "watching" || safeStatus === "reading" || safeStatus === "playing") {
    return safeStatus;
  }

  if (safeStatus === "completed") {
    return defaultStatus;
  }

  return String(fallbackStatus || defaultStatus).trim() || defaultStatus;
}

function _hashPassword(password) {
  const normalizedPassword = String(password || "");
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(normalizedPassword, salt, 64).toString("hex");

  return { salt, hash };
}

function _verifyPassword(password, auth) {
  const normalizedPassword = String(password || "");
  const salt = String(auth?.passwordSalt || "");
  const storedHash = String(auth?.passwordHash || "");

  if (!salt || !storedHash) return false;

  const computedHash = crypto.scryptSync(normalizedPassword, salt, 64);
  const storedBuffer = Buffer.from(storedHash, "hex");

  if (storedBuffer.length !== computedHash.length) return false;

  return crypto.timingSafeEqual(storedBuffer, computedHash);
}

function _asyncHandler(handler) {
  return (req, res, next) => {
    Promise.resolve(
      handler(req, res, next)
    ).catch(next);
  };
}

function _sendRateLimitResponse(
  res,
  error,
  retryAfterSeconds
) {
  const normalizedRetryAfterSeconds =
    Math.max(
      1,
      Math.ceil(
        Number(retryAfterSeconds) || 0
      )
    );

  res.set(
    "Retry-After",
    String(normalizedRetryAfterSeconds)
  );

  return res.status(429).json({
    error,
    retryAfterSeconds:
      normalizedRetryAfterSeconds
  });
}

async function _requireAuthAsync(req, res, next) {
  const db = _readDb();

  const userId = getAuthenticatedUserId(
    req.session,
    db.users
  );

  if (userId) {
    req.session.userId = userId;
    next();
    return;
  }

  if (req.session?.userId) {
    try {
      await destroyRequestSession(req);
    } catch (error) {
      console.error(
        "[Auth] stale session cleanup failed",
        {
          code: error?.code || ""
        }
      );
    }

    res.clearCookie(
      SESSION_COOKIE_NAME,
      sessionClearCookieOptions
    );
  }

  res.status(401).json({
    error: "not_authenticated"
  });
}

const _requireAuth = _asyncHandler(
  _requireAuthAsync
);

function _requireModerator(req, res, next) {
  res.set("Cache-Control", "no-store");

  const userId =
    String(req.session?.userId || "");

  if (
    !isModeratorUserId(
      userId,
      ENV.MODERATOR_USER_IDS
    )
  ) {
    return res.status(403).json({
      error: "forbidden"
    });
  }

  return next();
}

function _getUserBucket(db, userId) {
  db.users[userId] = db.users[userId] || {
    profile: null,
    privacy: normalizeProfilePrivacy(),
    library: [],
    lists: [],
    activities: [],
    consumptionHistory: [],
    opinions: [],
    favorites: normalizeFavorites(),
    following: normalizeFollowing(),
    blockedUserIds: normalizeBlockedUserIds(),
    followRequests: normalizeFollowRequests(),
    recommendations: normalizeRecommendations(),
    notifications: [],
    explore: {
      dismissed: []
    },
    ui: {
      explore: _normalizeExploreUiState(),
      library: _normalizeLibraryUiState(),
      lists: _normalizeListsUiState(),
      whatsNew: normalizeWhatsNewUiState()
    }
  };

  db.users[userId].privacy = normalizeProfilePrivacy(
    db.users[userId].privacy
  );

  db.users[userId].library = Array.isArray(db.users[userId].library)
    ? db.users[userId].library
    : [];

  db.users[userId].lists =
    normalizeCollaborativeLists(
      db.users[userId].lists,
      {
        fallbackOwnerUserId: userId
      }
    );

  db.users[userId].activities = Array.isArray(db.users[userId].activities)
    ? db.users[userId].activities
    : [];

  db.users[userId].consumptionHistory = _normalizeConsumptionHistory(
    db.users[userId].consumptionHistory
  );

  db.users[userId].opinions = _normalizeOpinions(
    db.users[userId].opinions
  );

  db.users[userId].favorites = normalizeFavorites(
    db.users[userId].favorites
  );

  db.users[userId].following = normalizeFollowing(
    db.users[userId].following,
    {
      ownerUserId: userId
    }
  );

  db.users[userId].blockedUserIds = normalizeBlockedUserIds(
    db.users[userId].blockedUserIds,
    {
      ownerUserId: userId
    }
  );

  db.users[userId].followRequests = normalizeFollowRequests(
    db.users[userId].followRequests,
    {
      ownerUserId: userId
    }
  );

  db.users[userId].recommendations = normalizeRecommendations(
    db.users[userId].recommendations
  );

  db.users[userId].notifications = _normalizeUserNotificationsList(
    db.users[userId].notifications
  );
  db.users[userId].explore = db.users[userId].explore && typeof db.users[userId].explore === "object"
    ? db.users[userId].explore
    : {};

  db.users[userId].explore.dismissed = _normalizeExploreDismissedIds(
    db.users[userId].explore.dismissed
  );

  db.users[userId].ui = db.users[userId].ui && typeof db.users[userId].ui === "object"
    ? db.users[userId].ui
    : {};

  db.users[userId].ui.explore = _normalizeExploreUiState(db.users[userId].ui.explore);
  db.users[userId].ui.library = _normalizeLibraryUiState(db.users[userId].ui.library);
  db.users[userId].ui.lists = _normalizeListsUiState(db.users[userId].ui.lists);
  db.users[userId].ui.whatsNew = normalizeWhatsNewUiState(
    db.users[userId].ui.whatsNew
  );

  return db.users[userId];
}

// ===== API BASE =====
app.get("/api/health", (req, res) => {
  res.json({ ok: true });
});

function _findFollowTarget(
  users,
  username
) {
  const normalizedUsername =
    normalizePublicUsername(username);

  if (
    !normalizedUsername ||
    !users ||
    typeof users !== "object" ||
    Array.isArray(users)
  ) {
    return null;
  }

  for (const [userId, bucket] of Object.entries(users)) {
    const candidateUsername =
      normalizePublicUsername(
        bucket?.profile?.handle
      );

    if (
      candidateUsername !== normalizedUsername
    ) {
      continue;
    }

    const privacy =
      normalizeProfilePrivacy(
        bucket?.privacy
      );

    if (
      privacy.profileVisibility === "hidden"
    ) {
      return null;
    }

    return {
      userId,
      bucket,
      profileVisibility:
        privacy.profileVisibility
    };
  }

  return null;
}

// Comunidad: búsqueda autenticada de identidades
// públicas, con privacidad y límite por usuario.
app.get(
  "/api/community/users",
  (req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  },
  _requireAuth,
  (req, res) => {
    const db = _readDb();

    const viewerUserId =
      getAuthenticatedUserId(
        req.session,
        db.users
      );

    if (!viewerUserId) {
      return res.status(401).json({
        error: "not_authenticated"
      });
    }

    const rateLimit =
      communitySearchRateLimit.consume(
        viewerUserId
      );

    if (!rateLimit.allowed) {
      return _sendRateLimitResponse(
        res,
        "community_search_rate_limited",
        rateLimit.retryAfterSeconds
      );
    }

    const users = searchCommunityUsers(
      db.users,
      req.query.q,
      {
        viewerUserId
      }
    );

    return res.json({ users });
  }
);

app.get("/api/public/users/:username", (req, res) => {
  res.set("Cache-Control", "no-store");

  const db = _readDb();

  const viewerUserId =
    getAuthenticatedUserId(
      req.session,
      db.users
    );

  const publicProfile =
    getPublicProfileByUsername(
      db.users,
      req.params.username,
      {
        viewerUserId
      }
    );

  if (!publicProfile) {
    return res.status(404).json({
      error: "not_found"
    });
  }

  res.json(publicProfile);
});

app.get(
  "/api/public/users/:username/followers",
  (req, res) => {
    res.set("Cache-Control", "no-store");

    const db = _readDb();

    const viewerUserId =
      getAuthenticatedUserId(
        req.session,
        db.users
      );

    const graph =
      getPublicSocialGraphByUsername(
        db.users,
        req.params.username,
        {
          viewerUserId
        }
      );

    if (!graph) {
      return res.status(404).json({
        error: "not_found"
      });
    }

    if (graph.access !== "full") {
      return res.status(403).json({
        error: "forbidden"
      });
    }

    return res.json({
      followers: graph.followers
    });
  }
);

app.get(
  "/api/public/users/:username/following",
  (req, res) => {
    res.set("Cache-Control", "no-store");

    const db = _readDb();

    const viewerUserId =
      getAuthenticatedUserId(
        req.session,
        db.users
      );

    const graph =
      getPublicSocialGraphByUsername(
        db.users,
        req.params.username,
        {
          viewerUserId
        }
      );

    if (!graph) {
      return res.status(404).json({
        error: "not_found"
      });
    }

    if (graph.access !== "full") {
      return res.status(403).json({
        error: "forbidden"
      });
    }

    return res.json({
      following: graph.following
    });
  }
);

app.get("/api/ready", (req, res) => {
  const readiness =
    checkJsonDatabaseReadiness(
      DB_PATH,
      {
        validate: validateDb
      }
    );

  if (!readiness.ok) {
    return res
      .status(503)
      .json(readiness);
  }

  res.json(readiness);
});

app.post("/api/contact", async (req, res) => {
  const body = req.body || {};

  const name = _normalizeContactName(body.name);
  const email = String(body.email || "").trim().toLowerCase();
  const message = _normalizeContactMessage(body.message);
  const language = body.language === "en" ? "en" : "es";
  const website = String(body.website || "").trim();

  // Campo trampa para bots. Los usuarios reales no lo rellenan.
  if (website) {
    return res.json({ ok: true });
  }

  if (
    name.length < 2 ||
    name.length > 80 ||
    !_isValidContactEmail(email) ||
    message.length < 10 ||
    message.length > 3000
  ) {
    return res.status(400).json({
      error: "invalid_contact_form"
    });
  }

  if (!_consumeContactRateLimit(req.ip)) {
    return res.status(429).json({
      error: "contact_rate_limited"
    });
  }

  try {
    await _sendContactEmail({
      name,
      email,
      message,
      language
    });

    return res.json({ ok: true });
  } catch (error) {
    console.error("[Contact] email delivery failed", {
      code: error?.code || "",
      command: error?.command || "",
      responseCode: error?.responseCode || null,
      missingConfig: error?.missingConfig || []
    });

    return res.status(502).json({
      error: "contact_delivery_failed"
    });
  }
});

// ===== AUTH =====
function _createRegisteredUser(db, {
  email: normalizedEmail,
  name: normalizedName,
  language: safeLanguage,
  passwordSalt: salt,
  passwordHash: hash
}) {
  const userId = _uid();

  db.users[userId] = {
    profile: {
      id: userId,
      email: normalizedEmail,
      name: normalizedName,
      handle: createUniqueAccountHandle(
        db.users,
        normalizedEmail
      ),
      language: safeLanguage,
      theme: "light"
    },
    privacy: normalizeProfilePrivacy(),
    auth: {
      passwordSalt: salt,
      passwordHash: hash,
      authVersion: 1
    },
    library: [],
    lists: [],
    activities: [],
    consumptionHistory: [],
    opinions: [],
    favorites: normalizeFavorites(),
    following: normalizeFollowing(),
    blockedUserIds: normalizeBlockedUserIds(),
    followRequests: normalizeFollowRequests(),
    recommendations: normalizeRecommendations(),
    notifications: [],
    explore: {
      dismissed: []
    },
    ui: {
      explore: _normalizeExploreUiState(),
      library: _normalizeLibraryUiState(),
      lists: _normalizeListsUiState(),
      whatsNew: normalizeWhatsNewUiState(),
      homeOnboarding: {
        version: 1,
        status: "pending"
      }
    }
  };

  return userId;
}

app.post(
  "/api/auth/email-verification/confirm",
  _asyncHandler(async (req, res) => {
    const token = req.body?.token;

    // No registrar tokens ni incluirlos en la respuesta.
    if (
      typeof token !== "string" ||
      !/^[A-Za-z0-9_-]{43}$/.test(token)
    ) {
      return res.status(400).json({
        error: "invalid_or_expired_verification_token"
      });
    }

    let result;

    try {
      result = commitVerifiedRegistration({
        readDb: _readDb,
        writeDb: _writeDb,
        token,
        createUser: (db, registration) =>
          _createRegisteredUser(db, registration)
      });
    } catch (error) {
      console.error("[Auth] verification persistence failed", {
        code: error?.code || "verification_commit_failed"
      });

      return res.status(500).json({
        error: "verification_save_failed"
      });
    }

    if (!result.ok) {
      return res.status(400).json({
        error: "invalid_or_expired_verification_token"
      });
    }

    // La cuenta ya está guardada y el token consumido.
    // Un fallo de correo no puede desactivar la cuenta.
    void _sendWelcomeEmail({
      name: result.name,
      email: result.email,
      language: result.language
    }).catch((error) => {
      console.error("[Auth] welcome email delivery failed", {
        code: error?.code || "welcome_email_delivery_failed",
        responseCode: error?.responseCode || null
      });
    });

    // El usuario debe iniciar sesión después de confirmar.
    return res.json({
      ok: true,
      email: result.email
    });
  })
);

app.post("/api/auth/register", _asyncHandler(async (req, res) => {
  const { email, password, name, language } = req.body || {};
  const safeLanguage = language === "en" ? "en" : "es";

  const validation = validateRegistrationAccount({
    email,
    password,
    name
  });

  if (!validation.ok) {
    return res.status(400).json({
      error: validation.error
    });
  }

  const {
    email: normalizedEmail,
    password: validatedPassword,
    name: normalizedName
  } = validation.value;

  const registrationRateLimit =
    authRateLimits.consumeRegistration({
      ip: req.ip
    });

  if (!registrationRateLimit.allowed) {
    return _sendRateLimitResponse(
      res,
      "registration_rate_limited",
      registrationRateLimit.retryAfterSeconds
    );
  }

  const db = _readDb();

  if (isAccountEmailInUse(db.users, normalizedEmail)) {
    return res.status(409).json({
      error: "email_in_use"
    });
  }

  const { salt, hash } = _hashPassword(validatedPassword);

  // La cuenta y la sesión solo se crean al verificar el correo.
  // Comprobar SMTP antes de guardar ninguna solicitud.
  try {
    _getMailTransporter();
  } catch (error) {
    console.error("[Auth] verification mail unavailable", {
      code: error?.code || "mail_not_configured"
    });

    return res.status(503).json({
      error: "verification_email_unavailable"
    });
  }

  let pending;

  try {
    pending = createPendingRegistration({
      db,
      email: normalizedEmail,
      name: normalizedName,
      language: safeLanguage,
      passwordSalt: salt,
      passwordHash: hash
    });
  } catch (error) {
    if (error?.code === "email_in_use") {
      return res.status(409).json({ error: "email_in_use" });
    }

    if (error?.code === "verification_pending") {
      return res.status(409).json({
        error: "verification_pending"
      });
    }

    console.error("[Auth] pending registration rejected", {
      code: error?.code || "invalid_pending_registration"
    });

    return res.status(500).json({
      error: "registration_save_failed"
    });
  }

  try {
    _writeDb(db);
  } catch (error) {
    console.error("[Auth] pending registration persistence failed", {
      code: error?.code || "registration_save_failed"
    });

    return res.status(500).json({
      error: "registration_save_failed"
    });
  }

  try {
    await _sendEmailVerificationEmail({
      name: normalizedName,
      email: normalizedEmail,
      language: safeLanguage,
      token: pending.token
    });
  } catch (error) {
    console.error("[Auth] verification mail delivery failed", {
      code: error?.code || "verification_delivery_failed",
      command: error?.command || "",
      responseCode: error?.responseCode || null
    });

    // Eliminar solo la solicitud de esta petición.
    // No modificar usuarios ni otras solicitudes pendientes.
    try {
      const currentDb = _readDb();

      if (
        currentDb.pendingRegistrations &&
        Object.hasOwn(
          currentDb.pendingRegistrations,
          pending.requestId
        )
      ) {
        delete currentDb.pendingRegistrations[pending.requestId];
        _writeDb(currentDb);
      }
    } catch (cleanupError) {
      console.error("[Auth] pending registration cleanup failed", {
        code: cleanupError?.code || "registration_cleanup_failed"
      });
    }

    return res.status(503).json({
      error: "verification_email_unavailable"
    });
  }

  return res.status(202).json({
    ok: true,
    verificationRequired: true
  });
}));

app.post(
  "/api/auth/password-reset/request",
  _asyncHandler(async (req, res) => {
    const emailValidation =
      validateAccountEmail(
        req.body?.email
      );

    if (!emailValidation.ok) {
      return res.status(400).json({
        error: emailValidation.error
      });
    }

    const normalizedEmail =
      emailValidation.value;

    const resetRateLimit =
      authRateLimits.consumePasswordResetRequest({
        ip: req.ip,
        email: normalizedEmail
      });

    if (!resetRateLimit.allowed) {
      return _sendRateLimitResponse(
        res,
        "password_reset_request_rate_limited",
        resetRateLimit.retryAfterSeconds
      );
    }

    const genericResponse = {
      ok: true
    };

    const db = _readDb();

    const found =
      Object.entries(db.users).find(
        ([, userBucket]) =>
          String(
            userBucket?.profile?.email || ""
          )
            .trim()
            .toLowerCase() ===
          normalizedEmail
      );

    if (!found) {
      return res.json(
        genericResponse
      );
    }

    const [, userBucket] = found;

    const recovery =
      createPasswordResetToken();

    try {
      storePasswordResetChallenge(
        userBucket,
        recovery
      );

      _writeDb(db);
    } catch (error) {
      console.error(
        "[Auth] password reset persistence failed",
        {
          code: error?.code || ""
        }
      );

      return res.json(
        genericResponse
      );
    }

    void _sendPasswordResetEmail({
      name:
        userBucket?.profile?.name || "",
      email: normalizedEmail,
      language:
        userBucket?.profile?.language ===
        "en"
          ? "en"
          : "es",
      token: recovery.token
    }).catch((error) => {
      console.error(
        "[Auth] password reset email delivery failed",
        {
          code: error?.code || "",
          command: error?.command || "",
          responseCode:
            error?.responseCode || null,
          missingConfig:
            error?.missingConfig || []
        }
      );
    });

    return res.json(
      genericResponse
    );
  })
);

app.post(
  "/api/auth/password-reset/confirm",
  _asyncHandler(async (req, res) => {
    const resetRateLimit =
      authRateLimits.consumePasswordResetConfirm({
        ip: req.ip
      });

    if (!resetRateLimit.allowed) {
      return _sendRateLimitResponse(
        res,
        "password_reset_confirm_rate_limited",
        resetRateLimit.retryAfterSeconds
      );
    }

    const token =
      String(req.body?.token || "").trim();

    const passwordValidation =
      validateRegistrationPassword(
        req.body?.password
      );

    if (!passwordValidation.ok) {
      return res.status(400).json({
        error: passwordValidation.error
      });
    }

    const db = _readDb();

    const userId =
      findPasswordResetUserId(
        db.users,
        token
      );

    if (!userId) {
      return res.status(400).json({
        error:
          "invalid_or_expired_reset_token"
      });
    }

    const userBucket =
      db.users[userId];

    const { salt, hash } =
      _hashPassword(
        passwordValidation.value
      );

    try {
      applyPasswordCredentialReset(
        userBucket,
        {
          passwordSalt: salt,
          passwordHash: hash
        }
      );

      _writeDb(db);
    } catch (error) {
      console.error(
        "[Auth] password reset confirmation failed",
        {
          code: error?.code || ""
        }
      );

      return res.status(500).json({
        error: "password_reset_save_failed"
      });
    }

    return res.json({
      ok: true
    });
  })
);

app.post("/api/auth/login", _asyncHandler(async (req, res) => {
  const { email, password } = req.body || {};
  const normalizedEmail = String(email || "").trim().toLowerCase();

  if (!normalizedEmail || !password) {
    return res.status(400).json({ error: "missing_fields" });
  }

  const loginAttempt = {
    ip: req.ip,
    email: normalizedEmail
  };

  const loginRateLimit =
    authRateLimits.checkLogin(
      loginAttempt
    );

  if (!loginRateLimit.allowed) {
    return _sendRateLimitResponse(
      res,
      "login_rate_limited",
      loginRateLimit.retryAfterSeconds
    );
  }

  const db = _readDb();
  const found = Object.entries(db.users).find(([, u]) =>
    String(u?.profile?.email || "").trim().toLowerCase() === normalizedEmail
  );

  if (!found) {
    authRateLimits.consumeLoginFailure(
      loginAttempt
    );

    return res.status(401).json({
      error: "invalid_credentials"
    });
  }

  const [userId, userBucket] = found;
  const isValidPassword = _verifyPassword(password, userBucket?.auth);

  if (!isValidPassword) {
    authRateLimits.consumeLoginFailure(
      loginAttempt
    );

    return res.status(401).json({
      error: "invalid_credentials"
    });
  }

  try {
    await regenerateAuthenticatedSession(
      req,
      userId,
      userBucket?.auth?.authVersion ?? 1
    );
  } catch (error) {
    console.error(
      "[Auth] login session failed",
      {
        code: error?.code || ""
      }
    );

    return res.status(500).json({
      error: "session_save_failed"
    });
  }

  authRateLimits.resetLoginAccount(
    loginAttempt
  );

  res.json({
    user: userBucket.profile
  });
}));

app.post("/api/auth/logout", _asyncHandler(async (req, res) => {
  try {
    await destroyRequestSession(req);
  } catch (error) {
    console.error(
      "[Auth] logout session failed",
      {
        code: error?.code || ""
      }
    );

    return res.status(500).json({
      error: "logout_failed"
    });
  }

  res.clearCookie(
    SESSION_COOKIE_NAME,
    sessionClearCookieOptions
  );

  res.json({
    ok: true
  });
}));

app.get("/api/auth/me", _requireAuth, (req, res) => {
  const db = _readDb();
  const bucket = db.users[req.session.userId];

  res.json({
    user: bucket.profile
  });
});

// ===== EXPLORE =====

function _normalizeExploreQueryText(value) {
  return String(value || "").trim().toLowerCase();
}

function _tokenizeExploreQuery(value) {
  return _normalizeExploreQueryText(value).split(/\s+/).filter(Boolean);
}

function _scoreExploreSearchItem(item, query) {
  const q = _normalizeExploreQueryText(query);
  if (!q) return 0;

  const localizedTitle = _normalizeExploreQueryText(item?.title);
  const originalTitle = _normalizeExploreQueryText(item?.originalTitle);
  const rawTokens = _tokenizeExploreQuery(q);

  const scoreTitleVariant = (candidate) => {
    if (!candidate) return -1;

    if (candidate === q) return 1000;
    if (candidate.startsWith(q)) return 800;
    if (candidate.includes(q)) return 600;

    const candidateWords = candidate.split(/\s+/).filter(Boolean);
    const matchedTokens = rawTokens.filter((token) =>
      candidateWords.includes(token)
    ).length;

    return (
      matchedTokens * 100 -
      Math.max(0, candidateWords.length - rawTokens.length)
    );
  };

  const title =
    [localizedTitle, originalTitle]
      .filter(Boolean)
      .sort(
        (first, second) =>
          scoreTitleVariant(second) - scoreTitleVariant(first)
      )[0] || "";

  const author = _normalizeExploreQueryText(item?.meta?.author);
  const summary = _normalizeExploreQueryText(item?.summary);
  const ignoredSearchTokens = new Set([
    "y",
    "e",
    "el",
    "la",
    "los",
    "las",
    "de",
    "del",
    "the",
    "and",
    "of"
  ]);

  const cleanedTokens = rawTokens.filter((token, index) => {
    if (ignoredSearchTokens.has(token)) return false;
    if (token.length === 1 && index === rawTokens.length - 1) return false;
    return true;
  });

  const tokens = cleanedTokens.length ? cleanedTokens : rawTokens;
  const titleWords = title.split(/\s+/).filter(Boolean);

  const normalizedTitle = title;
  const normalizedQuery = q;

  // match fuerte tipo franquicia
  const isStrongFranchiseMatch =
    normalizedTitle.startsWith(normalizedQuery) ||
    normalizedTitle.includes(` ${normalizedQuery}`) ||
    normalizedTitle.includes(`${normalizedQuery}:`);

  // HARD FILTER para queries de 1 palabra (evitar ruido tipo "Zelda película random")
  if (tokens.length === 1) {
    const token = tokens[0];

    const escapedToken = token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

    const isExact = title === token;
    const startsWith = title.startsWith(token + " ");
    const containsStrong = new RegExp(`(^|\\s)${escapedToken}(\\s|$)`).test(title);

    if (!isExact && !startsWith && !containsStrong) {
      return 0;
    }

    const isVeryShortQuery = token.length <= 2;

    if (isVeryShortQuery) {
      const isStandaloneWord = new RegExp(`^${escapedToken}$`).test(title);
      const isKnownPattern = new RegExp(`^${escapedToken}[:\\-–—]`).test(title);
      const isStrongStart = title.startsWith(token + " ");

      if (!isStandaloneWord && !isStrongStart && !isKnownPattern) {
        return 0;
      }
    }
  }

  const matchedTitleTokens = tokens.filter((token) => titleWords.includes(token));

  const missingTitleTokens = tokens.filter((token) => !titleWords.includes(token));

  // HARD FILTER: require at least one strong title token match
  if (tokens.length > 1 && matchedTitleTokens.length === 0) {
    return 0;
  }

  const titleStartsWithQuery = title.startsWith(q);
  const titleEqualsQuery = title === q;
  const escapedQuery = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const titleContainsQuery = new RegExp(`(^|\\s)${escapedQuery}(\\s|$)`).test(title);

  const isSingleTokenCanonicalFranchise =
    tokens.length === 1 &&
    new RegExp(`\\b(?:the\\s+legend\\s+of|the)\\s+${escapedQuery}(?:\\b|:)`).test(title);

  const suffixAfterPrefix = titleStartsWithQuery ? title.slice(q.length).trim() : "";

  const derivativePattern =
    /\b(?:vol\.?|volume|tomo|book|gu[ií]a|guide|strategy|artbook|art\s*book|comic|manga|novel|novela|season|temporada|episode|episodio|part|parte|chapter|cap[ií]tulo|collection|complete\s+collection|bundle|dlc|soundtrack|ost|expansion|remaster|remastered|definitive|edition|deluxe|ultimate|gold|goty|ii|iii|iv|v|\d+)\b/i;

  const isDerivativeEdition = Boolean(
    suffixAfterPrefix && /^(?:[:\-–—]|\()/.test(suffixAfterPrefix) && derivativePattern.test(suffixAfterPrefix)
  );

  const hasDerivativeSignalsAnywhere =
    derivativePattern.test(title) && !titleEqualsQuery && !titleStartsWithQuery;

  let score = 0;

  // CORE ENTITY CONFIDENCE
  let coreMatchConfidence = 0;

  if (tokens.length > 0) {
    const coverage = matchedTitleTokens.length / tokens.length;

    if (coverage === 1) {
      coreMatchConfidence += tokens.length === 1 ? 30 : 120;
    } else if (coverage >= 0.75) {
      coreMatchConfidence += 60;
    }
  }

  // penalizar SOLO si claramente es derivado / ruido
  const extraWords = title.split(/\s+/).slice(tokens.length);

  if (
    extraWords.length > 0 &&
    extraWords.every((w) =>
      /^(guide|analysis|review|recap|summary|explained|ending|theory|collection|edition)$/i.test(w)
    )
  ) {
    coreMatchConfidence -= 80;
  }

  const strongDerivativePattern =
    /\b(?:logic|explained|analysis|review|recap|summary|ending|theory|breakdown|easter\s*eggs|facts)\b/i;

  if (strongDerivativePattern.test(title)) {
    score -= 300;
    coreMatchConfidence -= 120;
  }

  score += coreMatchConfidence;

  if (isStrongFranchiseMatch) {
    score += 400;
  }

  if (isSingleTokenCanonicalFranchise) {
    score += 260;
  }

  // EXACT MATCH DOMINANTE
  if (titleEqualsQuery) {
    score += tokens.length === 1 ? 40 : 1000;
  } else if (titleStartsWithQuery) {
    score += tokens.length === 1 ? 80 : 220;
  } else if (titleContainsQuery) {
    score += 60;
  }

  // COBERTURA COMPLETA DEL QUERY EN TITLE
  if (tokens.length > 0 && matchedTitleTokens.length === tokens.length) {
    score += tokens.length === 1 ? 60 : 220;
  } else if (matchedTitleTokens.length >= Math.max(1, tokens.length - 1)) {
    score += 70;
  }

  // PENALIZAR MATCHES PARCIALES
  if (missingTitleTokens.length > 0) {
    score -= missingTitleTokens.length * 40;
  }

  for (const token of tokens) {
    if (titleWords.includes(token)) {
      score += tokens.length === 1 ? 6 : 14;
    }
    if (author.includes(token)) score += 4;
    if (summary.includes(token)) score += 1;
  }

  // CANONICAL BOOST:
  // si empieza por la query y no parece una edición/derivado, se impulsa mucho
  if (titleStartsWithQuery && !suffixAfterPrefix) {
    score += 140;
  } else if (titleStartsWithQuery && !isDerivativeEdition) {
    score += 70;
  }

  // PENALIZACIONES DE DERIVADOS / RUIDO
  if (isDerivativeEdition) {
    score -= 140;
  }

  if (hasDerivativeSignalsAnywhere) {
    score -= 60;
  }

  if (item?.cover) score += 6;
  if (item?.summary) score += 3;

  // BALANCE REAL DE PROVIDERS
  if (item?.source === "tmdb") {
    score += 8;
  } else if (item?.source === "rawg") {
    score += 5;
  } else if (item?.source === "open_library") {
    score += 1;
  }

  const popularity = Number(item?.meta?.popularity || 0);
  const rating = Number(item?.meta?.rating || 0);
  const ratingCount = Number(item?.meta?.ratingCount || 0);

  if (item?.source === "tmdb") {
    score += Math.min(18, Math.floor(Math.log10(Math.max(1, popularity))) * 6);
    score += Math.min(12, Math.floor(Math.log10(Math.max(1, ratingCount))) * 4);
  }

  if (item?.source === "rawg") {
    if (rating >= 4) score += 12;
    else if (rating >= 3.5) score += 8;

    score += Math.min(20, Math.floor(Math.log10(Math.max(1, ratingCount))) * 5);
  }

  if (item?.source === "open_library") {
    score += Math.min(8, Math.floor(Math.log10(Math.max(1, ratingCount))) * 3);
  }

  // TYPE INTENT BOOST (solo cuando la query lo indica de verdad)

  let typeIntent = null;

  if (q.includes("game") || q.includes("videojuego") || q.includes("elden") || q.includes("witcher 3")) {
    typeIntent = "game";
  } else if (q.includes("book") || q.includes("novel") || q.includes("libro")) {
    typeIntent = "book";
  } else if (q.includes("serie") || q.includes("series") || q.includes("tv") || q.includes("show")) {
    typeIntent = "serie";
  } else if (q.includes("movie") || q.includes("film") || q.includes("pelicula") || q.includes("película")) {
    typeIntent = "pelicula";
  }

  if (typeIntent === "pelicula") {
    if (item.type === "pelicula") score += 8;
    if (item.type === "serie") score += 4;
    if (item.type === "game") score -= 3;
  }

  if (typeIntent === "serie") {
    if (item.type === "serie") score += 10;
    if (item.type === "pelicula") score += 3;
    if (item.type === "game") score -= 3;
  }

  if (typeIntent === "game") {
    if (item.type === "game") score += 10;
    if (item.type === "pelicula" || item.type === "serie") score -= 3;
  }

  if (typeIntent === "book") {
    if (item.type === "book") score += 8;
  }

  return score;
}

function _rankAndMixExploreItems(
  query,
  tmdbItems = [],
  openLibraryItems = [],
  rawgItems = []
) {
  const seen = new Set();

  const deduped = [...tmdbItems, ...openLibraryItems, ...rawgItems].filter((item) => {
    const key = buildExploreDedupKey(item);

    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  const ranked = deduped
    .map((item) => ({
      ...item,
      __score: _scoreExploreSearchItem(item, query)
    }))
    .filter((item) => item.__score > 0)
    .sort((a, b) => {
      if (b.__score !== a.__score) return b.__score - a.__score;

      const yearA = Number(a?.meta?.year || 0);
      const yearB = Number(b?.meta?.year || 0);
      if (yearB !== yearA) return yearB - yearA;

      const coverA = Number(Boolean(a?.cover));
      const coverB = Number(Boolean(b?.cover));
      if (coverB !== coverA) return coverB - coverA;

      return String(a?.title || "").localeCompare(String(b?.title || ""), "es", {
        sensitivity: "base"
      });
    });

  const mixed = [];
  const pool = [...ranked];

  while (pool.length) {
    const lastSource = mixed[mixed.length - 1]?.source || null;
    const prevSource = mixed[mixed.length - 2]?.source || null;
    const blockedSource = lastSource && lastSource === prevSource ? lastSource : null;

    let pickIndex = 0;

    if (blockedSource) {
      const alternativeIndex = pool.findIndex((item) => item.source !== blockedSource);
      if (alternativeIndex >= 0) pickIndex = alternativeIndex;
    }

    mixed.push(pool.splice(pickIndex, 1)[0]);
  }

  return mixed.slice(0, 30).map(({ __score, ...item }) => item);
}

const EXPLORE_FEED = [
  {
    eid: "quacker_seed:serie:ex_001",
    source: "quacker_seed",
    externalId: "ex_001",
    type: "serie",
    title: "Shogun",
    releaseDate: "2024-02-27",
    summary: "Drama histórico con estética muy cuidada y ritmo contenido."
  },
  {
    eid: "quacker_seed:pelicula:ex_002",
    source: "quacker_seed",
    externalId: "ex_002",
    type: "pelicula",
    title: "Dune: Part Two",
    releaseDate: "2024-03-01",
    summary: "Ciencia ficción épica, gran escala y producción muy sólida."
  },
  {
    eid: "quacker_seed:book:ex_003",
    source: "quacker_seed",
    externalId: "ex_003",
    type: "book",
    title: "Project Hail Mary",
    releaseDate: "2021-05-04",
    summary: "Ciencia ficción accesible, humor y misterio científico.",
    cover: "https://covers.openlibrary.org/b/olid/OL34156823M-L.jpg?default=false"
  },
  {
    eid: "quacker_seed:game:ex_004",
    source: "quacker_seed",
    externalId: "ex_004",
    type: "game",
    title: "Baldur's Gate 3",
    releaseDate: "2023-08-03",
    summary: "RPG enorme, decisiones con impacto y combate por turnos pulido."
  },
  {
    eid: "quacker_seed:serie:ex_005",
    source: "quacker_seed",
    externalId: "ex_005",
    type: "serie",
    title: "Arcane",
    releaseDate: "2021-11-06",
    summary: "Animación premium, música potente y narrativa muy emocional."
  },
  {
    eid: "quacker_seed:pelicula:ex_006",
    source: "quacker_seed",
    externalId: "ex_006",
    type: "pelicula",
    title: "Spider-Man: Across the Spider-Verse",
    releaseDate: "2023-06-02",
    summary: "Animación experimental, ritmo alto y diseño visual increíble."
  },
  {
    eid: "quacker_seed:serie:ex_007",
    source: "quacker_seed",
    externalId: "ex_007",
    type: "serie",
    title: "Severance",
    releaseDate: "2022-02-18",
    summary: "Thriller corporativo con misterio y una identidad visual muy marcada."
  },
  {
    eid: "quacker_seed:serie:ex_008",
    source: "quacker_seed",
    externalId: "ex_008",
    type: "serie",
    title: "The Bear",
    releaseDate: "2022-06-23",
    summary: "Cocina, caos y personajes intensos con ritmo rápido."
  },
  {
    eid: "quacker_seed:serie:ex_009",
    source: "quacker_seed",
    externalId: "ex_009",
    type: "serie",
    title: "Silo",
    releaseDate: "2023-05-05",
    summary: "Ciencia ficción con misterio, mundo cerrado y tensión creciente."
  },
  {
    eid: "quacker_seed:serie:ex_010",
    source: "quacker_seed",
    externalId: "ex_010",
    type: "serie",
    title: "The Last of Us",
    releaseDate: "2023-01-15",
    summary: "Drama postapocalíptico con foco en relación y supervivencia."
  },
  {
    eid: "quacker_seed:pelicula:ex_011",
    source: "quacker_seed",
    externalId: "ex_011",
    type: "pelicula",
    title: "Oppenheimer",
    releaseDate: "2023-07-21",
    summary: "Biografía densa con gran montaje y tensión sostenida."
  },
  {
    eid: "quacker_seed:pelicula:ex_012",
    source: "quacker_seed",
    externalId: "ex_012",
    type: "pelicula",
    title: "Poor Things",
    releaseDate: "2023-12-08",
    summary: "Fábula surreal con estética potente y humor oscuro."
  },
  {
    eid: "quacker_seed:pelicula:ex_013",
    source: "quacker_seed",
    externalId: "ex_013",
    type: "pelicula",
    title: "The Zone of Interest",
    releaseDate: "2023-12-15",
    summary: "Terror cotidiano contado desde la distancia y el sonido."
  },
  {
    eid: "quacker_seed:pelicula:ex_014",
    source: "quacker_seed",
    externalId: "ex_014",
    type: "pelicula",
    title: "Past Lives",
    releaseDate: "2023-06-02",
    summary: "Drama íntimo sobre decisiones, tiempo y conexiones."
  },
  {
    eid: "quacker_seed:pelicula:ex_015",
    source: "quacker_seed",
    externalId: "ex_015",
    type: "pelicula",
    title: "Barbie",
    releaseDate: "2023-07-21",
    summary: "Comedia y sátira con diseño de producción muy cuidado."
  },
  {
    eid: "quacker_seed:book:ex_016",
    source: "quacker_seed",
    externalId: "ex_016",
    type: "book",
    title: "The Three-Body Problem",
    releaseDate: "2008-01-01",
    summary: "Ciencia ficción de ideas grandes, escala histórica y misterio.",
    cover: "https://covers.openlibrary.org/b/olid/OL31898458M-L.jpg?default=false"
  },
  {
    eid: "quacker_seed:book:ex_017",
    source: "quacker_seed",
    externalId: "ex_017",
    type: "book",
    title: "Klara and the Sun",
    releaseDate: "2021-03-02",
    summary: "Reflexión suave sobre humanidad, amor y observación.",
    cover: "https://covers.openlibrary.org/b/olid/OL31860818M-L.jpg?default=false"
  },
  {
    eid: "quacker_seed:book:ex_018",
    source: "quacker_seed",
    externalId: "ex_018",
    type: "book",
    title: "Tomorrow, and Tomorrow, and Tomorrow",
    releaseDate: "2022-07-05",
    summary: "Amistad, creatividad y videojuegos como hilo emocional."
  },
  {
    eid: "quacker_seed:book:ex_019",
    source: "quacker_seed",
    externalId: "ex_019",
    type: "book",
    title: "The Name of the Wind",
    releaseDate: "2007-03-27",
    summary: "Fantasía con narrador carismático y mundo muy detallado."
  },
  {
    eid: "quacker_seed:book:ex_020",
    source: "quacker_seed",
    externalId: "ex_020",
    type: "book",
    title: "Atomic Habits",
    releaseDate: "2018-10-16",
    summary: "Hábitos y sistemas con enfoque práctico y simple."
  },
  {
    eid: "quacker_seed:game:ex_021",
    source: "quacker_seed",
    externalId: "ex_021",
    type: "game",
    title: "Hades",
    releaseDate: "2020-09-17",
    summary: "Roguelite ágil con narrativa integrada y combate muy pulido."
  },
  {
    eid: "quacker_seed:game:ex_022",
    source: "quacker_seed",
    externalId: "ex_022",
    type: "game",
    title: "Elden Ring",
    releaseDate: "2022-02-25",
    summary: "Exploración libre, combate exigente y mundo enorme."
  },
  {
    eid: "quacker_seed:game:ex_023",
    source: "quacker_seed",
    externalId: "ex_023",
    type: "game",
    title: "Cyberpunk 2077",
    releaseDate: "2020-12-10",
    summary: "RPG urbano con narrativa y estilo visual muy marcados."
  },
  {
    eid: "quacker_seed:game:ex_024",
    source: "quacker_seed",
    externalId: "ex_024",
    type: "game",
    title: "The Legend of Zelda: Tears of the Kingdom",
    releaseDate: "2023-05-12",
    summary: "Creatividad, exploración y sistemas emergentes a gran escala."
  },
  {
    eid: "quacker_seed:game:ex_025",
    source: "quacker_seed",
    externalId: "ex_025",
    type: "game",
    title: "Disco Elysium",
    releaseDate: "2019-10-15",
    summary: "RPG narrativo con decisiones, diálogos y tono único."
  },
  {
    eid: "quacker_seed:serie:ex_026",
    source: "quacker_seed",
    externalId: "ex_026",
    type: "serie",
    title: "True Detective",
    releaseDate: "2014-01-12",
    summary: "Investigación oscura, atmósfera densa y personajes complejos."
  }
];

app.get("/api/explore", _requireAuth, async (req, res) => {
 res.set("Cache-Control", "no-store");

 const clientAbortController = new AbortController();

 const abortClientWork = () => {
   if (
     !res.writableEnded &&
     !clientAbortController.signal.aborted
   ) {
     clientAbortController.abort(
       new DOMException(
         "Client disconnected",
         "AbortError"
       )
     );
   }
 };

 req.once("aborted", abortClientWork);
 res.once("close", abortClientWork);

 const q = String(req.query.q || "").trim();
 const type = String(req.query.type || "").trim().toLowerCase();
 const sort = String(req.query.sort || "").trim().toLowerCase();
 const limit =
 Number.isFinite(Number(req.query.limit)) && Number(req.query.limit) > 0
 ? Number(req.query.limit)
 : 0;

 try {
  if (q) {
const gameSearchPromise = searchRawg(q, { timeoutMs: 1500 })
  .catch(async (error) => {
    logProviderFailure("rawg", "search", error);

    try {
      return await searchWikipediaGames(q);
    } catch (fallbackError) {
      logProviderFailure(
        "wikipedia_game",
        "search_fallback",
        fallbackError
      );

      return buildExploreFallbackItems(
        EXPLORE_FEED,
        {
          query: q,
          type: "game"
        }
      );
    }
  });

const [tmdbResult, openLibraryResult, rawgResult] = await Promise.allSettled([
  searchTmdb(q),
  searchOpenLibrary(q, {
    timeoutMs: 8000,
    signal: clientAbortController.signal
  }),
  gameSearchPromise
]);

if (tmdbResult.status === "rejected") {
  logProviderFailure("tmdb", "search", tmdbResult.reason);
}

if (openLibraryResult.status === "rejected") {
  logProviderFailure(
    "open_library",
    "search",
    openLibraryResult.reason
  );
}

const tmdbItems =
  tmdbResult.status === "fulfilled" && Array.isArray(tmdbResult.value)
    ? tmdbResult.value
    : [];

const openLibraryItems =
  openLibraryResult.status === "fulfilled" &&
  Array.isArray(openLibraryResult.value)
    ? openLibraryResult.value
    : buildExploreFallbackItems(EXPLORE_FEED, {
        query: q,
        type: "book"
      });

const rawgItems =
  rawgResult.status === "fulfilled" &&
  Array.isArray(rawgResult.value)
    ? rawgResult.value
    : buildExploreFallbackItems(EXPLORE_FEED, {
        query: q,
        type: "game"
      });

  let rankedItems = _rankAndMixExploreItems(q, tmdbItems, openLibraryItems, rawgItems);

  if (type) {
    rankedItems = rankedItems.filter((item) => String(item?.type || "").trim() === type);
  }

  if (limit > 0) {
    rankedItems = rankedItems.slice(0, limit);
  }
  return res.json({ items: rankedItems });
 }

 if (sort === "weekly") {
  const weeklyLimit = limit > 0 ? limit : 3;

  if (type === "serie" || type === "pelicula") {
    try {
      const items =
        await getWeeklyTrendingTmdbByType(
          type,
          weeklyLimit
        );

      return res.json({ items });
    } catch (error) {
      logProviderFailure(
        "tmdb",
        type === "serie"
          ? "weekly_series"
          : "weekly_movies",
        error
      );

      return res.status(error?.status || 500).json({
        error: error?.message || "explore_fetch_failed"
      });
    }
  }

  if (type === "game") {
    try {
      const items = await getWeeklyFeaturedRawg(weeklyLimit);
      return res.json({ items });
    } catch (error) {
      logProviderFailure("rawg", "weekly", error);

      const items = buildExploreFallbackItems(
        EXPLORE_FEED,
        {
          type: "game",
          limit: weeklyLimit
        }
      );

      return res.json({ items });
    }
  }

  if (type === "book") {
    try {
      const items = await getWeeklyFeaturedOpenLibrary(
        weeklyLimit
      );

      return res.json({ items });
    } catch (error) {
      logProviderFailure(
        "open_library",
        "weekly",
        error
      );

      const items = buildExploreFallbackItems(
        EXPLORE_FEED,
        {
          type: "book",
          limit: weeklyLimit
        }
      );

      return res.json({ items });
    }
  }

  const [seriesResult, moviesResult, booksResult, gamesResult] = await Promise.allSettled([
  getWeeklyTrendingTmdbByType("serie", weeklyLimit),
  getWeeklyTrendingTmdbByType("pelicula", weeklyLimit),
  getWeeklyFeaturedOpenLibrary(weeklyLimit),
  getWeeklyFeaturedRawg(weeklyLimit)
  ]);

  if (seriesResult.status === "rejected") {
    logProviderFailure(
      "tmdb",
      "weekly_series",
      seriesResult.reason
    );
  }

  if (moviesResult.status === "rejected") {
    logProviderFailure(
      "tmdb",
      "weekly_movies",
      moviesResult.reason
    );
  }

  if (booksResult.status === "rejected") {
    logProviderFailure(
      "open_library",
      "weekly",
      booksResult.reason
    );
  }

  if (gamesResult.status === "rejected") {
    logProviderFailure(
      "rawg",
      "weekly",
      gamesResult.reason
    );
  }

  const items = [
  ...(seriesResult.status === "fulfilled" ? seriesResult.value : []),
  ...(moviesResult.status === "fulfilled" ? moviesResult.value : []),
  ...(booksResult.status === "fulfilled"
    ? booksResult.value
    : buildExploreFallbackItems(EXPLORE_FEED, {
        type: "book",
        limit: weeklyLimit
      })),
  ...(gamesResult.status === "fulfilled"
    ? gamesResult.value
    : buildExploreFallbackItems(EXPLORE_FEED, {
        type: "game",
        limit: weeklyLimit
      }))
  ];

  return res.json({ items });
 }

  return res.json({ items: [] });

 } catch (err) {

 console.error("GET /api/explore error", err);

 return res.status(err?.status || 500).json({

 error: err?.message || "explore_fetch_failed"

 });

 }

});

app.get("/api/explore/item/:source/:type/:externalId/season/:seasonNumber", _requireAuth, async (req, res) => {
  const source = String(req.params.source || "").trim().toLowerCase();
  const type = String(req.params.type || "").trim().toLowerCase();
  const externalId = String(req.params.externalId || "").trim();
  const seasonNumber = Math.max(1, Number(req.params.seasonNumber || 0) || 0);

  try {
    if (source === "tmdb" && type === "serie") {
      const season = await getTmdbSeasonDetail({ externalId, seasonNumber });
      return res.json(season);
    }

    return res.status(400).json({ error: "unsupported_season_source" });
  } catch (err) {
    logProviderFailure(
      "tmdb",
      "season_detail",
      err
    );
    return res.status(err?.status || 500).json({
      error: err?.message || "explore_season_detail_failed"
    });
  }
});

app.get("/api/explore/item/:source/:type/:externalId/lifecycle", _requireAuth, async (req, res) => {
  const source = String(req.params.source || "").trim().toLowerCase();
  const type = String(req.params.type || "").trim().toLowerCase();
  const externalId = String(req.params.externalId || "").trim();

  try {
    if (source === "tmdb" && type === "serie") {
      const lifecycle = await getTmdbSeriesLifecycle({
        externalId
      });

      return res.json(lifecycle);
    }

    return res.status(400).json({
      error: "unsupported_lifecycle_source"
    });
  } catch (err) {
    logProviderFailure(
      source,
      "series_lifecycle",
      err
    );

    return res.status(err?.status || 500).json({
      error:
        err?.message ||
        "explore_series_lifecycle_failed"
    });
  }
});

app.get("/api/explore/item/:source/:type/:externalId", _requireAuth, async (req, res) => {
  const source = String(req.params.source || "").trim().toLowerCase();
  const type = String(req.params.type || "").trim().toLowerCase();
  const externalId = String(req.params.externalId || "").trim();

  try {
    if (source === "tmdb") {
      const item = await getTmdbDetail({ type, externalId });
      return res.json(item);
    }

    if (source === "open_library") {
      const item = await getOpenLibraryBookDetail(externalId);
      return res.json(item);
    }

    if (source === "rawg") {
      const item = await getRawgDetail(externalId);
      return res.json(item);
    }

    if (
      source === "wikipedia_game" &&
      type === "game"
    ) {
      const item =
        await getWikipediaGameDetail(externalId);

      return res.json(item);
    }

    return res.status(400).json({ error: "unsupported_source" });
  } catch (err) {
    logProviderFailure(
      source,
      "detail",
      err
    );
    return res.status(err?.status || 500).json({
      error: err?.message || "explore_detail_failed"
    });
  }
});

// ===== USER (mínimo) =====
app.get("/api/user", _requireAuth, (req, res) => {
  const db = _readDb();
  const bucket = _getUserBucket(db, req.session.userId);
  res.json(bucket.profile);
});

app.patch("/api/user", _requireAuth, (req, res) => {
  const patch = req.body || {};

  if (Object.keys(patch).length === 0) {
    return res.status(400).json({ error: "empty_patch" });
  }

  const allowedFields = new Set([
    "name",
    "handle",
    "email",
    "language",
    "bio",
    "avatar",
    "theme",
    "lastStreakNotified"
  ]);

  const safePatch = {};

  for (const key of Object.keys(patch)) {
    if (allowedFields.has(key)) {
      safePatch[key] = patch[key];
    }
  }

  if (Object.keys(safePatch).length === 0) {
    return res.status(400).json({ error: "empty_patch" });
  }

  if (Object.prototype.hasOwnProperty.call(safePatch, "name")) {
    const nameValidation = validateAccountName(safePatch.name);

    if (!nameValidation.ok) {
      return res.status(400).json({
        error: nameValidation.error
      });
    }

    safePatch.name = nameValidation.value;
  }

  if (Object.prototype.hasOwnProperty.call(safePatch, "handle")) {
    let safeHandle = String(safePatch.handle || "").trim();
    if (!safeHandle.startsWith("@")) safeHandle = `@${safeHandle}`;
    const raw = safeHandle.slice(1);

    if (!/^[a-zA-Z0-9_]{2,20}$/.test(raw)) {
      return res.status(400).json({ error: "invalid_handle" });
    }

    safePatch.handle = safeHandle;
  }

  if (Object.prototype.hasOwnProperty.call(safePatch, "email")) {
    const emailValidation = validateAccountEmail(safePatch.email);

    if (!emailValidation.ok) {
      return res.status(400).json({
        error: emailValidation.error
      });
    }

    safePatch.email = emailValidation.value;
  }

  if (Object.prototype.hasOwnProperty.call(safePatch, "language")) {
    const safeLanguage = String(safePatch.language || "").trim().toLowerCase();
    if (!["es", "en"].includes(safeLanguage)) {
      return res.status(400).json({ error: "invalid_language" });
    }
    safePatch.language = safeLanguage;
  }

  if (Object.prototype.hasOwnProperty.call(safePatch, "bio")) {
    const safeBio = String(safePatch.bio || "").trim();
    if (safeBio.length > 180) {
      return res.status(400).json({ error: "bio_too_long" });
    }
    safePatch.bio = safeBio;
  }

  if (Object.prototype.hasOwnProperty.call(safePatch, "lastStreakNotified")) {
    const safeValue = Math.max(0, Number(safePatch.lastStreakNotified || 0) || 0);
    safePatch.lastStreakNotified = safeValue;
  }

  if (Object.prototype.hasOwnProperty.call(safePatch, "theme")) {
    const safeTheme = String(safePatch.theme || "").trim().toLowerCase();
    if (!["light", "dark"].includes(safeTheme)) {
      return res.status(400).json({ error: "invalid_theme" });
    }
    safePatch.theme = safeTheme;
  }

  if (Object.prototype.hasOwnProperty.call(safePatch, "avatar")) {
    const safeAvatar = String(
      safePatch.avatar || ""
    ).trim();

    const isAllowedAvatar =
      !safeAvatar ||
      safeAvatar.startsWith("/assets/") ||
      safeAvatar.startsWith("assets/") ||
      /^data:image\/(?:jpeg|png|webp|gif);/i.test(
        safeAvatar
      );

    if (!isAllowedAvatar) {
      return res.status(400).json({
        error: "invalid_avatar"
      });
    }

    safePatch.avatar = safeAvatar;
  }

  const db = _readDb();
  const bucket = _getUserBucket(db, req.session.userId);

  if (
    Object.prototype.hasOwnProperty.call(safePatch, "handle") &&
    isAccountHandleInUse(
      db.users,
      safePatch.handle,
      {
        excludeUserId: req.session.userId
      }
    )
  ) {
    return res.status(409).json({
      error: "handle_in_use"
    });
  }

  if (
    Object.prototype.hasOwnProperty.call(safePatch, "email") &&
    isAccountEmailInUse(
      db.users,
      safePatch.email,
      {
        excludeUserId: req.session.userId
      }
    )
  ) {
    return res.status(409).json({
      error: "email_in_use"
    });
  }

  bucket.profile = {
    ...(bucket.profile || {}),
    ...safePatch
  };

  _writeDb(db);

  res.json({ user: bucket.profile });
});

// HOME-07A: respetar bloqueos posteriores al envio.
function _canAccessReceivedRecommendation(
  db,
  ownerUserId,
  ownerBucket,
  recommendation
) {
  const senderId =
    String(recommendation?.fromUserId || "").trim();

  if (
    !senderId ||
    senderId === ownerUserId ||
    !Object.prototype.hasOwnProperty.call(
      db.users,
      senderId
    )
  ) {
    return false;
  }

  const senderBucket = db.users[senderId];

  if (!senderBucket || !senderBucket.profile) {
    return false;
  }

  return !areUsersBlocked(
    ownerUserId,
    ownerBucket.blockedUserIds,
    senderId,
    senderBucket.blockedUserIds
  );
}

app.get(
  "/api/user/recommendations",
  _requireAuth,
  (req, res) => {
    const db = _readDb();

    const ownerUserId =
      String(req.session.userId || "").trim();

    const ownerBucket =
      _getUserBucket(
        db,
        ownerUserId
      );

    return res.json({
      recommendations:
        ownerBucket.recommendations
          .filter(
            (recommendation) =>
              recommendation.status === "pending"
          )
          .filter(
            (recommendation) =>
              _canAccessReceivedRecommendation(
                db,
                ownerUserId,
                ownerBucket,
                recommendation
              )
          )
          .map((recommendation) => ({
            ...recommendation,
            sender:
              normalizePublicIdentity(
                db.users[
                  recommendation.fromUserId
                ]?.profile || {}
              )
          }))
    });
  }
);

app.patch(
  "/api/user/recommendations/:id",
  _requireAuth,
  (req, res) => {
    const data = req.body || {};

    const status =
      String(data.status || "")
        .trim()
        .toLowerCase();

    if (
      status !== "dismissed" &&
      status !== "added" &&
      status !== "consumed"
    ) {
      return res.status(400).json({
        error: "invalid_recommendation_status"
      });
    }

    const db = _readDb();

    const ownerUserId =
      String(req.session.userId || "").trim();

    const ownerBucket =
      _getUserBucket(
        db,
        ownerUserId
      );

    const requestedId =
      String(req.params.id || "").trim();

    const requestedRecommendation =
      ownerBucket.recommendations.find(
        (recommendation) =>
          recommendation.id === requestedId
      );

    if (
      requestedRecommendation &&
      !_canAccessReceivedRecommendation(
        db,
        ownerUserId,
        ownerBucket,
        requestedRecommendation
      )
    ) {
      return res.status(404).json({
        error: "recommendation_not_found"
      });
    }

    const resolvedAt =
      new Date().toISOString();

    const result =
      resolveRecommendation(
        ownerBucket.recommendations,
        req.params.id,
        status,
        {
          resolvedAt
        }
      );

    if (!result.ok) {
      if (
        result.error ===
        "recommendation_not_found"
      ) {
        return res.status(404).json({
          error: result.error
        });
      }

      if (
        result.error ===
        "recommendation_already_resolved"
      ) {
        return res.status(409).json({
          error: result.error
        });
      }

      return res.status(400).json({
        error: result.error
      });
    }

    let libraryItem = null;

    if (
      status === "added" ||
      status === "consumed"
    ) {
      const recommendation =
        result.recommendation;

      const libraryResult =
        _addLibraryItem(
          ownerBucket,
          {
            type:
              recommendation.contentType,
            title:
              recommendation
                .itemSnapshot
                .title,
            source:
              recommendation.source,
            externalId:
              recommendation.externalId,
            cover:
              recommendation
                .itemSnapshot
                .cover,
            progress: 0
          },
          {
            nowIso: resolvedAt
          }
        );

      if (!libraryResult.ok) {
        return res.status(400).json({
          error: libraryResult.error
        });
      }

      libraryItem =
        libraryResult.item;

      if (status === "consumed") {
        const libraryIndex =
          ownerBucket.library.findIndex(
            (item) =>
              String(item.id) ===
              String(libraryItem.id)
          );

        if (libraryIndex === -1) {
          return res.status(500).json({
            error: "library_item_not_found"
          });
        }

        const prev =
          ownerBucket.library[
            libraryIndex
          ];

        const prevProgress =
          Math.max(
            0,
            Math.min(
              100,
              Number(
                prev.progress ?? 0
              )
            )
          );

        const prevCompleted =
          prevProgress >= 100 ||
          String(
            prev.status || ""
          )
            .trim()
            .toLowerCase() ===
            "completed";

        const next = {
          ...prev,
          status: "completed",
          progress: 100,
          updatedAt: resolvedAt
        };

        const completionPatch = {
          status: "completed",
          progress: 100
        };

        _applyLibraryTransitionEffects({
          bucket: ownerBucket,
          id: next.id,
          prevProgress,
          prevCompleted,
          next,
          patch: completionPatch,
          rawPatch:
            completionPatch,
          shouldLogActivity: true,
          nowIso: resolvedAt
        });

        ownerBucket.library[
          libraryIndex
        ] = next;

        libraryItem = next;
      }
    }

    ownerBucket.recommendations =
      result.recommendations;

    _writeDb(db);

    return res.json({
      recommendation:
        result.recommendation,
      ...(libraryItem
        ? {
            item: libraryItem
          }
        : {})
    });
  }
);

app.post(
  "/api/user/recommendations/:username",
  _requireAuth,
  (req, res) => {
    const db = _readDb();

    const ownerUserId =
      String(req.session.userId || "").trim();

    const ownerBucket =
      _getUserBucket(
        db,
        ownerUserId
      );

    const requestedUsername =
      normalizePublicUsername(
        req.params.username
      );

    const ownerUsername =
      normalizePublicUsername(
        ownerBucket?.profile?.handle
      );

    if (
      requestedUsername &&
      ownerUsername &&
      requestedUsername === ownerUsername
    ) {
      return res.status(400).json({
        error: "cannot_recommend_self"
      });
    }

    const target =
      _findFollowTarget(
        db.users,
        requestedUsername
      );

    if (!target) {
      return res.status(404).json({
        error: "not_found"
      });
    }

    const targetBucket =
      _getUserBucket(
        db,
        target.userId
      );

    if (
      areUsersBlocked(
        ownerUserId,
        ownerBucket.blockedUserIds,
        target.userId,
        targetBucket.blockedUserIds
      )
    ) {
      return res.status(404).json({
        error: "not_found"
      });
    }

    const areFriends =
      ownerBucket.following.includes(
        target.userId
      ) &&
      targetBucket.following.includes(
        ownerUserId
      );

    if (!areFriends) {
      return res.status(403).json({
        error: "friendship_required"
      });
    }

    const data = req.body || {};

    const result =
      addRecommendation(
        targetBucket.recommendations,
        {
          id: _uid(),
          fromUserId: ownerUserId,
          contentType: data.contentType,
          source: data.source,
          externalId: data.externalId,
          itemSnapshot: data.itemSnapshot,
          message: data.message,
          createdAt:
            new Date().toISOString()
        },
        {
          ownerUserId:
            target.userId
        }
      );

    if (!result.ok) {
      if (
        result.error ===
        "recommendation_already_exists"
      ) {
        return res.status(409).json({
          error: result.error
        });
      }

      return res.status(400).json({
        error: result.error
      });
    }

    const recommendationRateLimit =
      socialRateLimits.consumeRecommendation({
        userId: ownerUserId
      });

    if (!recommendationRateLimit.allowed) {
      return _sendRateLimitResponse(
        res,
        "social_recommendation_rate_limited",
        recommendationRateLimit.retryAfterSeconds
      );
    }

    targetBucket.recommendations =
      result.recommendations;

    const recommenderName =
      String(
        ownerBucket?.profile?.name ||
        ownerUsername ||
        ""
      ).trim();

    const recommendationTitle =
      String(
        result.recommendation
          ?.itemSnapshot?.title || ""
      ).trim();

    const recommendationIsEnglish =
      targetBucket?.profile?.language === "en";

    _appendUserNotification(
      targetBucket,
      {
        title: recommendationIsEnglish
          ? `${recommenderName} recommends ${recommendationTitle}`
          : `${recommenderName} te recomienda ${recommendationTitle}`,
        text:
          result.recommendation?.message || "",
        icon: "bell",
        createdAt:
          result.recommendation?.createdAt ||
          new Date().toISOString()
      }
    );

    _writeDb(db);

    return res.status(201).json({
      recommendation:
        result.recommendation
    });
  }
);


app.post(
  "/api/user/reports",
  _requireAuth,
  (req, res) => {
    res.set("Cache-Control", "no-store");

    const reporterUserId =
      String(req.session.userId || "").trim();

    const attemptLimit =
      moderationReportAttemptRateLimit.consume(
        reporterUserId
      );

    if (!attemptLimit.allowed) {
      return _sendRateLimitResponse(
        res,
        "moderation_report_attempt_rate_limited",
        attemptLimit.retryAfterSeconds
      );
    }

    const db = _readDb();

    const requestedUsername =
      normalizePublicUsername(
        req.body?.username
      );

    if (!requestedUsername) {
      return res.status(400).json({
        error: "invalid_report_target"
      });
    }

    const target =
      _findFollowTarget(
        db.users,
        requestedUsername
      );

    if (!target) {
      return res.status(404).json({
        error: "not_found"
      });
    }

    const reportKind =
      String(req.body?.kind || "")
        .trim()
        .toLowerCase();

    const suppliedIdentity =
      req.body?.reviewIdentity;

    let reviewEvidence = null;

    if (reportKind === "review") {
      const profile =
        getPublicProfileByUsername(
          db.users,
          requestedUsername,
          {
            viewerUserId: reporterUserId
          }
        );

      const requestedIdentity =
        normalizeContentIdentity({
          source: suppliedIdentity?.source,
          type:
            suppliedIdentity?.contentType ??
            suppliedIdentity?.type,
          externalId:
            suppliedIdentity?.externalId
        });

      if (!requestedIdentity.ok) {
        return res.status(400).json({
          error: "invalid_report_review"
        });
      }

      const publicReviews =
        Array.isArray(profile?.reviews)
          ? profile.reviews
          : [];

      const foundReview = publicReviews.find(
        (review) => {
          const identity =
            normalizeContentIdentity({
              source: review.source,
              type: review.contentType,
              externalId: review.externalId
            });

          return (
            identity.ok &&
            identity.key ===
              requestedIdentity.key
          );
        }
      );

      if (!foundReview) {
        return res.status(404).json({
          error: "not_found"
        });
      }

      reviewEvidence = {
        title: foundReview.itemSnapshot?.title,
        text: foundReview.review?.text,
        spoiler: foundReview.review?.spoiler,
        updatedAt: foundReview.review?.updatedAt
      };
    }

    // Compatibilidad con bases existentes sin reportes.
    const previousReports =
      Array.isArray(db.moderationReports)
        ? db.moderationReports
        : [];

    const result =
      addModerationReport(
        previousReports,
        {
          reporterUserId,
          targetUserId: target.userId,
          kind: req.body?.kind,
          reason: req.body?.reason,
          details: req.body?.details,
          reviewIdentity: suppliedIdentity
        },
        {
          id: `report_${crypto.randomUUID()}`,
          createdAt: new Date().toISOString(),
          reviewEvidence
        }
      );

    if (!result.ok) {
      const status =
        result.error === "report_already_exists"
          ? 409
          : 400;

      return res.status(status).json({
        error: result.error
      });
    }

    const limit =
      moderationReportRateLimit.consume(
        reporterUserId
      );

    if (!limit.allowed) {
      return _sendRateLimitResponse(
        res,
        "moderation_report_rate_limited",
        limit.retryAfterSeconds
      );
    }

    db.moderationReports = result.reports;

    _writeDb(db);

    return res.status(201).json({
      ok: true,
      reportId: result.report.id
    });
  }
);

app.get(
  "/api/moderation/access",
  _requireAuth,
  (req, res) => {
    res.set("Cache-Control", "no-store");

    return res.json({
      isModerator: isModeratorUserId(
        req.session.userId,
        ENV.MODERATOR_USER_IDS
      )
    });
  }
);

app.post(
  "/api/moderation/reports/:reportId/decision",
  _requireAuth,
  _requireModerator,
  (req, res) => {
    const db = _readDb();

    const previousReports =
      Array.isArray(db.moderationReports)
        ? db.moderationReports
        : [];

    const result = applyModerationDecision(
      previousReports,
      {
        reportId: req.params.reportId,
        action: req.body?.action,
        notes: req.body?.notes
      },
      {
        moderatorUserId: req.session.userId,
        allowedModeratorUserIds:
          ENV.MODERATOR_USER_IDS,
        decidedAt: new Date().toISOString()
      }
    );

    if (!result.ok) {
      const statusByError = {
        forbidden: 403,
        report_not_found: 404,
        report_already_reviewed: 409
      };

      return res.status(
        statusByError[result.error] || 400
      ).json({
        error: result.error
      });
    }

    db.moderationReports = result.reports;
    _writeDb(db);

    // Nunca devolver evidencia ni notas privadas.
    return res.json({
      ok: true,
      reportId: result.report.id,
      status: result.report.status
    });
  }
);

app.get(
  "/api/moderation/reports",
  _requireAuth,
  _requireModerator,
  (req, res) => {
    const db = _readDb();

    const pending = (
      Array.isArray(db.moderationReports)
        ? db.moderationReports
        : []
    ).filter(
      (entry) =>
        entry &&
        typeof entry === "object" &&
        !Array.isArray(entry) &&
        entry.status === "pending" &&
        ["user", "review"].includes(entry.kind)
    );

    // Resolver identificadores públicos solo para moderadores.
    // No exponer correos ni perfiles completos.
    const usernameFor = (userId) =>
      normalizePublicUsername(
        db.users?.[userId]?.profile?.handle
      );

    // Últimas 50 denuncias pendientes.
    const reports = pending
      .slice(-50)
      .reverse()
      .map((entry) => ({
        id: String(entry.id || "").slice(0, 128),
        reporterUserId:
          String(entry.reporterUserId || "").slice(0, 128),
        reporterUsername:
          usernameFor(entry.reporterUserId),
        targetUserId:
          String(entry.targetUserId || "").slice(0, 128),
        targetUsername:
          usernameFor(entry.targetUserId),
        kind: entry.kind,
        reason: String(entry.reason || "").slice(0, 80),
        details: String(entry.details || "").slice(0, 500),
        status: "pending",
        createdAt: String(entry.createdAt || "").slice(0, 40),
        reviewIdentity:
          entry.kind === "review"
            ? {
                source:
                  String(entry.reviewIdentity?.source || "")
                    .slice(0, 80),
                contentType:
                  String(entry.reviewIdentity?.contentType || "")
                    .slice(0, 40),
                externalId:
                  String(entry.reviewIdentity?.externalId || "")
                    .slice(0, 200),
                key:
                  String(entry.reviewIdentity?.key || "")
                    .slice(0, 350)
              }
            : null,
        reviewEvidence:
          entry.kind === "review"
            ? {
                title:
                  String(entry.reviewEvidence?.title || "")
                    .slice(0, 120),
                text:
                  String(entry.reviewEvidence?.text || "")
                    .slice(0, 4000),
                textTruncated:
                  entry.reviewEvidence?.textTruncated === true,
                spoiler:
                  entry.reviewEvidence?.spoiler === true,
                updatedAt:
                  String(entry.reviewEvidence?.updatedAt || "")
                    .slice(0, 40)
              }
            : null
      }));

    return res.json({
      totalPending: pending.length,
      reports
    });
  }
);

app.get(
  "/api/user/blocks",
  _requireAuth,
  (req, res) => {
    const db = _readDb();
    const ownerUserId =
      String(req.session.userId || "").trim();
    const ownerBucket = _getUserBucket(db, ownerUserId);

    const blocks = ownerBucket.blockedUserIds
      .map((blockedUserId) => {
        const targetBucket = db.users[blockedUserId];
        if (!targetBucket) return null;

        const username = normalizePublicUsername(
          targetBucket.profile?.handle
        );

        return username ? { username } : null;
      })
      .filter(Boolean);

    return res.json({ blocks });
  }
);

app.post(
  "/api/user/blocks/:username",
  _requireAuth,
  (req, res) => {
    const db = _readDb();
    const ownerUserId =
      String(req.session.userId || "").trim();
    const ownerBucket = _getUserBucket(db, ownerUserId);

    const requestedUsername = normalizePublicUsername(
      req.params.username
    );

    if (!requestedUsername) {
      return res.status(400).json({
        error: "invalid_block_target"
      });
    }

    const targetEntry = Object.entries(db.users).find(
      ([, candidateBucket]) =>
        normalizePublicUsername(
          candidateBucket?.profile?.handle
        ) === requestedUsername
    );

    if (!targetEntry) {
      return res.status(404).json({
        error: "not_found"
      });
    }

    const [targetUserId] = targetEntry;

    if (targetUserId === ownerUserId) {
      return res.status(400).json({
        error: "cannot_block_self"
      });
    }

    const result = addUserBlock(
      ownerBucket.blockedUserIds,
      targetUserId,
      { ownerUserId }
    );

    if (!result.ok) {
      return res.status(
        result.error === "already_blocked" ? 409 : 400
      ).json({
        error: result.error
      });
    }

    const blockRateLimit =
      socialRateLimits.consumeBlock({
        userId: ownerUserId
      });

    if (!blockRateLimit.allowed) {
      return _sendRateLimitResponse(
        res,
        "social_block_rate_limited",
        blockRateLimit.retryAfterSeconds
      );
    }

    const targetBucket = _getUserBucket(db, targetUserId);

    // Remove follows in both directions.
    ownerBucket.following = ownerBucket.following.filter(
      (userId) => userId !== targetUserId
    );

    targetBucket.following = targetBucket.following.filter(
      (userId) => userId !== ownerUserId
    );

    // Remove pending follow requests in both directions.
    ownerBucket.followRequests =
      ownerBucket.followRequests.filter(
        (userId) => userId !== targetUserId
      );

    targetBucket.followRequests =
      targetBucket.followRequests.filter(
        (userId) => userId !== ownerUserId
      );

    ownerBucket.blockedUserIds = result.blockedUserIds;

    _writeDb(db);

    return res.status(201).json({
      blocked: true,
      username: requestedUsername
    });
  }
);

app.delete(
  "/api/user/blocks/:username",
  _requireAuth,
  (req, res) => {
    const db = _readDb();
    const ownerUserId =
      String(req.session.userId || "").trim();
    const ownerBucket = _getUserBucket(db, ownerUserId);

    const requestedUsername = normalizePublicUsername(
      req.params.username
    );

    if (!requestedUsername) {
      return res.status(400).json({
        error: "invalid_block_target"
      });
    }

    const targetEntry = Object.entries(db.users).find(
      ([, candidateBucket]) =>
        normalizePublicUsername(
          candidateBucket?.profile?.handle
        ) === requestedUsername
    );

    if (!targetEntry) {
      return res.status(404).json({
        error: "not_found"
      });
    }

    const [targetUserId] = targetEntry;

    const result = removeUserBlock(
      ownerBucket.blockedUserIds,
      targetUserId,
      { ownerUserId }
    );

    if (!result.ok) {
      return res.status(
        result.error === "not_blocked" ? 404 : 400
      ).json({
        error: result.error
      });
    }

    const blockRateLimit =
      socialRateLimits.consumeBlock({
        userId: ownerUserId
      });

    if (!blockRateLimit.allowed) {
      return _sendRateLimitResponse(
        res,
        "social_block_rate_limited",
        blockRateLimit.retryAfterSeconds
      );
    }

    ownerBucket.blockedUserIds = result.blockedUserIds;

    // Unblocking does not restore previous follows.
    _writeDb(db);

    return res.json({
      blocked: false,
      username: requestedUsername
    });
  }
);

app.post(
  "/api/user/following/:username",
  _requireAuth,
  (req, res) => {
    const db = _readDb();
    const ownerUserId =
      String(req.session.userId || "").trim();

    const ownerBucket =
      _getUserBucket(
        db,
        ownerUserId
      );

    const requestedUsername =
      normalizePublicUsername(
        req.params.username
      );

    const ownerUsername =
      normalizePublicUsername(
        ownerBucket?.profile?.handle
      );

    if (
      requestedUsername &&
      ownerUsername &&
      requestedUsername === ownerUsername
    ) {
      return res.status(400).json({
        error: "cannot_follow_self"
      });
    }

    const target =
      _findFollowTarget(
        db.users,
        requestedUsername
      );

    if (!target) {
      return res.status(404).json({
        error: "not_found"
      });
    }

    if (
      areUsersBlocked(
        ownerUserId,
        ownerBucket.blockedUserIds,
        target.userId,
        target.bucket.blockedUserIds
      )
    ) {
      return res.status(404).json({
        error: "not_found"
      });
    }

    if (
      ownerBucket.following.includes(
        target.userId
      )
    ) {
      return res.status(409).json({
        error: "already_following"
      });
    }

    if (
      target.profileVisibility ===
      "followers" ||
      target.profileVisibility ===
      "friends"
    ) {
      const requestResult =
        addFollowRequest(
          target.bucket.followRequests,
          ownerUserId,
          {
            ownerUserId:
              target.userId
          }
        );

      if (!requestResult.ok) {
        if (
          requestResult.error ===
          "follow_request_exists"
        ) {
          return res.status(409).json({
            error:
              requestResult.error
          });
        }

        return res.status(400).json({
          error:
            requestResult.error
        });
      }

      const followRateLimit =
        socialRateLimits.consumeFollow({
          userId: ownerUserId
        });

      if (!followRateLimit.allowed) {
        return _sendRateLimitResponse(
          res,
          "social_follow_rate_limited",
          followRateLimit.retryAfterSeconds
        );
      }

      target.bucket.followRequests =
        requestResult.followRequests;

      _writeDb(db);

      return res.status(202).json({
        following: false,
        requested: true
      });
    }

    const result =
      addFollowing(
        ownerBucket.following,
        target.userId,
        {
          ownerUserId
        }
      );

    if (!result.ok) {
      if (
        result.error ===
        "already_following"
      ) {
        return res.status(409).json({
          error: result.error
        });
      }

      return res.status(400).json({
        error: result.error
      });
    }

    const followRateLimit =
      socialRateLimits.consumeFollow({
        userId: ownerUserId
      });

    if (!followRateLimit.allowed) {
      return _sendRateLimitResponse(
        res,
        "social_follow_rate_limited",
        followRateLimit.retryAfterSeconds
      );
    }

    ownerBucket.following =
      result.following;

    if (
      target.bucket.followRequests.includes(
        ownerUserId
      )
    ) {
      const pendingResult =
        removeFollowRequest(
          target.bucket.followRequests,
          ownerUserId,
          {
            ownerUserId:
              target.userId
          }
        );

      if (pendingResult.ok) {
        target.bucket.followRequests =
          pendingResult.followRequests;
      }
    }

    const followerName =
      String(
        ownerBucket?.profile?.name ||
        ownerUsername ||
        ""
      ).trim();

    const followIsEnglish =
      target.bucket?.profile?.language === "en";

    _appendUserNotification(
      target.bucket,
      {
        title: followIsEnglish
          ? `${followerName} started following you`
          : `${followerName} ha empezado a seguirte`,
        text: "",
        icon: "bell",
        createdAt:
          new Date().toISOString()
      }
    );

    _writeDb(db);

    return res.status(201).json({
      following: true
    });
  }
);

app.delete(
  "/api/user/following/:username",
  _requireAuth,
  (req, res) => {
    const db = _readDb();
    const ownerUserId =
      String(req.session.userId || "").trim();

    const ownerBucket =
      _getUserBucket(
        db,
        ownerUserId
      );

    const requestedUsername =
      normalizePublicUsername(
        req.params.username
      );

    const ownerUsername =
      normalizePublicUsername(
        ownerBucket?.profile?.handle
      );

    if (
      requestedUsername &&
      ownerUsername &&
      requestedUsername === ownerUsername
    ) {
      return res.status(400).json({
        error: "cannot_follow_self"
      });
    }

    const targetEntry =
      Object.entries(db.users).find(
        ([, candidateBucket]) =>
          normalizePublicUsername(
            candidateBucket?.profile?.handle
          ) === requestedUsername
      );

    const targetUserId =
      targetEntry
        ? String(targetEntry[0] || "").trim()
        : "";

    if (
      !targetUserId ||
      !ownerBucket.following.includes(
        targetUserId
      )
    ) {
      return res.status(404).json({
        error: "not_found"
      });
    }

    const result =
      removeFollowing(
        ownerBucket.following,
        targetUserId,
        {
          ownerUserId
        }
      );

    if (!result.ok) {
      if (
        result.error ===
        "not_following"
      ) {
        return res.status(404).json({
          error: result.error
        });
      }

      return res.status(400).json({
        error: result.error
      });
    }

    ownerBucket.following =
      result.following;

    _writeDb(db);

    return res.json({
      following: false
    });
  }
);

app.get(
  "/api/user/follow-requests",
  _requireAuth,
  (req, res) => {
    const db = _readDb();

    const ownerUserId =
      String(
        req.session.userId || ""
      ).trim();

    const ownerBucket =
      _getUserBucket(
        db,
        ownerUserId
      );

    const requests =
      ownerBucket.followRequests
        .map((requesterUserId) => {
          const requesterBucket =
            db.users[requesterUserId];

          if (!requesterBucket) {
            return null;
          }

          const identity =
            normalizePublicIdentity(
              requesterBucket.profile
            );

          if (!identity.username) {
            return null;
          }

          return identity;
        })
        .filter(Boolean);

    return res.json({
      requests
    });
  }
);

app.post(
  "/api/user/follow-requests/:username/accept",
  _requireAuth,
  (req, res) => {
    const db = _readDb();

    const targetUserId =
      String(
        req.session.userId || ""
      ).trim();

    const targetBucket =
      _getUserBucket(
        db,
        targetUserId
      );

    const requestedUsername =
      normalizePublicUsername(
        req.params.username
      );

    const requesterEntry =
      Object.entries(db.users).find(
        ([, candidateBucket]) =>
          normalizePublicUsername(
            candidateBucket
              ?.profile?.handle
          ) === requestedUsername
      );

    const requesterUserId =
      requesterEntry
        ? String(
            requesterEntry[0] || ""
          ).trim()
        : "";

    if (
      !requesterUserId ||
      !targetBucket.followRequests.includes(
        requesterUserId
      )
    ) {
      return res.status(404).json({
        error: "not_found"
      });
    }

    const requesterBucket =
      _getUserBucket(
        db,
        requesterUserId
      );

    if (
      areUsersBlocked(
        targetUserId,
        targetBucket.blockedUserIds,
        requesterUserId,
        requesterBucket.blockedUserIds
      )
    ) {
      return res.status(404).json({
        error: "not_found"
      });
    }

    const followResult =
      addFollowing(
        requesterBucket.following,
        targetUserId,
        {
          ownerUserId:
            requesterUserId
        }
      );

    if (
      !followResult.ok &&
      followResult.error !==
        "already_following"
    ) {
      return res.status(400).json({
        error: followResult.error
      });
    }

    const requestResult =
      removeFollowRequest(
        targetBucket.followRequests,
        requesterUserId,
        {
          ownerUserId:
            targetUserId
        }
      );

    if (!requestResult.ok) {
      return res.status(404).json({
        error: "not_found"
      });
    }

    if (followResult.ok) {
      requesterBucket.following =
        followResult.following;

      const requesterName =
        String(
          requesterBucket?.profile?.name ||
          requestedUsername ||
          ""
        ).trim();

      const followIsEnglish =
        targetBucket?.profile?.language === "en";

      _appendUserNotification(
        targetBucket,
        {
          title: followIsEnglish
            ? `${requesterName} started following you`
            : `${requesterName} ha empezado a seguirte`,
          text: "",
          icon: "bell",
          createdAt:
            new Date().toISOString()
        }
      );
    }

    targetBucket.followRequests =
      requestResult.followRequests;

    _writeDb(db);

    return res.json({
      following: true,
      requested: false
    });
  }
);


app.delete(
  "/api/user/follow-requests/:username",
  _requireAuth,
  (req, res) => {
    const db = _readDb();

    const targetUserId =
      String(
        req.session.userId || ""
      ).trim();

    const targetBucket =
      _getUserBucket(
        db,
        targetUserId
      );

    const requestedUsername =
      normalizePublicUsername(
        req.params.username
      );

    const requesterEntry =
      Object.entries(db.users).find(
        ([, candidateBucket]) =>
          normalizePublicUsername(
            candidateBucket
              ?.profile?.handle
          ) === requestedUsername
      );

    const requesterUserId =
      requesterEntry
        ? String(
            requesterEntry[0] || ""
          ).trim()
        : "";

    if (
      !requesterUserId ||
      !targetBucket.followRequests.includes(
        requesterUserId
      )
    ) {
      return res.status(404).json({
        error: "not_found"
      });
    }

    const requestResult =
      removeFollowRequest(
        targetBucket.followRequests,
        requesterUserId,
        {
          ownerUserId:
            targetUserId
        }
      );

    if (!requestResult.ok) {
      return res.status(404).json({
        error: "not_found"
      });
    }

    targetBucket.followRequests =
      requestResult.followRequests;

    _writeDb(db);

    return res.json({
      following: false,
      requested: false
    });
  }
);

app.get("/api/user/privacy", _requireAuth, (req, res) => {
  const db = _readDb();
  const bucket = _getUserBucket(
    db,
    req.session.userId
  );

  res.json(bucket.privacy);
});

app.patch("/api/user/privacy", _requireAuth, (req, res) => {
  const patch = req.body;

  if (
    !patch ||
    typeof patch !== "object" ||
    Array.isArray(patch) ||
    Object.keys(patch).length === 0
  ) {
    return res.status(400).json({
      error: "empty_patch"
    });
  }

  const allowedFields = new Set([
    "profile",
    "profileVisibility",
    "activity",
    "library",
    "lists",
    "reviews",
    "stats",
    "favorites"
  ]);

  for (const key of Object.keys(patch)) {
    if (!allowedFields.has(key)) {
      return res.status(400).json({
        error: "invalid_privacy_field"
      });
    }

    if (key === "profileVisibility") {
      if (
        typeof patch[key] !== "string" ||
        !PROFILE_VISIBILITIES.includes(
          patch[key].trim().toLowerCase()
        )
      ) {
        return res.status(400).json({
          error: "invalid_privacy_value"
        });
      }

      continue;
    }

    if (typeof patch[key] !== "boolean") {
      return res.status(400).json({
        error: "invalid_privacy_value"
      });
    }
  }

  const db = _readDb();
  const bucket = _getUserBucket(
    db,
    req.session.userId
  );

  const normalizedPatch = {
    ...patch
  };

  if (
    Object.prototype.hasOwnProperty.call(
      patch,
      "profile"
    ) &&
    !Object.prototype.hasOwnProperty.call(
      patch,
      "profileVisibility"
    )
  ) {
    normalizedPatch.profileVisibility =
      patch.profile === true
        ? "public"
        : "hidden";
  }

  bucket.privacy = normalizeProfilePrivacy({
    ...bucket.privacy,
    ...normalizedPatch
  });

  // NEW-03A: confirmar privacidad en la misma escritura.
  // No activar bienvenida ni alterar cuentas habituales.
  const onboarding = bucket.ui?.homeOnboarding;

  if (
    onboarding?.version === 1 &&
    onboarding.status === "pending"
  ) {
    onboarding.privacyReviewed = true;
  }

  _writeDb(db);

  res.json({
    privacy: bucket.privacy
  });
});

app.get("/api/user/favorites", _requireAuth, (req, res) => {
  const db = _readDb();
  const bucket = _getUserBucket(
    db,
    req.session.userId
  );

  res.json(bucket.favorites);
});

app.post("/api/user/favorites/:contentType", _requireAuth, (req, res) => {
  const contentType = String(
    req.params.contentType || ""
  ).trim();

  const body =
    req.body &&
    typeof req.body === "object" &&
    !Array.isArray(req.body)
      ? req.body
      : {};

  const db = _readDb();
  const bucket = _getUserBucket(
    db,
    req.session.userId
  );

  const result = addFavorite(
    bucket.favorites,
    contentType,
    {
      ...body,
      contentType,
      addedAt: new Date().toISOString()
    }
  );

  if (!result.ok) {
    if (
      result.error === "favorite_already_exists" ||
      result.error === "favorites_limit_reached"
    ) {
      return res.status(409).json({
        error: result.error
      });
    }

    return res.status(400).json({
      error: result.error
    });
  }

  bucket.favorites = result.favorites;
  _writeDb(db);

  res.status(201).json({
    favorite: result.favorite,
    favorites: bucket.favorites
  });
});

app.patch("/api/user/favorites/:contentType/:position", _requireAuth, (req, res) => {
  const contentType = String(
    req.params.contentType || ""
  ).trim();

  const position = req.params.position;

  const body =
    req.body &&
    typeof req.body === "object" &&
    !Array.isArray(req.body)
      ? req.body
      : {};

  const db = _readDb();
  const bucket = _getUserBucket(
    db,
    req.session.userId
  );

  const result = replaceFavorite(
    bucket.favorites,
    contentType,
    position,
    {
      ...body,
      contentType,
      addedAt: new Date().toISOString()
    }
  );

  if (!result.ok) {
    if (result.error === "favorite_not_found") {
      return res.status(404).json({
        error: result.error
      });
    }

    if (result.error === "favorite_already_exists") {
      return res.status(409).json({
        error: result.error
      });
    }

    return res.status(400).json({
      error: result.error
    });
  }

  bucket.favorites = result.favorites;
  _writeDb(db);

  res.json({
    favorite: result.favorite,
    favorites: bucket.favorites
  });
});

app.patch("/api/user/favorites/:contentType/:position/move", _requireAuth, (req, res) => {
  const contentType = String(
    req.params.contentType || ""
  ).trim();

  const position = req.params.position;
  const toPosition = req.body?.toPosition;

  const db = _readDb();
  const bucket = _getUserBucket(
    db,
    req.session.userId
  );

  const result = moveFavorite(
    bucket.favorites,
    contentType,
    position,
    toPosition
  );

  if (!result.ok) {
    if (result.error === "favorite_not_found") {
      return res.status(404).json({
        error: result.error
      });
    }

    if (result.error === "invalid_favorite_position") {
      return res.status(400).json({
        error: result.error
      });
    }

    return res.status(400).json({
      error: result.error
    });
  }

  bucket.favorites = result.favorites;
  _writeDb(db);

  res.json({
    favorite: result.favorite,
    favorites: bucket.favorites
  });
});

app.delete("/api/user/favorites/:contentType/:position", _requireAuth, (req, res) => {
  const contentType = String(
    req.params.contentType || ""
  ).trim();

  const position = req.params.position;

  const db = _readDb();
  const bucket = _getUserBucket(
    db,
    req.session.userId
  );

  const result = removeFavorite(
    bucket.favorites,
    contentType,
    position
  );

  if (!result.ok) {
    if (result.error === "favorite_not_found") {
      return res.status(404).json({
        error: result.error
      });
    }

    if (result.error === "invalid_favorite_position") {
      return res.status(400).json({
        error: result.error
      });
    }

    return res.status(400).json({
      error: result.error
    });
  }

  bucket.favorites = result.favorites;
  _writeDb(db);

  res.json({
    removed: result.removed,
    favorites: bucket.favorites
  });
});

app.get("/api/user/ui/explore", _requireAuth, (req, res) => {
  const db = _readDb();
  const bucket = _getUserBucket(db, req.session.userId);
  res.json(bucket.ui.explore);
});

app.patch("/api/user/ui/explore", _requireAuth, (req, res) => {
  const patch = req.body || {};
  const db = _readDb();
  const bucket = _getUserBucket(db, req.session.userId);

  bucket.ui.explore = _normalizeExploreUiState({
    ...bucket.ui.explore,
    ...patch
  });

  _writeDb(db);

  res.json({ ok: true, ui: bucket.ui.explore });
});

app.get("/api/user/ui/library", _requireAuth, (req, res) => {
  const db = _readDb();
  const bucket = _getUserBucket(db, req.session.userId);
  res.json(bucket.ui.library);
});

app.patch("/api/user/ui/library", _requireAuth, (req, res) => {
  const patch = req.body || {};
  const db = _readDb();
  const bucket = _getUserBucket(db, req.session.userId);

  bucket.ui.library = _normalizeLibraryUiState({
    ...bucket.ui.library,
    ...patch
  });

  _writeDb(db);

  res.json({ ok: true, ui: bucket.ui.library });
});

app.get("/api/user/ui/lists", _requireAuth, (req, res) => {
  const db = _readDb();
  const bucket = _getUserBucket(db, req.session.userId);
  res.json(bucket.ui.lists);
});

app.patch("/api/user/ui/lists", _requireAuth, (req, res) => {
  const patch = req.body || {};
  const db = _readDb();
  const bucket = _getUserBucket(db, req.session.userId);

  bucket.ui.lists = _normalizeListsUiState({
    ...bucket.ui.lists,
    ...patch
  });

  _writeDb(db);

  res.json({ ok: true, ui: bucket.ui.lists });
});

// NEW-03A: estado real de primeros pasos.
function _buildHomeOnboardingSteps(bucket) {
  const state = bucket?.ui?.homeOnboarding;

  if (
    !state ||
    state.version !== 1 ||
    state.status !== "pending"
  ) {
    return { variant: "habitual" };
  }

  const libraryCount = Array.isArray(bucket.library)
    ? bucket.library.length
    : 0;

  // La bienvenida v1 nace exclusivamente al confirmar
  // el correo del registro. No es una nueva verificacion.
  const steps = {
    email: true,
    library: libraryCount >= 5,
    import: state.importCompleted === true,
    privacy: state.privacyReviewed === true
  };

  return {
    variant: "new",
    steps,
    libraryCount,
    completed: Object.values(steps)
      .filter(value => value === true).length,
    total: 4,
    requiredComplete:
      steps.email &&
      steps.library &&
      steps.privacy
  };
}

app.get(
  "/api/user/ui/home-onboarding/steps",
  _requireAuth,
  (req, res) => {
    const db = _readDb();

    const bucket = _getUserBucket(
      db,
      req.session.userId
    );

    res.set("Cache-Control", "no-store");

    return res.json(
      _buildHomeOnboardingSteps(bucket)
    );
  }
);

// NEW-01B: salida voluntaria y permanente de bienvenida.
function _skipHomeOnboarding(bucket) {
  const state = _buildHomeOnboardingState(bucket);

  // Una cuenta habitual nunca debe reactivar la bienvenida.
  // Repetir la accion tampoco cambia la fecha original.
  if (state.variant !== "new") {
    return false;
  }

  bucket.ui.homeOnboarding = {
    ...bucket.ui.homeOnboarding,
    status: "completed",
    reason: "skipped",
    completedAt: new Date().toISOString()
  };

  return true;
}

app.patch(
  "/api/user/ui/home-onboarding",
  _requireAuth,
  (req, res) => {
    res.set("Cache-Control", "no-store");

    // No aceptar estados ni identificadores de cuenta
    // como instrucciones de modificacion.
    if (req.body?.action !== "skip") {
      return res.status(400).json({
        error: "invalid_home_onboarding_action"
      });
    }

    const db = _readDb();

    const bucket = _getUserBucket(
      db,
      req.session.userId
    );

    const changed = _skipHomeOnboarding(bucket);

    // Una peticion repetida no debe escribir de nuevo.
    if (changed) {
      _writeDb(db);
    }

    return res.json(
      _buildHomeOnboardingState(bucket)
    );
  }
);

// NEW-01: bienvenida exclusiva de nuevas cuentas verificadas.
function _buildHomeOnboardingState(bucket) {
  const state = bucket?.ui?.homeOnboarding;

  const pending =
    state &&
    state.version === 1 &&
    state.status === "pending";

  return {
    variant: pending ? "new" : "habitual"
  };
}

app.get(
  "/api/user/ui/home-onboarding",
  _requireAuth,
  (req, res) => {
    const db = _readDb();

    const bucket = _getUserBucket(
      db,
      req.session.userId
    );

    res.set("Cache-Control", "no-store");

    return res.json(
      _buildHomeOnboardingState(bucket)
    );
  }
);

app.get("/api/user/ui/whats-new", _requireAuth, (req, res) => {
  const db = _readDb();
  const bucket = _getUserBucket(
    db,
    req.session.userId
  );

  const state =
    getWhatsNewDisplayState({
      currentVersion: APP_VERSION,
      lastSeenVersion:
        bucket.ui.whatsNew.lastSeenVersion,
      language: bucket.profile?.language
    });

  res.json(state);
});

app.patch("/api/user/ui/whats-new", _requireAuth, (req, res) => {
  const db = _readDb();
  const bucket = _getUserBucket(
    db,
    req.session.userId
  );

  const release =
    getWhatsNewReleaseContent(
      APP_VERSION,
      bucket.profile?.language
    );

  if (!release) {
    return res.status(409).json({
      error: "whats_new_unavailable"
    });
  }

  bucket.ui.whatsNew =
    normalizeWhatsNewUiState({
      lastSeenVersion: APP_VERSION
    });

  _writeDb(db);

  const state =
    resolveWhatsNewRelease({
      currentVersion: APP_VERSION,
      lastSeenVersion:
        bucket.ui.whatsNew.lastSeenVersion,
      availableVersions: [APP_VERSION]
    });

  res.json({
    ok: true,
    ui: bucket.ui.whatsNew,
    ...state,
    release
  });
});

app.get("/api/user/explore/dismissed", _requireAuth, (req, res) => {
  const db = _readDb();
  const bucket = _getUserBucket(db, req.session.userId);
  res.json({ dismissed: bucket.explore.dismissed });
});

app.post("/api/user/explore/dismissed", _requireAuth, (req, res) => {
  const eid = String(req.body?.eid || "").trim();

  if (!eid) {
    return res.status(400).json({ error: "missing_eid" });
  }

  const db = _readDb();
  const bucket = _getUserBucket(db, req.session.userId);

  bucket.explore.dismissed = _normalizeExploreDismissedIds([
    eid,
    ...bucket.explore.dismissed
  ]);

  _writeDb(db);

  res.json({ ok: true, dismissed: bucket.explore.dismissed });
});

app.delete("/api/user/explore/dismissed", _requireAuth, (req, res) => {
  const db = _readDb();
  const bucket = _getUserBucket(db, req.session.userId);

  bucket.explore.dismissed = [];

  _writeDb(db);

  res.json({ ok: true });
});

function _getVisibleListsForUser(
  db,
  userId
) {
  const safeUserId =
    String(userId || "").trim();

  const bucket =
    _getUserBucket(
      db,
      safeUserId
    );

  const lists = [
    ...bucket.lists
  ];

  for (
    const [ownerUserId]
    of Object.entries(db.users || {})
  ) {
    if (ownerUserId === safeUserId) {
      continue;
    }

    const ownerBucket =
      _getUserBucket(
        db,
        ownerUserId
      );

    if (
      areUsersBlocked(
        safeUserId,
        bucket.blockedUserIds,
        ownerUserId,
        ownerBucket.blockedUserIds
      )
    ) {
      continue;
    }

    for (const list of ownerBucket.lists) {
      if (
        list.visibility !== "collab" ||
        getCollaborativeListRole(
          list,
          safeUserId
        ) !== "collaborator"
      ) {
        continue;
      }

      lists.push(list);
    }
  }

  return lists;
}

function _serializeCollaborativeListPollForUser(
  poll,
  userId
) {
  if (
    !poll ||
    typeof poll !== "object" ||
    Array.isArray(poll)
  ) {
    return poll;
  }

  const safeUserId =
    String(userId || "").trim();

  const ownVotes =
    safeUserId &&
    Array.isArray(
      poll?.votesByUserId?.[
        safeUserId
      ]
    )
      ? [
          ...poll.votesByUserId[
            safeUserId
          ]
        ]
      : null;

  return {
    ...poll,
    votesByUserId:
      ownVotes
        ? {
            [safeUserId]:
              ownVotes
          }
        : {}
  };
}


function _serializeCollaborativeListForUser(
  list,
  userId
) {
  if (
    !list ||
    typeof list !== "object" ||
    Array.isArray(list)
  ) {
    return list;
  }

  return {
    ...list,
    polls:
      Array.isArray(list.polls)
        ? list.polls.map(
            (poll) =>
              _serializeCollaborativeListPollForUser(
                poll,
                userId
              )
          )
        : []
  };
}


function _resolveCollaborativeListForUser(
  db,
  userId,
  listId
) {
  const safeUserId =
    String(userId || "").trim();

  const safeListId =
    String(listId || "").trim();

  if (!safeUserId || !safeListId) {
    return null;
  }

  const ownBucket =
    _getUserBucket(
      db,
      safeUserId
    );

  const ownListIndex =
    ownBucket.lists.findIndex(
      (list) =>
        String(list?.id || "") ===
        safeListId
    );

  if (ownListIndex !== -1) {
    const list =
      ownBucket.lists[
        ownListIndex
      ];

    if (list.visibility === "collab") {
      return {
        list,
        listIndex: ownListIndex,
        ownerBucket: ownBucket,
        ownerUserId:
          safeUserId,
        role:
          getCollaborativeListRole(
            list,
            safeUserId
          )
      };
    }
  }

  for (
    const [ownerUserId]
    of Object.entries(
      db.users || {}
    )
  ) {
    if (ownerUserId === safeUserId) {
      continue;
    }

    const ownerBucket =
      _getUserBucket(
        db,
        ownerUserId
      );

    if (
      areUsersBlocked(
        safeUserId,
        ownBucket.blockedUserIds,
        ownerUserId,
        ownerBucket.blockedUserIds
      )
    ) {
      continue;
    }

    const listIndex =
      ownerBucket.lists.findIndex(
        (list) =>
          String(list?.id || "") ===
          safeListId
      );

    if (listIndex === -1) {
      continue;
    }

    const list =
      ownerBucket.lists[
        listIndex
      ];

    const role =
      getCollaborativeListRole(
        list,
        safeUserId
      );

    if (
      list.visibility !== "collab" ||
      role !== "collaborator"
    ) {
      continue;
    }

    return {
      list,
      listIndex,
      ownerBucket,
      ownerUserId,
      role
    };
  }

  return null;
}


// Identidades de participantes: solo para miembros autorizados.
// No usar esta ruta para descubrir perfiles ajenos.
app.get(
  "/api/lists/:id/members",
  _requireAuth,
  (req, res) => {
    res.set("Cache-Control", "no-store");

    const db = _readDb();
    const viewerUserId = String(
      req.session.userId || ""
    ).trim();

    const listId = String(
      req.params.id || ""
    ).trim();

    const resolved = _resolveCollaborativeListForUser(
      db,
      viewerUserId,
      listId
    );

    if (
      !resolved ||
      resolved.list?.visibility !== "collab" ||
      !["owner", "collaborator"].includes(resolved.role)
    ) {
      return res.status(404).json({
        error: "not_found"
      });
    }

    // Solo identidad mínima: nunca email ni datos privados.
    const getMemberIdentity = (userId) => {
      const safeUserId = String(userId || "").trim();
      const profile = db.users?.[safeUserId]?.profile;

      if (!safeUserId || !profile) {
        return null;
      }

      const identity = normalizePublicIdentity(profile);

      if (!identity.username) {
        return null;
      }

      return {
        userId: safeUserId,
        name: identity.name,
        username: identity.username
      };
    };

    const list = resolved.list;

    const owner = getMemberIdentity(
      list.ownerUserId
    );

    if (!owner) {
      return res.status(404).json({
        error: "not_found"
      });
    }

    const collaborators = (
      Array.isArray(list.collaborators)
        ? list.collaborators
        : []
    )
      .map(getMemberIdentity)
      .filter(Boolean);

    // Los pendientes son privados de la propietaria.
    const pendingForOwner =
      resolved.role === "owner"
        ? {
            invited: (
              Array.isArray(list.invitedUserIds)
                ? list.invitedUserIds
                : []
            )
              .map(getMemberIdentity)
              .filter(Boolean)
          }
        : {};

    return res.json({
      listId: list.id,
      owner,
      collaborators,
      ...pendingForOwner
    });
  }
);

app.get("/api/lists", _requireAuth, (req, res) => {
  const db = _readDb();

  const userId =
    String(
      req.session.userId || ""
    ).trim();

  const lists =
    _getVisibleListsForUser(
      db,
      userId
    );

  let didChangePolls =
    false;

  for (const list of lists) {
    if (!Array.isArray(list.polls)) {
      continue;
    }

    for (
      let pollIndex = 0;
      pollIndex < list.polls.length;
      pollIndex += 1
    ) {
      const result =
        finalizeCollaborativeListPollIfExpired(
          list.polls[pollIndex]
        );

      if (
        !result.ok ||
        !result.changed
      ) {
        continue;
      }

      list.polls[pollIndex] =
        result.poll;

      didChangePolls =
        true;
    }
  }

  if (didChangePolls) {
    _writeDb(db);
  }

  res.json(
    lists.map(
      (list) =>
        _serializeCollaborativeListForUser(
          list,
          userId
        )
    )
  );
});

app.post("/api/lists", _requireAuth, (req, res) => {
  const data = req.body || {};
  const name = String(data.name || "").replace(/\s+/g, " ").trim();
  const description = String(data.description || "").trim();
  const visibility = String(data.visibility || "private").trim().toLowerCase();

  if (!name) return res.status(400).json({ error: "missing_name" });
  if (name.length < 2) return res.status(400).json({ error: "name_too_short" });
  if (name.length > 80) return res.status(400).json({ error: "name_too_long" });
  if (!["private", "public", "collab"].includes(visibility)) {
    return res.status(400).json({ error: "invalid_visibility" });
  }

  const db = _readDb();
  const bucket = _getUserBucket(db, req.session.userId);
  const nowIso = new Date().toISOString();

  const list = {
    id: _uid(),
    name,
    description,
    visibility,
    ownerUserId:
      req.session.userId,
    collaborators: [],
    invitedUserIds: [],
    items: [],
    itemsCount: 0,
    createdAt: nowIso,
    updatedAt: nowIso
  };

  bucket.lists.push(list);
  _writeDb(db);

  res.status(201).json(list);
});

app.post(
  "/api/lists/:id/link-invite",
  _requireAuth,
  (req, res) => {
    const db = _readDb();

    const ownerUserId =
      String(
        req.session.userId || ""
      ).trim();

    const ownerBucket =
      _getUserBucket(
        db,
        ownerUserId
      );

    const listId =
      String(
        req.params.id || ""
      ).trim();

    const listIndex =
      ownerBucket.lists.findIndex(
        (list) =>
          String(list?.id || "") ===
          listId
      );

    if (listIndex === -1) {
      return res.status(404).json({
        error: "not_found"
      });
    }

    const list =
      ownerBucket.lists[listIndex];

    if (
      list.ownerUserId !== ownerUserId
    ) {
      return res.status(403).json({
        error: "not_list_owner"
      });
    }

    if (list.visibility !== "collab") {
      return res.status(400).json({
        error: "list_not_collaborative"
      });
    }

    const challenge =
      createCollaborativeListInviteToken();

    const currentInvites =
      ownerBucket
        .collaborativeListLinkInvites &&
      typeof ownerBucket
        .collaborativeListLinkInvites ===
        "object" &&
      !Array.isArray(
        ownerBucket
          .collaborativeListLinkInvites
      )
        ? ownerBucket
            .collaborativeListLinkInvites
        : {};

    ownerBucket
      .collaborativeListLinkInvites = {
        ...currentInvites,
        [listId]: {
          tokenHash:
            challenge.tokenHash,
          issuedAt:
            challenge.issuedAt
        }
      };

    _writeDb(db);

    return res.status(201).json({
      created: true,
      list: {
        id: list.id,
        name: list.name
      },
      invite: {
        url:
          "https://quacker.es/#list-invite=" +
          encodeURIComponent(
            challenge.token
          ),
        issuedAt:
          challenge.issuedAt
      }
    });
  }
);


app.delete(
  "/api/lists/:id/link-invite",
  _requireAuth,
  (req, res) => {
    const db = _readDb();

    const ownerUserId =
      String(
        req.session.userId || ""
      ).trim();

    const ownerBucket =
      _getUserBucket(
        db,
        ownerUserId
      );

    const listId =
      String(
        req.params.id || ""
      ).trim();

    const listIndex =
      ownerBucket.lists.findIndex(
        (list) =>
          String(list?.id || "") ===
          listId
      );

    if (listIndex === -1) {
      return res.status(404).json({
        error: "not_found"
      });
    }

    const list =
      ownerBucket.lists[listIndex];

    if (
      list.ownerUserId !== ownerUserId
    ) {
      return res.status(403).json({
        error: "not_list_owner"
      });
    }

    const invites =
      ownerBucket
        .collaborativeListLinkInvites;

    if (
      !invites ||
      typeof invites !== "object" ||
      Array.isArray(invites) ||
      !Object.prototype.hasOwnProperty.call(
        invites,
        listId
      )
    ) {
      return res.status(404).json({
        error: "link_invite_not_found"
      });
    }

    delete invites[listId];

    if (
      Object.keys(invites).length === 0
    ) {
      delete ownerBucket
        .collaborativeListLinkInvites;
    }

    _writeDb(db);

    return res.json({
      revoked: true,
      list: {
        id: list.id,
        name: list.name
      }
    });
  }
);


app.post(
  "/api/lists/:id/invites/:username",
  _requireAuth,
  (req, res) => {
    const db = _readDb();

    const ownerUserId =
      String(
        req.session.userId || ""
      ).trim();

    const ownerBucket =
      _getUserBucket(
        db,
        ownerUserId
      );

    const listId =
      String(
        req.params.id || ""
      ).trim();

    const listIndex =
      ownerBucket.lists.findIndex(
        (list) =>
          String(list?.id || "") ===
          listId
      );

    if (listIndex === -1) {
      return res.status(404).json({
        error: "not_found"
      });
    }

    const list =
      ownerBucket.lists[listIndex];

    if (
      list.ownerUserId !== ownerUserId
    ) {
      return res.status(403).json({
        error: "not_list_owner"
      });
    }

    if (list.visibility !== "collab") {
      return res.status(400).json({
        error: "list_not_collaborative"
      });
    }

    const target =
      _findFollowTarget(
        db.users,
        req.params.username
      );

    if (!target) {
      return res.status(404).json({
        error: "not_found"
      });
    }

    if (
      !canInviteToCollaborativeList({
        users: db.users,
        inviterUserId: ownerUserId,
        targetUserId: target.userId
      })
    ) {
      return res.status(404).json({
        error: "not_found"
      });
    }

    const inviteResult =
      addCollaborativeListInvite(
        list,
        target.userId
      );

    if (!inviteResult.ok) {
      if (
        inviteResult.error ===
          "invite_exists" ||
        inviteResult.error ===
          "already_collaborator"
      ) {
        return res.status(409).json({
          error: inviteResult.error
        });
      }

      return res.status(400).json({
        error: inviteResult.error
      });
    }

    const nextList = {
      ...inviteResult.list,
      updatedAt:
        new Date().toISOString()
    };

    ownerBucket.lists[listIndex] =
      nextList;

    _writeDb(db);

    return res.status(201).json({
      invited: true,
      list: {
        id: nextList.id,
        name: nextList.name
      },
      user:
        normalizePublicIdentity(
          target.bucket.profile
        )
    });
  }
);


app.post(
  "/api/user/list-invites/link/accept",
  _requireAuth,
  (req, res) => {
    const token =
      String(
        req.body?.token || ""
      ).trim();

    if (!token) {
      return res.status(400).json({
        error: "missing_token"
      });
    }

    const db = _readDb();

    const targetUserId =
      String(
        req.session.userId || ""
      ).trim();

    let matchedOwnerBucket = null;
    let matchedListIndex = -1;

    for (
      const [ownerUserId]
      of Object.entries(db.users || {})
    ) {
      const ownerBucket =
        _getUserBucket(
          db,
          ownerUserId
        );

      const linkInvites =
        ownerBucket
          .collaborativeListLinkInvites;

      if (
        !linkInvites ||
        typeof linkInvites !== "object" ||
        Array.isArray(linkInvites)
      ) {
        continue;
      }

      for (
        const [listId, challenge]
        of Object.entries(linkInvites)
      ) {
        if (
          !verifyCollaborativeListInviteToken({
            token,
            tokenHash:
              challenge?.tokenHash
          })
        ) {
          continue;
        }

        if (
          isCollaborativeListInviteExpired({
            issuedAt: challenge?.issuedAt
          })
        ) {
          continue;
        }

        const listIndex =
          ownerBucket.lists.findIndex(
            (list) =>
              String(list?.id || "") ===
              String(listId)
          );

        if (listIndex === -1) {
          continue;
        }

        matchedOwnerBucket =
          ownerBucket;

        matchedListIndex =
          listIndex;

        break;
      }

      if (
        matchedOwnerBucket &&
        matchedListIndex !== -1
      ) {
        break;
      }
    }

    if (
      !matchedOwnerBucket ||
      matchedListIndex === -1
    ) {
      return res.status(404).json({
        error: "invite_not_found"
      });
    }

    const list =
      matchedOwnerBucket
        .lists[matchedListIndex];

    if (list.visibility !== "collab") {
      return res.status(400).json({
        error: "list_not_collaborative"
      });
    }

    const invitedBucket =
      _getUserBucket(db, targetUserId);

    const listOwnerUserId =
      String(list.ownerUserId || "").trim();

    const listOwnerBucket =
      db.users?.[listOwnerUserId];

    if (
      !listOwnerBucket ||
      areUsersBlocked(
        listOwnerUserId,
        listOwnerBucket.blockedUserIds,
        targetUserId,
        invitedBucket.blockedUserIds
      )
    ) {
      return res.status(404).json({
        error: "invite_not_found"
      });
    }

    const result =
      addCollaborativeListCollaborator(
        list,
        targetUserId
      );

    if (!result.ok) {
      if (
        result.error ===
          "cannot_add_owner" ||
        result.error ===
          "already_collaborator"
      ) {
        return res.status(409).json({
          error: result.error
        });
      }

      return res.status(400).json({
        error: result.error
      });
    }

    const nextList = {
      ...result.list,
      updatedAt:
        new Date().toISOString()
    };

    matchedOwnerBucket
      .lists[matchedListIndex] =
        nextList;

    _writeDb(db);

    return res.json({
      accepted: true,
      list: {
        id: nextList.id,
        name: nextList.name
      }
    });
  }
);


app.post(
  "/api/user/list-invites/:listId/accept",
  _requireAuth,
  (req, res) => {
    const db = _readDb();

    const targetUserId =
      String(
        req.session.userId || ""
      ).trim();

    const listId =
      String(
        req.params.listId || ""
      ).trim();

    let matchedOwnerBucket = null;
    let matchedListIndex = -1;

    for (
      const [ownerUserId]
      of Object.entries(db.users || {})
    ) {
      const ownerBucket =
        _getUserBucket(
          db,
          ownerUserId
        );

      const listIndex =
        ownerBucket.lists.findIndex(
          (list) =>
            String(list?.id || "") ===
              listId &&
            list.invitedUserIds.includes(
              targetUserId
            )
        );

      if (listIndex === -1) {
        continue;
      }

      matchedOwnerBucket =
        ownerBucket;

      matchedListIndex =
        listIndex;

      break;
    }

    if (
      !matchedOwnerBucket ||
      matchedListIndex === -1
    ) {
      return res.status(404).json({
        error: "invite_not_found"
      });
    }

    if (
      matchedOwnerBucket
        .lists[matchedListIndex]
        .visibility !== "collab"
    ) {
      return res.status(400).json({
        error: "list_not_collaborative"
      });
    }

    const invitedBucket =
      _getUserBucket(db, targetUserId);

    const listOwnerUserId =
      String(
        matchedOwnerBucket
          .lists[matchedListIndex]
          .ownerUserId || ""
      ).trim();

    const listOwnerBucket =
      db.users?.[listOwnerUserId];

    if (
      !listOwnerBucket ||
      areUsersBlocked(
        listOwnerUserId,
        listOwnerBucket.blockedUserIds,
        targetUserId,
        invitedBucket.blockedUserIds
      )
    ) {
      return res.status(404).json({
        error: "invite_not_found"
      });
    }

    const result =
      acceptCollaborativeListInvite(
        matchedOwnerBucket
          .lists[matchedListIndex],
        targetUserId
      );

    if (!result.ok) {
      return res.status(404).json({
        error: result.error
      });
    }

    const nextList = {
      ...result.list,
      updatedAt:
        new Date().toISOString()
    };

    matchedOwnerBucket
      .lists[matchedListIndex] =
        nextList;

    _writeDb(db);

    return res.json({
      accepted: true,
      list: {
        id: nextList.id,
        name: nextList.name
      }
    });
  }
);


app.delete(
  "/api/user/list-invites/:listId",
  _requireAuth,
  (req, res) => {
    const db = _readDb();

    const targetUserId =
      String(
        req.session.userId || ""
      ).trim();

    const listId =
      String(
        req.params.listId || ""
      ).trim();

    let matchedOwnerBucket = null;
    let matchedListIndex = -1;

    for (
      const [ownerUserId]
      of Object.entries(db.users || {})
    ) {
      const ownerBucket =
        _getUserBucket(
          db,
          ownerUserId
        );

      const listIndex =
        ownerBucket.lists.findIndex(
          (list) =>
            String(list?.id || "") ===
              listId &&
            list.invitedUserIds.includes(
              targetUserId
            )
        );

      if (listIndex === -1) {
        continue;
      }

      matchedOwnerBucket =
        ownerBucket;

      matchedListIndex =
        listIndex;

      break;
    }

    if (
      !matchedOwnerBucket ||
      matchedListIndex === -1
    ) {
      return res.status(404).json({
        error: "invite_not_found"
      });
    }

    const result =
      removeCollaborativeListInvite(
        matchedOwnerBucket
          .lists[matchedListIndex],
        targetUserId
      );

    if (!result.ok) {
      return res.status(404).json({
        error: result.error
      });
    }

    const nextList = {
      ...result.list,
      updatedAt:
        new Date().toISOString()
    };

    matchedOwnerBucket
      .lists[matchedListIndex] =
        nextList;

    _writeDb(db);

    return res.json({
      rejected: true,
      list: {
        id: nextList.id,
        name: nextList.name
      }
    });
  }
);




app.delete(
  "/api/lists/:id/members/me",
  _requireAuth,
  (req, res) => {
    const db = _readDb();

    const userId =
      String(
        req.session.userId || ""
      ).trim();

    const listId =
      String(
        req.params.id || ""
      ).trim();

    const ownBucket =
      _getUserBucket(
        db,
        userId
      );

    const ownedList =
      ownBucket.lists.find(
        (list) =>
          String(list?.id || "") ===
            listId &&
          list?.ownerUserId ===
            userId
      );

    if (ownedList) {
      return res.status(409).json({
        error: "owner_cannot_leave"
      });
    }

    let matchedOwnerBucket = null;
    let matchedListIndex = -1;

    for (
      const [ownerUserId]
      of Object.entries(db.users || {})
    ) {
      const ownerBucket =
        _getUserBucket(
          db,
          ownerUserId
        );

      const listIndex =
        ownerBucket.lists.findIndex(
          (list) =>
            String(list?.id || "") ===
              listId &&
            Array.isArray(
              list?.collaborators
            ) &&
            list.collaborators.includes(
              userId
            )
        );

      if (listIndex === -1) {
        continue;
      }

      matchedOwnerBucket =
        ownerBucket;

      matchedListIndex =
        listIndex;

      break;
    }

    if (
      !matchedOwnerBucket ||
      matchedListIndex === -1
    ) {
      return res.status(404).json({
        error: "list_membership_not_found"
      });
    }

    const result =
      removeCollaborativeListCollaborator(
        matchedOwnerBucket
          .lists[matchedListIndex],
        userId
      );

    if (!result.ok) {
      return res.status(400).json({
        error: result.error
      });
    }

    const nextList = {
      ...result.list,
      updatedAt:
        new Date().toISOString()
    };

    matchedOwnerBucket
      .lists[matchedListIndex] =
        nextList;

    _writeDb(db);

    return res.json({
      left: true,
      list: {
        id: nextList.id,
        name: nextList.name
      }
    });
  }
);


app.delete(
  "/api/lists/:id/members/:userId",
  _requireAuth,
  (req, res) => {
    const db = _readDb();

    const ownerUserId =
      String(
        req.session.userId || ""
      ).trim();

    const targetUserId =
      String(
        req.params.userId || ""
      ).trim();

    const listId =
      String(
        req.params.id || ""
      ).trim();

    const ownerBucket =
      _getUserBucket(
        db,
        ownerUserId
      );

    const listIndex =
      ownerBucket.lists.findIndex(
        (list) =>
          String(list?.id || "") ===
          listId
      );

    if (listIndex === -1) {
      return res.status(404).json({
        error: "not_found"
      });
    }

    const list =
      ownerBucket.lists[listIndex];

    if (
      list.ownerUserId !==
      ownerUserId
    ) {
      return res.status(403).json({
        error: "not_list_owner"
      });
    }

    const result =
      removeCollaborativeListCollaborator(
        list,
        targetUserId
      );

    if (!result.ok) {
      if (
        result.error ===
        "collaborator_not_found"
      ) {
        return res.status(404).json({
          error: result.error
        });
      }

      return res.status(400).json({
        error: result.error
      });
    }

    const nextList = {
      ...result.list,
      updatedAt:
        new Date().toISOString()
    };

    ownerBucket.lists[listIndex] =
      nextList;

    _writeDb(db);

    return res.json({
      removed: true,
      userId: targetUserId,
      list: {
        id: nextList.id,
        name: nextList.name
      }
    });
  }
);


app.get(
  "/api/user/list-invites",
  _requireAuth,
  (req, res) => {
    const db = _readDb();

    const targetUserId =
      String(
        req.session.userId || ""
      ).trim();

    const invites = [];

    const targetBucket =
      _getUserBucket(
        db,
        targetUserId
      );

    for (
      const [ownerUserId, ownerBucket]
      of Object.entries(db.users || {})
    ) {
      if (
        areUsersBlocked(
          ownerUserId,
          ownerBucket?.blockedUserIds,
          targetUserId,
          targetBucket.blockedUserIds
        )
      ) {
        continue;
      }
      const lists =
        normalizeCollaborativeLists(
          ownerBucket?.lists,
          {
            fallbackOwnerUserId:
              ownerUserId
          }
        );

      for (const list of lists) {
        if (
          list.visibility !== "collab" ||
          !list.invitedUserIds.includes(
            targetUserId
          )
        ) {
          continue;
        }

        invites.push({
          list: {
            id: list.id,
            name: list.name,
            description:
              list.description || "",
            visibility:
              list.visibility
          },
          owner:
            normalizePublicIdentity(
              ownerBucket?.profile
            )
        });
      }
    }

    return res.json({
      invites
    });
  }
);


app.put("/api/lists", _requireAuth, (req, res) => {
  const incoming = Array.isArray(req.body?.lists) ? req.body.lists : null;

  if (!incoming) {
    return res.status(400).json({ error: "invalid_lists_payload" });
  }

  const db = _readDb();
  const bucket = _getUserBucket(db, req.session.userId);
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  const existingListsById =
    new Map(
      bucket.lists.map(
        (list) => [
          String(list?.id || ""),
          list
        ]
      )
    );

  const foreignListIds =
    new Set();

  for (
    const [
      otherUserId,
      otherBucket
    ] of Object.entries(
      db.users || {}
    )
  ) {
    if (
      String(otherUserId) ===
      String(req.session.userId)
    ) {
      continue;
    }

    const otherLists =
      Array.isArray(otherBucket?.lists)
        ? otherBucket.lists
        : [];

    for (const otherList of otherLists) {
      const otherListId =
        String(
          otherList?.id || ""
        ).trim();

      if (otherListId) {
        foreignListIds.add(
          otherListId
        );
      }
    }
  }

  const deletedListCollaboration =
    bucket.deletedListCollaboration &&
    typeof bucket.deletedListCollaboration === "object" &&
    !Array.isArray(bucket.deletedListCollaboration)
      ? bucket.deletedListCollaboration
      : null;

  const deletedListCollaborationDeletedAtMs =
    Date.parse(
      String(
        deletedListCollaboration?.deletedAt ||
        ""
      )
    );

  const deletedListCollaborationIsFresh =
    Boolean(deletedListCollaboration) &&
    Number.isFinite(
      deletedListCollaborationDeletedAtMs
    ) &&
    nowMs >=
      deletedListCollaborationDeletedAtMs &&
    nowMs -
      deletedListCollaborationDeletedAtMs <=
        10 * 60 * 1000;

  let restoredDeletedListCollaboration =
    false;

  const safeLists = incoming
    .filter((list) => {
      const incomingListId =
        String(
          list?.id || ""
        ).trim();

      if (!incomingListId) {
        return true;
      }

      if (
        existingListsById.has(
          incomingListId
        )
      ) {
        return true;
      }

      return !foreignListIds.has(
        incomingListId
      );
    })
    .map((list) => {
    const items = Array.isArray(list?.items) ? list.items : [];

    const safeItems = items
      .map((entry) => {
        const rawId =
          typeof entry === "string"
            ? entry
            : entry?.id;

        if (!rawId) return null;

        const safeEntry = {
          id: String(rawId),
          addedAt:
            entry?.addedAt ||
            nowIso
        };

        if (
          !entry ||
          typeof entry !== "object" ||
          Array.isArray(entry)
        ) {
          return safeEntry;
        }

        const canonicalType =
          String(
            entry.type || ""
          )
            .trim()
            .toLowerCase();

        const canonicalIdentity =
          _normalizeCanonicalIdentity(
            entry.source,
            canonicalType,
            entry.externalId
          );

        if (
          canonicalIdentity.source &&
          canonicalIdentity.externalId &&
          [
            "serie",
            "pelicula",
            "book",
            "game"
          ].includes(canonicalType)
        ) {
          safeEntry.source =
            canonicalIdentity.source;

          safeEntry.type =
            canonicalType;

          safeEntry.externalId =
            canonicalIdentity.externalId;
        }

        const rawSnapshot =
          entry.itemSnapshot;

        if (
          rawSnapshot &&
          typeof rawSnapshot === "object" &&
          !Array.isArray(rawSnapshot)
        ) {
          const title =
            String(
              rawSnapshot.title || ""
            )
              .trim()
              .slice(0, 120);

          if (title) {
            safeEntry.itemSnapshot = {
              title,
              cover:
                String(
                  rawSnapshot.cover || ""
                )
                  .trim()
                  .slice(0, 500)
            };
          }
        }

        return safeEntry;
      })
      .filter(Boolean);

    const listId =
      list?.id
        ? String(list.id)
        : _uid();

    const existingList =
      existingListsById.get(listId);

    const canRestoreDeletedListCollaboration =
      !existingList &&
      deletedListCollaborationIsFresh &&
      String(
        deletedListCollaboration?.id ||
        ""
      ) === listId;

    const protectedMetadata =
      existingList ||
      (
        canRestoreDeletedListCollaboration
          ? deletedListCollaboration
          : null
      );

    if (canRestoreDeletedListCollaboration) {
      restoredDeletedListCollaboration =
        true;

      const deletedLinkInvite =
        deletedListCollaboration
          ?.linkInvite;

      if (
        deletedLinkInvite &&
        typeof deletedLinkInvite ===
          "object" &&
        !Array.isArray(
          deletedLinkInvite
        ) &&
        /^[a-f0-9]{64}$/.test(
          String(
            deletedLinkInvite
              .tokenHash || ""
          )
            .trim()
            .toLowerCase()
        ) &&
        Number.isFinite(
          Number(
            deletedLinkInvite
              .issuedAt
          )
        )
      ) {
        const currentLinkInvites =
          bucket
            .collaborativeListLinkInvites &&
          typeof bucket
            .collaborativeListLinkInvites ===
            "object" &&
          !Array.isArray(
            bucket
              .collaborativeListLinkInvites
          )
            ? bucket
                .collaborativeListLinkInvites
            : {};

        bucket
          .collaborativeListLinkInvites = {
            ...currentLinkInvites,
            [listId]: {
              tokenHash:
                String(
                  deletedLinkInvite
                    .tokenHash
                )
                  .trim()
                  .toLowerCase(),
              issuedAt:
                Number(
                  deletedLinkInvite
                    .issuedAt
                )
            }
          };
      }
    }

    return normalizeCollaborativeList(
      {
        id: listId,
        name: String(list?.name || "").replace(/\s+/g, " ").trim() || "Sin nombre",
        description: String(list?.description || "").trim(),
        visibility: ["private", "public", "collab"].includes(String(list?.visibility || "").trim().toLowerCase())
          ? String(list.visibility).trim().toLowerCase()
          : "private",
        ownerUserId:
          protectedMetadata?.ownerUserId ||
          req.session.userId,
        collaborators:
          protectedMetadata?.collaborators ||
          [],
        invitedUserIds:
          protectedMetadata?.invitedUserIds ||
          [],
        polls:
          protectedMetadata?.polls ||
          [],
        items: safeItems,
        itemsCount: safeItems.length,
        createdAt: list?.createdAt || nowIso,
        updatedAt: nowIso
      },
      {
        fallbackOwnerUserId:
          req.session.userId
      }
    );
  });

  if (
    restoredDeletedListCollaboration ||
    (
      deletedListCollaboration &&
      !deletedListCollaborationIsFresh
    )
  ) {
    delete bucket.deletedListCollaboration;
  }

  bucket.lists = safeLists;
  _writeDb(db);

  res.json({
    ok: true,
    lists:
      _getVisibleListsForUser(
        db,
        req.session.userId
      ).map(
        (list) =>
          _serializeCollaborativeListForUser(
            list,
            req.session.userId
          )
      )
  });
});

app.patch("/api/lists/:id", _requireAuth, (req, res) => {
  const id = String(req.params.id);
  const patch = req.body || {};

  const db = _readDb();
  const bucket = _getUserBucket(db, req.session.userId);
  const idx = bucket.lists.findIndex((list) => String(list.id) === id);

  if (idx === -1) return res.status(404).json({ error: "not_found" });

  const prev = bucket.lists[idx];

  if (
    getCollaborativeListRole(
      prev,
      req.session.userId
    ) !== "owner"
  ) {
    return res.status(403).json({
      error: "not_list_owner"
    });
  }

  const next = {
    ...prev,
    updatedAt: new Date().toISOString()
  };

  if (Object.prototype.hasOwnProperty.call(patch, "name")) {
    const safeName = String(patch.name || "").replace(/\s+/g, " ").trim();
    if (!safeName) return res.status(400).json({ error: "missing_name" });
    if (safeName.length < 2) return res.status(400).json({ error: "name_too_short" });
    if (safeName.length > 80) return res.status(400).json({ error: "name_too_long" });
    next.name = safeName;
  }

  if (Object.prototype.hasOwnProperty.call(patch, "description")) {
    next.description = String(patch.description || "").trim();
  }

  if (Object.prototype.hasOwnProperty.call(patch, "visibility")) {
    const safeVisibility = String(patch.visibility || "").trim().toLowerCase();
    if (!["private", "public", "collab"].includes(safeVisibility)) {
      return res.status(400).json({ error: "invalid_visibility" });
    }
    next.visibility = safeVisibility;
  }

  next.items = Array.isArray(prev.items) ? prev.items : [];
  next.itemsCount = next.items.length;

  bucket.lists[idx] = next;
  _writeDb(db);

  res.json(
    _serializeCollaborativeListForUser(
      next,
      req.session.userId
    )
  );
});

app.delete("/api/lists/:id", _requireAuth, (req, res) => {
  const id = String(req.params.id);

  const db = _readDb();
  const bucket = _getUserBucket(db, req.session.userId);

  const deletedList =
    bucket.lists.find(
      (list) =>
        String(list?.id || "") === id
    );

  if (!deletedList) {
    return res.status(404).json({
      error: "not_found"
    });
  }

  if (
    getCollaborativeListRole(
      deletedList,
      req.session.userId
    ) !== "owner"
  ) {
    return res.status(403).json({
      error: "not_list_owner"
    });
  }

  const linkInvites =
    bucket
      .collaborativeListLinkInvites;

  const activeLinkInvite =
    linkInvites &&
    typeof linkInvites === "object" &&
    !Array.isArray(linkInvites) &&
    linkInvites[id] &&
    typeof linkInvites[id] ===
      "object" &&
    !Array.isArray(linkInvites[id])
      ? linkInvites[id]
      : null;

  const deletedLinkInvite =
    activeLinkInvite &&
    /^[a-f0-9]{64}$/.test(
      String(
        activeLinkInvite.tokenHash ||
        ""
      )
        .trim()
        .toLowerCase()
    ) &&
    Number.isFinite(
      Number(
        activeLinkInvite.issuedAt
      )
    )
      ? {
          tokenHash:
            String(
              activeLinkInvite
                .tokenHash
            )
              .trim()
              .toLowerCase(),
          issuedAt:
            Number(
              activeLinkInvite
                .issuedAt
            )
        }
      : null;

  bucket.deletedListCollaboration = {
    id,
    ownerUserId:
      String(
        deletedList.ownerUserId ||
        req.session.userId
      ).trim(),
    collaborators:
      Array.isArray(
        deletedList.collaborators
      )
        ? [...deletedList.collaborators]
        : [],
    invitedUserIds:
      Array.isArray(
        deletedList.invitedUserIds
      )
        ? [...deletedList.invitedUserIds]
        : [],
    ...(deletedLinkInvite
      ? {
          linkInvite:
            deletedLinkInvite
        }
      : {}),
    deletedAt:
      new Date().toISOString()
  };

  if (activeLinkInvite) {
    delete linkInvites[id];

    if (
      Object.keys(linkInvites)
        .length === 0
    ) {
      delete bucket
        .collaborativeListLinkInvites;
    }
  }

  bucket.lists =
    bucket.lists.filter(
      (list) =>
        String(list?.id || "") !== id
    );

  _writeDb(db);

  res.json({
    ok: true,
    deleted: 1
  });
});

app.post("/api/lists/:id/polls", _requireAuth, (req, res) => {
  const db = _readDb();

  const userId =
    String(
      req.session.userId || ""
    ).trim();

  const listId =
    String(
      req.params.id || ""
    ).trim();

  const resolved =
    _resolveCollaborativeListForUser(
      db,
      userId,
      listId
    );

  if (!resolved) {
    return res.status(404).json({
      error: "list_not_found"
    });
  }

  const {
    list,
    listIndex,
    ownerBucket
  } = resolved;

  const title =
    String(
      req.body?.title || ""
    )
      .replace(/\s+/g, " ")
      .trim();

  if (!title) {
    return res.status(400).json({
      error: "missing_poll_title"
    });
  }

  if (title.length > 120) {
    return res.status(400).json({
      error: "poll_title_too_long"
    });
  }

  const rawOptionContentKeys =
    req.body?.optionContentKeys;

  if (!Array.isArray(rawOptionContentKeys)) {
    return res.status(400).json({
      error: "invalid_poll_options"
    });
  }

  const requestedContentKeys = [];
  const seenRequestedContentKeys =
    new Set();

  for (const rawKey of rawOptionContentKeys) {
    const contentKey =
      String(rawKey || "").trim();

    if (
      !contentKey ||
      seenRequestedContentKeys.has(
        contentKey
      )
    ) {
      continue;
    }

    seenRequestedContentKeys.add(
      contentKey
    );

    requestedContentKeys.push(
      contentKey
    );
  }

  if (requestedContentKeys.length < 2) {
    return res.status(400).json({
      error: "not_enough_poll_options"
    });
  }

  const listItems =
    Array.isArray(list.items)
      ? list.items
      : [];

  const optionByContentKey =
    new Map();

  for (const entry of listItems) {
    if (
      !entry ||
      typeof entry !== "object" ||
      Array.isArray(entry)
    ) {
      continue;
    }

    const identity =
      normalizeContentIdentity({
        source: entry.source,
        type: entry.type,
        externalId:
          entry.externalId
      });

    if (!identity.ok) {
      continue;
    }

    if (
      optionByContentKey.has(
        identity.key
      )
    ) {
      continue;
    }

    const snapshot =
      entry.itemSnapshot &&
      typeof entry.itemSnapshot ===
        "object" &&
      !Array.isArray(
        entry.itemSnapshot
      )
        ? entry.itemSnapshot
        : {};

    optionByContentKey.set(
      identity.key,
      {
        source: identity.source,
        type: identity.type,
        externalId:
          identity.externalId,
        contentKey:
          identity.key,
        itemSnapshot: {
          title:
            String(
              snapshot.title || ""
            )
              .replace(/\s+/g, " ")
              .trim()
              .slice(0, 120),
          cover:
            String(
              snapshot.cover || ""
            )
              .trim()
              .slice(0, 500)
        }
      }
    );
  }

  const options = [];

  for (
    const contentKey
    of requestedContentKeys
  ) {
    const option =
      optionByContentKey.get(
        contentKey
      );

    if (!option) {
      return res.status(400).json({
        error: "invalid_poll_option"
      });
    }

    options.push(option);
  }

  const rawDeadlineAt =
    req.body?.deadlineAt;

  let deadlineAt = null;

  if (
    rawDeadlineAt !== null &&
    rawDeadlineAt !== undefined &&
    String(rawDeadlineAt).trim()
  ) {
    const deadlineMs =
      Date.parse(
        String(rawDeadlineAt).trim()
      );

    if (!Number.isFinite(deadlineMs)) {
      return res.status(400).json({
        error: "invalid_poll_deadline"
      });
    }

    deadlineAt =
      new Date(
        deadlineMs
      ).toISOString();
  }

  const nowIso =
    new Date().toISOString();

  const poll =
    normalizeCollaborativeListPoll({
      id: _uid(),
      title,
      createdByUserId:
        userId,
      allowMultipleVotes:
        req.body
          ?.allowMultipleVotes ===
        true,
      options,
      votesByUserId: {},
      deadlineAt,
      closedAt: null,
      winnerContentKey: "",
      createdAt: nowIso
    });

  if (!poll) {
    return res.status(400).json({
      error: "invalid_poll"
    });
  }

  list.polls =
    Array.isArray(list.polls)
      ? list.polls
      : [];

  list.polls.push(poll);
  list.updatedAt = nowIso;

  ownerBucket.lists[
    listIndex
  ] = list;

  _writeDb(db);

  return res.status(201).json({
    ok: true,
    poll
  });
});


app.get(
  "/api/lists/:id/polls/:pollId/results",
  _requireAuth,
  (req, res) => {
    const db = _readDb();

    const userId =
      String(
        req.session.userId || ""
      ).trim();

    const listId =
      String(
        req.params.id || ""
      ).trim();

    const pollId =
      String(
        req.params.pollId || ""
      ).trim();

    const resolved =
      _resolveCollaborativeListForUser(
        db,
        userId,
        listId
      );

    if (!resolved) {
      return res.status(404).json({
        error: "list_not_found"
      });
    }

    const {
      list,
      listIndex,
      ownerBucket
    } = resolved;

    list.polls =
      Array.isArray(list.polls)
        ? list.polls
        : [];

    const pollIndex =
      list.polls.findIndex(
        (poll) =>
          String(
            poll?.id || ""
          ) === pollId
      );

    if (pollIndex === -1) {
      return res.status(404).json({
        error: "poll_not_found"
      });
    }

    const finalized =
      finalizeCollaborativeListPollIfExpired(
        list.polls[pollIndex]
      );

    if (!finalized.ok) {
      return res.status(400).json({
        error: finalized.error
      });
    }

    if (finalized.changed) {
      list.polls[pollIndex] =
        finalized.poll;

      list.updatedAt =
        new Date().toISOString();

      ownerBucket.lists[
        listIndex
      ] = list;

      _writeDb(db);
    }

    const poll =
      finalized.poll;

    const results =
      getCollaborativeListPollResults(
        poll
      );

    return res.json({
      ok: true,
      poll:
        _serializeCollaborativeListPollForUser(
          poll,
          userId
        ),
      results
    });
  }
);


app.post(
  "/api/lists/:id/polls/:pollId/close",
  _requireAuth,
  (req, res) => {
    const db = _readDb();

    const userId =
      String(
        req.session.userId || ""
      ).trim();

    const listId =
      String(
        req.params.id || ""
      ).trim();

    const pollId =
      String(
        req.params.pollId || ""
      ).trim();

    const resolved =
      _resolveCollaborativeListForUser(
        db,
        userId,
        listId
      );

    if (!resolved) {
      return res.status(404).json({
        error: "list_not_found"
      });
    }

    const {
      list,
      listIndex,
      ownerBucket,
      role
    } = resolved;

    list.polls =
      Array.isArray(list.polls)
        ? list.polls
        : [];

    const pollIndex =
      list.polls.findIndex(
        (poll) =>
          String(
            poll?.id || ""
          ) === pollId
      );

    if (pollIndex === -1) {
      return res.status(404).json({
        error: "poll_not_found"
      });
    }

    const poll =
      list.polls[pollIndex];

    const pollCreatorUserId =
      String(
        poll?.createdByUserId || ""
      ).trim();

    if (
      role !== "owner" &&
      pollCreatorUserId !== userId
    ) {
      return res.status(403).json({
        error: "not_poll_closer"
      });
    }

    const result =
      closeCollaborativeListPoll(
        poll
      );

    if (!result.ok) {
      return res.status(400).json({
        error: result.error
      });
    }

    list.polls[pollIndex] =
      result.poll;

    list.updatedAt =
      new Date().toISOString();

    ownerBucket.lists[
      listIndex
    ] = list;

    _writeDb(db);

    return res.json({
      ok: true,
      poll:
        _serializeCollaborativeListPollForUser(
          result.poll,
          userId
        )
    });
  }
);


app.put(
  "/api/lists/:id/polls/:pollId/votes/me",
  _requireAuth,
  (req, res) => {
    const db = _readDb();

    const userId =
      String(
        req.session.userId || ""
      ).trim();

    const listId =
      String(
        req.params.id || ""
      ).trim();

    const pollId =
      String(
        req.params.pollId || ""
      ).trim();

    const resolved =
      _resolveCollaborativeListForUser(
        db,
        userId,
        listId
      );

    if (!resolved) {
      return res.status(404).json({
        error: "list_not_found"
      });
    }

    const {
      list,
      listIndex,
      ownerBucket
    } = resolved;

    list.polls =
      Array.isArray(list.polls)
        ? list.polls
        : [];

    const pollIndex =
      list.polls.findIndex(
        (poll) =>
          String(
            poll?.id || ""
          ) === pollId
      );

    if (pollIndex === -1) {
      return res.status(404).json({
        error: "poll_not_found"
      });
    }

    const result =
      castCollaborativeListPollVote(
        list.polls[pollIndex],
        userId,
        req.body?.contentKeys
      );

    if (!result.ok) {
      if (
        result.error ===
        "poll_closed"
      ) {
        return res.status(409).json({
          error: result.error
        });
      }

      return res.status(400).json({
        error: result.error
      });
    }

    list.polls[pollIndex] =
      result.poll;

    list.updatedAt =
      new Date().toISOString();

    ownerBucket.lists[
      listIndex
    ] = list;

    _writeDb(db);

    return res.json({
      ok: true,
      poll:
        _serializeCollaborativeListPollForUser(
          result.poll,
          userId
        )
    });
  }
);


app.post("/api/lists/:id/items", _requireAuth, (req, res) => {
  const listId = String(req.params.id);
  const itemId = String(req.body?.itemId || "").trim();

  if (!itemId) {
    return res.status(400).json({ error: "missing_item_id" });
  }

  const db = _readDb();

  const userId =
    String(
      req.session.userId || ""
    ).trim();

  const bucket =
    _getUserBucket(
      db,
      userId
    );

  bucket.lists = Array.isArray(bucket.lists) ? bucket.lists : [];
  bucket.library = Array.isArray(bucket.library) ? bucket.library : [];

  let list =
    bucket.lists.find(
      (entry) =>
        String(entry?.id) === listId
    );

  if (!list) {
    for (
      const [ownerUserId]
      of Object.entries(db.users || {})
    ) {
      if (ownerUserId === userId) {
        continue;
      }

      const ownerBucket =
        _getUserBucket(
          db,
          ownerUserId
        );

      const candidate =
        ownerBucket.lists.find(
          (entry) =>
            String(entry?.id) === listId
        );

      if (
        !candidate ||
        candidate.visibility !== "collab" ||
        getCollaborativeListRole(
          candidate,
          userId
        ) !== "collaborator" ||
        areUsersBlocked(
          userId,
          bucket.blockedUserIds,
          ownerUserId,
          ownerBucket.blockedUserIds
        )
      ) {
        continue;
      }

      list = candidate;
      break;
    }
  }

  if (!list) {
    return res.status(404).json({ error: "list_not_found" });
  }

  const libraryItem =
    bucket.library.find(
      (entry) =>
        String(entry?.id) === itemId
    );

  if (!libraryItem) {
    return res.status(404).json({ error: "item_not_found" });
  }

  list.items = Array.isArray(list.items) ? list.items : [];

  const canonicalType =
    String(
      libraryItem.type || ""
    )
      .trim()
      .toLowerCase();

  const canonicalIdentity =
    _normalizeCanonicalIdentity(
      libraryItem.source,
      canonicalType,
      libraryItem.externalId
    );

  const already = list.items.some((entry) => {
    const id =
      typeof entry === "string"
        ? entry
        : entry?.id;

    if (String(id) === itemId) {
      return true;
    }

    if (
      typeof entry === "string" ||
      !canonicalIdentity.source ||
      !canonicalIdentity.externalId
    ) {
      return false;
    }

    const entryType =
      String(
        entry?.type || ""
      )
        .trim()
        .toLowerCase();

    const entryIdentity =
      _normalizeCanonicalIdentity(
        entry?.source,
        entryType,
        entry?.externalId
      );

    return (
      entryType === canonicalType &&
      entryIdentity.source ===
        canonicalIdentity.source &&
      entryIdentity.externalId ===
        canonicalIdentity.externalId
    );
  });

  if (already) {
    return res.json({ ok: true, already: true, list });
  }

  const nextEntry = {
    id: itemId,
    addedAt: new Date().toISOString()
  };

  if (
    canonicalIdentity.source &&
    canonicalIdentity.externalId
  ) {
    nextEntry.source =
      canonicalIdentity.source;

    nextEntry.type =
      canonicalType;

    nextEntry.externalId =
      canonicalIdentity.externalId;

    nextEntry.itemSnapshot = {
      title:
        String(
          libraryItem.title || ""
        )
          .trim()
          .slice(0, 120),
      cover:
        String(
          libraryItem.cover || ""
        )
          .trim()
          .slice(0, 500)
    };
  }

  list.items.push(nextEntry);

  list.itemsCount = list.items.length;
  list.updatedAt = new Date().toISOString();

  _writeDb(db);

  return res.status(201).json({
    ok: true,
    list,
    itemId
  });
});

app.delete("/api/lists/:id/items/:itemId", _requireAuth, (req, res) => {
  const listId =
    String(
      req.params.id || ""
    ).trim();

  const itemId =
    String(
      req.params.itemId || ""
    ).trim();

  const db = _readDb();

  const userId =
    String(
      req.session.userId || ""
    ).trim();

  const bucket =
    _getUserBucket(
      db,
      userId
    );

  bucket.lists =
    Array.isArray(bucket.lists)
      ? bucket.lists
      : [];

  bucket.library =
    Array.isArray(bucket.library)
      ? bucket.library
      : [];

  let list =
    bucket.lists.find(
      (entry) =>
        String(entry?.id || "") ===
        listId
    );

  if (!list) {
    for (
      const [ownerUserId]
      of Object.entries(db.users || {})
    ) {
      if (ownerUserId === userId) {
        continue;
      }

      const ownerBucket =
        _getUserBucket(
          db,
          ownerUserId
        );

      const candidate =
        ownerBucket.lists.find(
          (entry) =>
            String(entry?.id || "") ===
            listId
        );

      if (
        !candidate ||
        candidate.visibility !== "collab" ||
        getCollaborativeListRole(
          candidate,
          userId
        ) !== "collaborator" ||
        areUsersBlocked(
          userId,
          bucket.blockedUserIds,
          ownerUserId,
          ownerBucket.blockedUserIds
        )
      ) {
        continue;
      }

      list = candidate;
      break;
    }
  }

  if (!list) {
    return res.status(404).json({
      error: "list_not_found"
    });
  }

  const callerLibraryItem =
    bucket.library.find(
      (entry) =>
        String(entry?.id || "") ===
        itemId
    );

  const callerType =
    String(
      callerLibraryItem?.type || ""
    )
      .trim()
      .toLowerCase();

  const callerIdentity =
    callerLibraryItem
      ? _normalizeCanonicalIdentity(
          callerLibraryItem.source,
          callerType,
          callerLibraryItem.externalId
        )
      : {
          source: "",
          externalId: ""
        };

  list.items =
    Array.isArray(list.items)
      ? list.items
      : [];

  const before =
    list.items.length;

  list.items =
    list.items.filter((entry) => {
      const entryId =
        typeof entry === "string"
          ? entry
          : entry?.id;

      if (
        String(entryId || "") ===
        itemId
      ) {
        return false;
      }

      if (
        typeof entry === "string" ||
        !callerIdentity.source ||
        !callerIdentity.externalId
      ) {
        return true;
      }

      const entryType =
        String(
          entry?.type || ""
        )
          .trim()
          .toLowerCase();

      const entryIdentity =
        _normalizeCanonicalIdentity(
          entry?.source,
          entryType,
          entry?.externalId
        );

      const sameCanonicalItem =
        entryType === callerType &&
        entryIdentity.source ===
          callerIdentity.source &&
        entryIdentity.externalId ===
          callerIdentity.externalId;

      return !sameCanonicalItem;
    });

  const removed =
    before -
    list.items.length;

  if (removed <= 0) {
    return res.status(404).json({
      error: "item_not_in_list"
    });
  }

  list.itemsCount =
    list.items.length;

  list.updatedAt =
    new Date().toISOString();

  _writeDb(db);

  res.json({
    ok: true,
    removed
  });
});


// QA-02-002: seguimiento individual y por temporadas.
function _setSeriesEpisodeWatchState(req, res, wholeSeason) {
  const itemId = String(req.params.itemId || "").trim();
  const seasonText = String(req.params.season || "");
  const episodeText = String(req.params.episode || "");

  if (
    !itemId ||
    !/^[1-9]\d*$/.test(seasonText) ||
    (!wholeSeason && !/^[1-9]\d*$/.test(episodeText)) ||
    typeof req.body?.watched !== "boolean"
  ) {
    return res.status(400).json({ error: "invalid_watch_request" });
  }

  const season = Number(seasonText);
  const episode = wholeSeason ? null : Number(episodeText);

  if (
    !Number.isSafeInteger(season) ||
    (!wholeSeason && !Number.isSafeInteger(episode))
  ) {
    return res.status(400).json({ error: "invalid_watch_request" });
  }

  const db = _readDb();
  const bucket = _getUserBucket(db, req.session.userId);
  const idx = bucket.library.findIndex(
    (item) => String(item?.id || "") === itemId
  );

  if (idx === -1) {
    return res.status(404).json({ error: "not_found" });
  }

  const item = bucket.library[idx];

  if (item.type !== "serie") {
    return res.status(400).json({ error: "not_a_series" });
  }

  if (
    Object.prototype.hasOwnProperty.call(
      req.body || {},
      "expectedUpdatedAt"
    ) &&
    String(req.body.expectedUpdatedAt || "") !==
      String(item.updatedAt || "")
  ) {
    return res.status(409).json({
      error: "stale_library_update"
    });
  }

  const breakdown = item.meta?.seasonBreakdown;

  if (!Array.isArray(breakdown) || breakdown.length === 0) {
    return res.status(409).json({
      error: "missing_season_breakdown"
    });
  }

  const selected = breakdown.find(
    (entry) => Number(entry?.seasonNumber) === season
  );

  if (!selected) {
    return res.status(400).json({ error: "invalid_season" });
  }

  const count = Number(selected.episodeCount);

  if (!Number.isSafeInteger(count) || count <= 0) {
    return res.status(400).json({
      error: "invalid_season_breakdown"
    });
  }

  const history = bucket.consumptionHistory;

  const hasCanonicalHistory = history.some(
    (entry) =>
      String(entry?.itemId || "") === itemId &&
      entry?.eventType === "episode_watched"
  );

  const legacyMap = _sanitizeEpisodeSeenMap(
    item.meta?.episodeSeenMap
  );

  if (!hasCanonicalHistory && Object.keys(legacyMap).length) {
    return res.status(409).json({
      error: "legacy_episode_history_requires_migration"
    });
  }

  const episodes = wholeSeason
    ? Array.from({ length: count }, (_, i) => i + 1)
    : [episode];

  let result;

  try {
    result = applySeriesWatchMutation({
      itemId,
      seasonBreakdown: breakdown,
      history,
      season,
      episodes,
      watched: req.body.watched
    });
  } catch (error) {
    const code = String(error?.message || "");

    if (
      code.startsWith("invalid_") ||
      code === "duplicate_season"
    ) {
      return res.status(400).json({ error: code });
    }

    throw error;
  }

  const changed = result.added.length + result.removed.length;

  if (changed === 0) {
    let responseItem = item;

    if (Number(item.meta?.episodeTrackingVersion) !== 1) {
      const now = new Date().toISOString();

      responseItem = {
        ...item,
        updatedAt: now,
        meta: {
          ...(item.meta || {}),
          episodeTrackingVersion: 1,
          episodeSeenMap: {},
          totalEpisodes: result.totalEpisodes
        }
      };

      bucket.library[idx] = responseItem;
      _writeDb(db);
    }

    return res.json({
      ok: true,
      changed: 0,
      item: responseItem,
      watchedEpisodes: result.watchedEpisodes,
      totalEpisodes: result.totalEpisodes,
      nextEpisode: result.nextEpisode
    });
  }

  const now = new Date().toISOString();

  const addedIds = new Set(
    result.added.map((entry) => entry.id)
  );

  const nextHistory = result.history.map((entry) => {
    if (!addedIds.has(entry.id)) return entry;

    return _normalizeConsumptionEvent({
      ...entry,
      id: _uid(),
      occurredAt: now,
      itemSnapshot: _buildConsumptionItemSnapshot(item)
    });
  });

  if (nextHistory.some((entry) => !entry)) {
    return res.status(500).json({
      error: "invalid_generated_consumption_event"
    });
  }

  const nextSeenMap = {};

  for (const entry of nextHistory) {
    if (
      String(entry?.itemId || "") !== itemId ||
      entry?.eventType !== "episode_watched"
    ) {
      continue;
    }

    const key = `${entry.meta.season}:${entry.meta.episode}`;
    nextSeenMap[key] = entry.occurredAt;
  }

  const next = {
    ...item,
    updatedAt: now,
    progress: result.progress,
    status: result.completed
      ? "completed"
      : result.watchedEpisodes > 0
        ? "watching"
        : "not_started",
    meta: {
      ...(item.meta || {}),
      episodeSeenMap: nextSeenMap,
      episodeTrackingVersion: 1,
      totalEpisodes: result.totalEpisodes,
      ...(result.nextEpisode
        ? {
            season: result.nextEpisode.season,
            episode: result.nextEpisode.episode
          }
        : {})
    }
  };

  // Preparar ambos cambios antes de escribir el JSON una sola vez.
  bucket.consumptionHistory = nextHistory;
  bucket.library[idx] = next;

  _writeDb(db);

  return res.json({
    ok: true,
    changed,
    added: result.added.length,
    removed: result.removed.length,
    item: next,
    watchedEpisodes: result.watchedEpisodes,
    totalEpisodes: result.totalEpisodes,
    nextEpisode: result.nextEpisode
  });
}

app.put(
  "/api/library/:itemId/episodes/:season/:episode",
  _requireAuth,
  (req, res) => {
    return _setSeriesEpisodeWatchState(req, res, false);
  }
);

app.put(
  "/api/library/:itemId/seasons/:season",
  _requireAuth,
  (req, res) => {
    return _setSeriesEpisodeWatchState(req, res, true);
  }
);

app.get("/api/consumption-history", _requireAuth, (req, res) => {
  const db = _readDb();
  const bucket = _getUserBucket(db, req.session.userId);
  const itemId = String(req.query.itemId || "").trim();

  const history = [...bucket.consumptionHistory]
    .filter((event) => {
      if (!itemId) return true;
      return String(event?.itemId || "").trim() === itemId;
    })
    .sort((a, b) => new Date(b.occurredAt) - new Date(a.occurredAt));

  res.json({
    consumptionHistory: history
  });
});

app.post("/api/consumption-history", _requireAuth, (req, res) => {
  const db = _readDb();
  const bucket = _getUserBucket(db, req.session.userId);

  const itemId = String(req.body?.itemId || "").trim();

  if (!itemId) {
    return res.status(400).json({
      error: "missing_item_id"
    });
  }

  const libraryItem = bucket.library.find(
    (item) => String(item?.id || "").trim() === itemId
  );

  if (!libraryItem) {
    return res.status(404).json({
      error: "library_item_not_found"
    });
  }

  const event = _normalizeConsumptionEvent({
    id: _uid(),
    itemId,
    contentType: libraryItem.type,
    itemSnapshot: _buildConsumptionItemSnapshot(libraryItem),
    eventType: req.body?.eventType,
    occurredAt: req.body?.occurredAt || new Date().toISOString(),
    meta: req.body?.meta
  });

  if (!event) {
    return res.status(400).json({
      error: "invalid_consumption_event"
    });
  }

  bucket.consumptionHistory.unshift(event);
  _writeDb(db);

  res.status(201).json({
    event
  });
});

app.delete("/api/consumption-history", _requireAuth, (req, res) => {
  const itemId = String(req.query.itemId || "").trim();
  const sinceIso = _normalizeActivityCreatedAt(req.query.since);

  if (!itemId || !sinceIso) {
    return res.status(400).json({
      error: "missing_params"
    });
  }

  const db = _readDb();
  const bucket = _getUserBucket(db, req.session.userId);
  const before = bucket.consumptionHistory.length;

  bucket.consumptionHistory = bucket.consumptionHistory.filter((event) => {
    if (String(event?.itemId || "").trim() !== itemId) {
      return true;
    }

    const occurredAt = _normalizeActivityCreatedAt(event?.occurredAt);

    if (!occurredAt) {
      return true;
    }

    return new Date(occurredAt) < new Date(sinceIso);
  });

  const removed = before - bucket.consumptionHistory.length;

  _writeDb(db);

  res.json({
    ok: true,
    removed
  });
});

app.get("/api/opinions", _requireAuth, (req, res) => {
  const db = _readDb();
  const bucket = _getUserBucket(db, req.session.userId);
  const itemId = String(req.query.itemId || "").trim();

  const opinions = [...bucket.opinions]
    .filter((opinion) => {
      if (!itemId) return true;

      return (
        String(opinion?.itemId || "").trim() ===
        itemId
      );
    })
    .sort(
      (a, b) =>
        new Date(b.updatedAt) -
        new Date(a.updatedAt)
    );

  res.json({
    opinions
  });
});

app.put(
  "/api/opinions/:itemId",
  _requireAuth,
  (req, res) => {
    const itemId = String(
      req.params.itemId || ""
    ).trim();

    if (!itemId) {
      return res.status(400).json({
        error: "missing_item_id"
      });
    }

    const db = _readDb();
    const bucket = _getUserBucket(
      db,
      req.session.userId
    );

    const existingIndex =
      bucket.opinions.findIndex(
        (opinion) =>
          String(
            opinion?.itemId || ""
          ).trim() === itemId
      );

    const existingOpinion =
      existingIndex >= 0
        ? bucket.opinions[existingIndex]
        : null;

    const libraryItem = bucket.library.find(
      (item) =>
        String(item?.id || "").trim() ===
        itemId
    );

    if (!existingOpinion && !libraryItem) {
      return res.status(404).json({
        error: "library_item_not_found"
      });
    }

    const nowIso = new Date().toISOString();

    const hasRating =
      Object.prototype.hasOwnProperty.call(
        req.body || {},
        "rating"
      );

    const hasTags =
      Object.prototype.hasOwnProperty.call(
        req.body || {},
        "tags"
      );

    const hasReview =
      Object.prototype.hasOwnProperty.call(
        req.body || {},
        "review"
      );

    let review = existingOpinion?.review || null;

    if (hasReview) {
      if (
        req.body?.review &&
        typeof req.body.review === "object" &&
        !Array.isArray(req.body.review)
      ) {
        review = {
          ...req.body.review,
          createdAt:
            existingOpinion?.review?.createdAt ||
            nowIso,
          updatedAt: nowIso
        };
      } else {
        review = req.body?.review ?? null;
      }
    }

    const nextRating = hasRating
      ? req.body?.rating
      : existingOpinion?.rating ?? null;

    const nextTags = hasTags
      ? req.body?.tags
      : existingOpinion?.tags ?? [];

    const emptyOpinion =
      Boolean(existingOpinion) &&
      nextRating === null &&
      Array.isArray(nextTags) &&
      nextTags.length === 0 &&
      review === null;

    if (emptyOpinion) {
      bucket.opinions = bucket.opinions.filter(
        (storedOpinion) =>
          String(
            storedOpinion?.itemId || ""
          ).trim() !== itemId
      );

      _writeDb(db);

      return res.json({
        ok: true,
        deleted: 1,
        opinion: null
      });
    }

    const opinion = _normalizeOpinion({
      itemId,
      contentType:
        existingOpinion?.contentType ||
        libraryItem.type,
      itemSnapshot:
        existingOpinion?.itemSnapshot ||
        _buildConsumptionItemSnapshot(
          libraryItem
        ),
      rating: nextRating,
      tags: nextTags,
      review,
      createdAt:
        existingOpinion?.createdAt ||
        nowIso,
      updatedAt: nowIso
    });

    if (!opinion) {
      return res.status(400).json({
        error: "invalid_opinion"
      });
    }

    if (existingIndex >= 0) {
      bucket.opinions[existingIndex] =
        opinion;
    } else {
      bucket.opinions.unshift(opinion);
    }

    _writeDb(db);

    res
      .status(existingOpinion ? 200 : 201)
      .json({
        opinion
      });
  }
);

app.delete(
  "/api/opinions/:itemId",
  _requireAuth,
  (req, res) => {
    const itemId = String(
      req.params.itemId || ""
    ).trim();

    if (!itemId) {
      return res.status(400).json({
        error: "missing_item_id"
      });
    }

    const db = _readDb();
    const bucket = _getUserBucket(
      db,
      req.session.userId
    );

    const before = bucket.opinions.length;

    bucket.opinions =
      bucket.opinions.filter(
        (opinion) =>
          String(
            opinion?.itemId || ""
          ).trim() !== itemId
      );

    if (bucket.opinions.length === before) {
      return res.status(404).json({
        error: "not_found"
      });
    }

    _writeDb(db);

    res.json({
      ok: true,
      deleted: 1
    });
  }
);

app.get("/api/activities", _requireAuth, (req, res) => {
  const db = _readDb();
  const bucket = _getUserBucket(db, req.session.userId);
  const filter = String(req.query.filter || "all").trim().toLowerCase();
  const limit = Math.max(0, Number(req.query.limit || 0) || 0);
  const itemId = String(req.query.itemId || "").trim();
  const allowedTypes = new Set(["progress", "completed"]);

  const activities = (Array.isArray(bucket.activities) ? bucket.activities : [])
    .filter((activity) => {
      const type = _normalizeActivityType(activity?.type);
      if (!allowedTypes.has(type)) return false;
      if (itemId && String(activity?.targetId || "").trim() !== itemId) return false;
      if (filter === "all" || !filter) return true;
      return type === filter;
    })
    .map((activity) => ({
      id: String(activity?.id || "").trim() || _uid(),
      type: _normalizeActivityType(activity?.type),
      targetType: "library_item",
      targetId: String(activity?.targetId || "").trim(),
      minutes: Number.isFinite(Number(activity?.minutes))
        ? Math.max(0, Number(activity.minutes))
        : 0,
      createdAt: _normalizeActivityCreatedAt(activity?.createdAt) || new Date().toISOString(),
      payload: _normalizeActivityPayload(activity?.payload)
    }))
    .filter((activity) => activity.targetId)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  res.json({
    activities: limit > 0 ? activities.slice(0, limit) : activities
  });
});

app.delete("/api/activities", _requireAuth, (req, res) => {
  const itemId = String(req.query.itemId || "").trim();
  const sinceIso = _normalizeActivityCreatedAt(req.query.since);

  if (!itemId || !sinceIso) {
    return res.status(400).json({ error: "missing_params" });
  }

  const db = _readDb();
  const bucket = _getUserBucket(db, req.session.userId);
  const before = Array.isArray(bucket.activities) ? bucket.activities.length : 0;

  bucket.activities = (Array.isArray(bucket.activities) ? bucket.activities : []).filter((entry) => {
    const targetId = String(entry?.targetId || "").trim();
    const type = _normalizeActivityType(entry?.type);
    const createdAt = _normalizeActivityCreatedAt(entry?.createdAt);

    if (targetId !== itemId) return true;
    if (!["progress", "completed"].includes(type)) return true;
    if (!createdAt) return true;

    return new Date(createdAt) < new Date(sinceIso);
  });

  const removed = before - bucket.activities.length;
  _writeDb(db);

  res.json({ ok: true, removed });
});

app.get("/api/notifications", _requireAuth, (req, res) => {
  const db = _readDb();
  const bucket = _getUserBucket(db, req.session.userId);

  res.json({
    notifications: _normalizeUserNotificationsList(bucket.notifications)
  });
});

app.post("/api/notifications", _requireAuth, (req, res) => {
  const db = _readDb();
  const bucket = _getUserBucket(db, req.session.userId);
  const nextNotification = _normalizeUserNotification(req.body || {});

  if (!nextNotification) {
    return res.status(400).json({ error: "invalid_notification" });
  }

  bucket.notifications = _normalizeUserNotificationsList([
    nextNotification,
    ...(Array.isArray(bucket.notifications) ? bucket.notifications : [])
  ]);
  _writeDb(db);

  res.status(201).json(nextNotification);
});

app.delete("/api/notifications/:id", _requireAuth, (req, res) => {
  const targetId = _normalizeNotificationId(req.params.id);
  if (!targetId) {
    return res.status(400).json({ error: "missing_id" });
  }

  const db = _readDb();
  const bucket = _getUserBucket(db, req.session.userId);
  const before = bucket.notifications.length;

  bucket.notifications = _normalizeUserNotificationsList(bucket.notifications).filter(
    (entry) => entry.id !== targetId
  );

  if (bucket.notifications.length === before) {
    return res.status(404).json({ error: "not_found" });
  }

  _writeDb(db);
  res.json({ ok: true, removed: 1 });
});

app.delete("/api/notifications", _requireAuth, (req, res) => {
  const db = _readDb();
  const bucket = _getUserBucket(db, req.session.userId);

  bucket.notifications = [];
  _writeDb(db);

  res.json({ ok: true, cleared: true });
});

app.put("/api/notifications", _requireAuth, (req, res) => {
  const db = _readDb();
  const bucket = _getUserBucket(db, req.session.userId);
  const nextList = _normalizeUserNotificationsList(req.body?.notifications);

  bucket.notifications = nextList;
  _writeDb(db);

  res.json({
    ok: true,
    notifications: nextList
  });
});

// ===== LIBRARY =====
app.get(
  "/api/library/:id/legacy-cover",
  _requireAuth,
  _asyncHandler(async (req, res) => {
    const db = _readDb();
    const bucket = _getUserBucket(db, req.session.userId);
    const id = String(req.params.id || "").trim();

    const item = bucket.library.find(
      (entry) => String(entry?.id || "") === id
    );

    if (!item || item.source !== "open_library") {
      return res.status(404).json({
        error: "legacy_cover_not_found"
      });
    }

    const cover = String(item.cover || "").trim();
    let coverUrl;

    try {
      coverUrl = new URL(cover);
    } catch {
      return res.status(404).json({
        error: "legacy_cover_not_available"
      });
    }

    if (
      coverUrl.protocol !== "https:" ||
      coverUrl.hostname !== "books.google.com" ||
      coverUrl.port ||
      coverUrl.username ||
      coverUrl.password ||
      coverUrl.pathname !== "/books/content" ||
      !coverUrl.searchParams.get("id")
    ) {
      return res.status(404).json({
        error: "legacy_cover_not_available"
      });
    }

    const signal = AbortSignal.timeout(5000);
    let response;

    try {
      response = await fetch(coverUrl, {
        method: "GET",
        headers: {
          Accept: "image/jpeg,image/png,image/webp,image/*;q=0.8"
        },
        redirect: "error",
        signal
      });
    } catch (error) {
      if (
        signal.aborted &&
        signal.reason?.name === "TimeoutError"
      ) {
        return res.status(504).json({
          error: "legacy_cover_timeout"
        });
      }

      return res.status(502).json({
        error: "legacy_cover_fetch_failed"
      });
    }

    if (!response.ok) {
      return res.status(502).json({
        error: "legacy_cover_fetch_failed"
      });
    }

    const contentType = String(
      response.headers.get("content-type") || ""
    )
      .split(";")[0]
      .trim()
      .toLowerCase();

    const allowedTypes = new Set([
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/gif"
    ]);

    if (!allowedTypes.has(contentType)) {
      return res.status(502).json({
        error: "legacy_cover_invalid_type"
      });
    }

    const maxBytes = 2 * 1024 * 1024;
    const declaredLength = Number(
      response.headers.get("content-length") || 0
    );

    if (
      Number.isFinite(declaredLength) &&
      declaredLength > maxBytes
    ) {
      return res.status(502).json({
        error: "legacy_cover_too_large"
      });
    }

    const image = Buffer.from(
      await response.arrayBuffer()
    );

    if (image.length > maxBytes) {
      return res.status(502).json({
        error: "legacy_cover_too_large"
      });
    }

    res.setHeader("Content-Type", contentType);
    res.setHeader(
      "Cache-Control",
      "private, max-age=86400"
    );

    return res.send(image);
  })
);

app.post("/api/library/import/preview", _requireAuth, async (req, res) => {
  const text = String(req.body?.text ?? "");

  if (!text.trim()) {
    return res.status(400).json({
      error: "missing_import_text"
    });
  }

  const db = _readDb();
  const bucket = _getUserBucket(
    db,
    req.session.userId
  );

  try {
    const preview =
      await buildLibraryImportPreview({
        text,
        library: Array.isArray(bucket.library)
          ? bucket.library
          : []
      });

    return res.json(preview);
  } catch (error) {
    const code = String(
      error?.code ||
      "library_import_preview_failed"
    );

    const clientErrors = new Set([
      "unsupported_import_format",
      "csv_unclosed_quote",
      "csv_empty",
      "csv_empty_header",
      "csv_duplicate_header",
      "csv_missing_required_headers",
      "csv_column_count_mismatch",
      "csv_unsupported_header"
    ]);

    if (clientErrors.has(code)) {
      return res.status(400).json({
        error: code
      });
    }

    console.error(
      "[Library import preview]",
      error
    );

    return res.status(500).json({
      error: "library_import_preview_failed"
    });
  }
});

app.get("/api/library", _requireAuth, (req, res) => {
  const db = _readDb();
  const bucket = _getUserBucket(db, req.session.userId);

  res.json(
    bucket.library.map((item) => ({
      ...item,
      cover: _normalizeLibraryCover(item)
    }))
  );
});

app.get("/api/library/:id", _requireAuth, (req, res) => {
  const db = _readDb();
  const bucket = _getUserBucket(db, req.session.userId);

  const id = String(req.params.id);
  const item = bucket.library.find((it) => String(it.id) === id);
  if (!item) return res.status(404).json({ error: "not_found" });

  res.json({
    ...item,
    cover: _normalizeLibraryCover(item)
  });
});

app.post("/api/library/restore", _requireAuth, (req, res) => {
  const body = req.body || {};
  const data = body.item && typeof body.item === "object" && !Array.isArray(body.item)
    ? body.item
    : body;

  const id = String(data.id || "").trim();
  const title = _normalizeContentText(data.title);
  const type = String(data.type || "pelicula").trim().toLowerCase();
  const canonicalIdentity = _normalizeCanonicalIdentity(data.source, type, data.externalId);

  const allowedTypes = new Set(["serie", "pelicula", "book", "game"]);
  const allowedStatuses = new Set([
    "pending",
    "not_started",
    "in_progress",
    "watching",
    "reading",
    "playing",
    "completed"
  ]);

  if (!id) return res.status(400).json({ error: "missing_id" });
  if (!title) return res.status(400).json({ error: "missing_title" });
  if (title.length < 2) return res.status(400).json({ error: "title_too_short" });
  if (title.length > 120) return res.status(400).json({ error: "title_too_long" });
  if (!allowedTypes.has(type)) return res.status(400).json({ error: "invalid_type" });
  if (!canonicalIdentity.source || !canonicalIdentity.externalId) {
    return res.status(400).json({ error: "missing_identity" });
  }

  if (
    Object.prototype.hasOwnProperty.call(data, "status") &&
    data.status != null &&
    String(data.status).trim() !== ""
  ) {
    const status = String(data.status || "").trim().toLowerCase();
    if (!allowedStatuses.has(status)) {
      return res.status(400).json({ error: "invalid_status" });
    }
  }

  const rawProgress = Number(data.progress ?? 0);
  const safeProgress = Number.isFinite(rawProgress)
    ? Math.max(0, Math.min(100, rawProgress))
    : 0;

  const db = _readDb();
  const bucket = _getUserBucket(db, req.session.userId);
  bucket.library = Array.isArray(bucket.library) ? bucket.library : [];

  const existing = bucket.library.find((it) => String(it.id) === id);

  if (existing) {
    return res.json({
      ok: true,
      already: true,
      alreadyExists: true,
      item: {
        ...existing,
        alreadyExists: true
      }
    });
  }

  const duplicate = bucket.library.find((it) =>
    _isSameLibraryIdentity(it, {
      title,
      type,
      source: canonicalIdentity.source,
      externalId: canonicalIdentity.externalId
    })
  );

  if (duplicate) {
    return res.json({
      ok: true,
      already: true,
      alreadyExists: true,
      item: {
        ...duplicate,
        alreadyExists: true
      }
    });
  }

  const nowIso = new Date().toISOString();
  const item = {
    id,
    type,
    title,
    source: canonicalIdentity.source,
    externalId: canonicalIdentity.externalId,
    status: _normalizeLibraryStatus(data.status, type, safeProgress),
    progress: safeProgress,
    meta: _sanitizeLibraryMeta(data.meta),
    cover: String(data.cover || "").trim().slice(0, 500),
    createdAt: String(data.createdAt || nowIso),
    updatedAt: nowIso
  };

  if (body.toFront === false) {
    bucket.library.push(item);
  } else {
    bucket.library.unshift(item);
  }

  _writeDb(db);

  res.status(201).json({ ok: true, item });
});

function _addLibraryItem(
  bucket,
  data,
  {
    id = _uid(),
    nowIso = new Date().toISOString()
  } = {}
) {
  const title = _normalizeContentText(data.title);
  const type = String(
    data.type || "pelicula"
  ).trim().toLowerCase();

  const canonicalIdentity =
    _normalizeCanonicalIdentity(
      data.source,
      type,
      data.externalId
    );

  const allowedTypes = new Set([
    "serie",
    "pelicula",
    "book",
    "game"
  ]);

  const allowedStatuses = new Set([
    "pending",
    "not_started",
    "in_progress",
    "watching",
    "reading",
    "playing",
    "completed"
  ]);

  if (!title) {
    return {
      ok: false,
      error: "missing_title"
    };
  }

  if (title.length < 2) {
    return {
      ok: false,
      error: "title_too_short"
    };
  }

  if (title.length > 120) {
    return {
      ok: false,
      error: "title_too_long"
    };
  }

  if (!allowedTypes.has(type)) {
    return {
      ok: false,
      error: "invalid_type"
    };
  }

  if (
    !canonicalIdentity.source ||
    !canonicalIdentity.externalId
  ) {
    return {
      ok: false,
      error: "missing_identity"
    };
  }

  if (
    Object.prototype.hasOwnProperty.call(
      data,
      "status"
    ) &&
    data.status != null &&
    String(data.status).trim() !== ""
  ) {
    const status =
      String(data.status || "")
        .trim()
        .toLowerCase();

    if (!allowedStatuses.has(status)) {
      return {
        ok: false,
        error: "invalid_status"
      };
    }
  }

  const rawProgress =
    Number(data.progress ?? 0);

  const progress =
    Number.isFinite(rawProgress)
      ? Math.max(
          0,
          Math.min(100, rawProgress)
        )
      : 0;

  bucket.library =
    Array.isArray(bucket.library)
      ? bucket.library
      : [];

  const duplicate =
    bucket.library.find(
      (item) =>
        _isSameLibraryIdentity(
          item,
          {
            title,
            type,
            source:
              canonicalIdentity.source,
            externalId:
              canonicalIdentity.externalId
          }
        )
    );

  if (duplicate) {
    return {
      ok: true,
      alreadyExists: true,
      item: duplicate
    };
  }

  let safeProgress =
    Number(progress);

  if (!Number.isFinite(safeProgress)) {
    safeProgress = 0;
  }

  safeProgress =
    Math.max(
      0,
      Math.min(100, safeProgress)
    );

  const status =
    _normalizeLibraryStatus(
      data.status,
      type,
      safeProgress
    );

  const item = {
    id,
    type,
    title,
    source:
      canonicalIdentity.source,
    externalId:
      canonicalIdentity.externalId,
    status,
    progress: safeProgress,
    meta:
      _sanitizeLibraryMeta(data.meta),
    cover:
      String(data.cover || "")
        .trim()
        .slice(0, 500),
    createdAt: nowIso,
    updatedAt: nowIso
  };

  bucket.library.push(item);

  return {
    ok: true,
    alreadyExists: false,
    item
  };
}

app.post(
  "/api/library/import/confirm",
  _requireAuth,
  async (req, res) => {
    const rows =
      Array.isArray(req.body?.rows)
        ? req.body.rows
        : null;

    if (!rows) {
      return res.status(400).json({
        error: "missing_import_rows"
      });
    }

    const userId = req.session.userId;

    const summary = {
      total: rows.length,
      imported: 0,
      duplicate: 0,
      skipped: 0,
      failed: 0
    };

    const items = [];
    const prepared = [];

    // Resolver primero las operaciones asincronas.
    // No mantener snapshots de la base de datos.
    for (const row of rows) {
      if (
        String(row?.status || "") !==
        "matched"
      ) {
        summary.skipped += 1;
        continue;
      }

      const match =
        row?.match &&
        typeof row.match === "object" &&
        !Array.isArray(row.match)
          ? row.match
          : null;

      const data =
        row?.data &&
        typeof row.data === "object" &&
        !Array.isArray(row.data)
          ? row.data
          : {};

      if (!match) {
        summary.failed += 1;
        continue;
      }

      const matchMeta =
        match?.meta &&
        typeof match.meta === "object" &&
        !Array.isArray(match.meta)
          ? match.meta
          : {};

      const meta = {
        ...matchMeta
      };

      if (
        data.year != null &&
        data.year !== "" &&
        meta.year == null
      ) {
        meta.year = data.year;
      }

      if (
        data.author != null &&
        String(data.author).trim() &&
        meta.author == null
      ) {
        meta.author =
          String(data.author).trim();
      }

      const hydratedMeta =
        await hydrateLibraryImportMeta({
          match,
          meta,
          getTmdbDetail
        });

      prepared.push({
        title: match.title || data.title,
        type: match.type || data.type,
        source: match.source,
        externalId: match.externalId,
        cover: String(match.cover || "")
          .trim()
          .slice(0, 500),
        status: data.status,
        progress: data.progress,
        meta: hydratedMeta
      });
    }

    // NEW-03A: releer la base actual despues de los await.
    // Desde aqui hasta _writeDb no hay esperas asincronas.
    const db = _readDb();

    const bucket = _getUserBucket(
      db,
      userId
    );

    for (const data of prepared) {
      const result = _addLibraryItem(
        bucket,
        data
      );

      if (!result.ok) {
        summary.failed += 1;
        continue;
      }

      if (result.alreadyExists) {
        summary.duplicate += 1;
        continue;
      }

      summary.imported += 1;
      items.push(result.item);
    }

    if (summary.imported > 0) {
      const onboarding = bucket.ui?.homeOnboarding;

      if (
        onboarding?.version === 1 &&
        onboarding.status === "pending"
      ) {
        onboarding.importCompleted = true;
      }

      _writeDb(db);
    }

    return res.json({
      ok: true,
      summary,
      items
    });
  }
);

app.post(
  "/api/library",
  _requireAuth,
  (req, res) => {
    const db = _readDb();

    const bucket =
      _getUserBucket(
        db,
        req.session.userId
      );

    const result =
      _addLibraryItem(
        bucket,
        req.body || {}
      );

    if (!result.ok) {
      return res.status(400).json({
        error: result.error
      });
    }

    if (result.alreadyExists) {
      return res.json({
        ok: true,
        already: true,
        alreadyExists: true,
        item: {
          ...result.item,
          alreadyExists: true
        }
      });
    }

    _writeDb(db);

    return res.json(
      result.item
    );
  }
);

// HOME-04B3B.1: identificar efectos exactos de una mutacion.
// HOME-04B3B.2: recibos opacos de corta duracion.
// No se guardan tokens ni snapshots en la base de datos.
function _createLibraryUndoReceiptStore({
  now = () => Date.now(),
  ttlMs = 120000,
  maxEntries = 1024
} = {}) {
  const entries = new Map();

  if (
    !Number.isSafeInteger(ttlMs) ||
    ttlMs <= 0 ||
    !Number.isSafeInteger(maxEntries) ||
    maxEntries <= 0
  ) {
    throw new TypeError("invalid_undo_store_limits");
  }

  const clone = value =>
    JSON.parse(JSON.stringify(value));

  const fingerprint = item =>
    crypto.createHash("sha256")
      .update(JSON.stringify(item), "utf8")
      .digest("hex");

  function prune(at) {
    for (const [token, record] of entries) {
      if (record.expiresAt <= at) {
        entries.delete(token);
      }
    }
  }

  function issue(userId, receipt, previousItem, currentItem) {
    const ownerId = String(userId || "").trim();
    const itemId = String(receipt?.itemId || "").trim();

    if (
      !ownerId ||
      !itemId ||
      !previousItem ||
      !currentItem ||
      String(previousItem.id || "") !== itemId ||
      String(currentItem.id || "") !== itemId ||
      !receipt.updatedAt ||
      receipt.updatedAt !== currentItem.updatedAt
    ) {
      return null;
    }

    const at = now();

    prune(at);

    let token;

    do {
      token = crypto.randomBytes(32).toString("hex");
    } while (entries.has(token));

    const record = {
      ownerId,
      itemId,
      expiresAt: at + ttlMs,
      receipt: clone(receipt),
      previousItem: clone(previousItem),
      fingerprint: fingerprint(currentItem)
    };

    while (entries.size >= maxEntries) {
      entries.delete(entries.keys().next().value);
    }

    entries.set(token, record);

    return token;
  }

  function lookup(token, userId, itemId, currentItem) {
    if (
      typeof token !== "string" ||
      !/^[a-f0-9]{64}$/.test(token)
    ) {
      return null;
    }

    prune(now());

    const record = entries.get(token);

    if (
      !record ||
      record.ownerId !== String(userId || "").trim() ||
      record.itemId !== String(itemId || "").trim() ||
      !currentItem ||
      String(currentItem.id || "") !== record.itemId ||
      currentItem.updatedAt !== record.receipt.updatedAt ||
      fingerprint(currentItem) !== record.fingerprint
    ) {
      return null;
    }

    return {
      receipt: clone(record.receipt),
      previousItem: clone(record.previousItem)
    };
  }

  function consume(token) {
    return entries.delete(token);
  }

  return { issue, lookup, consume };
}

const _libraryUndoReceiptStore =
  _createLibraryUndoReceiptStore();

function _snapshotLibraryUndoIds(bucket, itemId) {
  const targetId = String(itemId || "").trim();

  function ids(entries, belongs) {
    if (!targetId || !Array.isArray(entries)) return [];

    return [...new Set(
      entries
        .filter(entry => entry && belongs(entry))
        .map(entry => String(entry.id || "").trim())
        .filter(Boolean)
    )];
  }

  return {
    activityIds: ids(
      bucket.activities,
      entry => String(entry.targetId || "").trim() === targetId
    ),
    consumptionIds: ids(
      bucket.consumptionHistory,
      entry => String(entry.itemId || "").trim() === targetId
    ),
    notificationIds: ids(
      bucket.notifications,
      entry =>
        entry.action === "rate_content" &&
        String(entry.itemId || "").trim() === targetId
    )
  };
}

function _buildLibraryUndoReceipt(bucket, itemId, before, next) {
  const after = _snapshotLibraryUndoIds(bucket, itemId);

  const added = key => {
    const previous = new Set(before[key]);
    return after[key].filter(id => !previous.has(id));
  };

  return {
    itemId: String(itemId),
    updatedAt: String(next.updatedAt || ""),
    activityIds: added("activityIds"),
    consumptionIds: added("consumptionIds"),
    notificationIds: added("notificationIds")
  };
}

function _applyLibraryTransitionEffects({
  bucket,
  id,
  prevProgress,
  prevCompleted,
  next,
  patch,
  rawPatch,
  shouldLogActivity,
  nowIso
}) {
  const nextProgress = Math.max(0, Math.min(100, Number(next.progress ?? 0)));
  const nextCompleted = nextProgress >= 100 || next.status === "completed";
  const activityCreatedAt = resolveActivityCreatedAt({
    hasExplicitLastActivityAt:
      Object.prototype.hasOwnProperty.call(patch, "lastActivityAt"),
    lastActivityAt: next.lastActivityAt,
    nowIso,
    normalize: _normalizeActivityCreatedAt
  });

  const explicitSeriesActivityPayload = (
    next.type === "serie" &&
    rawPatch?.activityPayload &&
    typeof rawPatch.activityPayload === "object" &&
    !Array.isArray(rawPatch.activityPayload)
  )
    ? _normalizeActivityPayload(rawPatch.activityPayload)
    : null;

  const explicitGameConsumptionPayload = (
    next.type === "game" &&
    rawPatch?.consumptionPayload &&
    typeof rawPatch.consumptionPayload === "object" &&
    !Array.isArray(rawPatch.consumptionPayload)
  )
    ? {
        eventType: String(
          rawPatch.consumptionPayload.eventType || ""
        ).trim(),
        durationHours: Number(
          rawPatch.consumptionPayload.durationHours
        )
      }
    : null;

  let activityType = "";

  if (shouldLogActivity) {
    if (!prevCompleted && nextCompleted) {
      activityType = "completed";
    } else if (
      next.type === "serie" &&
      explicitSeriesActivityPayload
    ) {
      activityType = "progress";
    } else if (nextProgress > 0 && nextProgress !== prevProgress) {
      activityType = "progress";
    }
  }

  if (activityType) {
    next.lastActivityAt = activityCreatedAt;
    const activityPayload = next.type === "serie"
      ? _normalizeActivityPayload({
        ...(explicitSeriesActivityPayload || {
          season: next?.meta?.season,
          episode: next?.meta?.episode
        }),
        progress: nextProgress
      })
      : _normalizeActivityPayload({
        progress: nextProgress
      });
    _appendUserActivity(bucket, {
      type: activityType,
      targetId: id,
      minutes: 20,
      createdAt: activityCreatedAt,
      payload: activityPayload
    });
  }

  if (
    shouldLogActivity &&
    activityType &&
    next.type === "serie" &&
    explicitSeriesActivityPayload
  ) {
    const consumptionEvent = _normalizeConsumptionEvent({
      id: _uid(),
      itemId: id,
      contentType: next.type,
      itemSnapshot: _buildConsumptionItemSnapshot(next),
      eventType: "episode_watched",
      occurredAt: activityCreatedAt,
      meta: {
        season: explicitSeriesActivityPayload.season,
        episode: explicitSeriesActivityPayload.episode
      }
    });

    if (consumptionEvent) {
      bucket.consumptionHistory.unshift(consumptionEvent);
    }
  }

  if (_shouldRecordAutomaticMovieWatch({
    contentType: next.type,
    prevCompleted,
    nextCompleted,
    shouldLogActivity
  })) {
    const consumptionEvent = _normalizeConsumptionEvent({
      id: _uid(),
      itemId: id,
      contentType: next.type,
      itemSnapshot: _buildConsumptionItemSnapshot(next),
      eventType: "watched",
      occurredAt: activityCreatedAt,
      meta: {}
    });

    if (consumptionEvent) {
      bucket.consumptionHistory.unshift(consumptionEvent);
    }
  }

  if (
    shouldLogActivity &&
    !prevCompleted &&
    nextCompleted &&
    next.type === "book"
  ) {
    const consumptionEvent = _normalizeConsumptionEvent({
      id: _uid(),
      itemId: id,
      contentType: next.type,
      itemSnapshot: _buildConsumptionItemSnapshot(next),
      eventType: "read_completed",
      occurredAt: activityCreatedAt,
      meta: {}
    });

    if (consumptionEvent) {
      bucket.consumptionHistory.unshift(consumptionEvent);
    }
  }

  // HOME-04B2A: sesion explicita, independiente de la posicion acumulada.
  if (
    shouldLogActivity && next.type === "book" &&
    rawPatch?.consumptionPayload?.eventType === "pages_read"
  ) {
    const consumptionEvent = _normalizeConsumptionEvent({
      id: _uid(),
      itemId: id,
      contentType: next.type,
      itemSnapshot: _buildConsumptionItemSnapshot(next),
      eventType: "pages_read",
      occurredAt: nowIso,
      meta: { pages: rawPatch.consumptionPayload.pages }
    });
    if (consumptionEvent) bucket.consumptionHistory.unshift(consumptionEvent);
  }

  if (
    shouldLogActivity &&
    next.type === "game" &&
    explicitGameConsumptionPayload?.eventType === "played" &&
    Number.isFinite(explicitGameConsumptionPayload.durationHours) &&
    explicitGameConsumptionPayload.durationHours > 0
  ) {
    const consumptionEvent = _normalizeConsumptionEvent({
      id: _uid(),
      itemId: id,
      contentType: next.type,
      itemSnapshot: _buildConsumptionItemSnapshot(next),
      eventType: "played",
      occurredAt: activityCreatedAt,
      meta: {
        durationHours: explicitGameConsumptionPayload.durationHours
      }
    });

    if (consumptionEvent) {
      bucket.consumptionHistory.unshift(consumptionEvent);
    }
  }

  if (
    shouldLogActivity &&
    !prevCompleted &&
    nextCompleted &&
    next.type === "game"
  ) {
    const consumptionEvent = _normalizeConsumptionEvent({
      id: _uid(),
      itemId: id,
      contentType: next.type,
      itemSnapshot: _buildConsumptionItemSnapshot(next),
      eventType: "completed",
      occurredAt: activityCreatedAt,
      meta: {}
    });

    if (consumptionEvent) {
      bucket.consumptionHistory.unshift(consumptionEvent);
    }
  }

  if (
    _shouldCreateCompletionOpinionPrompt({
      prevCompleted,
      nextCompleted,
      opinions: bucket.opinions,
      notifications: bucket.notifications,
      itemId: id,
      contentType: next.type
    })
  ) {
    const isEnglish =
      bucket.profile?.language === "en";

    const notification =
      _normalizeUserNotification({
        title: isEnglish
          ? `You've finished ${next.title}`
          : `Has terminado ${next.title}`,
        text: isEnglish
          ? "What did you think?"
          : "¿Qué te ha parecido?",
        color: "#2563eb",
        icon: "check",
        action: "rate_content",
        itemId: id,
        contentType: next.type,
        createdAt: nowIso
      });

    if (notification) {
      bucket.notifications =
        _normalizeUserNotificationsList([
          notification,
          ...(Array.isArray(bucket.notifications)
            ? bucket.notifications
            : [])
        ]);
    }
  }

}

// QA-1437F: progreso absoluto de lectura.
function _planAbsoluteBookProgress({
  itemId,
  previousPages,
  nextPages,
  previousCompleted,
  nextCompleted,
  history
}) {
  if (!Number.isSafeInteger(previousPages) ||
      previousPages < 0 ||
      !Number.isSafeInteger(nextPages) ||
      nextPages < 0 ||
      !Array.isArray(history)) {
    throw new TypeError("invalid_book_progress");
  }

  const belongs = event =>
    String(event?.itemId || "") === itemId &&
    event?.contentType === "book";

  const candidates = history
    .map((event, index) => ({ event, index }))
    .filter(({ event }) => belongs(event))
    .sort((a, b) =>
      Date.parse(b.event.occurredAt) -
      Date.parse(a.event.occurredAt) ||
      a.index - b.index
    );

  // AUD-DS09: corregir metadatos de una lectura terminada
  // no debe crear consumo nuevo.
  if (previousCompleted && nextCompleted &&
      nextPages >= previousPages) {
    return {
      pagesToAdd: 0,
      changed: false,
      history
    };
  }

  const correctingCompletion =
    previousCompleted && !nextCompleted;

  const inspectCompletedCycle = previousCompleted;
  let completionInspected = false;

  const activePages = [];
  let completionToRemove = -1;
  let tracked = 0;

  for (const entry of candidates) {
    if (entry.event.eventType === "read_completed") {
      if (inspectCompletedCycle &&
          !completionInspected) {
        completionInspected = true;

        if (correctingCompletion) {
          completionToRemove = entry.index;
        }

        continue;
      }
      break;
    }

    const pages = entry.event.meta?.pages;

    if (entry.event.eventType !== "pages_read" ||
        !Number.isSafeInteger(pages) ||
        pages <= 0) continue;

    tracked += pages;

    if (!Number.isSafeInteger(tracked)) {
      throw new TypeError("invalid_book_progress");
    }

    activePages.push(entry);
  }

  const delta = nextPages - previousPages;

  // Una subida solo registra paginas nuevas.
  // Una bajada rectifica los registros mas recientes.
  const pagesToAdd = Math.max(
    0,
    Math.min(
      previousCompleted ? 0 : delta,
      nextPages - tracked
    )
  );

  let remaining = Math.min(
    tracked,
    Math.max(0, -delta, tracked - nextPages)
  );

  const replacements = new Map();

  if (completionToRemove !== -1) {
    replacements.set(completionToRemove, null);
  }

  for (const { event, index } of activePages) {
    if (remaining <= 0) break;

    const pages = event.meta.pages;
    const amount = Math.min(pages, remaining);
    remaining -= amount;

    replacements.set(index,
      amount === pages
        ? null
        : {
            ...event,
            meta: {
              ...event.meta,
              pages: pages - amount
            }
          }
    );
  }

  return {
    pagesToAdd,
    changed: replacements.size > 0,
    history: history.map((event, index) =>
      replacements.has(index)
        ? replacements.get(index)
        : event
    ).filter(event => event !== null)
  };
}

function _snapshotAbsoluteBookHistory(history, itemId) {
  return history.map((event, index) => ({
    index,
    event
  })).filter(({ event }) =>
    String(event?.itemId || "") === itemId &&
    event?.contentType === "book"
  ).map(entry => JSON.parse(JSON.stringify(entry)));
}

function _restoreAbsoluteBookHistory(history, itemId, receipt) {
  if (!Array.isArray(receipt?.before) ||
      !Array.isArray(receipt?.after)) return null;

  const current = _snapshotAbsoluteBookHistory(
    history, itemId
  );

  const events = entries =>
    entries.map(entry => entry.event);

  // No sobrescribir operaciones posteriores del mismo libro.
  if (JSON.stringify(events(current)) !==
      JSON.stringify(events(receipt.after))) return null;

  const belongs = event =>
    String(event?.itemId || "") === itemId &&
    event?.contentType === "book";

  if (!receipt.before.every(entry =>
    Number.isSafeInteger(entry.index) &&
    entry.index >= 0 &&
    belongs(entry.event)
  )) return null;

  const restored = history.filter(event => !belongs(event));

  for (const entry of receipt.before) {
    restored.splice(
      Math.min(entry.index, restored.length),
      0,
      JSON.parse(JSON.stringify(entry.event))
    );
  }

  return restored;
}
// FIN QA-1437F: progreso absoluto de lectura.

app.patch("/api/library/:id", _requireAuth, (req, res) => {
  const id = String(req.params.id);
  const rawPatch = req.body || {};
  const patch = { ...rawPatch };
  const shouldLogActivity = rawPatch.logActivity !== false;

  if (Object.keys(patch).length === 0) {
    return res.status(400).json({ error: "empty_patch" });
  }

  const allowedPatchFields = new Set([
    "title",
    "type",
    "source",
    "externalId",
    "status",
    "progress",
    "meta",
    "cover",
    "lastActivityAt"
  ]);

  for (const key of Object.keys(patch)) {
    if (!allowedPatchFields.has(key)) {
      delete patch[key];
    }
  }

  const allowedTypes = new Set(["serie", "pelicula", "book", "game"]);
  const allowedStatuses = new Set([
    "pending",
    "not_started",
    "in_progress",
    "watching",
    "reading",
    "playing",
    "completed"
  ]);

  const db = _readDb();
  const bucket = _getUserBucket(db, req.session.userId);

  const idx = bucket.library.findIndex((it) => String(it.id) === id);
  if (idx === -1) return res.status(404).json({ error: "not_found" });

  const prev = bucket.library[idx];

  if (
    Object.prototype.hasOwnProperty.call(
      rawPatch,
      "expectedUpdatedAt"
    ) &&
    String(prev.updatedAt || "") !==
      String(rawPatch.expectedUpdatedAt || "")
  ) {
    return res.status(409).json({
      error: "stale_library_update"
    });
  }

  const nowIso = new Date().toISOString();
  const prevProgress = Math.max(0, Math.min(100, Number(prev.progress ?? 0)));
  const prevCompleted = prevProgress >= 100 || String(prev.status || "").trim().toLowerCase() === "completed";

  const next = {
    ...prev,
    ...patch,
    id: prev.id,
    createdAt: prev.createdAt,
    updatedAt: new Date().toISOString()
  };

  if (Object.prototype.hasOwnProperty.call(patch, "title")) {
    const title = _normalizeContentText(patch.title);

    next.title = title;

    if (!title) {
      return res.status(400).json({ error: "missing_title" });
    }

    if (title.length < 2) {
      return res.status(400).json({ error: "title_too_short" });
    }

    if (title.length > 120) {
      return res.status(400).json({ error: "title_too_long" });
    }

    next.title = title;
  }

  if (Object.prototype.hasOwnProperty.call(patch, "type")) {
    const type = String(patch.type || "").trim();

    if (!allowedTypes.has(type)) {
      return res.status(400).json({ error: "invalid_type" });
    }

    next.type = type;
  }

  const canonicalIdentity = _normalizeCanonicalIdentity(
    Object.prototype.hasOwnProperty.call(patch, "source")
      ? patch.source
      : prev.source,
    next.type,
    Object.prototype.hasOwnProperty.call(patch, "externalId")
      ? patch.externalId
      : prev.externalId
  );

  if (
    canonicalIdentity.error ||
    !canonicalIdentity.source ||
    !canonicalIdentity.type ||
    !canonicalIdentity.externalId
  ) {
    return res.status(400).json({
      error: canonicalIdentity.error || "missing_identity"
    });
  }

  next.source = canonicalIdentity.source;
  next.externalId = canonicalIdentity.externalId;

  if (Object.prototype.hasOwnProperty.call(patch, "status")) {
    const status = String(patch.status || "").trim().toLowerCase();

    if (!allowedStatuses.has(status)) {
      return res.status(400).json({ error: "invalid_status" });
    }
  }

  if (Object.prototype.hasOwnProperty.call(patch, "progress")) {
    const rawProgress = Number(patch.progress);
    next.progress = Number.isFinite(rawProgress)
      ? Math.max(0, Math.min(100, rawProgress))
      : 0;
  } else {
    next.progress = Math.max(0, Math.min(100, Number(prev.progress ?? 0)));
  }

  next.status = _normalizeLibraryStatus(
    Object.prototype.hasOwnProperty.call(patch, "status") ? patch.status : prev.status,
    next.type,
    next.progress,
    prev.status
  );

  if (Object.prototype.hasOwnProperty.call(patch, "cover")) {
    next.cover = String(patch.cover || "").trim();
  }

  if (Object.prototype.hasOwnProperty.call(patch, "lastActivityAt")) {
    const normalizedLastActivityAt = _normalizeActivityCreatedAt(patch.lastActivityAt);

    if (!normalizedLastActivityAt) {
      return res.status(400).json({ error: "invalid_last_activity_at" });
    }

    next.lastActivityAt = normalizedLastActivityAt;
  }

  if (Object.prototype.hasOwnProperty.call(patch, "meta")) {
    if (patch.meta !== undefined) {
      if (typeof patch.meta !== "object" || Array.isArray(patch.meta)) {
        return res.status(400).json({ error: "invalid_meta" });
      }
    }

    if (patch.meta && typeof patch.meta === "object" && !Array.isArray(patch.meta)) {
      const sanitizedMeta = _sanitizeLibraryMeta(patch.meta);
      next.meta = {
        ...(prev.meta || {}),
        ...sanitizedMeta
      };

    } else {
      next.meta = { ...(prev.meta || {}) };
    }
  } else {
    next.meta = { ...(prev.meta || {}) };
  }

  const duplicate = bucket.library.find((it) => {
    if (String(it?.id) === id) return false;

    return _isSameLibraryIdentity(it, {
      title: next.title,
      type: next.type,
      source: next.source,
      externalId: next.externalId
    });
  });
  if (duplicate) {
    return res.status(409).json({ error: "duplicate_item" });
  }

  if (next.progress >= 100) {
    next.progress = 100;
    next.status = "completed";
  }

  let readingPlan = null;

  if (Object.prototype.hasOwnProperty.call(
    rawPatch, "bookProgressMode"
  )) {
    const pages = rawPatch.meta?.pagesRead;
    const total = rawPatch.meta?.totalPages;

    if (!(rawPatch.bookProgressMode === "absolute") ||
        prev.type !== "book" ||
        next.type !== "book" ||
        !shouldLogActivity ||
        rawPatch.consumptionPayload != null ||
        !Number.isSafeInteger(pages) ||
        pages < 0 ||
        !Number.isSafeInteger(total) ||
        total <= 0 ||
        pages > total) {
      return res.status(400).json({
        error: "invalid_book_progress"
      });
    }

    const previousPages = Number(
      prev.meta?.pagesRead ?? 0
    );

    next.meta.pagesRead = pages;
    next.meta.totalPages = total;
    next.progress = (pages / total) * 100;
    next.status = pages === total
      ? "completed"
      : pages === 0
        ? "not_started"
        : "reading";

    try {
      readingPlan = _planAbsoluteBookProgress({
        itemId: id,
        previousPages,
        nextPages: pages,
        previousCompleted: prevCompleted,
        nextCompleted: pages === total,
        history: bucket.consumptionHistory
      });
    } catch (_) {
      return res.status(400).json({
        error: "invalid_book_progress"
      });
    }
  }

  // Rechazar una sesion invalida antes de aplicar efectos o escribir la BD.
  if (shouldLogActivity && rawPatch?.consumptionPayload?.eventType === "pages_read") {
    const pages = rawPatch.consumptionPayload.pages;
    if (prev.type !== "book" || next.type !== "book" ||
        !Number.isSafeInteger(pages) || pages <= 0) {
      return res.status(400).json({ error: "invalid_consumption_event" });
    }
  }

  // Recibo opcional; no modifica los contratos anteriores.
  const undoBefore =
    rawPatch.includeUndoReceipt === true && shouldLogActivity
      ? _snapshotLibraryUndoIds(bucket, id)
      : null;

  const readingBefore =
    readingPlan?.changed && undoBefore
      ? _snapshotAbsoluteBookHistory(
          bucket.consumptionHistory, id
        )
      : null;

  if (readingPlan) {
    bucket.consumptionHistory = readingPlan.history;
  }

  const effectsPatch = readingPlan
    ? {
        ...rawPatch,
        consumptionPayload: readingPlan.pagesToAdd > 0
          ? {
              eventType: "pages_read",
              pages: readingPlan.pagesToAdd
            }
          : undefined
      }
    : rawPatch;

  _applyLibraryTransitionEffects({
    bucket,
    id,
    prevProgress,
    prevCompleted,
    next,
    patch,
    rawPatch: effectsPatch,
    shouldLogActivity,
    nowIso
  });

  const undoReceipt = undoBefore
    ? _buildLibraryUndoReceipt(bucket, id, undoBefore, next)
    : null;

  bucket.library[idx] = next;
  _writeDb(db);

  if (undoReceipt) {
    if (readingBefore) {
      undoReceipt.readingUndo = {
        before: readingBefore,
        after: _snapshotAbsoluteBookHistory(
          bucket.consumptionHistory, id
        )
      };
    }

    // Solo emitir despues de persistir correctamente.
    // Si el token no puede emitirse, el guardado sigue siendo valido.
    try {
      const token = _libraryUndoReceiptStore.issue(
        req.session.userId,
        undoReceipt,
        prev,
        next
      );

      if (token) undoReceipt.token = token;
    } catch (_) {
      console.warn("[Library] undo receipt unavailable");
    }

    // La instantanea queda solo en el recibo privado.
    delete undoReceipt.readingUndo;

    return res.json({ item: next, undoReceipt });
  }

  res.json(next);
});

app.delete("/api/library/:id", _requireAuth, (req, res) => {
  const id = String(req.params.id);

  const db = _readDb();
  const bucket = _getUserBucket(db, req.session.userId);

  const idx = bucket.library.findIndex((it) => String(it.id) === id);
  if (idx === -1) {
    return res.status(404).json({ error: "not_found" });
  }

  bucket.library.splice(idx, 1);

  bucket.lists = Array.isArray(bucket.lists) ? bucket.lists : [];

  for (const list of bucket.lists) {
    const items = Array.isArray(list?.items) ? list.items : [];

    list.items = items.filter((entry) => {
      const entryId = typeof entry === "string" ? entry : entry?.id;
      return String(entryId) !== id;
    });

    list.itemsCount = list.items.length;
    list.updatedAt = new Date().toISOString();
  }

  _writeDb(db);

  res.json({ ok: true, deleted: 1 });
});

// HOME-04B3B.3: restauracion exacta de una operacion autorizada.
// El cliente no proporciona snapshots ni identificadores a eliminar.
function _restoreLibraryUndoOperation(
  bucket,
  itemId,
  record
) {
  const receipt = record?.receipt;
  const previous = record?.previousItem;

  if (
    !receipt ||
    !previous ||
    String(receipt.itemId || "") !== itemId ||
    String(previous.id || "") !== itemId ||
    !Array.isArray(bucket.library) ||
    !Array.isArray(bucket.activities) ||
    !Array.isArray(bucket.consumptionHistory) ||
    !Array.isArray(bucket.notifications)
  ) {
    return null;
  }

  for (const key of [
    "activityIds",
    "consumptionIds",
    "notificationIds"
  ]) {
    if (
      !Array.isArray(receipt[key]) ||
      !receipt[key].every(
        value => typeof value === "string" && value.length > 0
      )
    ) {
      return null;
    }
  }

  const idx = bucket.library.findIndex(
    item => String(item?.id || "") === itemId
  );

  if (idx === -1) return null;

  const current = bucket.library[idx];

  if (current.updatedAt !== receipt.updatedAt) {
    return null;
  }

  // No reintroducir una identidad duplicada al restaurar.
  if (
    bucket.library.some(
      item =>
        String(item?.id || "") !== itemId &&
        _isSameLibraryIdentity(item, previous)
    )
  ) {
    return null;
  }

  const currentTime = Date.parse(current.updatedAt);

  if (!Number.isFinite(currentTime)) return null;

  const restored = {
    ...JSON.parse(JSON.stringify(previous)),
    updatedAt: new Date(
      Math.max(Date.now(), currentTime + 1)
    ).toISOString()
  };

  const activityIds = new Set(receipt.activityIds);
  const consumptionIds = new Set(receipt.consumptionIds);
  const notificationIds = new Set(receipt.notificationIds);

  const activities = bucket.activities.filter(
    entry => !(
      entry &&
      String(entry.targetId || "").trim() === itemId &&
      activityIds.has(String(entry.id || "").trim())
    )
  );

  let consumptionHistory = bucket.consumptionHistory.filter(
    entry => !(
      entry &&
      String(entry.itemId || "").trim() === itemId &&
      consumptionIds.has(String(entry.id || "").trim())
    )
  );

  const notifications = bucket.notifications.filter(
    entry => !(
      entry &&
      entry.action === "rate_content" &&
      String(entry.itemId || "").trim() === itemId &&
      notificationIds.has(String(entry.id || "").trim())
    )
  );

  const removed = {
    activities: bucket.activities.length - activities.length,
    consumption: bucket.consumptionHistory.length - consumptionHistory.length,
    notifications: bucket.notifications.length - notifications.length
  };

  if (receipt.readingUndo) {
    const restoredHistory = _restoreAbsoluteBookHistory(
      bucket.consumptionHistory,
      itemId,
      receipt.readingUndo
    );

    if (!restoredHistory) return null;

    consumptionHistory = restoredHistory;
  }

  // Todas las comprobaciones terminan antes de modificar el bucket.
  bucket.library[idx] = restored;
  bucket.activities = activities;
  bucket.consumptionHistory = consumptionHistory;
  bucket.notifications = notifications;

  return {
    item: restored,
    removed
  };
}

app.post("/api/library/:id/undo", _requireAuth, (req, res) => {
  res.set("Cache-Control", "no-store");

  const itemId = String(req.params.id || "").trim();
  const token = req.body?.token;

  const conflict = () =>
    res.status(409).json({
      error: "undo_unavailable"
    });

  if (
    !itemId ||
    typeof token !== "string" ||
    !/^[a-f0-9]{64}$/.test(token)
  ) {
    return conflict();
  }

  const db = _readDb();
  const bucket = _getUserBucket(db, req.session.userId);

  const current = bucket.library.find(
    item => String(item?.id || "") === itemId
  );

  const record = _libraryUndoReceiptStore.lookup(
    token,
    req.session.userId,
    itemId,
    current
  );

  if (!record) return conflict();

  const result = _restoreLibraryUndoOperation(
    bucket,
    itemId,
    record
  );

  if (!result) return conflict();

  // Una unica escritura atomica. No consumir el token si falla.
  _writeDb(db);

  _libraryUndoReceiptStore.consume(token);

  return res.json({
    ok: true,
    item: result.item,
    removed: result.removed
  });
});

// ===== STATIC (sirve únicamente el frontend público) =====
function _createPublicHtmlHandler(filePath) {
  return (_req, res, next) => {
    res.sendFile(
      filePath,
      (error) => {
        if (error) {
          next(error);
        }
      }
    );
  };
}

app.get(
  ["/", "/index.html"],
  _createPublicHtmlHandler(
    INDEX_HTML_PATH
  )
);

app.get(
  "/dashboard.html",
  _createPublicHtmlHandler(
    DASHBOARD_HTML_PATH
  )
);

app.get("/u/:username", (req, res, next) => {
  res.set("Cache-Control", "no-store");

  const db = _readDb();

  // Aplicar también a la página HTML las restricciones
  // de privacidad y bloqueo de la API pública.
  const viewerUserId =
    getAuthenticatedUserId(
      req.session,
      db.users
    );

  const publicProfile =
    getPublicProfileByUsername(
      db.users,
      req.params.username,
      {
        viewerUserId
      }
    );

  if (!publicProfile) {
    res.status(404);

    return res.sendFile(
      NOT_FOUND_HTML_PATH,
      (error) => {
        if (error) {
          next(error);
        }
      }
    );
  }

  return res.sendFile(
    PUBLIC_PROFILE_HTML_PATH,
    (error) => {
      if (error) {
        next(error);
      }
    }
  );
});

// Defensa adicional para cualquier ruta interna o oculta no reconocida.
app.use(blockSensitiveStaticPaths);

app.use(
  createPublicNotFoundHandler(
    NOT_FOUND_HTML_PATH
  )
);

// Último middleware: respuestas seguras ante errores inesperados.
app.use(unexpectedErrorHandler);

const PORT = Number.parseInt(
  process.env.PORT || "3000",
  10
);

if (
  !Number.isInteger(PORT) ||
  PORT < 1 ||
  PORT > 65535
) {
  const error = new Error(
    "PORT debe ser un número válido entre 1 y 65535."
  );

  error.code = "INVALID_PORT";

  throw error;
}

app.listen(PORT, "127.0.0.1", () => {
  console.log(`Quacker server running: http://127.0.0.1:${PORT}`);
});
