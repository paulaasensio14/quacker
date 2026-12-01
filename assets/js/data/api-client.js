// assets/js/data/api-client.js
// Capa de abstracción para futuras llamadas a API / backend real.
// Ahora usa FakeBackend como fuente de datos local.

const ApiClient = (() => {

  // =========================
  // TRANSPORT (local | http)
  // =========================
  // =========================
  // AUTO-TRANSPORT (dev)
  // =========================
  // Regla:
  // - file:// o servidor estático local (Live Server, etc.): local
  // - backend Node local en :3000: http
  // - despliegue normal same-origin con /api: http
  const __hostname = String(window.location.hostname || "").toLowerCase();
  const __port = String(window.location.port || "");
  const __protocol = String(window.location.protocol || "").toLowerCase();
  const __isFileProtocol = __protocol === "file:";
  const __isLocalHost = __hostname === "localhost" || __hostname === "127.0.0.1";
  const __isNodeServer = __isLocalHost && __port === "3000";
  const __isStaticLocalDev = __isLocalHost && __port !== "3000";
  const __automaticTransport =
    (__isFileProtocol || __isStaticLocalDev) ? "local" : "http";

  // Permite configurar explícitamente un backend HTTP de pruebas.
  // Si no hay una configuración válida, conserva el modo automático.
  const __explicitTransport =
    window.__QUACKER_RUNTIME_TRANSPORT__;

  const __isPublicHttpHost =
    !__isFileProtocol &&
    (__protocol === "http:" || __protocol === "https:") &&
    !__isLocalHost;

  const __cfg = {
    transport: __isPublicHttpHost
      ? "http"
      : (
          __explicitTransport === "http" ||
          __explicitTransport === "local"
        )
        ? __explicitTransport
        : __automaticTransport,
    baseUrl: "/api",
    timeoutMs: 12000
  };

  function setTransport(mode) {
    if (__isPublicHttpHost) {
      __cfg.transport = "http";
    } else {
      __cfg.transport = mode === "http" ? "http" : "local";
    }
    return { ok: true, transport: __cfg.transport };
  }

  function setBaseUrl(url) {
    if (typeof url === "string" && url.trim()) __cfg.baseUrl = url.trim().replace(/\/+$/, "");
    return { ok: true, baseUrl: __cfg.baseUrl };
  }

  function getTransportInfo() {
    return { ...__cfg };
  }

  async function getCurrentSession() {
    if (_isHttp()) {
      try {
        const res = await _httpJson("GET", "/auth/me");
        return res; // { user: {...} }
      } catch (err) {
        return null;
      }
    }

    // modo local siempre válido
    return { user: { id: "demo-user" } };
  }

  function _isHttp() {
    return __cfg.transport === "http";
  }

  async function _httpJson(method, path, body, options = {}) {
    const url = `${__cfg.baseUrl}${path.startsWith("/") ? path : `/${path}`}`;

    const ctrl = new AbortController();

const candidateSignal = options?.signal;

const externalSignal =
  candidateSignal &&
  typeof candidateSignal === "object" &&
  typeof candidateSignal.addEventListener === "function" &&
  typeof candidateSignal.removeEventListener === "function" &&
  typeof candidateSignal.aborted === "boolean"
    ? candidateSignal
    : null;

let abortedByExternal = false;

const abortFromExternal = () => {
  abortedByExternal = true;

  if (!ctrl.signal.aborted) {
    ctrl.abort();
  }
};

if (externalSignal?.aborted) {
  abortFromExternal();
} else if (externalSignal) {
  externalSignal.addEventListener(
    "abort",
    abortFromExternal,
    { once: true }
  );
}

    const t = setTimeout(() => ctrl.abort(), __cfg.timeoutMs);

    try {
      let res;
      try {
        res = await fetch(url, {
          method,
          headers: { "Content-Type": "application/json" },
          credentials: "include", // IMPORTANTE: cookies httpOnly para sesión
          body: body == null ? undefined : JSON.stringify(body),
          signal: ctrl.signal
        });
      } catch (e) {
        if (
          ctrl.signal.aborted ||
          e?.name === "AbortError"
        ) {
          throw e;
        }

        const err = new Error("network_error");
        err.status = 0;
        err.error = "network_error";
        throw err;
      }

      const text = await res.text();
      let json = null;

      try {
        json = text ? JSON.parse(text) : null;
      } catch (_) {
        json = { raw: text };
      }

      if (res.status === 401) {
        const isLandingPage =
          window.location.pathname === "/" ||
          window.location.pathname.endsWith("/index.html");

        if (!isLandingPage) {
          window.location.href = "/index.html";
        }

        const err = new Error("unauthenticated");
        err.status = 401;
        err.body = json;
        err.error = "unauthenticated";
        throw err;
      }

      if (!res.ok) {

        const errorCode = json?.error || "";
        const errorMessage = json?.message || "";
        const msg = errorCode || errorMessage || `HTTP ${res.status}`;

        const err = new Error(msg);
        err.status = res.status;
        err.body = json;
        err.error = errorCode || msg;

        throw err;

      }

      return json;

    } catch (err) {

      if (abortedByExternal) {
        const abortErr = new Error("aborted");
        abortErr.status = 0;
        abortErr.body = { error: "aborted" };
        abortErr.error = "aborted";
        throw abortErr;
      }

      if (
        ctrl.signal.aborted ||
        err?.name === "AbortError"
      ) {
        const timeoutErr = new Error("timeout");
        timeoutErr.status = 0;
        timeoutErr.body = { error: "timeout" };
        timeoutErr.error = "timeout";
        throw timeoutErr;
      }

      if (err instanceof TypeError) {
        const networkErr = new Error("network_error");
        networkErr.status = 0;
        networkErr.body = { error: "network_error" };
        networkErr.error = "network_error";
        throw networkErr;
      }

      throw err;
    } finally {
      if (externalSignal) {
        externalSignal.removeEventListener(
         "abort",
         abortFromExternal
       );
     }

     clearTimeout(t);
    }
  }

  const LIBRARY_CACHE_TTL_MS = 30 * 1000;
  const LISTS_CACHE_TTL_MS = 30 * 1000;
  const SERIES_LIFECYCLE_REFRESH_TTL_MS =
    6 * 60 * 60 * 1000;
  const SERIES_LIFECYCLE_REFRESH_RETRY_MS =
    15 * 60 * 1000;

  const _seriesLifecycleRefreshNextAt = new Map();

  let _libraryCache = {
    transport: "",
    timestamp: 0,
    items: null
  };

  let listsCacheReadVersion = 0;
  let listsCacheDirectVersion = 0;

  let _listsCache = {
    transport: "",
    timestamp: 0,
    items: null
  };

  // === helpers internos ===
  function _safeState() {
    if (typeof FakeBackend === "undefined") {
      return {
        user: null,
        lists: [],
        library: [],
        activities: [],
      goals: []
    };
  }
    return FakeBackend.getState();
  }

  function _safeText(value) {
    return value == null ? "" : String(value);
  }

  function _makeApiError(errorCode, status = 400, body = null) {
    const err = new Error(errorCode);
    err.status = status;
    err.error = errorCode;
    err.body = body || { error: errorCode };
    return err;
  }

  function _cloneData(value) {
    if (value == null || typeof value !== "object") return value;

    if (typeof structuredClone === "function") {
      try {
        return structuredClone(value);
      } catch (_) {}
    }

    try {
      return JSON.parse(JSON.stringify(value));
    } catch (_) {
      if (Array.isArray(value)) return value.map((entry) => _cloneData(entry));
      return { ...value };
    }
  }

  function _cloneCollection(items) {
    return (Array.isArray(items) ? items : []).map((item) => _cloneData(item));
  }

  function _getCurrentUiLang() {
    return window.I18n?.getLang?.() === "en" ? "en" : "es";
  }

  function _resolveMonthlyChallengeText(value, lang, fallback = "") {
    if (typeof value === "string") {
      return String(value).trim() || fallback;
    }

    if (value && typeof value === "object" && !Array.isArray(value)) {
      const localizedValue =
        value[lang] ??
        value.es ??
        value.en ??
        "";

      return String(localizedValue || "").trim() || fallback;
    }

    return fallback;
  }

  function _buildDefaultMonthlyChallenge(monthIndex = 0, lang = "es") {
    const monthNumber = Math.max(1, Math.min(12, Number(monthIndex) + 1));
    const target = monthNumber === 7 || monthNumber === 12 ? 3 : monthNumber === 1 || monthNumber === 4 || monthNumber === 8 ? 1 : 2;

    if (lang === "en") {
      return {
        id: `goal-${monthNumber}`,
        title: "Monthly challenge",
        description: `Complete ${target} ${target === 1 ? "item" : "items"} this month.`,
        target,
        rewardLabel: "Quacker monthly badge"
      };
    }

    return {
      id: `goal-${monthNumber}`,
      title: "Reto del mes",
      description: `Completa ${target} ${target === 1 ? "contenido" : "contenidos"} este mes.`,
      target,
      rewardLabel: "Insignia mensual de Quacker"
    };
  }

  function _getEditorialMonthlyChallenges() {
    return Array.isArray(window.QuackerMonthlyChallenges) ? window.QuackerMonthlyChallenges : [];
  }

  function _resolveMonthlyChallengeConfig(monthIndex = 0) {
    const lang = _getCurrentUiLang();
    const currentMonth = Math.max(1, Math.min(12, Number(monthIndex) + 1));
    const currentEntry = _getEditorialMonthlyChallenges().find((entry) => Number(entry?.month) === currentMonth);
    const fallback = _buildDefaultMonthlyChallenge(monthIndex, lang);

    if (!currentEntry || typeof currentEntry !== "object") {
      return fallback;
    }

    const targetNumber = Number(currentEntry.target ?? fallback.target);
    const safeTarget = Number.isFinite(targetNumber)
      ? Math.max(1, Math.min(6, Math.round(targetNumber)))
      : fallback.target;

    return {
      id: _normalizeDataId(currentEntry.id) || fallback.id,
      title: _resolveMonthlyChallengeText(currentEntry.title, lang, fallback.title),
      description: _resolveMonthlyChallengeText(currentEntry.description, lang, fallback.description),
      target: safeTarget,
      rewardLabel: _resolveMonthlyChallengeText(currentEntry.rewardLabel, lang, fallback.rewardLabel)
    };
  }

  function _extractLibraryMutationItem(response, fallbackReason = "invalid_library_response", expectedId = "") {
    const item = response?.item && typeof response.item === "object"
      ? response.item
      : response;
    const itemId = _normalizeDataId(item?.id);
    const safeExpectedId = _normalizeDataId(expectedId);

    if (!item || typeof item !== "object" || !itemId) {
      throw _makeApiError(fallbackReason, 502);
    }

    if (safeExpectedId && itemId !== safeExpectedId) {
      throw _makeApiError(fallbackReason, 502);
    }

    return _cloneData({
      ...item,
      id: itemId
    });
  }

  function _normalizeContentText(value) {
    return String(value || "").replace(/\s+/g, " ").trim();
  }

  function _normalizeDataId(value) {
    return String(value || "").trim();
  }

  function _normalizeNotificationId(value) {
    return _normalizeDataId(value);
  }

  function _normalizeActivityRecord(entry) {
    if (!entry || typeof entry !== "object") return null;

    const targetId = _normalizeDataId(entry.targetId);
    const rawType = String(entry.type || "").trim().toLowerCase();
    const type = rawType === "completed" ? "completed" : rawType === "progress" ? "progress" : "";
    const createdAtRaw = String(entry.createdAt || "").trim();
    const createdAtDate = createdAtRaw ? new Date(createdAtRaw) : null;
    const createdAt =
      createdAtDate && !Number.isNaN(createdAtDate.getTime())
        ? createdAtDate.toISOString()
        : "";

    if (!targetId || !type || !createdAt) return null;

    const rawPayload = entry?.payload && typeof entry.payload === "object"
      ? entry.payload
      : null;
    const payloadSeason = Math.max(0, Number(rawPayload?.season || 0) || 0);
    const payloadEpisode = Math.max(0, Number(rawPayload?.episode || 0) || 0);
    const rawProgress = Number(rawPayload?.progress);
    const hasProgress =
      rawPayload &&
      Object.prototype.hasOwnProperty.call(rawPayload, "progress") &&
      Number.isFinite(rawProgress);
    const payloadProgress = hasProgress
      ? Math.max(0, Math.min(100, rawProgress))
      : null;

    const normalizedPayload = {};

    if (payloadSeason > 0 && payloadEpisode > 0) {
      normalizedPayload.season = payloadSeason;
      normalizedPayload.episode = payloadEpisode;
    }

    if (hasProgress) {
      normalizedPayload.progress = payloadProgress;
    }

    const payload =
      Object.keys(normalizedPayload).length > 0
        ? normalizedPayload
        : null;

    return {
      ...entry,
      id: _normalizeDataId(entry.id) || `${type}:${targetId}:${createdAt}`,
      type,
      targetId,
      targetType: "library_item",
      minutes: Number.isFinite(Number(entry.minutes))
        ? Math.max(0, Number(entry.minutes))
        : 0,
      createdAt,
      payload
    };
  }

  async function _getHttpActivities({ limit = 0, filter = "all", itemId = "" } = {}) {
    if (!_isHttp()) return [];

    const params = new URLSearchParams();

    if (Number(limit) > 0) {
      params.set("limit", String(Math.max(1, Number(limit))));
    }

    if (filter && filter !== "all") {
      params.set("filter", String(filter).trim().toLowerCase());
    }

    const normalizedItemId = _normalizeDataId(itemId);
    if (normalizedItemId) {
      params.set("itemId", normalizedItemId);
    }

    try {
      const res = await _httpJson(
        "GET",
        `/activities${params.toString() ? `?${params.toString()}` : ""}`
      );

      const items = Array.isArray(res?.activities)
        ? res.activities
        : Array.isArray(res)
          ? res
          : [];

      return items
        .map((entry) => _normalizeActivityRecord(entry))
        .filter(Boolean);
    } catch (error) {
      if (error?.status === 404) {
        return [];
      }

      throw error;
    }
  }

  async function getLibraryItemActivities(itemId, { limit = 0, filter = "all" } = {}) {
    const normalizedItemId = _normalizeDataId(itemId);
    if (!normalizedItemId) return [];

    if (_isHttp()) {
      return _getHttpActivities({ limit, filter, itemId: normalizedItemId });
    }

    const state = _safeState();
    const activities = Array.isArray(state.activities) ? state.activities : [];

    return activities
      .map((entry) => _normalizeActivityRecord(entry))
      .filter(Boolean)
      .filter((entry) => entry.targetId === normalizedItemId)
      .filter((entry) => {
        if (filter === "all" || !filter) return true;
        return entry.type === filter;
      })
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .slice(0, limit > 0 ? limit : undefined);
  }

  function _getDashboardActivityStatus(item) {
    const progress = Math.max(0, Math.min(100, Number(item?.progress ?? 0)));
    const status =
      progress >= 100 || item?.status === "completed"
        ? "completed"
        : progress <= 0
          ? "not_started"
          : "in_progress";

    return { progress, status };
  }

  function _buildSyntheticActivitiesFromLibrary(library) {
    return (Array.isArray(library) ? library : [])
      .map((item) => {
        const itemId = _normalizeDataId(item?.id);
        const activityState = _getDashboardActivityStatus(item);
        const type = activityState.status === "completed"
          ? "completed"
          : activityState.status === "in_progress"
            ? "progress"
            : "";
        const createdAt =
          String(item?.lastActivityAt || item?.updatedAt || item?.createdAt || "").trim();

        if (!itemId || !type || !createdAt) return null;

        return _normalizeActivityRecord({
          id: `library:${itemId}`,
          type,
          targetId: itemId,
          targetType: "library_item",
          minutes: 20,
          createdAt
        });
      })
      .filter(Boolean);
  }

  function _normalizeNotificationsList(items) {
    const seen = new Set();

    return (Array.isArray(items) ? items : [])
      .map((entry) => {
        if (!entry || typeof entry !== "object") return null;

        const notificationId = _normalizeNotificationId(entry.id);
        if (!notificationId) return null;

        return {
          ...entry,
          id: notificationId
        };
      })
      .filter((entry) => {
        if (!entry || seen.has(entry.id)) return false;
        seen.add(entry.id);
        return true;
      })
      .slice(0, 30);
  }

  const _allowedIdentityTypes = new Set([
    "pelicula",
    "serie",
    "game",
    "book"
  ]);

  const _allowedIdentityPairs = new Set([
    "tmdb::pelicula",
    "tmdb::serie",
    "rawg::game",
    "wikipedia_game::game",
    "open_library::book",
    "manual::pelicula",
    "manual::serie",
    "manual::game",
    "manual::book"
  ]);

  function _normalizeIdentitySource(value) {
    const source = String(value ?? "").trim().toLowerCase();

    return source === "openlibrary"
      ? "open_library"
      : source;
  }

  function _normalizeIdentityType(value) {
    const type = String(value ?? "").trim().toLowerCase();

    const aliases = {
      movie: "pelicula",
      film: "pelicula",
      tv: "serie",
      series: "serie",
      game: "game",
      book: "book"
    };

    return aliases[type] || type;
  }

  function _normalizePositiveIdentityId(value) {
    const raw = String(value ?? "").trim();

    if (!raw || !/^\d+$/.test(raw)) {
      return "";
    }

    const normalized = raw.replace(/^0+(?=\d)/, "");

    return normalized && normalized !== "0"
      ? normalized
      : "";
  }

  function _normalizeCanonicalIdentity(source, type, externalId) {
    const safeSource = _normalizeIdentitySource(source);
    const safeType = _normalizeIdentityType(type);
    const rawExternalId = String(externalId ?? "").trim();

    const invalid = (error) => ({
      source: safeSource,
      type: safeType,
      externalId: "",
      key: "",
      error
    });

    if (!safeSource) return invalid("missing_source");
    if (!safeType) return invalid("missing_type");

    if (!_allowedIdentityTypes.has(safeType)) {
      return invalid("invalid_type");
    }

    if (safeSource === "google_books") {
      return invalid("retired_source");
    }

    if (!_allowedIdentityPairs.has(`${safeSource}::${safeType}`)) {
      return invalid("invalid_source_type");
    }

    let safeExternalId = "";

    if (safeSource === "tmdb") {
      const prefixedMatch = rawExternalId.match(
        /^tmdb:(movie|film|tv|series|serie):(\d+)$/i
      );

      if (prefixedMatch) {
        const prefixedType = _normalizeIdentityType(prefixedMatch[1]);

        if (prefixedType !== safeType) {
          return invalid("identity_type_conflict");
        }

        safeExternalId = _normalizePositiveIdentityId(prefixedMatch[2]);
      } else {
        safeExternalId = _normalizePositiveIdentityId(rawExternalId);
      }
    } else if (safeSource === "rawg") {
      safeExternalId = _normalizePositiveIdentityId(
        rawExternalId.replace(/^rawg:/i, "")
      );
    } else if (safeSource === "wikipedia_game") {
      safeExternalId = _normalizePositiveIdentityId(
        rawExternalId.replace(/^wikipedia_game:/i, "")
      );
    } else if (safeSource === "open_library") {
      safeExternalId = rawExternalId
        .replace(/^https?:\/\/openlibrary\.org/i, "")
        .replace(/^\/books\//i, "")
        .toUpperCase();

      if (!/^OL[A-Z0-9]+M$/.test(safeExternalId)) {
        return invalid(
          safeExternalId
            ? "invalid_open_library_edition"
            : "missing_external_id"
        );
      }
    } else if (safeSource === "manual") {
      safeExternalId = rawExternalId.toLowerCase();

      const uuidPattern =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

      if (!uuidPattern.test(safeExternalId)) {
        return invalid(
          safeExternalId
            ? "invalid_manual_uuid"
            : "missing_external_id"
        );
      }
    }

    if (!safeExternalId) {
      return invalid(
        rawExternalId
          ? "invalid_external_id"
          : "missing_external_id"
      );
    }

    return {
      source: safeSource,
      type: safeType,
      externalId: safeExternalId,
      key: `${safeSource}::${safeType}::${safeExternalId}`,
      error: ""
    };
  }

  function _hasCanonicalIdentity(item) {
    const identity = _normalizeCanonicalIdentity(
      item?.source,
      item?.type,
      item?.externalId
    );

    return Boolean(
      identity.source &&
      identity.type &&
      identity.externalId
    );
  }

  function _isSameLibraryIdentity(a, b) {
    if (!_hasCanonicalIdentity(a) || !_hasCanonicalIdentity(b)) {
      return false;
    }

    const aIdentity = _normalizeCanonicalIdentity(
      a?.source,
      a?.type,
      a?.externalId
    );

    const bIdentity = _normalizeCanonicalIdentity(
      b?.source,
      b?.type,
      b?.externalId
    );

    return (
      aIdentity.source === bIdentity.source &&
      aIdentity.type === bIdentity.type &&
      aIdentity.externalId === bIdentity.externalId
    );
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
        if (key === "episodeTrackingVersion") {
          if (meta[key] === 1) {
            sanitizedMeta[key] = 1;
          }
          continue;
        }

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
      const iso = _safeText(rawIso).trim();
      const parsed = iso ? new Date(iso) : null;

      if (
        season <= 0 ||
        episode <= 0 ||
        !parsed ||
        Number.isNaN(parsed.getTime())
      ) {
        continue;
      }

      safeMap[`${season}:${episode}`] = parsed.toISOString();
    }

    return safeMap;
  }

  function _normalizeExploreDismissedIds(items) {
    const seen = new Set();

    return (Array.isArray(items) ? items : [])
      .map((entry) => String(entry || "").trim())
      .filter((entry) => {
        if (!entry || seen.has(entry)) return false;
        seen.add(entry);
        return true;
      })
      .slice(0, 500);
  }

  function _invalidateLibraryCache() {
    _libraryCache = {
      transport: "",
      timestamp: 0,
      items: null
    };
  }

  function _invalidateListsCache() {
    listsCacheReadVersion += 1;
    listsCacheDirectVersion += 1;

    _listsCache = {
      transport: "",
      timestamp: 0,
      items: null
    };
  }

  function _getLibraryCacheSnapshot() {
    const now = Date.now();
    const isFresh =
      _libraryCache.transport === __cfg.transport &&
      Array.isArray(_libraryCache.items) &&
      now - _libraryCache.timestamp < LIBRARY_CACHE_TTL_MS;

    if (!isFresh) return null;

    return _cloneCollection(_libraryCache.items);
  }

  function _getCachedLibraryItemById(itemId) {
    const safeItemId = _normalizeDataId(itemId);
    if (
      !safeItemId ||
      _libraryCache.transport !== __cfg.transport ||
      !Array.isArray(_libraryCache.items)
    ) {
      return null;
    }

    const item = _libraryCache.items.find((entry) => _normalizeDataId(entry?.id) === safeItemId) || null;
    return _cloneData(item);
  }

  function _getListsCacheSnapshot() {
    const now = Date.now();
    const isFresh =
      _listsCache.transport === __cfg.transport &&
      Array.isArray(_listsCache.items) &&
      now - _listsCache.timestamp < LISTS_CACHE_TTL_MS;

    if (!isFresh) return null;

    return _cloneCollection(_listsCache.items);
  }

  function _setLibraryCache(items) {
    _libraryCache = {
      transport: __cfg.transport,
      timestamp: Date.now(),
      items: _cloneCollection(items)
    };
  }

  function _normalizeListItemEntry(entry) {
    const rawId = typeof entry === "string" ? entry : entry?.id;
    const itemId = _normalizeDataId(rawId);
    if (!itemId) return null;

    if (entry && typeof entry === "object" && !Array.isArray(entry)) {
      return {
        ...entry,
        id: itemId
      };
    }

    return itemId;
  }

  function _normalizeListRecord(list) {
    if (!list || typeof list !== "object") return null;

    const items = (Array.isArray(list.items) ? list.items : [])
      .map((entry) => _normalizeListItemEntry(entry))
      .filter(Boolean);
    const safeVisibility = String(list.visibility || "").trim().toLowerCase();
    const listId = _normalizeDataId(list.id);

    return {
      ...list,
      id: listId,
      name: String(list.name || "").trim(),
      description: String(list.description || "").trim(),
      visibility: ["private", "public", "collab"].includes(safeVisibility)
        ? safeVisibility
        : "private",
      items,
      itemsCount: items.length,
      createdAt: String(list.createdAt || ""),
      updatedAt: String(list.updatedAt || "")
    };
  }

  function _normalizeListCollection(items) {
    return (Array.isArray(items) ? items : [])
      .map((entry) => _normalizeListRecord(entry))
      .filter(Boolean);
  }

  function _sanitizeListsForSetAll(nextLists = []) {
    if (!Array.isArray(nextLists)) {
      throw _makeApiError("invalid_lists_payload", 400);
    }

    const nowIso = new Date().toISOString();

    return nextLists.map((list, index) => {
      const items = Array.isArray(list?.items) ? list.items : [];
      const safeVisibility = String(list?.visibility || "").trim().toLowerCase();
      const fallbackListId = _normalizeDataId(`local_list_${Date.now()}_${index}`);
      const safeItems = items
        .map((entry) => {
          const rawId =
            typeof entry === "string"
              ? entry
              : entry?.id;

          const itemId =
            _normalizeDataId(rawId);

          if (!itemId) return null;

          const safeEntry = {
            id: itemId,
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

          const source =
            String(
              entry.source || ""
            )
              .trim()
              .toLowerCase();

          const type =
            String(
              entry.type || ""
            )
              .trim()
              .toLowerCase();

          const externalId =
            String(
              entry.externalId || ""
            )
              .trim();

          if (
            source &&
            externalId &&
            [
              "serie",
              "pelicula",
              "book",
              "game"
            ].includes(type)
          ) {
            safeEntry.source =
              source;

            safeEntry.type =
              type;

            safeEntry.externalId =
              externalId;
          }

          const snapshot =
            entry.itemSnapshot;

          if (
            snapshot &&
            typeof snapshot === "object" &&
            !Array.isArray(snapshot)
          ) {
            const title =
              String(
                snapshot.title || ""
              )
                .trim()
                .slice(0, 120);

            if (title) {
              safeEntry.itemSnapshot = {
                title,
                cover:
                  String(
                    snapshot.cover || ""
                  )
                    .trim()
                    .slice(0, 500)
              };
            }
          }

          return safeEntry;
        })
        .filter(Boolean);

      return {
        id: _normalizeDataId(list?.id) || fallbackListId,
        name: _normalizeContentText(list?.name) || "Sin nombre",
        description: String(list?.description || "").trim(),
        visibility: ["private", "public", "collab"].includes(safeVisibility)
          ? safeVisibility
          : "private",
        items: safeItems,
        itemsCount: safeItems.length,
        createdAt: list?.createdAt || nowIso,
        updatedAt: nowIso
      };
    });
  }

  function _normalizeListNameOrThrow(value) {
    const name = _normalizeContentText(value);

    if (!name) {
      throw _makeApiError("missing_name", 400);
    }

    if (name.length < 2) {
      throw _makeApiError("name_too_short", 400);
    }

    if (name.length > 80) {
      throw _makeApiError("name_too_long", 400);
    }

    return name;
  }

  function _normalizeListVisibilityOrThrow(value = "private") {
    const visibility = String(value || "private").trim().toLowerCase();

    if (!["private", "public", "collab"].includes(visibility)) {
      throw _makeApiError("invalid_visibility", 400);
    }

    return visibility;
  }

  function _buildListMutationResult(action, payload = {}) {
    const list =
      payload?.list && typeof payload.list === "object"
        ? _normalizeListRecord(payload.list)
        : null;

    const result = {
      ok: payload?.ok !== false,
      action: String(action || "").trim(),
      listId: _normalizeDataId(payload?.listId || list?.id),
      itemId: _normalizeDataId(payload?.itemId)
    };

    if (Object.prototype.hasOwnProperty.call(payload, "already")) {
      result.already = Boolean(payload.already);
    }

    if (Object.prototype.hasOwnProperty.call(payload, "deleted")) {
      const deleted = Number(payload.deleted);
      result.deleted = Number.isFinite(deleted) ? Math.max(0, deleted) : 0;
    }

    if (Object.prototype.hasOwnProperty.call(payload, "removed")) {
      const removed = Number(payload.removed);
      result.removed = Number.isFinite(removed) ? Math.max(0, removed) : 0;
    }

    if (list) {
      result.list = list;
    }

    return result;
  }

  function _buildListMutationList(action, list) {
    const normalized = _normalizeListRecord(list);
    if (!normalized) return null;

    return {
      ...normalized,
      ok: true,
      action: String(action || "").trim(),
      listId: _normalizeDataId(normalized.id)
    };
  }

  function _setListsCache(items) {
    _listsCache = {
      transport: __cfg.transport,
      timestamp: Date.now(),
      items: _cloneCollection(_normalizeListCollection(items))
    };
  }

  function _formatTimeAgo(iso) {
    if (!iso) return "";
    const now = new Date();
    const date = new Date(iso);
    const diffMs = now - date;
    const diffMin = Math.round(diffMs / 60000);
    if (diffMin < 1) return "Hace un momento";
    if (diffMin < 60) return `Hace ${diffMin} min`;
    const diffH = Math.round(diffMin / 60);
    if (diffH < 24) return `Hace ${diffH} h`;
    const diffD = Math.round(diffH / 24);
    if (diffD === 1) return "Hace 1 día";
    return `Hace ${diffD} días`;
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

  function _t(key, params = null, fallback = "") {
    try {
      const translate = window.I18n?.t;
      if (typeof translate === "function") {
        const translated = translate(key, params || undefined);
        if (typeof translated === "string" && translated) {
          if (translated !== key || !fallback) return translated;
        }
      }
    } catch (_) {
      // Si i18n no está lista, seguimos con el fallback.
    }

    return fallback || key;
  }

  function _completedLabelForType(type) {
    switch (String(type || "").trim()) {
      case "book":
        return _t("library_progress_book_completed", null, "Libro completado");
      case "serie":
        return _t("library_progress_series_completed", null, "Serie completada");
      case "game":
        return _t("library_progress_game_completed", null, "Juego completado");
      case "pelicula":
        return _t("library_progress_movie_completed", null, "Película completada");
      default:
        return _t("library_status_completed", null, "Completado");
    }
  }

  function _emitDataChanged(detail = {}) {
    try {
      if (detail?.kind === "library") {
        _invalidateLibraryCache();
      }

      if (detail?.kind === "lists") {
        _invalidateListsCache();
      }

      document.dispatchEvent(new CustomEvent("quacker:data-changed", { detail }));
    } catch (_) {
      // defensivo: si CustomEvent falla por algún motivo, no rompemos la app
    }
  }

  function _emitItemStateChanged({
    action,
    itemId = "",
    listId = "",
    sourceView = "api-client",
    extra = {}
  } = {}) {
    const normalizedItemId = _normalizeDataId(itemId);
    const normalizedListId = _normalizeDataId(listId);

    _emitDataChanged({
      kind: "item_state",
      action: String(action || "").trim(),
      itemId: normalizedItemId,
      listId: normalizedListId,
      sourceView: String(sourceView || "api-client"),
      ...extra
    });
  }

  async function _getItemListRelationshipState(itemId) {
    const normalizedItemId = _normalizeDataId(itemId);
    if (!normalizedItemId) {
      return {
        inAnyList: false,
        listsCount: 0
      };
    }

    try {
      const containingLists = await getListsContainingItem(normalizedItemId);
      const listsCount = Array.isArray(containingLists) ? containingLists.length : 0;

      return {
        inAnyList: listsCount > 0,
        listsCount
      };
    } catch (error) {
      console.error("[ApiClient] failed to compute item list relationship state", error);

      return {
        inAnyList: false,
        listsCount: 0
      };
    }
  }

  // === auth (de momento fake) ===
  async function login(email, password) {
    if (_isHttp()) {
      // Backend real: sesión por cookie httpOnly
      const res = await _httpJson("POST", "/auth/login", { email, password });
      return res;
    }

    // modo local (demo)
    console.log("ApiClient.login", email);
    return { userId: "demo-user", email };
  }

  async function register(email, password, name, language = "es") {
    const safeLanguage = language === "en" ? "en" : "es";

    if (_isHttp()) {
      const res = await _httpJson("POST", "/auth/register", {
        email,
        password,
        name,
        language: safeLanguage
      });
      return res;
    }

    // modo local (demo)
    console.log("ApiClient.register", email);
    return {
      userId: "demo-user",
      email,
      name,
      language: safeLanguage
    };
  }

  async function confirmEmailVerification(token) {
    if (!_isHttp()) {
      const error = new Error(
        "email_verification_requires_http"
      );
      error.error = "email_verification_requires_http";
      throw error;
    }

    return _httpJson(
      "POST",
      "/auth/email-verification/confirm",
      { token }
    );
  }

  async function requestPasswordReset(email) {
    if (_isHttp()) {
      return _httpJson(
        "POST",
        "/auth/password-reset/request",
        {
          email
        }
      );
    }

    return {
      ok: true
    };
  }

  async function confirmPasswordReset(
    token,
    password
  ) {
    if (_isHttp()) {
      return _httpJson(
        "POST",
        "/auth/password-reset/confirm",
        {
          token,
          password
        }
      );
    }

    return {
      ok: true
    };
  }


  async function logout() {
    if (_isHttp()) {
      await _httpJson("POST", "/auth/logout");
      return { ok: true };
    }

    // modo local (demo)
    return { ok: true };
  }

  function ensureListsSeeded() {
    if (typeof FakeBackend === "undefined") return;

    const state = _safeState();
    state.lists = Array.isArray(state.lists) ? state.lists : [];

    // Si ya hay listas, nada que hacer.
    // La migración legacy de "quacker_lists" se hace en FakeBackend._load().
    if (state.lists.length > 0) return;

    // Guardamos estado consistente (listas vacías)
    FakeBackend.saveState(state);
  }

  async function getExploreFeed(options = "") {
    if (_isHttp()) {
      const opts = typeof options === "string" ? { query: options } : (options && typeof options === "object" ? options : {});
      const query = String(opts.query || "").trim();
      const type = String(opts.type || "").trim();
      const sort = String(opts.sort || "").trim();
      const limit = Number.isFinite(Number(opts.limit)) && Number(opts.limit) > 0 ? String(Number(opts.limit)) : "";
      const params = new URLSearchParams();
      if (query) params.set("q", query);
      if (type) params.set("type", type);
      if (sort) params.set("sort", sort);
      if (limit) params.set("limit", limit);
      const suffix = params.toString() ? `?${params.toString()}` : "";
      const res = await _httpJson(
        "GET",
        `/explore${suffix}`,
        null,
        { signal: opts.signal }
      );

      if (Array.isArray(res)) return res;
      if (Array.isArray(res?.items)) return res.items;
      return [];
    }

    const opts = typeof options === "string" ? { query: options } : (options && typeof options === "object" ? options : {});
    const query = String(opts.query || "").trim().toLowerCase();
    const type = String(opts.type || "").trim();
    const limit = Number.isFinite(Number(opts.limit)) && Number(opts.limit) > 0 ? Number(opts.limit) : 0;

    const state = _safeState();
    const library = Array.isArray(state.library) ? state.library : [];

    let items = library.map((item, index) => {
      const libraryItemId = _normalizeDataId(item?.id);
      const fallbackEid = `library:${Date.now()}_${index}`;

      return {
        eid: libraryItemId ? `library:${libraryItemId}` : fallbackEid,
        source: "library",
        externalId: libraryItemId,
        type: String(item?.type || "").trim(),
        title: String(item?.title || "").trim(),
        year: item?.meta?.year || null,
        cover: String(item?.cover || "").trim(),
        description: "",
        meta: item?.meta || {}
      };
    });

    if (type) {
      items = items.filter((item) => item.type === type);
    }

    if (query) {
      items = items.filter((item) =>
        String(item.title || "").toLowerCase().includes(query)
      );
    }

    if (limit > 0) {
      items = items.slice(0, limit);
    }

    return items;
  }

  // NEW-04A: tendencias reales de peliculas y series.
  async function getHomeWeeklyTrending(options = {}) {
    if (!_isHttp()) {
      return {
        supported: false,
        items: [],
        failedTypes: []
      };
    }

    const signal = options?.signal;

    const checkAbort = () => {
      if (signal?.aborted) {
        throw signal.reason || new DOMException(
          "Request aborted",
          "AbortError"
        );
      }
    };

    checkAbort();

    const types = ["serie", "pelicula"];

    const results = await Promise.allSettled(
      types.map(async type => {
        const params = new URLSearchParams({
          type,
          sort: "weekly",
          limit: "3"
        });

        const response = await _httpJson(
          "GET",
          `/explore?${params.toString()}`,
          null,
          { signal }
        );

        checkAbort();

        if (!Array.isArray(response?.items)) {
          throw new Error(
            "invalid_home_weekly_response"
          );
        }

        const seen = new Set();
        const items = [];

        for (const item of response.items) {
          const externalId =
            String(item?.externalId ?? "").trim();

          if (
            !item ||
            typeof item !== "object" ||
            item.source !== "tmdb" ||
            item.type !== type ||
            !/^[1-9]\d*$/.test(externalId) ||
            typeof item.title !== "string" ||
            !item.title.trim() ||
            typeof item.eid !== "string" ||
            !item.eid.trim()
          ) {
            throw new Error(
              "invalid_home_weekly_item"
            );
          }

          const key = `${type}::${externalId}`;

          if (seen.has(key)) continue;

          seen.add(key);
          items.push(item);
        }

        return items.slice(0, 3);
      })
    );

    checkAbort();

    const items = [];
    const failedTypes = [];

    results.forEach((result, index) => {
      if (result.status === "fulfilled") {
        items.push(...result.value);
      } else {
        failedTypes.push(types[index]);
      }
    });

    return {
      supported: true,
      items,
      failedTypes
    };
  }
  // FIN NEW-04A: tendencias reales.

  // NEW-04B: lectura de pertenencia a biblioteca.
  async function getHomeTrendingLibrary(options = {}) {
    if (!_isHttp()) return [];

    const response = await _httpJson(
      "GET",
      "/library",
      null,
      { signal: options.signal }
    );

    const items = Array.isArray(response)
      ? response
      : response?.items;

    if (
      !Array.isArray(items) ||
      items.some(item =>
        !item ||
        typeof item !== "object" ||
        !String(item.id ?? "").trim()
      )
    ) {
      throw new Error("invalid_home_popular_library");
    }

    return items;
  }
  // FIN NEW-04B: biblioteca estricta.

  async function getWeeklyFeaturedExploreFeed(options = {}) {
    if (!_isHttp()) return [];

    const signal = options?.signal;

    if (signal?.aborted) {
      throw signal.reason || new DOMException(
        "Request aborted",
        "AbortError"
      );
    }

    const now = Date.now();
    const cacheAge = now - _weeklyFeaturedCache.timestamp;

    if (
      Array.isArray(_weeklyFeaturedCache.items) &&
      _weeklyFeaturedCache.items.length > 0 &&
      cacheAge < WEEKLY_FEATURED_CACHE_TTL_MS
    ) {
      return _weeklyFeaturedCache.items.slice();
    }

    const FEATURED_REQUESTS = [
      { type: "serie", limit: 4 },
      { type: "pelicula", limit: 4 },
      { type: "game", limit: 3 },
      { type: "book", limit: 3 }
    ];

    const results = [];

    for (const { type, limit } of FEATURED_REQUESTS) {
      if (signal?.aborted) {
        throw signal.reason || new DOMException(
          "Request aborted",
          "AbortError"
        );
      }

      try {
        const items = await getExploreFeed({
          type,
          sort: "weekly",
          limit,
          signal
        });
        results.push(Array.isArray(items) ? items : []);
      } catch (e) {
        if (signal?.aborted) {
          throw signal.reason || e;
        }

        console.warn(`[ApiClient] weekly featured failed for ${type}`, e);
        results.push([]);
      }

      await new Promise((r) => setTimeout(r, 200));
    }

    const mergedItems = results.flat();

    if (mergedItems.length > 0) {
      _weeklyFeaturedCache = {
        timestamp: Date.now(),
        items: mergedItems.slice()
      };
    }

    return mergedItems;
  }

  const WEEKLY_FEATURED_CACHE_TTL_MS = 3 * 60 * 1000;
  let _weeklyFeaturedCache = {
    timestamp: 0,
    items: []
  };

  async function getExploreItemDetail({ source, type, externalId }) {
    if (!_isHttp()) return null;
    if (!source || !type || !externalId) return null;

    return _httpJson(
      "GET",
      `/explore/item/${encodeURIComponent(source)}/${encodeURIComponent(type)}/${encodeURIComponent(externalId)}`
    );
  }

  async function getExploreItemSeasonDetail({ source, type, externalId, seasonNumber }) {
    if (!_isHttp()) return null;
    if (!source || !type || !externalId || !seasonNumber) return null;

    return _httpJson(
      "GET",
      `/explore/item/${encodeURIComponent(source)}/${encodeURIComponent(type)}/${encodeURIComponent(externalId)}/season/${encodeURIComponent(seasonNumber)}`
    );
  }

  // === listas (por ahora simplemente devuelven lo del estado) ===
  async function getLists() {
    const cachedItems = _getListsCacheSnapshot();
    if (cachedItems) {
      return cachedItems;
    }

    if (_isHttp()) {
      const readVersion = ++listsCacheReadVersion;

      try {
        const res = await _httpJson("GET", "/lists");
        const items = Array.isArray(res)
          ? res
          : (res && Array.isArray(res.items) ? res.items : []);
        const normalizedItems = _normalizeListCollection(items);

        if (_isHttp() &&
            readVersion === listsCacheReadVersion) {
          _setListsCache(normalizedItems);
        }

        return _cloneCollection(normalizedItems);
      } catch (error) {
        console.error("[ApiClient] getLists failed", error);

        const fallbackItems =
          _listsCache.transport === __cfg.transport && Array.isArray(_listsCache.items)
          ? _cloneCollection(_listsCache.items)
          : [];

        return fallbackItems;
      }
    }

    const state = _safeState();
    const items = _normalizeListCollection(state.lists || []);
    _setListsCache(items);
    return _cloneCollection(items);
  }

  async function getListsForNavigation() {
    if (!_isHttp()) return getLists();

    const directVersion = ++listsCacheDirectVersion;
    listsCacheReadVersion += 1;

    const result = await _httpJson("GET", "/lists");

    const items = Array.isArray(result)
      ? result
      : result?.items;

    if (!Array.isArray(items)) {
      throw _makeApiError("invalid_lists_response", 502);
    }

    const normalizedItems = _normalizeListCollection(items);

    if (_isHttp() &&
        directVersion === listsCacheDirectVersion) {
      // La respuesta directa validada tiene prioridad
      // sobre las escrituras ordinarias pendientes.
      listsCacheReadVersion += 1;
      _setListsCache(normalizedItems);
    }

    return normalizedItems;
  }

  // Devuelve las listas donde está un item (para deshabilitar opciones y pintar estado)
  async function getListsContainingItem(itemId) {
    if (itemId == null) return [];

    const target =
      _normalizeDataId(itemId);

    if (!target) return [];

    const lists =
      await getLists();

    const library =
      await getLibrary();

    const targetLibraryItem =
      (library || []).find(
        (item) =>
          _normalizeDataId(item?.id) ===
          target
      ) || null;

    const targetIdentity =
      targetLibraryItem
        ? _normalizeCanonicalIdentity(
            targetLibraryItem?.source,
            targetLibraryItem?.type,
            targetLibraryItem?.externalId
          )
        : null;

    const hasCanonicalTarget =
      Boolean(
        targetIdentity?.source &&
        targetIdentity?.type &&
        targetIdentity?.externalId
      );

    return (lists || []).filter((l) => {
      const arr =
        Array.isArray(l.items)
          ? l.items
          : [];

      return arr.some((entry) => {
        const id =
          typeof entry === "string"
            ? entry
            : entry?.id;

        if (
          _normalizeDataId(id) ===
          target
        ) {
          return true;
        }

        if (
          !hasCanonicalTarget ||
          !entry ||
          typeof entry !== "object" ||
          Array.isArray(entry)
        ) {
          return false;
        }

        const entryIdentity =
          _normalizeCanonicalIdentity(
            entry?.source,
            entry?.type,
            entry?.externalId
          );

        return (
          entryIdentity.source ===
            targetIdentity.source &&
          entryIdentity.type ===
            targetIdentity.type &&
          entryIdentity.externalId ===
            targetIdentity.externalId
        );
      });
    });
  }

  // Explore: contar listas por identidad canónica.
  async function getListsCountByLibraryMatch({
    source = "",
    type = "",
    externalId = ""
  }) {
    const canonical = _normalizeCanonicalIdentity(
      source,
      type,
      externalId
    );

    if (
      !canonical.source ||
      !canonical.type ||
      !canonical.externalId
    ) {
      return 0;
    }

    const lists = await getLists();
    const library = await getLibrary();

    const libItem = (library || []).find((item) => {
      const itemIdentity = _normalizeCanonicalIdentity(
        item?.source,
        item?.type,
        item?.externalId
      );

      return (
        itemIdentity.source === canonical.source &&
        itemIdentity.type === canonical.type &&
        itemIdentity.externalId === canonical.externalId
      );
    });

    if (!libItem?.id) return 0;

    const libId =
      _normalizeDataId(libItem.id);

    let count = 0;

    for (const list of lists || []) {
      const arr =
        Array.isArray(list?.items)
          ? list.items
          : [];

      const has =
        arr.some((entry) => {
          const id =
            typeof entry === "string"
              ? entry
              : entry?.id;

          if (
            _normalizeDataId(id) ===
            libId
          ) {
            return true;
          }

          if (
            !entry ||
            typeof entry !== "object" ||
            Array.isArray(entry)
          ) {
            return false;
          }

          const entryIdentity =
            _normalizeCanonicalIdentity(
              entry?.source,
              entry?.type,
              entry?.externalId
            );

          return (
            entryIdentity.source ===
              canonical.source &&
            entryIdentity.type ===
              canonical.type &&
            entryIdentity.externalId ===
              canonical.externalId
          );
        });

      if (has) count++;
    }

    return count;
  }

  // Devuelve un mapa de conteos por identidad "source::type::externalId".
  async function getListsCountMapByLibraryKey() {
    const lists = await getLists();
    const library = await getLibrary();

    const idToKey = new Map();
    const libraryKeys = new Set();

    for (const item of library || []) {
      const itemId =
        _normalizeDataId(item?.id);

      if (!itemId) continue;

      const identity =
        _normalizeCanonicalIdentity(
          item?.source,
          item?.type,
          item?.externalId
        );

      if (
        !identity.source ||
        !identity.type ||
        !identity.externalId
      ) {
        continue;
      }

      const key =
        `${identity.source}::${identity.type}::${identity.externalId}`;

      idToKey.set(
        itemId,
        key
      );

      libraryKeys.add(key);
    }

    const counts =
      Object.create(null);

    for (const list of lists || []) {
      const items =
        Array.isArray(list?.items)
          ? list.items
          : [];

      for (const entry of items) {
        const id =
          typeof entry === "string"
            ? entry
            : entry?.id;

        const itemId =
          _normalizeDataId(id);

        let key =
          itemId
            ? idToKey.get(itemId)
            : "";

        if (
          !key &&
          entry &&
          typeof entry === "object" &&
          !Array.isArray(entry)
        ) {
          const identity =
            _normalizeCanonicalIdentity(
              entry?.source,
              entry?.type,
              entry?.externalId
            );

          if (
            identity.source &&
            identity.type &&
            identity.externalId
          ) {
            const canonicalKey =
              `${identity.source}::${identity.type}::${identity.externalId}`;

            if (
              libraryKeys.has(
                canonicalKey
              )
            ) {
              key =
                canonicalKey;
            }
          }
        }

        if (!key) continue;

        counts[key] =
          (counts[key] || 0) + 1;
      }
    }

    return counts;
  }

  async function createList(listData) {
    const name = _normalizeListNameOrThrow(listData?.name);
    const description = String(listData?.description || "").trim();
    const visibility = _normalizeListVisibilityOrThrow(listData?.visibility || "private");

    if (_isHttp()) {
      const res = await _httpJson("POST", "/lists", {
        name,
        description,
        visibility
      });
      const created = _buildListMutationList("create", res);
      const createdId = _normalizeDataId(created?.id);

      if (!createdId) {
        throw _makeApiError("invalid_list_response", 502);
      }

      _emitDataChanged({
        kind: "lists",
        action: "create",
        listId: createdId
      });

      return created;
    }

    const state = _safeState();
    state.lists = state.lists || [];
    const nowIso = new Date().toISOString();
    const createdListId = _normalizeDataId(String(Date.now()));

    if (!createdListId) {
      throw _makeApiError("invalid_list_response", 500);
    }

    const newList = _normalizeListRecord({
      id: createdListId,
      name,
      description,
      visibility,
      items: [],
      createdAt: nowIso,
      updatedAt: nowIso
    });

    state.lists.push(newList);

    if (typeof FakeBackend !== "undefined") {
      FakeBackend.saveState(state);
    }

    _emitDataChanged({
      kind: "lists",
      action: "create",
      listId: _normalizeDataId(newList.id)
    });

    return _buildListMutationList("create", newList);
  }

  async function createListPoll(
    listId,
    pollData = {}
  ) {
    const safeListId =
      _normalizeDataId(listId);

    if (!safeListId) {
      throw _makeApiError(
        "list_not_found",
        404
      );
    }

    const title =
      String(
        pollData?.title || ""
      )
        .replace(/\s+/g, " ")
        .trim();

    const optionContentKeys =
      Array.isArray(
        pollData?.optionContentKeys
      )
        ? pollData.optionContentKeys
            .map((value) =>
              String(value || "").trim()
            )
            .filter(Boolean)
        : [];

    const allowMultipleVotes =
      pollData?.allowMultipleVotes ===
      true;

    const deadlineAt =
      pollData?.deadlineAt == null ||
      String(
        pollData.deadlineAt
      ).trim() === ""
        ? null
        : String(
            pollData.deadlineAt
          ).trim();

    if (_isHttp()) {
      const res =
        await _httpJson(
          "POST",
          `/lists/${encodeURIComponent(safeListId)}/polls`,
          {
            title,
            optionContentKeys,
            allowMultipleVotes,
            deadlineAt
          }
        );

      const poll =
        res?.poll;

      const pollId =
        _normalizeDataId(
          poll?.id
        );

      if (
        !res?.ok ||
        !poll ||
        !pollId
      ) {
        throw _makeApiError(
          "invalid_poll_response",
          502
        );
      }

      _invalidateListsCache();

      _emitDataChanged({
        kind: "lists",
        action: "create_poll",
        listId: safeListId,
        pollId
      });

      return poll;
    }

    throw _makeApiError(
      "polls_require_http",
      501
    );
  }


  async function voteListPoll(
    listId,
    pollId,
    contentKeys = []
  ) {
    const safeListId =
      _normalizeDataId(listId);

    const safePollId =
      _normalizeDataId(pollId);

    if (!safeListId) {
      throw _makeApiError(
        "list_not_found",
        404
      );
    }

    if (!safePollId) {
      throw _makeApiError(
        "poll_not_found",
        404
      );
    }

    const safeContentKeys =
      Array.isArray(contentKeys)
        ? contentKeys
            .map((value) =>
              String(value || "").trim()
            )
            .filter(Boolean)
        : [];

    if (_isHttp()) {
      const res =
        await _httpJson(
          "PUT",
          `/lists/${encodeURIComponent(safeListId)}/polls/${encodeURIComponent(safePollId)}/votes/me`,
          {
            contentKeys:
              safeContentKeys
          }
        );

      const poll =
        res?.poll;

      const returnedPollId =
        _normalizeDataId(
          poll?.id
        );

      if (
        !res?.ok ||
        !poll ||
        returnedPollId !== safePollId
      ) {
        throw _makeApiError(
          "invalid_poll_response",
          502
        );
      }

      _invalidateListsCache();

      _emitDataChanged({
        kind: "lists",
        action: "vote_poll",
        listId: safeListId,
        pollId: safePollId
      });

      return poll;
    }

    throw _makeApiError(
      "polls_require_http",
      501
    );
  }


  async function closeListPoll(
    listId,
    pollId
  ) {
    const safeListId =
      _normalizeDataId(listId);

    const safePollId =
      _normalizeDataId(pollId);

    if (!safeListId) {
      throw _makeApiError(
        "list_not_found",
        404
      );
    }

    if (!safePollId) {
      throw _makeApiError(
        "poll_not_found",
        404
      );
    }

    if (_isHttp()) {
      const res =
        await _httpJson(
          "POST",
          `/lists/${encodeURIComponent(safeListId)}/polls/${encodeURIComponent(safePollId)}/close`
        );

      const poll =
        res?.poll;

      const returnedPollId =
        _normalizeDataId(
          poll?.id
        );

      if (
        !res?.ok ||
        !poll ||
        returnedPollId !== safePollId
      ) {
        throw _makeApiError(
          "invalid_poll_response",
          502
        );
      }

      _invalidateListsCache();

      _emitDataChanged({
        kind: "lists",
        action: "close_poll",
        listId: safeListId,
        pollId: safePollId
      });

      return poll;
    }

    throw _makeApiError(
      "polls_require_http",
      501
    );
  }


  async function getListPollResults(
    listId,
    pollId
  ) {
    const safeListId =
      _normalizeDataId(listId);

    const safePollId =
      _normalizeDataId(pollId);

    if (!safeListId) {
      throw _makeApiError(
        "list_not_found",
        404
      );
    }

    if (!safePollId) {
      throw _makeApiError(
        "poll_not_found",
        404
      );
    }

    if (_isHttp()) {
      const res =
        await _httpJson(
          "GET",
          `/lists/${encodeURIComponent(safeListId)}/polls/${encodeURIComponent(safePollId)}/results`
        );

      const poll =
        res?.poll;

      const returnedPollId =
        _normalizeDataId(
          poll?.id
        );

      const results =
        res?.results;

      if (
        !res?.ok ||
        !poll ||
        returnedPollId !== safePollId ||
        !results ||
        typeof results !== "object" ||
        Array.isArray(results)
      ) {
        throw _makeApiError(
          "invalid_poll_results_response",
          502
        );
      }

      return {
        poll,
        results
      };
    }

    throw _makeApiError(
      "polls_require_http",
      501
    );
  }


  async function updateList(listId, patch = {}) {
    if (!listId) {
      throw _makeApiError("not_found", 404);
    }
    const targetId = _normalizeDataId(listId);
    if (!targetId) {
      throw _makeApiError("not_found", 404);
    }

    const safePatch = {};

    if (Object.prototype.hasOwnProperty.call(patch, "name")) {
      safePatch.name = _normalizeListNameOrThrow(patch.name);
    }

    if (Object.prototype.hasOwnProperty.call(patch, "description")) {
      safePatch.description = String(patch.description || "").trim();
    }

    if (Object.prototype.hasOwnProperty.call(patch, "visibility")) {
      safePatch.visibility = _normalizeListVisibilityOrThrow(patch.visibility);
    }

    if (_isHttp()) {
      const res = await _httpJson(
        "PATCH",
        `/lists/${encodeURIComponent(targetId)}`,
        safePatch
      );
      const updated = _buildListMutationList("update", res);
      const updatedId = _normalizeDataId(updated?.id);

      if (!updatedId || updatedId !== targetId) {
        throw _makeApiError("invalid_list_response", 502);
      }

      _emitDataChanged({
        kind: "lists",
        action: "update",
        listId: targetId
      });

      return updated;
    }

    const state = _safeState();
    state.lists = state.lists || [];
    const lists = state.lists;

    const idx = lists.findIndex((l) => _normalizeDataId(l?.id) === targetId);
    if (idx === -1) {
      throw _makeApiError("not_found", 404);
    }

    const prev = lists[idx];
    const next = _normalizeListRecord({
      ...prev,
      ...safePatch,
      updatedAt: new Date().toISOString()
    });
    lists[idx] = next;

    if (typeof FakeBackend !== "undefined") {
      FakeBackend.saveState(state);
    }

    _emitDataChanged({
      kind: "lists",
      action: "update",
      listId: targetId
    });

    return _buildListMutationList("update", next);
  }

  async function deleteList(listId) {
    if (!listId) {
      throw _makeApiError("not_found", 404);
    }
    const targetId = _normalizeDataId(listId);
    if (!targetId) {
      throw _makeApiError("not_found", 404);
    }

    if (_isHttp()) {
      const res = await _httpJson(
        "DELETE",
        `/lists/${encodeURIComponent(targetId)}`
      );
      const result = _buildListMutationResult("delete", {
        ...res,
        listId: targetId
      });

      if (Number(result.deleted || 0) <= 0) {
        throw _makeApiError("invalid_delete_response", 502);
      }

      _emitDataChanged({
        kind: "lists",
        action: "delete",
        listId: targetId
      });

      return result;
    }

    const state = _safeState();
    const before = (state.lists || []).length;

    state.lists = (state.lists || []).filter(
      (l) => _normalizeDataId(l?.id) !== targetId
    );

    const deleted = before - state.lists.length;
    if (deleted <= 0) {
      throw _makeApiError("not_found", 404);
    }

    if (typeof FakeBackend !== "undefined") {
      FakeBackend.saveState(state);
    }

    _emitDataChanged({
      kind: "lists",
      action: "delete",
      listId: targetId
    });

    return _buildListMutationResult("delete", {
      ok: true,
      listId: targetId,
      deleted
    });
  }

  // === listas: añadir / quitar items ===
  async function addLibraryItemToList(listId, itemId) {
    const safeListId = _normalizeDataId(listId);
    const safeItemId = _normalizeDataId(itemId);

    if (!safeListId) {
      throw _makeApiError("list_not_found", 404);
    }

    if (!safeItemId) {
      throw _makeApiError("missing_item_id", 400);
    }

    if (_isHttp()) {
      const res = await _httpJson(
        "POST",
        `/lists/${encodeURIComponent(safeListId)}/items`,
        { itemId: safeItemId }
      );
      const result = _buildListMutationResult("add_item", {
        ...res,
        listId: safeListId,
        itemId: _normalizeDataId(res?.itemId || safeItemId)
      });
      const listItems = Array.isArray(result.list?.items) ? result.list.items : [];
      const itemInList = listItems.some((entry) => {
        const id = typeof entry === "string" ? entry : entry?.id;
        return _normalizeDataId(id) === safeItemId;
      });

      if (!result.ok || result.listId !== safeListId || result.itemId !== safeItemId || !itemInList) {
        throw _makeApiError("invalid_add_item_response", 502);
      }

      _emitDataChanged({
        kind: "lists",
        action: "add_item",
        listId: safeListId,
        itemId: safeItemId
      });

      const relationshipState = await _getItemListRelationshipState(safeItemId);

      _emitItemStateChanged({
        action: "list_item_added",
        itemId: safeItemId,
        listId: safeListId,
        extra: relationshipState
      });

      return result;
    }

    ensureListsSeeded();

    const state = _safeState();
    state.lists = state.lists || [];
    const list = state.lists.find((l) => _normalizeDataId(l?.id) === safeListId);
    if (!list) {
      throw _makeApiError("list_not_found", 404);
    }

    const library = _isHttp() ? await getLibrary() : (state.library || []);
    const itemExists = library.some((i) => _normalizeDataId(i?.id) === safeItemId);
    if (!itemExists) {
      throw _makeApiError("item_not_found", 404);
    }

    list.items = Array.isArray(list.items) ? list.items : [];

    const already = list.items.some(x => {
      const id = (typeof x === "string") ? x : x?.id;
      return _normalizeDataId(id) === safeItemId;
    });

    if (already) {
      return _buildListMutationResult("add_item", {
        ok: true,
        already: true,
        listId: safeListId,
        itemId: safeItemId,
        list
      });
    }

    list.items.push({
      id: safeItemId,
      addedAt: new Date().toISOString()
    });
    list.itemsCount = list.items.length;
    list.updatedAt = new Date().toISOString();

    if (typeof FakeBackend !== "undefined") {
      FakeBackend.saveState(state);
    }

    _emitDataChanged({
      kind: "lists",
      action: "add_item",
      listId: safeListId,
      itemId: safeItemId
    });

    const relationshipState = await _getItemListRelationshipState(safeItemId);

    _emitItemStateChanged({
      action: "list_item_added",
      itemId: safeItemId,
      listId: safeListId,
      extra: relationshipState
    });

    return _buildListMutationResult("add_item", {
      ok: true,
      listId: safeListId,
      itemId: safeItemId,
      list
    });
  }

  async function removeLibraryItemFromList(listId, itemId) {
    const safeListId = _normalizeDataId(listId);
    const safeItemId = _normalizeDataId(itemId);

    if (!safeListId) {
      throw _makeApiError("list_not_found", 404);
    }

    if (!safeItemId) {
      throw _makeApiError("missing_item_id", 400);
    }

    if (_isHttp()) {
      const res = await _httpJson(
        "DELETE",
        `/lists/${encodeURIComponent(safeListId)}/items/${encodeURIComponent(safeItemId)}`
      );
      const result = _buildListMutationResult("remove_item", {
        ...res,
        listId: safeListId,
        itemId: safeItemId
      });

      if (Number(result.removed || 0) <= 0) {
        throw _makeApiError("item_not_in_list", 404);
      }

      _emitDataChanged({
        kind: "lists",
        action: "remove_item",
        listId: safeListId,
        itemId: safeItemId
      });

      const relationshipState = await _getItemListRelationshipState(safeItemId);

      _emitItemStateChanged({
        action: "list_item_removed",
        itemId: safeItemId,
        listId: safeListId,
        extra: relationshipState
      });

      return result;
    }

    ensureListsSeeded();

    const state = _safeState();
    state.lists = state.lists || [];
    const list = state.lists.find((l) => _normalizeDataId(l?.id) === safeListId);
    if (!list) {
      throw _makeApiError("list_not_found", 404);
    }

    list.items = Array.isArray(list.items) ? list.items : [];
    const before = list.items.length;

    list.items = list.items.filter(x => {
      const id = (typeof x === "string") ? x : x?.id;
      return _normalizeDataId(id) !== safeItemId;
    });

    const removed = before - list.items.length;
    if (removed <= 0) {
      throw _makeApiError("item_not_in_list", 404);
    }

    list.itemsCount = list.items.length;
    list.updatedAt = new Date().toISOString();

    if (typeof FakeBackend !== "undefined") {
      FakeBackend.saveState(state);
    }

    _emitDataChanged({
      kind: "lists",
      action: "remove_item",
      listId: safeListId,
      itemId: safeItemId
    });

    const relationshipState = await _getItemListRelationshipState(safeItemId);

    _emitItemStateChanged({
      action: "list_item_removed",
      itemId: safeItemId,
      listId: safeListId,
      extra: relationshipState
    });

    return _buildListMutationResult("remove_item", {
      ok: true,
      listId: safeListId,
      itemId: safeItemId,
      removed,
      list
    });
  }

  async function setLists(nextLists = []) {
    const safeLists = _sanitizeListsForSetAll(nextLists);

    if (_isHttp()) {
      const res = await _httpJson("PUT", "/lists", {
        lists: safeLists
      });
      const lists = Array.isArray(res?.lists)
        ? _normalizeListCollection(res.lists)
        : null;

      if (!lists || lists.length !== safeLists.length) {
        throw _makeApiError("invalid_lists_response", 502);
      }

      _emitDataChanged({
        kind: "lists",
        action: "set_all"
      });

      return {
        ok: true,
        count: lists.length,
        lists
      };
    }

    const state = _safeState();
    state.lists = safeLists;

    if (typeof FakeBackend !== "undefined") {
      FakeBackend.saveState(state);
    }

    _emitDataChanged({
      kind: "lists",
      action: "set_all"
    });

    return { ok: true, count: state.lists.length, lists: _cloneCollection(state.lists) };
  }

  // === perfil / usuario ===
  async function getUser() {
    if (_isHttp()) {
      // Backend real (por partes)
      const res = await _httpJson("GET", "/user");
      return res; // esperado: { id, name, handle, email, ... }
    }

    const state = _safeState();
    return state.user || null;
  }

  async function updateUser(patch = {}) {
    if (_isHttp()) {
      const res = await _httpJson("PATCH", "/user", patch);
      const user = res && res.user ? res.user : res;

      _emitDataChanged({
        kind: "user",
        action: "update"
      });

      return user;
    }

    const state = _safeState();
    state.user = { ...(state.user || {}), ...patch };

    if (typeof FakeBackend !== "undefined") {
      FakeBackend.saveState(state);
    }

    _emitDataChanged({
      kind: "user",
      action: "update"
    });

    return state.user;
  }

  function normalizeUserPrivacy(value) {
    const source =
      value &&
      typeof value === "object" &&
      !Array.isArray(value)
        ? value
        : {};

    const requestedVisibility =
      typeof source.profileVisibility === "string"
        ? source.profileVisibility.trim().toLowerCase()
        : "";

    const profileVisibility = [
      "public",
      "followers",
      "friends",
      "hidden"
    ].includes(requestedVisibility)
      ? requestedVisibility
      : source.profile === true
        ? "public"
        : "hidden";

    return {
      profile: profileVisibility === "public",
      profileVisibility,
      activity: source.activity === true,
      library: source.library === true,
      lists: source.lists === true,
      reviews: source.reviews === true,
      stats: source.stats === true,
      favorites: source.favorites === true
    };
  }

  async function getUserPrivacy() {
    if (_isHttp()) {
      const res = await _httpJson("GET", "/user/privacy");
      return normalizeUserPrivacy(res);
    }

    const state = _safeState();
    return normalizeUserPrivacy(state.privacy);
  }

  async function updateUserPrivacy(patch = {}) {
    if (_isHttp()) {
      const res = await _httpJson("PATCH", "/user/privacy", patch);
      const privacy = res?.privacy ?? res;

      _emitDataChanged({
        kind: "privacy",
        action: "update"
      });

      return normalizeUserPrivacy(privacy);
    }

    const state = _safeState();

    state.privacy = normalizeUserPrivacy({
      ...state.privacy,
      ...patch
    });

    if (typeof FakeBackend !== "undefined") {
      FakeBackend.saveState(state);
    }

    _emitDataChanged({
      kind: "privacy",
      action: "update"
    });

    return { ...state.privacy };
  }

  function normalizeFollowRequest(value) {
    if (
      !value ||
      typeof value !== "object" ||
      Array.isArray(value)
    ) {
      return null;
    }

    const username = String(value.username || "")
      .trim()
      .replace(/^@/, "")
      .toLowerCase();

    if (!username) return null;

    return {
      name: String(value.name || "").trim(),
      username,
      avatar: String(value.avatar || "").trim()
    };
  }


  async function getCommunityUsers(
    query,
    { signal } = {}
  ) {
    const term =
      typeof query === "string"
        ? query.trim()
        : "";

    if (
      term.replace(/^@/, "").length < 2 ||
      term.length > 80
    ) {
      return [];
    }

    if (!_isHttp()) {
      return [];
    }

    const response = await _httpJson(
      "GET",
      `/community/users?q=${encodeURIComponent(term)}`,
      null,
      { signal }
    );

    return Array.isArray(response?.users)
      ? response.users
      : [];
  }

  async function getCommunityProfile(
    username,
    { signal } = {}
  ) {
    const normalized =
      typeof username === "string"
        ? username.trim().replace(/^@/, "").toLowerCase()
        : "";

    if (!/^[a-z0-9_]{2,20}$/.test(normalized)) {
      throw _makeApiError(
        "invalid_username",
        400
      );
    }

    if (!_isHttp()) {
      throw _makeApiError(
        "unsupported_transport",
        501
      );
    }

    return _httpJson(
      "GET",
      `/public/users/${encodeURIComponent(username)}`,
      null,
      { signal }
    );
  }

  async function updateCommunityFollowing(
    username,
    action
  ) {
    const normalized =
      typeof username === "string"
        ? username.trim().replace(/^@/, "").toLowerCase()
        : "";

    if (!/^[a-z0-9_]{2,20}$/.test(normalized)) {
      throw _makeApiError(
        "invalid_username",
        400
      );
    }

    if (
      action !== "follow" &&
      action !== "unfollow"
    ) {
      throw _makeApiError(
        "invalid_follow_action",
        400
      );
    }

    if (!_isHttp()) {
      throw _makeApiError(
        "unsupported_transport",
        501
      );
    }

    const method =
      action === "follow" ? "POST" : "DELETE";

    const response = await _httpJson(
      method,
      `/user/following/${encodeURIComponent(normalized)}`
    );

    return {
      following: response?.following === true,
      requested: response?.requested === true
    };
  }

  async function blockCommunityUser(username) {
    const normalized =
      typeof username === "string"
        ? username.trim().replace(/^@/, "").toLowerCase()
        : "";

    if (!/^[a-z0-9_]{2,20}$/.test(normalized)) {
      throw _makeApiError(
        "invalid_username",
        400
      );
    }

    if (!_isHttp()) {
      throw _makeApiError(
        "unsupported_transport",
        501
      );
    }

    const response = await _httpJson(
      "POST",
      `/user/blocks/${encodeURIComponent(normalized)}`,
      null
    );

    return {
      blocked: response?.blocked === true,
      username: String(
        response?.username || ""
      ).trim().toLowerCase()
    };
  }

  async function getModeratorAccess() {
    if (!_isHttp()) {
      return { isModerator: false };
    }

    const response = await _httpJson(
      "GET",
      "/moderation/access"
    );

    return {
      isModerator: response?.isModerator === true
    };
  }

  async function getModerationReports() {
    if (!_isHttp()) {
      throw _makeApiError(
        "unsupported_transport",
        501
      );
    }

    const response = await _httpJson(
      "GET",
      "/moderation/reports"
    );

    return {
      totalPending:
        Number.isInteger(response?.totalPending) &&
        response.totalPending >= 0
          ? response.totalPending
          : 0,
      reports: Array.isArray(response?.reports)
        ? response.reports
        : []
    };
  }

  async function decideModerationReport(
    reportId,
    action,
    notes = ""
  ) {
    if (!_isHttp()) {
      throw _makeApiError(
        "unsupported_transport",
        501
      );
    }

    const normalizedId =
      typeof reportId === "string"
        ? reportId.trim()
        : "";

    const normalizedAction =
      typeof action === "string"
        ? action.trim().toLowerCase()
        : "";

    if (
      !/^[a-zA-Z0-9_-]{1,128}$/.test(normalizedId)
    ) {
      throw _makeApiError(
        "invalid_report_id",
        400
      );
    }

    if (
      !["resolve", "dismiss"].includes(
        normalizedAction
      )
    ) {
      throw _makeApiError(
        "invalid_moderation_action",
        400
      );
    }

    if (
      typeof notes !== "string" ||
      notes.trim().length > 500
    ) {
      throw _makeApiError(
        "invalid_moderation_notes",
        400
      );
    }

    return _httpJson(
      "POST",
      `/moderation/reports/${encodeURIComponent(normalizedId)}/decision`,
      {
        action: normalizedAction,
        notes: notes.trim()
      }
    );
  }

  async function getBlockedUsers() {
    if (!_isHttp()) return [];

    const response =
      await _httpJson("GET", "/user/blocks");

    const blocks =
      Array.isArray(response?.blocks)
        ? response.blocks
        : [];

    return blocks
      .map((entry) => ({
        username: String(
          entry?.username || ""
        )
          .trim()
          .replace(/^@/, "")
          .toLowerCase()
      }))
      .filter((entry) => entry.username);
  }

  async function unblockUser(username) {
    const normalizedUsername =
      String(username || "")
        .trim()
        .replace(/^@/, "")
        .toLowerCase();

    if (!normalizedUsername) {
      throw _makeApiError(
        "invalid_block_target",
        400
      );
    }

    if (!_isHttp()) {
      throw _makeApiError(
        "unsupported_transport",
        501
      );
    }

    const response =
      await _httpJson(
        "DELETE",
        `/user/blocks/${encodeURIComponent(normalizedUsername)}`
      );

    _emitDataChanged({
      kind: "user_blocks",
      action: "unblock",
      username: normalizedUsername
    });

    return response;
  }

  async function getFollowRequests() {
    if (!_isHttp()) return [];

    const res = await _httpJson("GET", "/user/follow-requests");
    const requests = Array.isArray(res?.requests)
      ? res.requests
      : [];

    return requests
      .map(normalizeFollowRequest)
      .filter(Boolean);
  }


  // Identidades de integrantes autorizados de una lista.
  // No utilizar como buscador publico de personas.
  async function getListMembers(listId) {
    const safeListId = _normalizeDataId(listId);

    if (!safeListId) {
      throw _makeApiError("list_not_found", 404);
    }

    if (!_isHttp()) {
      throw _makeApiError("unsupported_transport", 501);
    }

    const response = await _httpJson(
      "GET",
      `/lists/${encodeURIComponent(safeListId)}/members`
    );

    function normalizeMember(value) {
      if (
        !value ||
        typeof value !== "object" ||
        Array.isArray(value)
      ) {
        return null;
      }

      const userId = _normalizeDataId(value.userId);
      const username = String(value.username || "")
        .trim()
        .replace(/^@/, "")
        .toLowerCase();

      if (
        !userId ||
        !/^[a-z0-9_]{2,20}$/.test(username)
      ) {
        return null;
      }

      return {
        userId,
        username,
        name: String(value.name || "").trim()
      };
    }

    const owner = normalizeMember(response?.owner);

    if (
      _normalizeDataId(response?.listId) !== safeListId ||
      !owner ||
      !Array.isArray(response?.collaborators) ||
      (
        response?.invited !== undefined &&
        !Array.isArray(response.invited)
      )
    ) {
      throw _makeApiError(
        "invalid_list_members_response",
        502
      );
    }

    const collaborators = response.collaborators
      .map(normalizeMember)
      .filter(Boolean);

    const invited = Array.isArray(response.invited)
      ? response.invited.map(normalizeMember).filter(Boolean)
      : null;

    return {
      listId: safeListId,
      owner,
      collaborators,
      ...(invited !== null ? { invited } : {})
    };
  }

  async function getListInvites() {
    if (!_isHttp()) return [];

    const res =
      await _httpJson(
        "GET",
        "/user/list-invites"
      );

    return Array.isArray(res?.invites)
      ? res.invites
      : [];
  }

  async function acceptListInvite(listId) {
    const safeListId =
      _normalizeDataId(listId);

    if (!safeListId) {
      throw _makeApiError(
        "list_not_found",
        404
      );
    }

    if (!_isHttp()) {
      throw _makeApiError(
        "unsupported_transport",
        501
      );
    }

    const res =
      await _httpJson(
        "POST",
        `/user/list-invites/${encodeURIComponent(safeListId)}/accept`
      );

    _invalidateListsCache();

    _emitDataChanged({
      kind: "lists",
      action: "accept_invite",
      listId: safeListId
    });

    return res;
  }

  async function rejectListInvite(listId) {
    const safeListId =
      _normalizeDataId(listId);

    if (!safeListId) {
      throw _makeApiError(
        "list_not_found",
        404
      );
    }

    if (!_isHttp()) {
      throw _makeApiError(
        "unsupported_transport",
        501
      );
    }

    const res =
      await _httpJson(
        "DELETE",
        `/user/list-invites/${encodeURIComponent(safeListId)}`
      );

    _emitDataChanged({
      kind: "lists",
      action: "reject_invite",
      listId: safeListId
    });

    return res;
  }



  // Generar un enlace para una lista colaborativa.
  async function createListLinkInvite(listId) {
    const safeListId =
      _normalizeDataId(listId);

    if (!safeListId) {
      throw _makeApiError(
        "list_not_found",
        404
      );
    }

    if (!_isHttp()) {
      throw _makeApiError(
        "unsupported_transport",
        501
      );
    }

    return _httpJson(
      "POST",
      `/lists/${encodeURIComponent(safeListId)}/link-invite`
    );
  }


  // Revocar el enlace vigente de una lista.
  async function revokeListLinkInvite(listId) {
    const safeListId =
      _normalizeDataId(listId);

    if (!safeListId) {
      throw _makeApiError(
        "list_not_found",
        404
      );
    }

    if (!_isHttp()) {
      throw _makeApiError(
        "unsupported_transport",
        501
      );
    }

    return _httpJson(
      "DELETE",
      `/lists/${encodeURIComponent(safeListId)}/link-invite`
    );
  }


  // Aceptar expresamente un enlace recibido.
  async function acceptListLinkInvite(token) {
    const safeToken =
      String(token || "").trim();

    if (!safeToken) {
      throw _makeApiError(
        "missing_token",
        400
      );
    }

    if (!_isHttp()) {
      throw _makeApiError(
        "unsupported_transport",
        501
      );
    }

    const result = await _httpJson(
      "POST",
      "/user/list-invites/link/accept",
      {
        token: safeToken
      }
    );

    _invalidateListsCache();

    _emitDataChanged({
      kind: "lists",
      action: "accept_link_invite",
      listId: _normalizeDataId(
        result?.list?.id
      )
    });

    return result;
  }


  async function inviteListMember(listId, username) {
    const safeListId = _normalizeDataId(listId);
    const safeUsername = String(username || "")
      .trim()
      .replace(/^@/, "")
      .toLowerCase();

    if (!safeListId) {
      throw _makeApiError("list_not_found", 404);
    }

    if (!/^[a-z0-9_]{2,20}$/.test(safeUsername)) {
      throw _makeApiError("invalid_username", 400);
    }

    if (!_isHttp()) {
      throw _makeApiError("unsupported_transport", 501);
    }

    const result = await _httpJson(
      "POST",
      `/lists/${encodeURIComponent(safeListId)}/invites/${encodeURIComponent(safeUsername)}`
    );

    _invalidateListsCache();

    _emitDataChanged({
      kind: "lists",
      action: "invite_member",
      listId: safeListId
    });

    return result;
  }

  async function removeListMember(listId, userId) {
    const safeListId = _normalizeDataId(listId);
    const safeUserId = _normalizeDataId(userId);

    if (!safeListId) {
      throw _makeApiError("list_not_found", 404);
    }

    if (!safeUserId) {
      throw _makeApiError("missing_member_id", 400);
    }

    if (!_isHttp()) {
      throw _makeApiError("unsupported_transport", 501);
    }

    const result = await _httpJson(
      "DELETE",
      `/lists/${encodeURIComponent(safeListId)}/members/${encodeURIComponent(safeUserId)}`
    );

    _invalidateListsCache();

    _emitDataChanged({
      kind: "lists",
      action: "remove_member",
      listId: safeListId
    });

    return result;
  }

  async function leaveCollaborativeList(listId) {
    const safeListId = _normalizeDataId(listId);

    if (!safeListId) {
      throw _makeApiError("list_not_found", 404);
    }

    if (!_isHttp()) {
      throw _makeApiError("unsupported_transport", 501);
    }

    const result = await _httpJson(
      "DELETE",
      `/lists/${encodeURIComponent(safeListId)}/members/me`
    );

    _invalidateListsCache();

    _emitDataChanged({
      kind: "lists",
      action: "leave_list",
      listId: safeListId
    });

    return result;
  }

  async function acceptFollowRequest(username) {
    const normalizedUsername = String(username || "")
      .trim()
      .replace(/^@/, "")
      .toLowerCase();

    if (!normalizedUsername) {
      throw _makeApiError("missing_username", 400);
    }

    if (!_isHttp()) {
      throw _makeApiError("unsupported_transport", 501);
    }

    const res = await _httpJson(
      "POST",
      `/user/follow-requests/${encodeURIComponent(normalizedUsername)}/accept`
    );

    _emitDataChanged({
      kind: "follow_requests",
      action: "accept",
      username: normalizedUsername
    });

    return res;
  }

  async function rejectFollowRequest(username) {
    const normalizedUsername = String(username || "")
      .trim()
      .replace(/^@/, "")
      .toLowerCase();

    if (!normalizedUsername) {
      throw _makeApiError("missing_username", 400);
    }

    if (!_isHttp()) {
      throw _makeApiError("unsupported_transport", 501);
    }

    const res = await _httpJson("DELETE", `/user/follow-requests/${encodeURIComponent(normalizedUsername)}`);

    _emitDataChanged({
      kind: "follow_requests",
      action: "reject",
      username: normalizedUsername
    });

    return res;
  }

  // HOME-07A: bandeja social de Inicio.
  function _buildHomeRecommendations(entries) {
    if (!Array.isArray(entries)) {
      throw new TypeError(
        "invalid_home_recommendations_response"
      );
    }

    const seen = new Set();
    const recommendations = [];

    for (const entry of entries) {
      if (
        !entry ||
        typeof entry.id !== "string" ||
        !entry.id.trim() ||
        entry.status !== "pending" ||
        typeof entry.fromUserId !== "string" ||
        !entry.fromUserId.trim() ||
        !["serie", "pelicula", "game", "book"]
          .includes(entry.contentType) ||
        typeof entry.itemSnapshot?.title !== "string" ||
        !entry.itemSnapshot.title.trim() ||
        typeof entry.sender?.username !== "string" ||
        !entry.sender.username.trim() ||
        typeof entry.createdAt !== "string"
      ) {
        continue;
      }

      const date = new Date(entry.createdAt);

      if (!Number.isFinite(date.getTime())) {
        continue;
      }

      const id = entry.id.trim();

      if (seen.has(id)) continue;

      seen.add(id);

      recommendations.push({
        id,
        fromUserId: entry.fromUserId.trim(),
        contentType: entry.contentType,
        title: entry.itemSnapshot.title.trim(),
        cover: typeof entry.itemSnapshot.cover === "string"
          ? entry.itemSnapshot.cover
          : "",
        message: typeof entry.message === "string"
          ? entry.message
          : "",
        createdAt: date.toISOString(),
        sender: {
          username: entry.sender.username.trim(),
          name: typeof entry.sender.name === "string"
            ? entry.sender.name.trim()
            : ""
        }
      });
    }

    recommendations.sort(
      (a, b) =>
        b.createdAt.localeCompare(a.createdAt) ||
        a.id.localeCompare(b.id)
    );

    return recommendations;
  }

  async function getHomeRecommendations() {
    if (!_isHttp()) {
      return {
        supported: false,
        recommendations: []
      };
    }

    const response = await _httpJson(
      "GET",
      "/user/recommendations"
    );

    return {
      supported: true,
      recommendations: _buildHomeRecommendations(
        response?.recommendations
      )
    };
  }

  async function getRecommendations() {
    if (!_isHttp()) return [];

    const res = await _httpJson(
      "GET",
      "/user/recommendations"
    );

    const recommendations =
      Array.isArray(res?.recommendations)
        ? res.recommendations
        : [];

    return recommendations.map(
      (recommendation) =>
        _cloneData(recommendation)
    );
  }

  async function resolveRecommendation(
    recommendationId,
    status
  ) {
    const normalizedRecommendationId =
      String(recommendationId || "").trim();

    const normalizedStatus =
      String(status || "")
        .trim()
        .toLowerCase();

    if (!normalizedRecommendationId) {
      throw _makeApiError(
        "missing_recommendation_id",
        400
      );
    }

    if (
      ![
        "added",
        "consumed",
        "dismissed"
      ].includes(normalizedStatus)
    ) {
      throw _makeApiError(
        "invalid_recommendation_status",
        400
      );
    }

    if (!_isHttp()) {
      throw _makeApiError(
        "unsupported_transport",
        501
      );
    }

    const res = await _httpJson(
      "PATCH",
      `/user/recommendations/${encodeURIComponent(normalizedRecommendationId)}`,
      {
        status: normalizedStatus
      }
    );

    _emitDataChanged({
      kind: "recommendations",
      action: normalizedStatus,
      recommendationId:
        normalizedRecommendationId
    });

    if (
      normalizedStatus === "added" ||
      normalizedStatus === "consumed"
    ) {
      _emitDataChanged({
        kind: "library",
        action:
          normalizedStatus === "added"
            ? "recommendation_add"
            : "recommendation_complete",
        itemId:
          _normalizeDataId(
            res?.item?.id
          )
      });
    }

    return res;
  }

  function normalizeUserFavorites(value) {
    const source =
      value &&
      typeof value === "object" &&
      !Array.isArray(value)
        ? value
        : {};

    const normalized = {
      pelicula: [],
      serie: [],
      game: [],
      book: []
    };

    for (const type of ["pelicula", "serie", "game", "book"]) {
      const seen = new Set();

      normalized[type] = (
        Array.isArray(source[type])
          ? source[type]
          : []
      )
        .map((entry) => {
          if (
            !entry ||
            typeof entry !== "object" ||
            Array.isArray(entry)
          ) {
            return null;
          }

          const identity = _normalizeCanonicalIdentity(
            entry.source,
            entry.contentType ?? type,
            entry.externalId
          );

          if (
            identity.error ||
            identity.type !== type ||
            seen.has(identity.key)
          ) {
            return null;
          }

          const itemSnapshot =
            entry.itemSnapshot &&
            typeof entry.itemSnapshot === "object" &&
            !Array.isArray(entry.itemSnapshot)
              ? entry.itemSnapshot
              : null;

          const title = _normalizeContentText(
            itemSnapshot?.title
          ).slice(0, 120);

          if (!title) return null;

          const addedAtDate = new Date(
            String(entry.addedAt || "").trim()
          );

          if (Number.isNaN(addedAtDate.getTime())) {
            return null;
          }

          seen.add(identity.key);

          return {
            contentType: identity.type,
            source: identity.source,
            externalId: identity.externalId,
            itemSnapshot: {
              title,
              cover: String(
                itemSnapshot?.cover || ""
              ).trim().slice(0, 500)
            },
            addedAt: addedAtDate.toISOString()
          };
        })
        .filter(Boolean)
        .slice(0, 4);
    }

    return normalized;
  }

  async function getUserFavorites() {
    if (_isHttp()) {
      const res = await _httpJson(
        "GET",
        "/user/favorites"
      );

      return normalizeUserFavorites(res);
    }

    const state = _safeState();

    return normalizeUserFavorites(
      state.favorites
    );
  }

  async function addUserFavorite(type, value = {}) {
    const safeType = String(type || "").trim();

    if (
      !["pelicula", "serie", "game", "book"].includes(
        safeType
      )
    ) {
      throw _makeApiError(
        "invalid_favorite_type",
        400
      );
    }

    if (_isHttp()) {
      const res = await _httpJson(
        "POST",
        `/user/favorites/${encodeURIComponent(safeType)}`,
        value
      );

      const result = {
        ...res,
        favorites: normalizeUserFavorites(
          res?.favorites
        )
      };

      _emitDataChanged({
        kind: "favorites",
        action: "add"
      });

      return result;
    }

    const state = _safeState();
    const favorites = normalizeUserFavorites(
      state.favorites
    );

    const identity = _normalizeCanonicalIdentity(
      value?.source,
      value?.contentType ?? safeType,
      value?.externalId
    );

    const itemSnapshot =
      value?.itemSnapshot &&
      typeof value.itemSnapshot === "object" &&
      !Array.isArray(value.itemSnapshot)
        ? value.itemSnapshot
        : null;

    const title = _normalizeContentText(
      itemSnapshot?.title
    ).slice(0, 120);

    if (
      identity.error ||
      identity.type !== safeType ||
      !title
    ) {
      throw _makeApiError(
        "invalid_favorite",
        400
      );
    }

    const duplicate = favorites[safeType].some(
      (entry) =>
        _normalizeCanonicalIdentity(
          entry.source,
          entry.contentType,
          entry.externalId
        ).key === identity.key
    );

    if (duplicate) {
      throw _makeApiError(
        "favorite_already_exists",
        409
      );
    }

    if (favorites[safeType].length >= 4) {
      throw _makeApiError(
        "favorites_limit_reached",
        409
      );
    }

    const favorite = {
      contentType: identity.type,
      source: identity.source,
      externalId: identity.externalId,
      itemSnapshot: {
        title,
        cover: String(
          itemSnapshot?.cover || ""
        ).trim().slice(0, 500)
      },
      addedAt: new Date().toISOString()
    };

    favorites[safeType].push(favorite);
    state.favorites = favorites;

    if (typeof FakeBackend !== "undefined") {
      FakeBackend.saveState(state);
    }

    _emitDataChanged({
      kind: "favorites",
      action: "add"
    });

    return {
      favorite: _cloneData(favorite),
      favorites: normalizeUserFavorites(
        state.favorites
      )
    };
  }

  async function replaceUserFavorite(
    type,
    position,
    value = {}
  ) {
    const safeType = String(type || "").trim();
    const safePosition = Number(position);

    if (
      !["pelicula", "serie", "game", "book"].includes(
        safeType
      )
    ) {
      throw _makeApiError(
        "invalid_favorite_type",
        400
      );
    }

    if (
      !Number.isInteger(safePosition) ||
      safePosition < 1 ||
      safePosition > 4
    ) {
      throw _makeApiError(
        "invalid_favorite_position",
        400
      );
    }

    if (_isHttp()) {
      const res = await _httpJson(
        "PATCH",
        `/user/favorites/${encodeURIComponent(safeType)}/${safePosition}`,
        value
      );

      const result = {
        ...res,
        favorites: normalizeUserFavorites(
          res?.favorites
        )
      };

      _emitDataChanged({
        kind: "favorites",
        action: "replace"
      });

      return result;
    }

    const state = _safeState();
    const favorites = normalizeUserFavorites(
      state.favorites
    );
    const index = safePosition - 1;

    if (!favorites[safeType][index]) {
      throw _makeApiError(
        "favorite_not_found",
        404
      );
    }

    const identity = _normalizeCanonicalIdentity(
      value?.source,
      value?.contentType ?? safeType,
      value?.externalId
    );

    const itemSnapshot =
      value?.itemSnapshot &&
      typeof value.itemSnapshot === "object" &&
      !Array.isArray(value.itemSnapshot)
        ? value.itemSnapshot
        : null;

    const title = _normalizeContentText(
      itemSnapshot?.title
    ).slice(0, 120);

    if (
      identity.error ||
      identity.type !== safeType ||
      !title
    ) {
      throw _makeApiError(
        "invalid_favorite",
        400
      );
    }

    const duplicate = favorites[safeType].some(
      (entry, entryIndex) =>
        entryIndex !== index &&
        _normalizeCanonicalIdentity(
          entry.source,
          entry.contentType,
          entry.externalId
        ).key === identity.key
    );

    if (duplicate) {
      throw _makeApiError(
        "favorite_already_exists",
        409
      );
    }

    const favorite = {
      contentType: identity.type,
      source: identity.source,
      externalId: identity.externalId,
      itemSnapshot: {
        title,
        cover: String(
          itemSnapshot?.cover || ""
        ).trim().slice(0, 500)
      },
      addedAt: new Date().toISOString()
    };

    favorites[safeType][index] = favorite;
    state.favorites = favorites;

    if (typeof FakeBackend !== "undefined") {
      FakeBackend.saveState(state);
    }

    _emitDataChanged({
      kind: "favorites",
      action: "replace"
    });

    return {
      favorite: _cloneData(favorite),
      favorites: normalizeUserFavorites(
        state.favorites
      )
    };
  }

  async function moveUserFavorite(
    type,
    position,
    toPosition
  ) {
    const safeType = String(type || "").trim();
    const safePosition = Number(position);
    const safeToPosition = Number(toPosition);

    if (
      !["pelicula", "serie", "game", "book"].includes(
        safeType
      )
    ) {
      throw _makeApiError(
        "invalid_favorite_type",
        400
      );
    }

    if (
      !Number.isInteger(safePosition) ||
      safePosition < 1 ||
      safePosition > 4 ||
      !Number.isInteger(safeToPosition) ||
      safeToPosition < 1 ||
      safeToPosition > 4
    ) {
      throw _makeApiError(
        "invalid_favorite_position",
        400
      );
    }

    if (_isHttp()) {
      const res = await _httpJson(
        "PATCH",
        `/user/favorites/${encodeURIComponent(safeType)}/${safePosition}/move`,
        {
          toPosition: safeToPosition
        }
      );

      const result = {
        ...res,
        favorites: normalizeUserFavorites(
          res?.favorites
        )
      };

      _emitDataChanged({
        kind: "favorites",
        action: "move"
      });

      return result;
    }

    const state = _safeState();
    const favorites = normalizeUserFavorites(
      state.favorites
    );

    const entries = favorites[safeType];
    const fromIndex = safePosition - 1;
    const toIndex = safeToPosition - 1;

    if (
      !entries[fromIndex] ||
      toIndex >= entries.length
    ) {
      throw _makeApiError(
        "favorite_not_found",
        404
      );
    }

    const [moved] = entries.splice(
      fromIndex,
      1
    );

    entries.splice(
      toIndex,
      0,
      moved
    );

    state.favorites = favorites;

    if (typeof FakeBackend !== "undefined") {
      FakeBackend.saveState(state);
    }

    _emitDataChanged({
      kind: "favorites",
      action: "move"
    });

    return {
      favorite: _cloneData(moved),
      favorites: normalizeUserFavorites(
        state.favorites
      )
    };
  }

  async function removeUserFavorite(
    type,
    position
  ) {
    const safeType = String(type || "").trim();
    const safePosition = Number(position);

    if (
      !["pelicula", "serie", "game", "book"].includes(
        safeType
      )
    ) {
      throw _makeApiError(
        "invalid_favorite_type",
        400
      );
    }

    if (
      !Number.isInteger(safePosition) ||
      safePosition < 1 ||
      safePosition > 4
    ) {
      throw _makeApiError(
        "invalid_favorite_position",
        400
      );
    }

    if (_isHttp()) {
      const res = await _httpJson(
        "DELETE",
        `/user/favorites/${encodeURIComponent(safeType)}/${safePosition}`
      );

      const result = {
        ...res,
        favorites: normalizeUserFavorites(
          res?.favorites
        )
      };

      _emitDataChanged({
        kind: "favorites",
        action: "remove"
      });

      return result;
    }

    const state = _safeState();
    const favorites = normalizeUserFavorites(
      state.favorites
    );
    const index = safePosition - 1;

    if (!favorites[safeType][index]) {
      throw _makeApiError(
        "favorite_not_found",
        404
      );
    }

    const [removed] = favorites[safeType].splice(
      index,
      1
    );

    state.favorites = favorites;

    if (typeof FakeBackend !== "undefined") {
      FakeBackend.saveState(state);
    }

    _emitDataChanged({
      kind: "favorites",
      action: "remove"
    });

    return {
      removed: _cloneData(removed),
      favorites: normalizeUserFavorites(
        state.favorites
      )
    };
  }

  // === preferencias (dashboard) ===
  // Regla: la UI NO toca localStorage. Migraciones legacy ocurren solo en FakeBackend.
  async function getUserPreferences() {
    if (_isHttp()) {
      const user = await getUser();

      return {
        theme: user?.theme === "dark" ? "dark" : "light",
        language: user?.language === "en" ? "en" : "es"
      };
    }

    const state = _safeState();
    state.user = state.user || {};

    // Preferencias ya migradas por FakeBackend (si existían keys legacy)
    let theme = state.user.theme;
    let language = state.user.language;

    // Defaults defensivos
    theme = (theme === "dark" || theme === "light") ? theme : "light";
    language = (language === "en" || language === "es") ? language : "es";

    // Persistir en el estado si faltaba (sin tocar localStorage aquí)
    const patch = {};
    if (!state.user.theme) patch.theme = theme;
    if (!state.user.language) patch.language = language;

    if (Object.keys(patch).length > 0) {
      state.user = { ...state.user, ...patch };
      if (typeof FakeBackend !== "undefined") FakeBackend.saveState(state);
    }

    return { theme, language };
  }

  async function setUserTheme(theme) {
    const mode = (theme === "dark" || theme === "light") ? theme : "light";
    await updateUser({ theme: mode });
    return { ok: true, theme: mode };
  }

  async function setUserLanguage(language) {
    const lang = (language === "en" || language === "es") ? language : "es";
    await updateUser({ language: lang });
    return { ok: true, language: lang };
  }

  // === NOTIFICACIONES ===
  async function addNotification({
    title,
    text = "",
    color = "#2563eb",
    icon = "check",
    action = "",
    itemId = "",
    contentType = ""
  } = {}) {
    const normalizedAction = String(action || "").trim();
    const normalizedItemId = String(itemId || "").trim();
    const normalizedContentType = String(contentType || "").trim();

    const hasActionContext =
      normalizedAction === "rate_content" &&
      Boolean(normalizedItemId) &&
      ["pelicula", "serie", "book", "game"].includes(normalizedContentType);

    const actionContext = hasActionContext
      ? {
          action: normalizedAction,
          itemId: normalizedItemId,
          contentType: normalizedContentType
        }
      : {};

    if (_isHttp()) {
      const res = await _httpJson("POST", "/notifications", {
        title: title || "Notificación",
        text,
        color,
        icon,
        ...actionContext
      });

      const notif = _normalizeNotificationsList([res?.notification || res])[0] || null;

      if (notif) {
        _emitDataChanged({
          kind: "notifications",
          action: "add",
          notificationId: _normalizeNotificationId(notif?.id)
        });
      }

      return _cloneData(notif);
    }

    const state = _safeState();
    state.notifications = _normalizeNotificationsList(state.notifications);

    const nowIso = new Date().toISOString();
    const notificationId = _normalizeNotificationId(`notif-${Date.now()}`);

    const notif = {
      id: notificationId,
      title: title || "Notificación",
      text,
      color,
      icon,
      ...actionContext,
      time: "Ahora",
      createdAt: nowIso
    };

    // Insertar al principio (más reciente arriba)
    state.notifications = _normalizeNotificationsList([notif, ...state.notifications]);

    if (typeof FakeBackend !== "undefined") {
      FakeBackend.saveState(state);
      _emitDataChanged({
        kind: "notifications",
        action: "add",
        notificationId: _normalizeNotificationId(notif?.id)
      });
    }

    return _cloneData({
      ...notif,
      id: _normalizeNotificationId(notif.id)
    });
  }

  async function _maybeAddCompletionOpinionPrompt({
    item,
    prevCompleted = false,
    nextCompleted = false
  } = {}) {
    if (prevCompleted || !nextCompleted || !item?.id) {
      return { ok: true, notified: false };
    }

    const itemId = _normalizeDataId(item.id);
    const contentType = String(item.type || "").trim();

    if (
      !itemId ||
      !["pelicula", "serie", "book", "game"].includes(contentType)
    ) {
      return { ok: true, notified: false };
    }

    try {
      const opinions = await getOpinions({ itemId });

      const hasRating = (Array.isArray(opinions) ? opinions : [])
        .some((opinion) => {
          const rating = opinion?.rating;

          return (
            _normalizeDataId(opinion?.itemId) === itemId &&
            String(opinion?.contentType || "").trim() === contentType &&
            Number.isInteger(rating) &&
            rating >= 1 &&
            rating <= 5
          );
        });

      if (hasRating) {
        return { ok: true, notified: false };
      }

      const notifications = await getNotifications();

      const alreadyPending =
        (Array.isArray(notifications) ? notifications : [])
          .some((notification) => (
            String(notification?.action || "").trim() === "rate_content" &&
            _normalizeDataId(notification?.itemId) === itemId &&
            String(notification?.contentType || "").trim() === contentType
          ));

      if (alreadyPending) {
        return { ok: true, notified: false };
      }

      const isEnglish = _getCurrentUiLang() === "en";

      await addNotification({
        title: isEnglish
          ? `You've finished ${item.title || ""}`
          : `Has terminado ${item.title || ""}`,
        text: isEnglish
          ? "What did you think?"
          : "¿Qué te ha parecido?",
        color: "#2563eb",
        icon: "check",
        action: "rate_content",
        itemId,
        contentType
      });

      return { ok: true, notified: true };
    } catch (error) {
      console.warn(
        "[ApiClient] completion opinion prompt failed",
        error
      );

      return {
        ok: false,
        notified: false,
        reason: "notification_failed"
      };
    }
  }

  // === RACHA (notificación por hitos) ===
  async function maybeNotifyStreak() {
    const state = _isHttp()
      ? { user: (await getUser()) || {} }
      : _safeState();
    state.user = state.user || {};

    // Racha real: avances y sesiones de consumo.
    const stats = await getHomeConsistencyStats(
      new Date(Date.now())
    );

    const streak = stats.currentStreak;

    // guardamos el último hito notificado para NO spamear
    const lastNotified = Number(state.user.lastStreakNotified || 0);

    // hitos (puedes cambiarlos)
    const milestones = [3, 7, 14, 30];

    // buscamos el mayor hito alcanzado
    const achieved = milestones.filter((m) => streak >= m).pop() || 0;

    // si no hay hito, o ya lo notificamos, salimos
    if (achieved <= 0) return { ok: true, notified: false };
    if (achieved <= lastNotified) return { ok: true, notified: false };

    // Comprobar que sigue siendo el mismo usuario.
    const currentUser = await getUser();

    if (
      !_normalizeDataId(state.user.id) ||
      _normalizeDataId(currentUser?.id) !==
        _normalizeDataId(state.user.id) ||
      Number(currentUser?.lastStreakNotified || 0) >= achieved
    ) {
      return { ok: true, notified: false };
    }

    // actualizar marca (regla de oro: UI→ApiClient→FakeBackend, con evento oficial)
    await updateUser({ lastStreakNotified: achieved });

    // Coherencia con Home:
    // - warm desde 3 (check)
    // - hot desde 7 (flame)
    const hot = achieved >= 7;
    const color = hot ? "#f97316" : "#2563eb";
    const icon = hot ? "flame" : "streak";

    await addNotification({
      title: `Racha de ${achieved} días`,
      text: "Sigue así. Hoy también cuenta.",
      color,
      icon
    });

    return { ok: true, notified: true, streak: achieved };
  }

  async function undoActivitiesForItemSince(itemId, sinceIso) {
    if (!itemId || !sinceIso) return { ok: false, reason: "missing_params" };
    const normalizedItemId = _normalizeDataId(itemId);
    if (!normalizedItemId) return { ok: false, reason: "missing_params" };

    if (_isHttp()) {
      const safeSinceIso = String(sinceIso || "").trim();
      const res = await _httpJson(
        "DELETE",
        `/activities?itemId=${encodeURIComponent(normalizedItemId)}&since=${encodeURIComponent(safeSinceIso)}`
      );
      const removed = Number(res?.removed || 0);

      _emitDataChanged({
        kind: "activities",
        action: "undo_since",
        itemId: normalizedItemId,
        removed
      });

      try {
        const stats = await getHomeStats();
        const streak = Number(stats?.streakDays || 0);

        const milestones = [3, 7, 14, 30];
        const achievedNow = milestones.filter((m) => streak >= m).pop() || 0;

        const user = (await getUser()) || {};
        const lastNotified = Number(user.lastStreakNotified || 0);

        if (lastNotified > achievedNow) {
          await updateUser({ lastStreakNotified: achievedNow });
        }
      } catch (e) {
        console.error("undoActivitiesForItemSince: reconcile streak failed", e);
      }

      return { ok: true, removed, mode: "http" };
    }

    if (typeof FakeBackend === "undefined" || typeof FakeBackend.removeActivitiesForItemSince !== "function") {
      return { ok: false, reason: "backend_not_available" };
    }

    const state = _safeState();
    state.user = state.user || {};

    const res = FakeBackend.removeActivitiesForItemSince(
      normalizedItemId,
      String(sinceIso),
      ["resume", "progress", "completed"]
    );

    const removed = Number(res?.removed || 0);

    _emitDataChanged({
      kind: "activities",
      action: "undo_since",
      itemId: normalizedItemId,
      removed
    });

    try {
      const stats = await getHomeStats();
      const streak = Number(stats?.streakDays || 0);

      const milestones = [3, 7, 14, 30];
      const achievedNow = milestones.filter((m) => streak >= m).pop() || 0;

      const lastNotified = Number(state.user.lastStreakNotified || 0);

      if (lastNotified > achievedNow) {
        await updateUser({ lastStreakNotified: achievedNow });
      }
    } catch (e) {
      console.error("undoActivitiesForItemSince: reconcile streak failed", e);
    }

    return { ok: true, removed };
  }

  async function getConsumptionHistory({ itemId = "" } = {}) {
    const normalizedItemId = _normalizeDataId(itemId);

    if (_isHttp()) {
      const path = normalizedItemId
        ? `/consumption-history?itemId=${encodeURIComponent(normalizedItemId)}`
        : "/consumption-history";

      const res = await _httpJson("GET", path);
      const history = Array.isArray(res)
        ? res
        : (
          res && Array.isArray(res.consumptionHistory)
            ? res.consumptionHistory
            : []
        );

      return _cloneCollection(history);
    }

    const state = _safeState();
    const history = Array.isArray(state.consumptionHistory)
      ? state.consumptionHistory
      : [];

    return history
      .filter((event) => {
        if (!normalizedItemId) return true;
        return _normalizeDataId(event?.itemId) === normalizedItemId;
      })
      .sort((a, b) => new Date(b?.occurredAt || 0) - new Date(a?.occurredAt || 0))
      .map((event) => _cloneData(event));
  }

  function _buildSeriesConsumptionSummary(item, history = []) {
    const meta = item?.meta && typeof item.meta === "object"
      ? item.meta
      : {};

    let seasonBreakdown = _normalizeSeriesSeasonBreakdown(meta);
    const declaredTotalEpisodes = Math.max(
      0,
      Number(meta.totalEpisodes || 0) || 0
    );

    if (!seasonBreakdown.length && declaredTotalEpisodes > 0) {
      seasonBreakdown = [{
        seasonNumber: Math.max(1, Number(meta.season || 1) || 1),
        episodeCount: declaredTotalEpisodes
      }];
    }

    const lastEpisodeToAir =
      meta.lastEpisodeToAir &&
      typeof meta.lastEpisodeToAir === "object" &&
      !Array.isArray(meta.lastEpisodeToAir)
        ? meta.lastEpisodeToAir
        : null;

    let lastAiredSeason = Math.max(
      0,
      Number(lastEpisodeToAir?.season || 0) || 0
    );

    let lastAiredEpisode = Math.max(
      0,
      Number(lastEpisodeToAir?.episode || 0) || 0
    );

    if (
      (lastAiredSeason <= 0 || lastAiredEpisode <= 0) &&
      meta.nextEpisodeToAir &&
      typeof meta.nextEpisodeToAir === "object" &&
      !Array.isArray(meta.nextEpisodeToAir)
    ) {
      const nextSeason = Math.max(
        0,
        Number(meta.nextEpisodeToAir.season || 0) || 0
      );

      const nextEpisode = Math.max(
        0,
        Number(meta.nextEpisodeToAir.episode || 0) || 0
      );

      if (nextSeason > 0 && nextEpisode > 1) {
        lastAiredSeason = nextSeason;
        lastAiredEpisode = nextEpisode - 1;
      } else if (nextSeason > 0 && nextEpisode === 1) {
        const previousSeason = [...seasonBreakdown]
          .filter(
            (season) => season.seasonNumber < nextSeason
          )
          .sort(
            (a, b) => b.seasonNumber - a.seasonNumber
          )[0];

        if (previousSeason) {
          lastAiredSeason = previousSeason.seasonNumber;
          lastAiredEpisode = previousSeason.episodeCount;
        }
      }
    }

    if (
      seasonBreakdown.length > 0 &&
      lastAiredSeason > 0 &&
      lastAiredEpisode > 0 &&
      seasonBreakdown.some(
        (season) => season.seasonNumber === lastAiredSeason
      )
    ) {
      seasonBreakdown = seasonBreakdown
        .filter(
          (season) => season.seasonNumber <= lastAiredSeason
        )
        .map((season) => {
          if (season.seasonNumber !== lastAiredSeason) {
            return season;
          }

          return {
            ...season,
            episodeCount: Math.min(
              season.episodeCount,
              lastAiredEpisode
            )
          };
        })
        .filter((season) => season.episodeCount > 0);
    }

    const orderedEpisodes = [];
    const allowedKeys = new Set();

    seasonBreakdown.forEach((season) => {
      for (let episode = 1; episode <= season.episodeCount; episode += 1) {
        const key = `${season.seasonNumber}:${episode}`;
        allowedKeys.add(key);
        orderedEpisodes.push({
          key,
          season: season.seasonNumber,
          episode
        });
      }
    });

    const watchedKeys = new Set();
    const episodeHistory = [];

    (Array.isArray(history) ? history : []).forEach((event) => {
      if (event?.eventType !== "episode_watched") return;

      const season = Math.max(0, Number(event?.meta?.season || 0) || 0);
      const episode = Math.max(0, Number(event?.meta?.episode || 0) || 0);
      const key = `${season}:${episode}`;

      if (
        season <= 0 ||
        episode <= 0 ||
        !allowedKeys.has(key)
      ) {
        return;
      }

      watchedKeys.add(key);
      episodeHistory.push(_cloneData(event));
    });

    const totalEpisodes = orderedEpisodes.length;
    const progress = totalEpisodes === 0 || watchedKeys.size === 0
      ? 0
      : watchedKeys.size >= totalEpisodes
        ? 100
        : Math.max(
            1,
            Math.min(
              99,
              Math.round((watchedKeys.size / totalEpisodes) * 100)
            )
          );

    const nextPosition = orderedEpisodes.find(
      (position) => !watchedKeys.has(position.key)
    ) || null;

    const nextEpisode = nextPosition
      ? {
        season: nextPosition.season,
        episode: nextPosition.episode
      }
      : null;

    return {
      itemId: _normalizeDataId(item?.id),
      watchedEpisodes: watchedKeys.size,
      totalEpisodes,
      progress: Math.max(0, Math.min(100, progress)),
      completed: totalEpisodes > 0 && watchedKeys.size >= totalEpisodes,
      nextEpisode,
      episodeHistory
    };
  }

  async function getSeriesConsumptionSummary(itemId) {
    const normalizedItemId = _normalizeDataId(itemId);
    if (!normalizedItemId) return null;

    const item = await getLibraryItemById(normalizedItemId);
    if (!item || item.type !== "serie") return null;

    const history = await getConsumptionHistory({
      itemId: normalizedItemId
    });

    return _buildSeriesConsumptionSummary(item, history);
  }

  async function setSeriesEpisodeWatched({
    itemId,
    season,
    episode,
    watched,
    expectedUpdatedAt
  } = {}) {
    const id = _normalizeDataId(itemId);

    if (
      !id ||
      !Number.isSafeInteger(season) ||
      season < 1 ||
      !Number.isSafeInteger(episode) ||
      episode < 1 ||
      typeof watched !== "boolean"
    ) {
      return { ok: false, reason: "invalid_watch_request" };
    }

    if (!_isHttp()) {
      const state = _safeState();

      const library = Array.isArray(state.library)
        ? state.library
        : [];

      const index = library.findIndex(
        (entry) => _normalizeDataId(entry?.id) === id
      );

      if (index < 0) {
        throw _makeApiError("not_found", 404);
      }

      const item = library[index];

      if (item?.type !== "serie") {
        throw _makeApiError("invalid_item_type", 400);
      }

      if (
        expectedUpdatedAt !== undefined &&
        String(expectedUpdatedAt) !== String(item.updatedAt || "")
      ) {
        throw _makeApiError("conflict", 409);
      }

      const meta = item.meta || {};
      const breakdown = Array.isArray(meta.seasonBreakdown)
        ? meta.seasonBreakdown
        : [];

      const uniqueSeasonNumbers = new Set();

      for (const entry of breakdown) {
        const seasonNumber = Number(entry?.seasonNumber);
        const episodeCount = Number(entry?.episodeCount);

        if (
          !Number.isSafeInteger(seasonNumber) ||
          seasonNumber < 1 ||
          !Number.isSafeInteger(episodeCount) ||
          episodeCount < 1
        ) {
          throw _makeApiError("invalid_season_breakdown", 400);
        }

        if (uniqueSeasonNumbers.has(seasonNumber)) {
          throw _makeApiError("duplicate_season", 400);
        }

        uniqueSeasonNumbers.add(seasonNumber);
      }

      const selectedSeason = breakdown.find(
        (entry) => Number(entry?.seasonNumber) === season
      );

      const count = Number(selectedSeason?.episodeCount);

      if (
        !Number.isSafeInteger(count) ||
        count < 1 ||
        episode > count
      ) {
        throw _makeApiError("invalid_episode", 400);
      }

      const history = Array.isArray(state.consumptionHistory)
        ? state.consumptionHistory
        : [];

      const ownHistory = history.filter(
        (entry) =>
          _normalizeDataId(entry?.itemId) === id &&
          entry?.eventType === "episode_watched"
      );

      const legacyMap = meta.episodeSeenMap;

      if (
        Number(meta.episodeTrackingVersion) !== 1 &&
        legacyMap &&
        typeof legacyMap === "object" &&
        Object.keys(legacyMap).length > 0 &&
        ownHistory.length === 0
      ) {
        throw _makeApiError(
          "legacy_episode_history_requires_migration",
          409
        );
      }

      const isMatching = (entry) =>
        _normalizeDataId(entry?.itemId) === id &&
        entry?.eventType === "episode_watched" &&
        Number(entry?.meta?.season) === season &&
        Number(entry?.meta?.episode) === episode;

      const alreadyWatched = history.some(isMatching);

      const changed = watched
        ? (alreadyWatched ? 0 : 1)
        : history.filter(isMatching).length;

      if (
        changed === 0 &&
        Number(meta.episodeTrackingVersion) === 1
      ) {
        return {
          ok: true,
          changed: 0,
          item: _cloneData(item),
          mode: "local"
        };
      }

      const now = new Date().toISOString();

      let nextHistory = watched
        ? history.slice()
        : history.filter((entry) => !isMatching(entry));

      if (watched && !alreadyWatched) {
        nextHistory.push({
          id: `consumption_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`,
          itemId: id,
          contentType: "serie",
          eventType: "episode_watched",
          occurredAt: now,
          meta: { season, episode }
        });
      }

      const seenMap = {};
      const watchedKeys = new Set();

      nextHistory.forEach((entry) => {
        if (
          _normalizeDataId(entry?.itemId) !== id ||
          entry?.eventType !== "episode_watched"
        ) return;

        const s = Number(entry?.meta?.season);
        const e = Number(entry?.meta?.episode);
        const date = String(entry?.occurredAt || "");

        if (
          !Number.isSafeInteger(s) ||
          s < 1 ||
          !Number.isSafeInteger(e) ||
          e < 1 ||
          !date ||
          Number.isNaN(Date.parse(date))
        ) return;

        const key = `${s}:${e}`;
        watchedKeys.add(key);

        if (
          !seenMap[key] ||
          Date.parse(date) > Date.parse(seenMap[key])
        ) {
          seenMap[key] = date;
        }
      });

      const positions = breakdown
        .slice()
        .sort(
          (a, b) =>
            Number(a.seasonNumber) - Number(b.seasonNumber)
        )
        .flatMap((entry) =>
          Array.from(
            { length: Number(entry.episodeCount) || 0 },
            (_, i) => ({
              season: Number(entry.seasonNumber),
              episode: i + 1
            })
          )
        );

      const validKeys = new Set(
        positions.map(
          (entry) => `${entry.season}:${entry.episode}`
        )
      );

      const watchedEpisodes = [...watchedKeys].filter(
        (key) => validKeys.has(key)
      ).length;

      const totalEpisodes = positions.length;

      const progress =
        watchedEpisodes === 0 || totalEpisodes === 0
          ? 0
          : watchedEpisodes >= totalEpisodes
            ? 100
            : Math.max(
                1,
                Math.min(
                  99,
                  Math.round(
                    (watchedEpisodes / totalEpisodes) * 100
                  )
                )
              );

      const nextEpisode = positions.find(
        (entry) =>
          !watchedKeys.has(
            `${entry.season}:${entry.episode}`
          )
      ) || null;

      const nextItem = {
        ...item,
        status: progress === 100
          ? "completed"
          : progress > 0
            ? "watching"
            : "not_started",
        progress,
        updatedAt: now,
        meta: {
          ...meta,
          episodeTrackingVersion: 1,
          episodeSeenMap: seenMap,
          totalEpisodes,
          ...(nextEpisode
            ? {
                season: nextEpisode.season,
                episode: nextEpisode.episode
              }
            : {})
        }
      };

      state.library[index] = nextItem;
      state.consumptionHistory = nextHistory;

      if (typeof FakeBackend !== "undefined") {
        FakeBackend.saveState(state);
      }

      _emitDataChanged({
        kind: "library",
        action: "update",
        itemId: id
      });

      _emitDataChanged({
        kind: "consumptionHistory",
        action: "update",
        itemId: id
      });

      return {
        ok: true,
        changed,
        item: _cloneData(nextItem),
        watchedEpisodes,
        totalEpisodes,
        nextEpisode,
        mode: "local"
      };
    }

    const payload = { watched };

    if (expectedUpdatedAt !== undefined) {
      payload.expectedUpdatedAt = String(expectedUpdatedAt);
    }

    const path =
      `/library/${encodeURIComponent(id)}` +
      `/episodes/${season}/${episode}`;

    const result = await _httpJson("PUT", path, payload);

    if (!result?.ok || !result?.item) {
      throw new Error("invalid_series_watch_response");
    }

    _emitDataChanged({
      kind: "library",
      action: "update",
      itemId: id
    });

    _emitDataChanged({
      kind: "consumptionHistory",
      action: "update",
      itemId: id
    });

    return result;
  }

  async function setSeriesSeasonWatched({
    itemId,
    season,
    watched,
    expectedUpdatedAt
  } = {}) {
    const id = _normalizeDataId(itemId);

    if (
      !id ||
      !Number.isSafeInteger(season) ||
      season < 1 ||
      typeof watched !== "boolean"
    ) {
      return { ok: false, reason: "invalid_watch_request" };
    }

    if (!_isHttp()) {
      const state = _safeState();
      const library = Array.isArray(state.library)
        ? state.library
        : [];

      const index = library.findIndex(
        (entry) => _normalizeDataId(entry?.id) === id
      );

      if (index < 0) {
        throw _makeApiError("not_found", 404);
      }

      const item = library[index];

      if (item?.type !== "serie") {
        throw _makeApiError("invalid_item_type", 400);
      }

      if (
        expectedUpdatedAt !== undefined &&
        String(expectedUpdatedAt) !== String(item.updatedAt || "")
      ) {
        throw _makeApiError("conflict", 409);
      }

      const meta = item.meta || {};
      const breakdown = Array.isArray(meta.seasonBreakdown)
        ? meta.seasonBreakdown
        : [];

      const selected = breakdown.find(
        (entry) => Number(entry?.seasonNumber) === season
      );

      const episodeCount = Number(selected?.episodeCount);

      if (
        !Number.isSafeInteger(episodeCount) ||
        episodeCount < 1
      ) {
        throw _makeApiError("invalid_season", 400);
      }

      const positions = [];
      const uniqueSeasonNumbers = new Set();

      for (const entry of breakdown) {
        const s = Number(entry?.seasonNumber);
        const count = Number(entry?.episodeCount);

        if (
          !Number.isSafeInteger(s) || s < 1 ||
          !Number.isSafeInteger(count) || count < 1
        ) {
          throw _makeApiError("invalid_season_breakdown", 400);
        }

        if (uniqueSeasonNumbers.has(s)) {
          throw _makeApiError("duplicate_season", 400);
        }

        uniqueSeasonNumbers.add(s);

        for (let e = 1; e <= count; e += 1) {
          positions.push({ season: s, episode: e });
        }
      }

      const history = Array.isArray(state.consumptionHistory)
        ? state.consumptionHistory
        : [];

      const ownHistory = history.filter(
        (event) =>
          _normalizeDataId(event?.itemId) === id &&
          event?.eventType === "episode_watched"
      );

      const legacyMap = meta.episodeSeenMap;

      if (
        Number(meta.episodeTrackingVersion) !== 1 &&
        legacyMap &&
        typeof legacyMap === "object" &&
        Object.keys(legacyMap).length > 0 &&
        ownHistory.length === 0
      ) {
        throw _makeApiError(
          "legacy_episode_history_requires_migration",
          409
        );
      }

      const isTarget = (event) =>
        _normalizeDataId(event?.itemId) === id &&
        event?.eventType === "episode_watched" &&
        Number(event?.meta?.season) === season &&
        Number.isSafeInteger(Number(event?.meta?.episode)) &&
        Number(event?.meta?.episode) >= 1 &&
        Number(event?.meta?.episode) <= episodeCount;

      const alreadyWatched = new Set(
        history.filter(isTarget).map(
          (event) => Number(event.meta.episode)
        )
      );

      const now = new Date().toISOString();
      let changed = 0;

      let nextHistory = watched
        ? history.slice()
        : history.filter((event) => {
            if (!isTarget(event)) return true;
            changed += 1;
            return false;
          });

      if (watched) {
        for (let e = 1; e <= episodeCount; e += 1) {
          if (alreadyWatched.has(e)) continue;

          nextHistory.push({
            id: `consumption_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`,
            itemId: id,
            contentType: "serie",
            eventType: "episode_watched",
            occurredAt: now,
            meta: { season, episode: e }
          });

          changed += 1;
        }
      }

      if (
        changed === 0 &&
        Number(meta.episodeTrackingVersion) === 1
      ) {
        return {
          ok: true,
          changed: 0,
          item: _cloneData(item),
          mode: "local"
        };
      }

      const validKeys = new Set(
        positions.map(
          (entry) => `${entry.season}:${entry.episode}`
        )
      );

      const watchedKeys = new Set();
      const seenMap = {};

      for (const event of nextHistory) {
        if (
          _normalizeDataId(event?.itemId) !== id ||
          event?.eventType !== "episode_watched"
        ) continue;

        const s = Number(event?.meta?.season);
        const e = Number(event?.meta?.episode);
        const key = `${s}:${e}`;
        const date = String(event?.occurredAt || "");

        if (
          !validKeys.has(key) ||
          !date ||
          Number.isNaN(Date.parse(date))
        ) continue;

        watchedKeys.add(key);

        if (
          !seenMap[key] ||
          Date.parse(date) > Date.parse(seenMap[key])
        ) {
          seenMap[key] = date;
        }
      }

      const totalEpisodes = positions.length;
      const watchedEpisodes = watchedKeys.size;

      const progress =
        watchedEpisodes === 0 || totalEpisodes === 0
          ? 0
          : watchedEpisodes >= totalEpisodes
            ? 100
            : Math.max(
                1,
                Math.min(
                  99,
                  Math.round(
                    (watchedEpisodes / totalEpisodes) * 100
                  )
                )
              );

      const nextEpisode = positions
        .slice()
        .sort(
          (a, b) =>
            a.season - b.season ||
            a.episode - b.episode
        )
        .find(
          (entry) =>
            !watchedKeys.has(
              `${entry.season}:${entry.episode}`
            )
        ) || null;

      const nextItem = {
        ...item,
        status: progress === 100
          ? "completed"
          : progress > 0
            ? "watching"
            : "not_started",
        progress,
        updatedAt: now,
        meta: {
          ...meta,
          episodeTrackingVersion: 1,
          episodeSeenMap: seenMap,
          totalEpisodes,
          ...(nextEpisode
            ? {
                season: nextEpisode.season,
                episode: nextEpisode.episode
              }
            : {})
        }
      };

      state.library[index] = nextItem;
      state.consumptionHistory = nextHistory;

      if (typeof FakeBackend !== "undefined") {
        FakeBackend.saveState(state);
      }

      _emitDataChanged({
        kind: "library",
        action: "update",
        itemId: id
      });

      _emitDataChanged({
        kind: "consumptionHistory",
        action: "update",
        itemId: id
      });

      return {
        ok: true,
        changed,
        item: _cloneData(nextItem),
        watchedEpisodes,
        totalEpisodes,
        nextEpisode,
        mode: "local"
      };
    }

    const payload = { watched };

    if (expectedUpdatedAt !== undefined) {
      payload.expectedUpdatedAt = String(expectedUpdatedAt);
    }

    const path =
      `/library/${encodeURIComponent(id)}` +
      `/seasons/${season}`;

    const result = await _httpJson("PUT", path, payload);

    if (!result?.ok || !result?.item) {
      throw new Error("invalid_series_watch_response");
    }

    _emitDataChanged({
      kind: "library",
      action: "update",
      itemId: id
    });

    _emitDataChanged({
      kind: "consumptionHistory",
      action: "update",
      itemId: id
    });

    return result;
  }

  async function addConsumptionHistoryEvent({
    itemId,
    eventType,
    occurredAt,
    meta = {}
  } = {}) {
    const normalizedItemId = _normalizeDataId(itemId);

    if (!normalizedItemId || !eventType) {
      return { ok: false, reason: "missing_params" };
    }

    const parsedOccurredAt = new Date(String(occurredAt || ""));

    if (Number.isNaN(parsedOccurredAt.getTime())) {
      return { ok: false, reason: "invalid_occurred_at" };
    }

    const payload = {
      itemId: normalizedItemId,
      eventType: String(eventType || "").trim(),
      occurredAt: parsedOccurredAt.toISOString(),
      meta: meta && typeof meta === "object" && !Array.isArray(meta)
        ? meta
        : {}
    };

    if (payload.eventType === "pages_read") {
      const pages = payload.meta.pages;
      if (!Number.isSafeInteger(pages) || pages <= 0) {
        return { ok: false, reason: "invalid_consumption_event" };
      }
      payload.meta = { pages };
    }

    if (_isHttp()) {
      const res = await _httpJson(
        "POST",
        "/consumption-history",
        payload
      );

      const event = res?.event || null;

      _emitDataChanged({
        kind: "consumptionHistory",
        action: "create",
        itemId: normalizedItemId
      });

      if (event) {
        try {
          await maybeNotifyStreak();
        } catch (_) {}
      }

      return {
        ok: true,
        event,
        mode: "http"
      };
    }

    const state = _safeState();

    state.library = Array.isArray(state.library)
      ? state.library
      : [];

    state.consumptionHistory = Array.isArray(state.consumptionHistory)
      ? state.consumptionHistory
      : [];

    const item = state.library.find(
      (entry) => _normalizeDataId(entry?.id) === normalizedItemId
    );

    if (!item) {
      return { ok: false, reason: "not_found" };
    }

    const allowedEventsByType = {
      pelicula: new Set(["watched"]),
      serie: new Set(["episode_watched"]),
      book: new Set(["read_completed", "pages_read"]),
      game: new Set(["played", "completed"])
    };

    const allowedEvents = allowedEventsByType[item.type];

    if (!allowedEvents || !allowedEvents.has(payload.eventType)) {
      return { ok: false, reason: "invalid_consumption_event" };
    }

    const event = {
      id: (
        typeof crypto !== "undefined" &&
        typeof crypto.randomUUID === "function"
      )
        ? crypto.randomUUID()
        : `consumption_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`,
      itemId: normalizedItemId,
      contentType: item.type,
      itemSnapshot: {
        title: String(item.title || "").trim().slice(0, 120),
        source: String(item.source || "").trim().slice(0, 80),
        externalId: String(item.externalId || "").trim().slice(0, 200)
      },
      eventType: payload.eventType,
      occurredAt: payload.occurredAt,
      meta: { ...payload.meta }
    };

    state.consumptionHistory.unshift(event);

    if (typeof FakeBackend !== "undefined") {
      FakeBackend.saveState(state);
    }

    _emitDataChanged({
      kind: "consumptionHistory",
      action: "create",
      itemId: normalizedItemId
    });

    try {
      await maybeNotifyStreak();
    } catch (_) {}

    return {
      ok: true,
      event,
      mode: "local"
    };
  }

  async function undoConsumptionHistoryForItemSince(itemId, sinceIso) {
    if (!itemId || !sinceIso) {
      return { ok: false, reason: "missing_params" };
    }

    const normalizedItemId = _normalizeDataId(itemId);
    if (!normalizedItemId) {
      return { ok: false, reason: "missing_params" };
    }

    const safeSinceIso = String(sinceIso || "").trim();

    if (_isHttp()) {
      const res = await _httpJson(
        "DELETE",
        `/consumption-history?itemId=${encodeURIComponent(normalizedItemId)}&since=${encodeURIComponent(safeSinceIso)}`
      );

      const removed = Number(res?.removed || 0);

      _emitDataChanged({
        kind: "consumptionHistory",
        action: "undo_since",
        itemId: normalizedItemId,
        removed
      });

      return {
        ok: true,
        removed,
        mode: "http"
      };
    }

    const state = _safeState();

    state.consumptionHistory = Array.isArray(state.consumptionHistory)
      ? state.consumptionHistory
      : [];

    const sinceDate = new Date(safeSinceIso);

    if (Number.isNaN(sinceDate.getTime())) {
      return { ok: false, reason: "invalid_since" };
    }

    const before = state.consumptionHistory.length;

    state.consumptionHistory = state.consumptionHistory.filter((event) => {
      if (_normalizeDataId(event?.itemId) !== normalizedItemId) {
        return true;
      }

      const occurredAt = new Date(String(event?.occurredAt || ""));

      if (Number.isNaN(occurredAt.getTime())) {
        return true;
      }

      return occurredAt < sinceDate;
    });

    const removed = before - state.consumptionHistory.length;

    if (typeof FakeBackend !== "undefined") {
      FakeBackend.saveState(state);
    }

    _emitDataChanged({
      kind: "consumptionHistory",
      action: "undo_since",
      itemId: normalizedItemId,
      removed
    });

    return {
      ok: true,
      removed,
      mode: "local"
    };
  }

  async function getOpinions({ itemId = "" } = {}) {
    const normalizedItemId = _normalizeDataId(itemId);

    if (_isHttp()) {
      const path = normalizedItemId
        ? `/opinions?itemId=${encodeURIComponent(normalizedItemId)}`
        : "/opinions";

      const res = await _httpJson("GET", path);

      const opinions = Array.isArray(res)
        ? res
        : (
          res && Array.isArray(res.opinions)
            ? res.opinions
            : []
        );

      return _cloneCollection(opinions);
    }

    const state = _safeState();

    const opinions = Array.isArray(state.opinions)
      ? state.opinions
      : [];

    return opinions
      .filter((opinion) => {
        if (!normalizedItemId) return true;

        return (
          _normalizeDataId(opinion?.itemId) ===
          normalizedItemId
        );
      })
      .sort(
        (a, b) =>
          new Date(b?.updatedAt || 0) -
          new Date(a?.updatedAt || 0)
      )
      .map((opinion) => _cloneData(opinion));
  }

  async function saveOpinion(input = {}) {
    const safeInput =
      input &&
      typeof input === "object" &&
      !Array.isArray(input)
        ? input
        : {};

    const normalizedItemId = _normalizeDataId(
      safeInput.itemId
    );

    if (!normalizedItemId) {
      return {
        ok: false,
        reason: "missing_item_id"
      };
    }

    const hasRating =
      Object.prototype.hasOwnProperty.call(
        safeInput,
        "rating"
      );

    const hasTags =
      Object.prototype.hasOwnProperty.call(
        safeInput,
        "tags"
      );

    const hasReview =
      Object.prototype.hasOwnProperty.call(
        safeInput,
        "review"
      );

    const payload = {};

    if (hasRating) {
      payload.rating = safeInput.rating;
    }

    if (hasTags) {
      payload.tags = safeInput.tags;
    }

    if (hasReview) {
      payload.review = safeInput.review;
    }

    if (_isHttp()) {
      const res = await _httpJson(
        "PUT",
        `/opinions/${encodeURIComponent(normalizedItemId)}`,
        payload
      );

      const opinion = res?.opinion || null;

      _emitDataChanged({
        kind: "opinions",
        action: "save",
        itemId: normalizedItemId
      });

      return {
        ok: true,
        opinion: _cloneData(opinion),
        mode: "http"
      };
    }

    const state = _safeState();

    state.library = Array.isArray(state.library)
      ? state.library
      : [];

    state.opinions = Array.isArray(state.opinions)
      ? state.opinions
      : [];

    const existingIndex =
      state.opinions.findIndex(
        (opinion) =>
          _normalizeDataId(opinion?.itemId) ===
          normalizedItemId
      );

    const existingOpinion =
      existingIndex >= 0
        ? state.opinions[existingIndex]
        : null;

    const libraryItem = state.library.find(
      (item) =>
        _normalizeDataId(item?.id) ===
        normalizedItemId
    );

    if (!existingOpinion && !libraryItem) {
      return {
        ok: false,
        reason: "not_found"
      };
    }

    const nowIso = new Date().toISOString();

    let rating =
      existingOpinion?.rating ?? null;

    if (hasRating) {
      rating =
        typeof safeInput.rating === "number" &&
        Number.isInteger(safeInput.rating) &&
        safeInput.rating >= 1 &&
        safeInput.rating <= 5
          ? safeInput.rating
          : null;
    }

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

    let tags = Array.isArray(existingOpinion?.tags)
      ? [...existingOpinion.tags]
      : [];

    if (hasTags) {
      tags = Array.isArray(safeInput.tags)
        ? [
          ...new Set(
            safeInput.tags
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
    }

    let review =
      existingOpinion?.review &&
      typeof existingOpinion.review === "object" &&
      !Array.isArray(existingOpinion.review)
        ? _cloneData(existingOpinion.review)
        : null;

    if (hasReview) {
      if (
        safeInput.review &&
        typeof safeInput.review === "object" &&
        !Array.isArray(safeInput.review)
      ) {
        const text = String(
          safeInput.review.text || ""
        ).trim();

        review = text
          ? {
            text,
            privacy:
              safeInput.review.privacy === "public"
                ? "public"
                : "private",
            spoiler:
              safeInput.review.spoiler === true,
            createdAt:
              existingOpinion?.review?.createdAt ||
              nowIso,
            updatedAt: nowIso
          }
          : null;
      } else {
        review = null;
      }
    }

    const emptyOpinion =
      Boolean(existingOpinion) &&
      (
        hasRating
          ? safeInput.rating === null
          : existingOpinion?.rating == null
      ) &&
      (
        hasTags
          ? Array.isArray(safeInput.tags) &&
            safeInput.tags.length === 0
          : !Array.isArray(existingOpinion?.tags) ||
            existingOpinion.tags.length === 0
      ) &&
      (
        hasReview
          ? safeInput.review == null
          : review === null
      );

    if (emptyOpinion) {
      state.opinions = state.opinions.filter(
        (storedOpinion) =>
          _normalizeDataId(
            storedOpinion?.itemId
          ) !== normalizedItemId
      );

      if (typeof FakeBackend !== "undefined") {
        FakeBackend.saveState(state);
      }

      _emitDataChanged({
        kind: "opinions",
        action: "delete",
        itemId: normalizedItemId
      });

      return {
        ok: true,
        deleted: 1,
        opinion: null,
        mode: "local"
      };
    }

    if (
      rating === null &&
      tags.length === 0 &&
      review === null
    ) {
      return {
        ok: false,
        reason: "invalid_opinion"
      };
    }

    const contentType =
      existingOpinion?.contentType ||
      String(libraryItem?.type || "").trim();

    if (
      !["pelicula", "serie", "book", "game"]
        .includes(contentType)
    ) {
      return {
        ok: false,
        reason: "invalid_opinion"
      };
    }

    const itemSnapshot =
      existingOpinion?.itemSnapshot ||
      (
        libraryItem
          ? {
            title: String(
              libraryItem.title || ""
            ).trim().slice(0, 120),
            source: String(
              libraryItem.source || ""
            ).trim().slice(0, 80),
            externalId: String(
              libraryItem.externalId || ""
            ).trim().slice(0, 200)
          }
          : null
      );

    const opinion = {
      itemId: normalizedItemId,
      contentType,
      itemSnapshot,
      rating,
      tags,
      review,
      createdAt:
        existingOpinion?.createdAt ||
        nowIso,
      updatedAt: nowIso
    };

    if (existingIndex >= 0) {
      state.opinions[existingIndex] =
        opinion;
    } else {
      state.opinions.unshift(opinion);
    }

    if (typeof FakeBackend !== "undefined") {
      FakeBackend.saveState(state);
    }

    _emitDataChanged({
      kind: "opinions",
      action: existingOpinion
        ? "update"
        : "create",
      itemId: normalizedItemId
    });

    return {
      ok: true,
      opinion: _cloneData(opinion),
      mode: "local"
    };
  }

  async function deleteOpinion(itemId) {
    const normalizedItemId =
      _normalizeDataId(itemId);

    if (!normalizedItemId) {
      return {
        ok: false,
        reason: "missing_item_id"
      };
    }

    if (_isHttp()) {
      const res = await _httpJson(
        "DELETE",
        `/opinions/${encodeURIComponent(normalizedItemId)}`
      );

      _emitDataChanged({
        kind: "opinions",
        action: "delete",
        itemId: normalizedItemId
      });

      return {
        ok: true,
        deleted: Number(res?.deleted || 0),
        mode: "http"
      };
    }

    const state = _safeState();

    state.opinions = Array.isArray(state.opinions)
      ? state.opinions
      : [];

    const before = state.opinions.length;

    state.opinions = state.opinions.filter(
      (opinion) =>
        _normalizeDataId(opinion?.itemId) !==
        normalizedItemId
    );

    const deleted =
      before - state.opinions.length;

    if (!deleted) {
      return {
        ok: false,
        reason: "not_found"
      };
    }

    if (typeof FakeBackend !== "undefined") {
      FakeBackend.saveState(state);
    }

    _emitDataChanged({
      kind: "opinions",
      action: "delete",
      itemId: normalizedItemId
    });

    return {
      ok: true,
      deleted,
      mode: "local"
    };
  }

  async function resumeLibraryItem(itemId) {
    if (itemId == null) return { ok: false, reason: "missing_id" };
    const targetId = _normalizeDataId(itemId);
    if (!targetId) return { ok: false, reason: "missing_id" };

    // =========================
    // HTTP (backend real)
    // =========================
    if (_isHttp()) {
      const item = await getLibraryItemById(targetId);
      if (!item || !item.id) return { ok: false, reason: "not_found" };

      const now = new Date();
      const nowIso = now.toISOString();

      const fallbackIso =
        item.lastActivityAt ||
        item.updatedAt ||
        item.createdAt ||
        nowIso;

      const lastDate = new Date(fallbackIso);

      const daysSinceLast = Math.max(
        0,
        Math.floor((now - lastDate) / (1000 * 60 * 60 * 24))
      );

      if (item.type === "serie") {
        const meta = { ...(item.meta || {}) };

        const totalEpisodes = Math.max(0, Number(meta.totalEpisodes || 0));
        const totalSeasons = Math.max(1, Number(meta.totalSeasons || 1));
        const currentSeason = Math.max(1, Number(meta.season || 1));
        const currentEpisode = Math.max(1, Number(meta.episode || 1));

        const rawBreakdown = meta.seasonBreakdown;
        const seasonBreakdown = Array.isArray(rawBreakdown)
          ? rawBreakdown
          : (rawBreakdown && typeof rawBreakdown === "object")
            ? Object.entries(rawBreakdown)
                .map(([season, episodes]) => ({
                  seasonNumber: Number(season),
                  episodeCount: Number(episodes)
                }))
                .filter((x) => Number.isFinite(x.seasonNumber) && Number.isFinite(x.episodeCount))
                .sort((a, b) => a.seasonNumber - b.seasonNumber)
            : [];

        const getEpisodesInSeason = (seasonNumber) => {
          const hit = seasonBreakdown.find(
            (entry) => Number(entry?.seasonNumber) === Number(seasonNumber)
          );

          if (hit && Number(hit.episodeCount) > 0) return Number(hit.episodeCount);

          if (seasonBreakdown.length === 0 && totalEpisodes > 0) {
            return totalEpisodes;
          }

          if (totalSeasons === 1 && totalEpisodes > 0) return totalEpisodes;

          return 0;
        };

        let nextSeason = currentSeason;
        let nextEpisode = currentEpisode;
        let nextStatus = "watching";
        let justCompleted = false;

        const hasEpisodeMetadata = seasonBreakdown.length > 0 || totalEpisodes > 0;
        const currentSeasonEpisodes = getEpisodesInSeason(currentSeason);

        if (!hasEpisodeMetadata) {
          nextStatus = "watching";
        } else if (currentSeasonEpisodes > 0 && currentEpisode < currentSeasonEpisodes) {
          nextEpisode = currentEpisode + 1;
        } else if (currentSeason < totalSeasons && getEpisodesInSeason(currentSeason + 1) > 0) {
          nextSeason = currentSeason + 1;
          nextEpisode = 1;
        } else {
          justCompleted = true;
          nextStatus = "completed";
        }

        let completedEpisodes = 0;

        if (justCompleted) {
          completedEpisodes = totalEpisodes > 0 ? totalEpisodes : currentEpisode;
        } else if (hasEpisodeMetadata && totalEpisodes > 0) {
          for (let s = 1; s < nextSeason; s += 1) {
            completedEpisodes += getEpisodesInSeason(s);
          }
          completedEpisodes += nextEpisode;
        }

        const nextProgress =
        !hasEpisodeMetadata
        ? Math.max(1, Number(item.progress || 0))
        : totalEpisodes > 0
          ? Math.max(0, Math.min(100, Math.round((completedEpisodes / totalEpisodes) * 100)))
          : Number(item.progress || 0);

        const updated = {
          ...item,
          status: nextStatus,
          progress: justCompleted ? 100 : nextProgress,
          updatedAt: nowIso,
          lastActivityAt: nowIso,
          meta: {
            ...meta,
            season: justCompleted ? currentSeason : nextSeason,
            episode: justCompleted ? currentEpisode : nextEpisode
          }
        };

        const watchedActivityPayload = hasEpisodeMetadata
          ? {
            season: currentSeason,
            episode: currentEpisode
          }
          : null;

        await updateLibraryItem(
          {
            ...updated,
            activityPayload: watchedActivityPayload
          },
          { logActivity: true }
        );

        if (daysSinceLast >= 7) {
          const hot = daysSinceLast >= 14;

          await addNotification({
            title: `Retomado: ${item.title}`,
            text: `Volviste después de ${daysSinceLast} días.`,
            color: hot ? "#f97316" : "#2563eb",
            icon: hot ? "flame" : "resume"
          });
        }

        return {
          ok: true,
          daysSinceLast,
          itemId: targetId,
          title: item.title,
          justCompleted,
          deltaLabel: justCompleted
            ? _completedLabelForType("serie")
            : `T${updated.meta.season} · E${updated.meta.episode}`
        };
      }

      let nextStatus = item.status;

      if (item.status === "not_started") {
        if (item.type === "book") nextStatus = "reading";
        else if (item.type === "game") nextStatus = "playing";
        else nextStatus = "in_progress";
      }

      const updated = {
        ...item,
        status: nextStatus,
        updatedAt: nowIso,
        lastActivityAt: nowIso
      };

      await updateLibraryItem(updated, { logActivity: false });

      if (daysSinceLast >= 7) {
        const hot = daysSinceLast >= 14;

        await addNotification({
          title: `Retomado: ${item.title}`,
          text: `Volviste después de ${daysSinceLast} días.`,
          color: hot ? "#f97316" : "#2563eb",
          icon: hot ? "flame" : "resume"
        });
      }

      return {
        ok: true,
        daysSinceLast,
        itemId: targetId,
        title: item.title
      };
    }

    // =========================
    // LOCAL (FakeBackend)
    // =========================
    const state = _safeState();
    state.library = state.library || [];
    state.activities = state.activities || [];

    const item = state.library.find((i) => _normalizeDataId(i?.id) === targetId);
    if (!item) return { ok: false, reason: "not_found" };

    const now = new Date();
    let lastDate = null;

    (state.activities || []).forEach((act) => {
      if (_normalizeDataId(act?.targetId) !== targetId) return;
      if (!act.createdAt) return;
      const d = new Date(act.createdAt);
      if (!lastDate || d > lastDate) lastDate = d;
    });

    if (!lastDate) {
      const fallbackIso = item.updatedAt || item.createdAt;
      lastDate = fallbackIso ? new Date(fallbackIso) : now;
    }

    const daysSinceLast = Math.floor((now - lastDate) / (1000 * 60 * 60 * 24));
    const nowIso = now.toISOString();
    let watchedActivityPayload = null;

    if (item.type === "serie") {
      const meta = { ...(item.meta || {}) };

      const totalEpisodes = Math.max(0, Number(meta.totalEpisodes || 0));
      const totalSeasons = Math.max(1, Number(meta.totalSeasons || 1));
      const currentSeason = Math.max(1, Number(meta.season || 1));
      const currentEpisode = Math.max(1, Number(meta.episode || 1));

      const rawBreakdown = meta.seasonBreakdown;
      const seasonBreakdown = Array.isArray(rawBreakdown)
        ? rawBreakdown
        : (rawBreakdown && typeof rawBreakdown === "object")
          ? Object.entries(rawBreakdown)
              .map(([season, episodes]) => ({
                seasonNumber: Number(season),
                episodeCount: Number(episodes)
              }))
              .filter((x) => Number.isFinite(x.seasonNumber) && Number.isFinite(x.episodeCount))
              .sort((a, b) => a.seasonNumber - b.seasonNumber)
          : [];

      const getEpisodesInSeason = (seasonNumber) => {
        const hit = seasonBreakdown.find(
          (entry) => Number(entry?.seasonNumber) === Number(seasonNumber)
        );
        if (hit && Number(hit.episodeCount) > 0) return Number(hit.episodeCount);

        if (totalSeasons === 1 && totalEpisodes > 0) return totalEpisodes;
        return 0;
      };

      let nextSeason = currentSeason;
      let nextEpisode = currentEpisode;
      let nextStatus = "watching";
      watchedActivityPayload = {
        season: currentSeason,
        episode: currentEpisode
      };

      const currentSeasonEpisodes = getEpisodesInSeason(currentSeason);

      if (currentSeasonEpisodes > 0 && currentEpisode < currentSeasonEpisodes) {
        nextEpisode = currentEpisode + 1;
      } else if (currentSeason < totalSeasons && getEpisodesInSeason(currentSeason + 1) > 0) {
        nextSeason = currentSeason + 1;
        nextEpisode = 1;
      } else {
        nextStatus = "completed";
      }

      let completedEpisodes = 0;

      if (nextStatus === "completed") {
        completedEpisodes = totalEpisodes > 0 ? totalEpisodes : currentEpisode;
      } else {
        for (let s = 1; s < nextSeason; s += 1) {
          completedEpisodes += getEpisodesInSeason(s);
        }
        completedEpisodes += nextEpisode;
      }

      item.status = nextStatus;
      item.progress =
        nextStatus === "completed"
          ? 100
          : (
              totalEpisodes > 0
                ? Math.max(0, Math.min(100, Math.round((completedEpisodes / totalEpisodes) * 100)))
                : Number(item.progress || 0)
            );

      item.meta = {
        ...meta,
        season: nextStatus === "completed" ? currentSeason : nextSeason,
        episode: nextStatus === "completed" ? currentEpisode : nextEpisode
      };

      item.updatedAt = nowIso;
      if ("lastActivityAt" in item) item.lastActivityAt = nowIso;
    } else {
      item.updatedAt = nowIso;
      if ("lastActivityAt" in item) item.lastActivityAt = nowIso;

      if (item.status === "not_started") {
        if (item.type === "book") item.status = "reading";
        else if (item.type === "game") item.status = "playing";
        else item.status = "in_progress";
      }
    }

    if (typeof FakeBackend !== "undefined") {
      FakeBackend.saveState(state);
    }

    if (typeof FakeBackend !== "undefined" && typeof FakeBackend.addActivity === "function") {
      FakeBackend.addActivity({
        type: "progress",
        targetType: "library_item",
        targetId,
        minutes: 20,
        payload: item.type === "serie" ? watchedActivityPayload : null
      });

      await maybeNotifyStreak();
    }

    if (daysSinceLast >= 7) {
      const hot = daysSinceLast >= 14;

      await addNotification({
        title: `Retomado: ${item.title}`,
        text: `Volviste después de ${daysSinceLast} días.`,
        color: hot ? "#f97316" : "#2563eb",
        icon: hot ? "flame" : "resume"
      });
    }

    _emitDataChanged({ kind: "library", action: "resume", itemId: targetId });
    return { ok: true, daysSinceLast, itemId: targetId, title: item.title };
  }

  // Completar contenido (desde Biblioteca / Home)
  async function completeLibraryItem(
    itemId,
    options = {}
  ) {
    if (itemId == null) return { ok: false, reason: "missing_id" };
    const targetId = _normalizeDataId(itemId);
    if (!targetId) return { ok: false, reason: "missing_id" };

    // =========================
    // HTTP (backend real)
    // =========================
    if (_isHttp()) {
      const current = await _httpJson("GET", `/library/${encodeURIComponent(targetId)}`);
      if (!current) return { ok: false, reason: "not_found" };

      if (Number(current.progress ?? 0) >= 100 || current.status === "completed") {
        return { ok: true, alreadyCompleted: true };
      }

      const nowIso = new Date().toISOString();
      let seriesActivities = [];
      if (current.type === "serie") {
        try {
          seriesActivities = await getLibraryItemActivities(targetId, { filter: "all" });
        } catch (error) {
          console.warn("[ApiClient] completeLibraryItem could not load series activities", error);
          seriesActivities = [];
        }
      }

      let completedSeriesMeta = null;
      if (current.type === "serie") {
        try {
          completedSeriesMeta = _buildSeriesCompletionMeta(current, seriesActivities, nowIso);
        } catch (error) {
          console.warn("[ApiClient] completeLibraryItem could not build series completion meta", error);
          completedSeriesMeta = null;
        }
      }

      const payload = {
        progress: 100,
        status: "completed",
        lastActivityAt: nowIso,
        ...(completedSeriesMeta ? { meta: completedSeriesMeta } : {})
      };

      const totalPages = Number(current.meta?.totalPages || 0);

      if (current.type === "book" &&
          Number.isSafeInteger(totalPages) && totalPages > 0) {
        payload.meta = {
          ...(current.meta || {}),
          pagesRead: totalPages,
          totalPages
        };
        payload.bookProgressMode = "absolute";
        payload.expectedUpdatedAt = current.updatedAt;
      }

      if (options.includeUndoReceipt === true) {
        payload.includeUndoReceipt = true;
        payload.expectedUpdatedAt = current.updatedAt;
      }

      const res = await _httpJson("PATCH", `/library/${encodeURIComponent(targetId)}`, payload);
      const item = _extractLibraryMutationItem(res, "invalid_complete_response", targetId);

      _emitDataChanged({ kind: "library", action: "complete", itemId: targetId });

      try {
        await maybeNotifyStreak();
      } catch (error) {
        console.warn("[ApiClient] completeLibraryItem streak notification failed", error);
      }

      const receipt = res?.undoReceipt;

      const undoToken =
        options.includeUndoReceipt === true &&
        receipt?.itemId === targetId &&
        receipt.updatedAt === item.updatedAt &&
        typeof receipt.token === "string" &&
        /^[a-f0-9]{64}$/.test(receipt.token)
          ? receipt.token
          : null;

      return {
        ok: true,
        itemId: targetId,
        title: item.title || current.title,
        ...(undoToken ? { undoToken } : {})
      };
    }

    // =========================
    // LOCAL (FakeBackend)
    // =========================
    const state = _safeState();
    state.library = state.library || [];
    state.activities = state.activities || [];

    const item = state.library.find((i) => _normalizeDataId(i?.id) === targetId);
    if (!item) return { ok: false, reason: "not_found" };

    // Si ya estaba completado, no hacemos nada
    if (item.progress >= 100 || item.status === "completed") {
      return { ok: true, alreadyCompleted: true };
    }

    const nowIso = new Date().toISOString();
    const completedSeriesMeta = item.type === "serie"
      ? _buildSeriesCompletionMeta(
        item,
        (Array.isArray(state.activities) ? state.activities : [])
          .map((entry) => _normalizeActivityRecord(entry))
          .filter(Boolean)
          .filter((entry) => entry.targetId === targetId),
        nowIso
      )
      : null;

    const totalPages = Number(item.meta?.totalPages || 0);

    if (item.type === "book" &&
        Number.isSafeInteger(totalPages) && totalPages > 0) {
      const bookUpdate = {
        ...item,
        status: "completed",
        progress: 100,
        meta: {
          ...(item.meta || {}),
          pagesRead: totalPages,
          totalPages
        },
        bookProgressMode: "absolute",
        lastActivityAt: nowIso,
        expectedUpdatedAt: item.updatedAt,
        includeUndoReceipt: options.includeUndoReceipt === true
      };

      delete bookUpdate.consumptionPayload;

      const result = await updateLibraryItem(
        bookUpdate, { logActivity: true }
      );

      if (!result?.ok) return result;

      return {
        ok: true,
        itemId: targetId,
        title: result.item?.title || item.title,
        ...(options.includeUndoReceipt === true && result.undoToken
          ? { undoToken: result.undoToken }
          : {})
      };
    }

    if (options.includeUndoReceipt === true) {
      const result = await updateLibraryItem({
        ...item,
        status: "completed",
        progress: 100,
        lastActivityAt: nowIso,
        expectedUpdatedAt: item.updatedAt,
        includeUndoReceipt: true,
        ...(completedSeriesMeta
          ? { meta: completedSeriesMeta }
          : {})
      }, { logActivity: true });

      if (!result?.ok) return result;

      return {
        ok: true,
        itemId: targetId,
        title: result.item?.title || item.title,
        ...(result.undoToken
          ? { undoToken: result.undoToken }
          : {})
      };
    }

    // Marcar como completado
    item.progress = 100;
    item.status = "completed";
    item.updatedAt = nowIso;
    item.lastActivityAt = nowIso;
    if (completedSeriesMeta) {
      item.meta = _sanitizeLibraryMeta(completedSeriesMeta);
    }

    // Guardar estado
    if (typeof FakeBackend !== "undefined") FakeBackend.saveState(state);

    if (item.type === "book") {
      await addConsumptionHistoryEvent({
        itemId: targetId,
        eventType: "read_completed",
        occurredAt: nowIso
      });
    }

    if (item.type === "game") {
      await addConsumptionHistoryEvent({
        itemId: targetId,
        eventType: "completed",
        occurredAt: nowIso
      });
    }

    // Registrar actividad
    if (typeof FakeBackend !== "undefined" && typeof FakeBackend.addActivity === "function") {
      const activityPayload = item.type === "serie"
        ? {
          season: item?.meta?.season,
          episode: item?.meta?.episode
        }
        : null;

      FakeBackend.addActivity({
        type: "completed",
        targetType: "library_item",
        targetId,
        minutes: 0,
        payload: activityPayload
      });
    }

    await _maybeAddCompletionOpinionPrompt({
      item,
      prevCompleted: false,
      nextCompleted: true
    });

    await maybeNotifyStreak();

    _emitDataChanged({ kind: "library", action: "complete", itemId: targetId });
    return { ok: true, itemId: targetId, title: item.title };
  }

  function _normalizeSeriesSeasonBreakdown(meta = {}) {
    return (Array.isArray(meta.seasonBreakdown) ? meta.seasonBreakdown : [])
      .map((season) => ({
        seasonNumber: Math.max(1, Number(season?.seasonNumber || 0) || 0),
        episodeCount: Math.max(0, Number(season?.episodeCount || 0) || 0)
      }))
      .filter((season) => season.seasonNumber > 0 && season.episodeCount > 0)
      .sort((a, b) => a.seasonNumber - b.seasonNumber);
  }

  function _getSeriesAbsoluteEpisodeFromMeta(meta = {}, seasonBreakdown = []) {
    const safeSeason = Math.max(1, Number(meta.season || 1) || 1);
    const safeEpisode = Math.max(0, Number(meta.episode || 0) || 0);
    let episodesBeforeSeason = 0;

    for (const season of seasonBreakdown) {
      if (season.seasonNumber === safeSeason) {
        return episodesBeforeSeason + safeEpisode;
      }

      episodesBeforeSeason += season.episodeCount;
    }

    return safeEpisode;
  }

  function _getSeriesPositionFromAbsoluteEpisode(seasonBreakdown = [], absoluteEpisode = 1) {
    let remaining = Math.max(1, Number(absoluteEpisode || 1) || 1);

    for (const season of seasonBreakdown) {
      if (remaining <= season.episodeCount) {
        return {
          season: season.seasonNumber,
          episode: remaining
        };
      }

      remaining -= season.episodeCount;
    }

    const lastSeason = seasonBreakdown[seasonBreakdown.length - 1];

    return {
      season: lastSeason?.seasonNumber || 1,
      episode: lastSeason?.episodeCount || 1
    };
  }

  function _setEpisodeSeenMapEntry(targetMap, key, iso) {
    const safeKey = String(key || "").trim();
    const safeIso = _safeText(iso).trim();

    if (!safeKey || !safeIso) return;

    if (!targetMap[safeKey] || new Date(safeIso) > new Date(targetMap[safeKey])) {
      targetMap[safeKey] = safeIso;
    }
  }

  function _buildEpisodeSeenMapFromActivities(activities = []) {
    const safeMap = {};

    (Array.isArray(activities) ? activities : []).forEach((activity) => {
      const season = Math.max(0, Number(activity?.payload?.season || 0) || 0);
      const episode = Math.max(0, Number(activity?.payload?.episode || 0) || 0);
      const createdAt = _safeText(activity?.createdAt).trim();

      if (season <= 0 || episode <= 0 || !createdAt) return;

      _setEpisodeSeenMapEntry(safeMap, `${season}:${episode}`, createdAt);
    });

    return safeMap;
  }

  function _buildSeriesCompletionMeta(item, activities = [], completedAt = "") {
    const meta = item?.meta && typeof item.meta === "object" ? item.meta : {};
    const normalizedCompletedAt = _safeText(completedAt).trim() || new Date().toISOString();
    let seasonBreakdown = _normalizeSeriesSeasonBreakdown(meta);
    const totalEpisodesFromBreakdown = seasonBreakdown.reduce(
      (sum, season) => sum + season.episodeCount,
      0
    );
    const totalEpisodes = totalEpisodesFromBreakdown || Math.max(0, Number(meta.totalEpisodes || 0) || 0);

    if (!seasonBreakdown.length && totalEpisodes > 0) {
      seasonBreakdown = [
        {
          seasonNumber: Math.max(1, Number(meta.season || 1) || 1),
          episodeCount: totalEpisodes
        }
      ];
    }

    if (!seasonBreakdown.length || totalEpisodes <= 0) {
      return null;
    }

    const mergedSeenMap = _sanitizeEpisodeSeenMap(meta.episodeSeenMap);
    const activitySeenMap = _buildEpisodeSeenMapFromActivities(activities);

    Object.entries(activitySeenMap).forEach(([key, iso]) => {
      _setEpisodeSeenMapEntry(mergedSeenMap, key, iso);
    });

    seasonBreakdown.forEach((season) => {
      for (let episode = 1; episode <= season.episodeCount; episode += 1) {
        const key = `${season.seasonNumber}:${episode}`;
        if (!mergedSeenMap[key]) {
          mergedSeenMap[key] = normalizedCompletedAt;
        }
      }
    });

    const lastSeason = seasonBreakdown[seasonBreakdown.length - 1];

    return {
      ...meta,
      season: lastSeason?.seasonNumber || Math.max(1, Number(meta.season || 1) || 1),
      episode: lastSeason?.episodeCount || Math.max(1, Number(meta.episode || 1) || 1),
      totalEpisodes,
      episodeSeenMap: mergedSeenMap
    };
  }

  function _buildSeriesQuickProgressPatch(item, summary = null) {
    const meta = item?.meta && typeof item.meta === "object" ? item.meta : {};
    const seasonBreakdown = _normalizeSeriesSeasonBreakdown(meta);
    const totalEpisodesFromBreakdown = seasonBreakdown.reduce(
      (sum, season) => sum + season.episodeCount,
      0
    );
    const totalEpisodes = totalEpisodesFromBreakdown || Math.max(0, Number(meta.totalEpisodes || 0) || 0);

    const canonicalNextEpisode = summary?.nextEpisode || null;
    const canonicalWatchedEpisodes = Math.max(
      0,
      Number(summary?.watchedEpisodes || 0) || 0
    );
    const canonicalTotalEpisodes = Math.max(
      0,
      Number(summary?.totalEpisodes || 0) || 0
    );

    if (canonicalNextEpisode && canonicalTotalEpisodes > 0) {
      const nextPosition = {
        season: Math.max(
          1,
          Number(canonicalNextEpisode.season || 1) || 1
        ),
        episode: Math.max(
          1,
          Number(canonicalNextEpisode.episode || 1) || 1
        )
      };

      const watchedAfterThisEpisode = Math.min(
        canonicalTotalEpisodes,
        canonicalWatchedEpisodes + 1
      );

      const nextProgress = Math.round(
        (watchedAfterThisEpisode / canonicalTotalEpisodes) * 100
      );

      const justCompleted =
        watchedAfterThisEpisode >= canonicalTotalEpisodes;

      return {
        progress: justCompleted
          ? 100
          : Math.max(1, Math.min(99, nextProgress)),
        status: justCompleted ? "completed" : "watching",
        meta: {
          ...meta,
          season: nextPosition.season,
          episode: nextPosition.episode,
          totalEpisodes: canonicalTotalEpisodes
        },
        activityPayload: {
          season: nextPosition.season,
          episode: nextPosition.episode
        },
        deltaLabel: justCompleted
          ? _t("library_status_completed", null, "Completado")
          : `T${nextPosition.season} · E${nextPosition.episode}`,
        justCompleted
      };
    }

    if (
      summary &&
      canonicalTotalEpisodes > 0 &&
      !canonicalNextEpisode
    ) {
      return {
        progress: 100,
        status: "completed",
        meta: {
          ...meta,
          totalEpisodes: canonicalTotalEpisodes
        },
        activityPayload: null,
        deltaLabel: _t(
          "library_status_completed",
          null,
          "Completado"
        ),
        justCompleted: true
      };
    }

    if (!seasonBreakdown.length || totalEpisodes <= 0) {
      return null;
    }

    const prevProgress = Math.max(0, Math.min(100, Number(item.progress || 0)));
    const progressAbsoluteEpisode = prevProgress > 0
      ? Math.round((prevProgress / 100) * totalEpisodes)
      : 0;
    const metaAbsoluteEpisode = prevProgress > 0
      ? _getSeriesAbsoluteEpisodeFromMeta(meta, seasonBreakdown)
      : 0;

    const currentAbsoluteEpisode = Math.max(
      0,
      Math.min(totalEpisodes, Math.max(progressAbsoluteEpisode, metaAbsoluteEpisode))
    );
    const nextAbsoluteEpisode = Math.min(totalEpisodes, currentAbsoluteEpisode + 1);
    const nextPosition = _getSeriesPositionFromAbsoluteEpisode(
      seasonBreakdown,
      nextAbsoluteEpisode
    );
    const nextProgress = Math.round((nextAbsoluteEpisode / totalEpisodes) * 100);
    const justCompleted = nextAbsoluteEpisode >= totalEpisodes;

    return {
      progress: justCompleted ? 100 : Math.max(1, Math.min(99, nextProgress)),
      status: justCompleted ? "completed" : "watching",
      meta: {
        ...meta,
        season: nextPosition.season,
        episode: nextPosition.episode,
        totalEpisodes
      },
      activityPayload: {
        season: nextPosition.season,
        episode: nextPosition.episode
      },
      deltaLabel: justCompleted
        ? _t("library_status_completed", null, "Completado")
        : `T${nextPosition.season} · E${nextPosition.episode}`,
      justCompleted
    };
  }

  async function progressLibraryItem(itemId, delta = 5) {
    if (itemId == null) return { ok: false, reason: "missing_id" };

    const targetId = _normalizeDataId(itemId);
    if (!targetId) return { ok: false, reason: "missing_id" };
    const current = await getLibraryItemById(targetId);
    if (!current) return { ok: false, reason: "not_found" };

    const seriesConsumptionSummary = current.type === "serie"
      ? await getSeriesConsumptionSummary(targetId)
      : null;

    const seriesPatch = current.type === "serie"
      ? _buildSeriesQuickProgressPatch(
          current,
          seriesConsumptionSummary
        )
      : null;

    const prev = Math.max(0, Math.min(100, Number(current.progress ?? 0)));
    const safeDelta = Math.max(1, Math.min(100, Number(delta || 0)));
    const next = seriesPatch
      ? seriesPatch.progress
      : current.type === "serie"
        ? Math.max(0, Math.min(99, prev))
        : Math.min(100, Math.max(0, prev + safeDelta));
    const justCompleted = seriesPatch
      ? seriesPatch.justCompleted
      : current.type === "serie"
        ? false
        : next >= 100 && prev < 100;

    const nextItem = seriesPatch
      ? {
        ...current,
        status: seriesPatch.status,
        progress: seriesPatch.progress,
        meta: seriesPatch.meta,
        activityPayload: seriesPatch.activityPayload
      }
      : current.type === "serie"
        ? {
          ...current,
          status: "watching",
          progress: next
        }
        : {
          ...current,
          progress: next
        };

    if (!seriesPatch && current.type === "book") {
      const totalPages = Number(current.meta?.totalPages || 0);
      if (totalPages > 0) {
        nextItem.meta = {
          ...(current.meta || {}),
          pagesRead: Math.min(
            totalPages,
            Math.max(0, Math.round((next / 100) * totalPages))
          )
        };
      }
    }

    const updated = await updateLibraryItem(nextItem, { logActivity: true });
    if (!updated?.ok) {
      return updated || { ok: false, reason: "update_failed" };
    }

    let deltaLabel = seriesPatch?.deltaLabel || `${Math.round(next)}%`;
    if (!seriesPatch && current.type === "book" && Number(nextItem.meta?.totalPages || 0) > 0) {
      deltaLabel = `${Number(nextItem.meta.pagesRead || 0)}/${Number(nextItem.meta.totalPages || 0)} ${_t("library_pages", null, "páginas")}`;
    }

    return {
      ok: true,
      justCompleted,
      itemId: targetId,
      deltaLabel: justCompleted ? _t("library_status_completed", null, "Completado") : deltaLabel
    };
  }

  // === biblioteca ===
  async function previewLibraryImport(text = "") {
    const importText =
      String(text ?? "");

    if (!importText.trim()) {
      throw _makeApiError(
        "missing_import_text",
        400
      );
    }

    if (!_isHttp()) {
      throw _makeApiError(
        "library_import_requires_http",
        400
      );
    }

    return _httpJson(
      "POST",
      "/library/import/preview",
      { text }
    );
  }

  async function confirmLibraryImport(rows = []) {
    if (!Array.isArray(rows)) {
      throw _makeApiError(
        "invalid_import_rows",
        400
      );
    }

    if (!_isHttp()) {
      throw _makeApiError(
        "library_import_requires_http",
        400
      );
    }

    const result =
      await _httpJson(
        "POST",
        "/library/import/confirm",
        { rows }
      );

    if (
      Number(result?.summary?.imported || 0) > 0
    ) {
      _emitDataChanged({
        kind: "library",
        action: "import"
      });
    }

    return result;
  }

  function _isTerminalSeriesLifecycleStatus(status) {
    const normalized = String(status || "")
      .trim()
      .toLowerCase();

    return (
      normalized === "ended" ||
      normalized === "canceled" ||
      normalized === "cancelled"
    );
  }

  function _shouldRefreshDynamicSeries(item) {
    if (
      String(item?.type || "").trim() !== "serie" ||
      String(item?.source || "").trim().toLowerCase() !== "tmdb" ||
      !String(item?.externalId || "").trim()
    ) {
      return false;
    }

    const progress = Math.max(
      0,
      Number(item?.progress || 0) || 0
    );
    const status = String(item?.status || "")
      .trim()
      .toLowerCase();

    const activeOrCompleted =
      progress > 0 ||
      status === "watching" ||
      status === "in_progress" ||
      status === "completed";

    if (!activeOrCompleted) return false;

    const meta =
      item?.meta &&
      typeof item.meta === "object" &&
      !Array.isArray(item.meta)
        ? item.meta
        : {};

    if (
      _isTerminalSeriesLifecycleStatus(
        meta.seriesStatus
      )
    ) {
      return false;
    }

    return true;
  }

  function _dynamicSeriesRefreshKey(item) {
    return [
      String(item?.source || "").trim().toLowerCase(),
      String(item?.externalId || "").trim()
    ].join(":");
  }

  function _isDynamicSeriesRefreshDue(item) {
    const key = _dynamicSeriesRefreshKey(item);
    if (!key || key === ":") return false;

    const nextAt = Number(
      _seriesLifecycleRefreshNextAt.get(key) || 0
    );

    return Date.now() >= nextAt;
  }

  function _scheduleDynamicSeriesRefresh(
    item,
    delayMs
  ) {
    const key = _dynamicSeriesRefreshKey(item);
    if (!key || key === ":") return;

    _seriesLifecycleRefreshNextAt.set(
      key,
      Date.now() + Math.max(0, Number(delayMs) || 0)
    );
  }

  // QA-DS09-07: cache compartida de metadatos de emision.
  // Solo contiene informacion publica del proveedor.
  const _seriesLifecycleReadCache = new Map();
  const _seriesLifecycleReadPending = new Map();
  const _seriesLifecycleReadQueue = [];

  let _seriesLifecycleReadActive = 0;

  const SERIES_LIFECYCLE_READ_TTL = 30 * 60 * 1000;
  const SERIES_LIFECYCLE_READ_RETRY = 60 * 1000;
  const SERIES_LIFECYCLE_READ_LIMIT = 4;
  const SERIES_LIFECYCLE_READ_CACHE_LIMIT = 512;

  function _acquireSeriesLifecycleRead() {
    return new Promise(resolve => {
      if (_seriesLifecycleReadActive <
          SERIES_LIFECYCLE_READ_LIMIT) {
        _seriesLifecycleReadActive += 1;
        resolve();
      } else {
        _seriesLifecycleReadQueue.push(resolve);
      }
    });
  }

  function _releaseSeriesLifecycleRead() {
    const next = _seriesLifecycleReadQueue.shift();

    if (next) {
      next();
    } else {
      _seriesLifecycleReadActive -= 1;
    }
  }

  function _rememberSeriesLifecycleRead(key, entry) {
    _seriesLifecycleReadCache.delete(key);
    _seriesLifecycleReadCache.set(key, entry);

    while (_seriesLifecycleReadCache.size >
           SERIES_LIFECYCLE_READ_CACHE_LIMIT) {
      const oldest =
        _seriesLifecycleReadCache.keys().next().value;

      _seriesLifecycleReadCache.delete(oldest);
    }
  }

  function _isValidSeriesLifecycleRead(data) {
    if (
      !data ||
      typeof data !== "object" ||
      Array.isArray(data) ||
      typeof data.seriesStatus !== "string"
    ) {
      return false;
    }

    const validPointer = pointer =>
      pointer === null ||
      (
        pointer &&
        typeof pointer === "object" &&
        Number.isSafeInteger(pointer.season) &&
        pointer.season > 0 &&
        Number.isSafeInteger(pointer.episode) &&
        pointer.episode > 0 &&
        typeof pointer.airDate === "string"
      );

    return (
      validPointer(data.lastEpisodeToAir) &&
      validPointer(data.nextEpisodeToAir)
    );
  }

  async function _getExploreSeriesLifecycle({
    source,
    type,
    externalId
  }) {
    if (!_isHttp()) return null;
    if (!source || type !== "serie" || !externalId) {
      return null;
    }

    const safeSource =
      String(source).trim().toLowerCase();

    const safeExternalId =
      String(externalId).trim();

    if (!safeSource || !safeExternalId) return null;

    const key = `${safeSource}:${safeExternalId}`;

    const cached = _seriesLifecycleReadCache.get(key);

    if (cached && cached.until > Date.now()) {
      if (cached.error) throw cached.error;
      return cached.value;
    }

    if (_seriesLifecycleReadPending.has(key)) {
      return _seriesLifecycleReadPending.get(key);
    }

    const task = (async () => {
      await _acquireSeriesLifecycleRead();

      try {
        const data = await _httpJson(
          "GET",
          `/explore/item/${encodeURIComponent(safeSource)}/${encodeURIComponent(type)}/${encodeURIComponent(safeExternalId)}/lifecycle`
        );

        if (!_isValidSeriesLifecycleRead(data)) {
          throw new Error("invalid_series_lifecycle_response");
        }

        _rememberSeriesLifecycleRead(key, {
          value: data,
          until: Date.now() + SERIES_LIFECYCLE_READ_TTL
        });

        return data;
      } catch (error) {
        // No cachear errores de autenticacion.
        if (error?.status !== 401 &&
            error?.status !== 403) {
          _rememberSeriesLifecycleRead(key, {
            error,
            until: Date.now() + SERIES_LIFECYCLE_READ_RETRY
          });
        }

        throw error;
      } finally {
        _releaseSeriesLifecycleRead();
      }
    })();

    _seriesLifecycleReadPending.set(key, task);

    try {
      return await task;
    } finally {
      _seriesLifecycleReadPending.delete(key);
    }
  }

  function _hasDynamicSeriesStateChanged(
    item,
    nextMeta,
    nextProgress,
    nextStatus
  ) {
    if (
      Number(item?.progress || 0) !==
      Number(nextProgress || 0)
    ) {
      return true;
    }

    if (
      String(item?.status || "")
        .trim()
        .toLowerCase() !==
      String(nextStatus || "")
        .trim()
        .toLowerCase()
    ) {
      return true;
    }

    const currentMeta =
      item?.meta &&
      typeof item.meta === "object" &&
      !Array.isArray(item.meta)
        ? item.meta
        : {};

    const lifecycleKeys = [
      "lastAirDate",
      "seriesStatus",
      "inProduction",
      "lastEpisodeToAir",
      "nextEpisodeToAir",
      "totalSeasons",
      "totalEpisodes",
      "seasonBreakdown"
    ];

    return lifecycleKeys.some((key) => {
      return JSON.stringify(currentMeta[key] ?? null) !==
        JSON.stringify(nextMeta[key] ?? null);
    });
  }

  async function _refreshDynamicSeriesLibraryItem(item) {
    if (
      !_shouldRefreshDynamicSeries(item) ||
      !_isDynamicSeriesRefreshDue(item)
    ) {
      return item;
    }

    _scheduleDynamicSeriesRefresh(
      item,
      SERIES_LIFECYCLE_REFRESH_TTL_MS
    );

    try {
      const lifecycle =
        await _getExploreSeriesLifecycle({
          source: item.source,
          type: item.type,
          externalId: item.externalId
        });

      if (
        !lifecycle ||
        typeof lifecycle !== "object" ||
        Array.isArray(lifecycle)
      ) {
        return item;
      }

      const currentMeta =
        item?.meta &&
        typeof item.meta === "object" &&
        !Array.isArray(item.meta)
          ? item.meta
          : {};

      const nextMeta = {
        ...currentMeta,
        ...lifecycle
      };

      const history = await getConsumptionHistory({
        itemId: item.id
      });

      const hasCanonicalEpisodeHistory =
        (Array.isArray(history) ? history : []).some(
          (event) =>
            String(event?.eventType || "").trim() ===
              "episode_watched" &&
            _normalizeDataId(event?.itemId) ===
              _normalizeDataId(item.id)
        );

      let summaryHistory = history;

      if (!hasCanonicalEpisodeHistory) {
        const legacySeenMap =
          _sanitizeEpisodeSeenMap(
            currentMeta.episodeSeenMap
          );

        const legacyHistory = Object.entries(
          legacySeenMap
        ).map(([key, occurredAt], index) => {
          const match = key.match(/^(\d+):(\d+)$/);

          if (!match) return null;

          return {
            id: `legacy_seen_${index + 1}`,
            itemId: item.id,
            contentType: "serie",
            eventType: "episode_watched",
            occurredAt,
            meta: {
              season:
                Math.max(
                  0,
                  Number(match[1] || 0) || 0
                ),
              episode:
                Math.max(
                  0,
                  Number(match[2] || 0) || 0
                )
            }
          };
        }).filter(Boolean);

        if (legacyHistory.length > 0) {
          summaryHistory = legacyHistory;
        }
      }

      const summary =
        _buildSeriesConsumptionSummary(
          {
            ...item,
            meta: nextMeta
          },
          summaryHistory
        );

      const nextProgress = summary.progress;
      const nextStatus = summary.completed
        ? "completed"
        : "watching";

      if (
        !_hasDynamicSeriesStateChanged(
          item,
          nextMeta,
          nextProgress,
          nextStatus
        )
      ) {
        return item;
      }

      const result = await updateLibraryItem(
        {
          id: item.id,
          expectedUpdatedAt: String(
            item?.updatedAt || ""
          ).trim(),
          progress: nextProgress,
          status: nextStatus,
          meta: lifecycle
        },
        {
          logActivity: false
        }
      );

      if (result?.ok && result.item) {
        return result.item;
      }

      return item;
    } catch (error) {
      _scheduleDynamicSeriesRefresh(
        item,
        SERIES_LIFECYCLE_REFRESH_RETRY_MS
      );

      const isStaleLibraryUpdate =
        error?.status === 409 &&
        error?.error === "stale_library_update";

      if (!isStaleLibraryUpdate) {
        console.error(
          "[ApiClient] dynamic series refresh failed",
          error
        );
      }

      return item;
    }
  }

  async function _refreshDynamicSeriesLibrary(items) {
    const sourceItems =
      Array.isArray(items) ? items : [];

    const refreshedItems = [];

    for (const item of sourceItems) {
      refreshedItems.push(
        await _refreshDynamicSeriesLibraryItem(item)
      );
    }

    return refreshedItems;
  }

  // HOME-08: avances y finalizaciones realmente registrados.
  function _buildHomeRecentActivity(
    library,
    activities,
    now = new Date()
  ) {
    if (
      !Array.isArray(library) ||
      !Array.isArray(activities) ||
      !now ||
      typeof now.getTime !== "function" ||
      !Number.isFinite(now.getTime())
    ) {
      throw new TypeError("invalid_home_recent_activity");
    }

    const items = new Map();

    for (const item of library) {
      const id = _normalizeDataId(item?.id);

      if (
        !id ||
        !["serie", "pelicula", "book", "game"]
          .includes(item?.type) ||
        typeof item.title !== "string" ||
        !item.title.trim()
      ) {
        continue;
      }

      items.set(id, item);
    }

    const rows = [];
    const seen = new Set();

    for (const activity of activities) {
      if (
        !activity ||
        !["progress", "completed"].includes(activity.type) ||
        (activity.targetType &&
          activity.targetType !== "library_item") ||
        typeof activity.createdAt !== "string"
      ) {
        continue;
      }

      const itemId = _normalizeDataId(activity.targetId);
      const id = _normalizeDataId(activity.id);
      const item = items.get(itemId);
      const date = new Date(activity.createdAt);

      if (
        !id ||
        !item ||
        seen.has(id) ||
        !Number.isFinite(date.getTime()) ||
        date.getTime() > now.getTime()
      ) {
        continue;
      }

      seen.add(id);

      const payload = activity.payload || {};

      // Nunca utilizar el porcentaje o episodio actual
      // para describir una actividad historica.
      const progress =
        typeof payload.progress === "number" &&
        Number.isFinite(payload.progress) &&
        payload.progress >= 0 &&
        payload.progress <= 100
          ? payload.progress
          : null;

      const hasEpisode =
        item.type === "serie" &&
        Number.isSafeInteger(payload.season) &&
        payload.season > 0 &&
        Number.isSafeInteger(payload.episode) &&
        payload.episode > 0;

      rows.push({
        id,
        itemId,
        itemTitle: item.title.trim(),
        contentType: item.type,
        type: activity.type,
        createdAt: date.toISOString(),
        progress,
        season: hasEpisode ? payload.season : null,
        episode: hasEpisode ? payload.episode : null
      });
    }

    rows.sort(
      (a, b) =>
        b.createdAt.localeCompare(a.createdAt) ||
        a.id.localeCompare(b.id)
    );

    return {
      activities: rows.slice(0, 4)
    };
  }

  async function getHomeRecentActivity(now = new Date()) {
    let library;
    let activities;

    if (_isHttp()) {
      const [libraryResponse, activityResponse] =
        await Promise.all([
          _httpJson("GET", "/library"),
          _httpJson("GET", "/activities")
        ]);

      library = Array.isArray(libraryResponse)
        ? libraryResponse
        : libraryResponse?.items;

      activities = Array.isArray(activityResponse)
        ? activityResponse
        : activityResponse?.activities;
    } else {
      const state = _safeState();

      library = state.library;
      activities = state.activities ?? [];
    }

    if (
      !Array.isArray(library) ||
      !Array.isArray(activities)
    ) {
      throw new Error(
        "invalid_home_recent_activity_response"
      );
    }

    return _buildHomeRecentActivity(
      library,
      activities,
      now
    );
  }

  // HOME-06A: novedades desde metadatos reales de Biblioteca.
  function _buildHomeSeriesNews(items, now = new Date()) {
    if (
      !Array.isArray(items) ||
      !now ||
      typeof now.getTime !== "function" ||
      !Number.isFinite(now.getTime())
    ) {
      throw new TypeError("invalid_home_series_news");
    }

    const DAY_MS = 86400000;

    // Fechas civiles del proveedor, no instantes UTC
    // interpretados como una fecha local diferente.
    const today = new Date(0);

    today.setUTCFullYear(
      now.getFullYear(),
      now.getMonth(),
      now.getDate()
    );

    today.setUTCHours(0, 0, 0, 0);

    const todayOrdinal = today.getTime() / DAY_MS;

    function parsePointer(pointer) {
      if (
        !pointer ||
        !Number.isSafeInteger(pointer.season) ||
        pointer.season <= 0 ||
        !Number.isSafeInteger(pointer.episode) ||
        pointer.episode <= 0 ||
        typeof pointer.airDate !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(pointer.airDate)
      ) {
        return null;
      }

      const date = new Date(
        `${pointer.airDate}T00:00:00Z`
      );

      if (
        !Number.isFinite(date.getTime()) ||
        date.toISOString().slice(0, 10) !== pointer.airDate
      ) {
        return null;
      }

      return {
        season: pointer.season,
        episode: pointer.episode,
        date: pointer.airDate,
        daysUntil: date.getTime() / DAY_MS - todayOrdinal
      };
    }

    const upcoming = [];
    const recent = [];
    const seen = new Set();

    for (const item of items) {
      if (!_isHomeSeriesNewsItem(item)) {
        continue;
      }

      const itemId = _normalizeDataId(item.id);

      const externalId = String(
        item.externalId || ""
      ).trim();

      const title = typeof item.title === "string"
        ? item.title.trim()
        : "";

      const meta = item.meta || {};

      const last = parsePointer(
        meta.lastEpisodeToAir
      );

      const next = parsePointer(
        meta.nextEpisodeToAir
      );

      const base = {
        itemId,
        externalId,
        type: "serie",
        source: "tmdb",
        title,
        cover: typeof item.cover === "string"
          ? item.cover
          : ""
      };

      function append(target, pointer, kind) {
        const key = [
          externalId,
          pointer.season,
          pointer.episode
        ].join(":");

        if (seen.has(key)) return;

        seen.add(key);

        target.push({
          ...base,
          ...pointer,
          kind
        });
      }

      // Ultimos siete dias civiles, incluido hoy.
      if (
        last &&
        last.daysUntil <= 0 &&
        last.daysUntil >= -6
      ) {
        append(recent, last, "recent");
      }

      if (
        !next ||
        _isTerminalSeriesLifecycleStatus(
          meta.seriesStatus
        ) ||
        next.daysUntil < 0 ||
        next.daysUntil > 30
      ) {
        continue;
      }

      // Un episodio ya emitido no puede aparecer tambien
      // como proximo estreno.
      if (
        last &&
        last.daysUntil <= 0 &&
        last.season === next.season &&
        last.episode === next.episode
      ) {
        continue;
      }

      append(upcoming, next, "upcoming");
    }

    function compareIdentity(a, b) {
      return (
        a.title.localeCompare(b.title) ||
        a.externalId.localeCompare(b.externalId) ||
        a.season - b.season ||
        a.episode - b.episode
      );
    }

    upcoming.sort(
      (a, b) =>
        a.daysUntil - b.daysUntil ||
        compareIdentity(a, b)
    );

    recent.sort(
      (a, b) =>
        b.daysUntil - a.daysUntil ||
        compareIdentity(a, b)
    );

    return {
      today: today.toISOString().slice(0, 10),
      upcoming,
      recent
    };
  }

  function _isHomeSeriesNewsItem(item) {
    return Boolean(
      item &&
      item.type === "serie" &&
      String(item.source || "").trim().toLowerCase() === "tmdb" &&
      _normalizeDataId(item.id) &&
      String(item.externalId || "").trim() &&
      typeof item.title === "string" &&
      item.title.trim()
    );
  }

  async function getHomeSeriesNews(now = new Date()) {
    let items;

    if (_isHttp()) {
      // Lectura estricta de Biblioteca.
      // No convertir un error de red en una lista vacia.
      const response = await _httpJson(
        "GET",
        "/library"
      );

      items = Array.isArray(response)
        ? response
        : response?.items;
    } else {
      const state = _safeState();

      items = state.library;
    }

    if (!Array.isArray(items)) {
      throw new Error("invalid_home_series_news_response");
    }

    if (!_isHttp()) {
      return _buildHomeSeriesNews(items, now);
    }

    // QA-DS09-07: consultar emisiones sin alterar la biblioteca.
    let partial = false;

    const refreshed = await Promise.all(
      items.map(async item => {
        if (!_isHomeSeriesNewsItem(item)) return item;

        try {
          const lifecycle = await _getExploreSeriesLifecycle({
            source: "tmdb",
            type: "serie",
            externalId: String(item.externalId).trim()
          });

          return {
            ...item,
            meta: {
              ...(item.meta || {}),
              seriesStatus: lifecycle.seriesStatus,
              lastEpisodeToAir: lifecycle.lastEpisodeToAir,
              nextEpisodeToAir: lifecycle.nextEpisodeToAir
            }
          };
        } catch (_) {
          partial = true;

          // Conservar fechas conocidas si el proveedor falla.
          return item;
        }
      })
    );

    const result = _buildHomeSeriesNews(refreshed, now);

    return partial
      ? { ...result, partial: true }
      : result;
  }

  async function getLibrary() {
    const cachedItems = _getLibraryCacheSnapshot();
    if (cachedItems) {
      return cachedItems;
    }

    if (_isHttp()) {
      try {
        // Backend real (por partes)
        const res = await _httpJson("GET", "/library");
        // Permitimos dos formatos: array directo o wrapper { items: [...] }
        const items = Array.isArray(res)
          ? res
          : (res && Array.isArray(res.items) ? res.items : []);

        _setLibraryCache(items);

        void _refreshDynamicSeriesLibrary(items)
          .catch((error) => {
            console.error(
              "[ApiClient] dynamic series library refresh failed",
              error
            );
          });

        return _cloneCollection(items);
      } catch (error) {
        console.error("[ApiClient] getLibrary failed", error);

        const fallbackItems =
          _libraryCache.transport === __cfg.transport && Array.isArray(_libraryCache.items)
          ? _cloneCollection(_libraryCache.items)
          : [];

        return fallbackItems;
      }
    }

    // modo local (demo)
    const state = _safeState();
    const items = state.library || [];
    _setLibraryCache(items);
    return _cloneCollection(items);
  }

  async function getLibraryItemById(itemId) {
    if (itemId == null) return null;
    const safeItemId = _normalizeDataId(itemId);
    if (!safeItemId) return null;

    if (_isHttp()) {
      try {
        const res = await _httpJson("GET", `/library/${encodeURIComponent(safeItemId)}`);
        if (!res) return null;
        return _cloneData(res && res.item ? res.item : res);
      } catch (error) {
        if (error?.status === 401 || error?.status === 404) {
          return null;
        }
        console.error("[ApiClient] getLibraryItemById failed", error);
        return _getCachedLibraryItemById(safeItemId);
      }
    }

    const cachedItem = _getCachedLibraryItemById(safeItemId);
    if (cachedItem) {
      return cachedItem;
    }

    const state = _safeState();
    const library = state.library || [];
    const item = library.find((i) => _normalizeDataId(i?.id) === safeItemId) || null;
    return _cloneData(item);
  }

  // HOME-04B3B.8: recibos temporales del modo local.
  const _localUndoReceipts = new Map();

  // HOME-04B3B.9: calcular hitos desde actividades reales.
  // HOME-05B: motor compartido de calendario y notificaciones.
  function _getUndoStreakMilestone(
    activities,
    now = new Date(Date.now()),
    history = []
  ) {
    try {
      const stats = _buildHomeConsistencyStats(
        activities,
        history,
        now
      );

      return [3, 7, 14, 30]
        .filter(milestone => stats.currentStreak >= milestone)
        .pop() || 0;
    } catch (_) {
      return null;
    }
  }

  function _getUndoStreakCorrection(
    lastNotified,
    activities,
    now = new Date(Date.now()),
    history = []
  ) {
    const previous = Number(lastNotified || 0);

    if (
      !Number.isSafeInteger(previous) ||
      previous <= 0
    ) {
      return null;
    }

    const achieved = _getUndoStreakMilestone(
      activities,
      now,
      history
    );

    if (achieved === null || previous <= achieved) {
      return null;
    }

    return achieved;
  }

  async function _reconcileHttpUndoStreak(
    removedActivities,
    removedConsumption = 0
  ) {
    const removedRecords = [
      removedActivities,
      removedConsumption
    ].some(
      count => Number.isSafeInteger(count) && count > 0
    );

    if (!removedRecords) return false;

    try {
      const user = await getUser();
      const ownerId = _normalizeDataId(user?.id);

      if (!ownerId || !(Number(user.lastStreakNotified) > 0)) {
        return false;
      }

      const [activityResponse, historyResponse] =
        await Promise.all([
          _httpJson("GET", "/activities"),
          _httpJson("GET", "/consumption-history")
        ]);

      const activities = Array.isArray(activityResponse)
        ? activityResponse
        : activityResponse?.activities;

      const history = Array.isArray(historyResponse)
        ? historyResponse
        : historyResponse?.consumptionHistory;

      if (
        !Array.isArray(activities) ||
        !Array.isArray(history)
      ) {
        return false;
      }

      const correction = _getUndoStreakCorrection(
        user.lastStreakNotified,
        activities,
        new Date(Date.now()),
        history
      );

      if (correction === null) return false;

      const current = await getUser();

      if (
        _normalizeDataId(current?.id) !== ownerId ||
        Number(current.lastStreakNotified) !==
          Number(user.lastStreakNotified)
      ) {
        return false;
      }

      await updateUser({
        lastStreakNotified: correction
      });

      return true;
    } catch (_) {
      return false;
    }
  }

  function _newLocalUndoId() {
    if (
      typeof crypto === "undefined" ||
      typeof crypto.getRandomValues !== "function"
    ) {
      return null;
    }

    return Array.from(
      crypto.getRandomValues(new Uint8Array(32)),
      byte => byte.toString(16).padStart(2, "0")
    ).join("");
  }

  function _pruneLocalUndoReceipts() {
    const now = Date.now();

    for (const [token, receipt] of _localUndoReceipts) {
      if (receipt.expiresAt <= now) {
        _localUndoReceipts.delete(token);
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

  function _commitLocalUndoableUpdate(
    state,
    idx,
    prev,
    next,
    updatedItem
  ) {
    const token = _newLocalUndoId();
    const ownerId = _normalizeDataId(state.user?.id);

    if (!token || !ownerId) return null;

    if (
      updatedItem.expectedUpdatedAt !== undefined &&
      updatedItem.expectedUpdatedAt !== prev.updatedAt
    ) {
      throw _makeApiError("stale_library_update", 409);
    }

    const draft = JSON.parse(JSON.stringify(state));
    const previous = JSON.parse(JSON.stringify(prev));
    const item = JSON.parse(JSON.stringify(next));

    const itemId = _normalizeDataId(item.id);

    const previousTime = Date.parse(prev.updatedAt);

    const nowIso = new Date(
      Math.max(
        Date.now(),
        Number.isFinite(previousTime)
          ? previousTime + 1
          : 0
      )
    ).toISOString();

    item.updatedAt = nowIso;

    const completedBefore =
      Number(prev.progress || 0) >= 100 ||
      prev.status === "completed";

    const completedAfter =
      Number(item.progress || 0) >= 100 ||
      item.status === "completed";

    const justCompleted =
      !completedBefore && completedAfter;

    const series = updatedItem.activityPayload;

    const validSeries =
      item.type === "serie" &&
      Number.isSafeInteger(Number(series?.season)) &&
      Number(series.season) > 0 &&
      Number.isSafeInteger(Number(series?.episode)) &&
      Number(series.episode) > 0;

    const activityIds = [];
    const consumptionIds = [];
    const notificationIds = [];

    for (const key of [
      "activities",
      "consumptionHistory",
      "notifications"
    ]) {
      if (!Array.isArray(draft[key])) {
        draft[key] = [];
      }
    }

    let readingPlan = null;
    let readingBefore = null;

    if (updatedItem.bookProgressMode === "absolute") {
      readingPlan = _planAbsoluteBookProgress({
        itemId,
        previousPages: Number(prev.meta?.pagesRead ?? 0),
        nextPages: item.meta.pagesRead,
        previousCompleted: completedBefore,
        nextCompleted: completedAfter,
        history: draft.consumptionHistory
      });

      if (readingPlan.changed) {
        readingBefore = _snapshotAbsoluteBookHistory(
          draft.consumptionHistory, itemId
        );
      }

      draft.consumptionHistory = readingPlan.history;
    }

    function appendConsumption(eventType, meta = {}) {
      const id = _newLocalUndoId();

      if (!id) throw new Error("local_receipt_unavailable");

      draft.consumptionHistory.unshift({
        id,
        itemId,
        contentType: item.type,
        itemSnapshot: {
          title: String(item.title || "").trim().slice(0, 120),
          source: String(item.source || "").trim().slice(0, 80),
          externalId: String(item.externalId || "").trim().slice(0, 200)
        },
        eventType,
        occurredAt: nowIso,
        meta
      });

      consumptionIds.push(id);
    }

    const payload = readingPlan
      ? readingPlan.pagesToAdd > 0
        ? {
            eventType: "pages_read",
            pages: readingPlan.pagesToAdd
          }
        : null
      : updatedItem.consumptionPayload;

    if (payload?.eventType === "pages_read") {
      if (
        prev.type !== "book" ||
        item.type !== "book" ||
        !Number.isSafeInteger(payload.pages) ||
        payload.pages <= 0
      ) {
        throw _makeApiError("invalid_consumption_event", 400);
      }

      appendConsumption("pages_read", {
        pages: payload.pages
      });
    }

    if (
      item.type === "game" &&
      payload?.eventType === "played" &&
      Number.isFinite(Number(payload.durationHours)) &&
      Number(payload.durationHours) > 0
    ) {
      appendConsumption("played", {
        durationHours: Number(payload.durationHours)
      });
    }

    if (validSeries) {
      appendConsumption("episode_watched", {
        season: Number(series.season),
        episode: Number(series.episode)
      });
    }

    if (justCompleted) {
      if (item.type === "book") {
        appendConsumption("read_completed");
      } else if (item.type === "game") {
        appendConsumption("completed");
      } else if (item.type === "pelicula") {
        appendConsumption("watched");
      }
    }

    const activityType = justCompleted
      ? "completed"
      : validSeries ||
        (
          Number(item.progress || 0) > 0 &&
          Number(item.progress || 0) !== Number(prev.progress || 0)
        )
        ? "progress"
        : "";

    if (activityType) {
      const id = _newLocalUndoId();

      if (!id) throw new Error("local_receipt_unavailable");

      const activityPayload = {
        progress: Number(item.progress || 0)
      };

      if (validSeries) {
        activityPayload.season = Number(series.season);
        activityPayload.episode = Number(series.episode);
      }

      draft.activities.push({
        id,
        userId: ownerId,
        type: activityType,
        targetType: "library_item",
        targetId: itemId,
        minutes: 20,
        payload: activityPayload,
        createdAt: nowIso
      });

      activityIds.push(id);
    }

    if (
      activityType ||
      consumptionIds.length > 0 ||
      updatedItem.lastActivityAt
    ) {
      item.lastActivityAt = nowIso;
    }

    // La invitacion a valorar forma parte de la misma escritura.
    const hasRating = (
      Array.isArray(draft.opinions) ? draft.opinions : []
    ).some(opinion =>
      _normalizeDataId(opinion?.itemId) === itemId &&
      opinion.contentType === item.type &&
      Number.isInteger(opinion.rating) &&
      opinion.rating >= 1 &&
      opinion.rating <= 5
    );

    const hasPrompt = draft.notifications.some(
      notification =>
        notification?.action === "rate_content" &&
        _normalizeDataId(notification.itemId) === itemId &&
        notification.contentType === item.type
    );

    if (
      justCompleted &&
      !hasRating &&
      !hasPrompt &&
      ["book", "game", "serie", "pelicula"].includes(item.type)
    ) {
      const id = _newLocalUndoId();

      if (!id) throw new Error("local_receipt_unavailable");

      const english = _getCurrentUiLang() === "en";

      draft.notifications.unshift({
        id,
        title: english
          ? `You've finished ${item.title}`
          : `Has terminado ${item.title}`,
        text: english
          ? "What did you think?"
          : "¿Qué te ha parecido?",
        color: "#2563eb",
        icon: "check",
        action: "rate_content",
        itemId,
        contentType: item.type,
        time: "Ahora",
        createdAt: nowIso
      });

      notificationIds.push(id);
    }

    draft.library[idx] = item;

    // Una sola escritura del contenido y todos sus registros.
    FakeBackend.saveState(draft);

    const saved = _safeState();

    const persisted = saved.library.find(
      entry => _normalizeDataId(entry?.id) === itemId
    );

    if (
      !persisted ||
      _normalizeDataId(saved.user?.id) !== ownerId ||
      persisted.updatedAt !== item.updatedAt
    ) {
      _emitDataChanged({
        kind: "library",
        action: "update",
        itemId
      });

      return { ok: true, item };
    }

    _pruneLocalUndoReceipts();

    while (_localUndoReceipts.size >= 128) {
      _localUndoReceipts.delete(
        _localUndoReceipts.keys().next().value
      );
    }

    _localUndoReceipts.set(token, {
      ownerId,
      itemId,
      previous,
      fingerprint: JSON.stringify(persisted),
      expiresAt: Date.now() + 120000,
      activityIds,
      consumptionIds,
      notificationIds
    });

    if (readingBefore) {
      _localUndoReceipts.get(token).readingUndo = {
        before: readingBefore,
        after: _snapshotAbsoluteBookHistory(
          saved.consumptionHistory, itemId
        )
      };
    }

    _emitDataChanged({
      kind: "library",
      action: "update",
      itemId
    });

    return {
      ok: true,
      item: persisted,
      undoToken: token
    };
  }

  function _undoLocalLibraryUpdate(itemId, token) {
    _pruneLocalUndoReceipts();

    const receipt = _localUndoReceipts.get(token);

    const unavailable = () => ({
      ok: false,
      reason: "undo_unavailable"
    });

    if (!receipt || receipt.itemId !== itemId) {
      return unavailable();
    }

    const state = _safeState();

    if (
      _normalizeDataId(state.user?.id) !== receipt.ownerId ||
      !Array.isArray(state.library)
    ) {
      return unavailable();
    }

    const idx = state.library.findIndex(
      item => _normalizeDataId(item?.id) === itemId
    );

    if (
      idx < 0 ||
      JSON.stringify(state.library[idx]) !== receipt.fingerprint
    ) {
      return unavailable();
    }

    if (
      state.library.some(item =>
        _normalizeDataId(item?.id) !== itemId &&
        _isSameLibraryIdentity(item, receipt.previous)
      )
    ) {
      return unavailable();
    }

    const draft = JSON.parse(JSON.stringify(state));

    const previousTime = Date.parse(
      draft.library[idx].updatedAt
    );

    if (!Number.isFinite(previousTime)) {
      return unavailable();
    }

    const restored = {
      ...JSON.parse(JSON.stringify(receipt.previous)),
      updatedAt: new Date(
        Math.max(Date.now(), previousTime + 1)
      ).toISOString()
    };

    function retain(entries, ids, belongs) {
      const authorized = new Set(ids);

      return (Array.isArray(entries) ? entries : [])
        .filter(entry => !(
          entry &&
          belongs(entry) &&
          authorized.has(String(entry.id || ""))
        ));
    }

    draft.library[idx] = restored;

    draft.activities = retain(
      draft.activities,
      receipt.activityIds,
      entry => _normalizeDataId(entry.targetId) === itemId
    );

    draft.consumptionHistory = retain(
      draft.consumptionHistory,
      receipt.consumptionIds,
      entry => _normalizeDataId(entry.itemId) === itemId
    );

    if (receipt.readingUndo) {
      const restoredHistory = _restoreAbsoluteBookHistory(
        state.consumptionHistory,
        itemId,
        receipt.readingUndo
      );

      if (!restoredHistory) return unavailable();

      draft.consumptionHistory = restoredHistory;
    }

    draft.notifications = retain(
      draft.notifications,
      receipt.notificationIds,
      entry =>
        entry.action === "rate_content" &&
        _normalizeDataId(entry.itemId) === itemId
    );

    const removedActivities =
      (Array.isArray(state.activities)
        ? state.activities.length
        : 0) - draft.activities.length;

    const removedConsumption =
      (Array.isArray(state.consumptionHistory)
        ? state.consumptionHistory.length
        : 0) - draft.consumptionHistory.length;

    if (
      (removedActivities > 0 || removedConsumption > 0) &&
      draft.user
    ) {
      const correction = _getUndoStreakCorrection(
        draft.user.lastStreakNotified,
        draft.activities,
        new Date(Date.now()),
        draft.consumptionHistory
      );

      if (correction !== null) {
        draft.user.lastStreakNotified = correction;
      }
    }

    // Si falla la escritura, el recibo no se consume.
    FakeBackend.saveState(draft);

    _localUndoReceipts.delete(token);

    _emitDataChanged({
      kind: "library",
      action: "undo",
      itemId
    });

    return {
      ok: true,
      item: restored
    };
  }

  async function updateLibraryItem(updatedItem, { logActivity = true } = {}) {
    if (!updatedItem?.id) return { ok: false, reason: "missing_id" };
    const itemId = _normalizeDataId(updatedItem.id);
    if (!itemId) return { ok: false, reason: "missing_id" };

    // =========================
    // HTTP (backend real)
    // =========================
    if (_isHttp()) {
      // Nota: el backend debe decidir si registra activity (progress/completed) según logActivity
      // para mantener racha coherente sin que el cliente toque /activities directamente.
      const payload = {
        ...updatedItem,
        id: itemId,
        logActivity: !!logActivity
      };

      const res = await _httpJson("PATCH", `/library/${encodeURIComponent(itemId)}`, payload);
      const item = _extractLibraryMutationItem(res, "invalid_update_response", itemId);

      _emitDataChanged({ kind: "library", action: "update", itemId });

      if (
        logActivity === true &&
        updatedItem.includeUndoReceipt === true
      ) {
        try {
          await maybeNotifyStreak();
        } catch (_) {
          // El contenido ya se ha guardado correctamente.
        }
      }

      // HOME-04B3B.4: el recibo no forma parte del contenido.
      const receipt = res?.undoReceipt;

      if (
        updatedItem.includeUndoReceipt === true &&
        logActivity === true &&
        receipt?.itemId === itemId &&
        receipt.updatedAt === item.updatedAt &&
        typeof receipt.token === "string" &&
        /^[a-f0-9]{64}$/.test(receipt.token)
      ) {
        return {
          ok: true,
          item,
          undoToken: receipt.token
        };
      }

      return { ok: true, item };
    }

    // =========================
    // LOCAL (FakeBackend)
    // =========================
    const state = _safeState();
    state.library = state.library || [];
    state.consumptionHistory = Array.isArray(state.consumptionHistory)
      ? state.consumptionHistory
      : [];

    const idx = state.library.findIndex((i) => _normalizeDataId(i?.id) === itemId);
    if (idx === -1) return { ok: false, reason: "not_found" };

    const prev = state.library[idx];
    const allowedPatchFields = new Set([
      "title",
      "type",
      "source",
      "externalId",
      "status",
      "progress",
      "meta",
      "cover"
    ]);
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
    const patch = {};

    for (const key of Object.keys(updatedItem || {})) {
      if (allowedPatchFields.has(key)) {
        patch[key] = updatedItem[key];
      }
    }

    const next = {
      ...prev,
      ...patch,
      id: itemId,
      createdAt: prev.createdAt,
      updatedAt: new Date().toISOString()
    };

    if (Object.prototype.hasOwnProperty.call(patch, "title")) {
      const title = _normalizeContentText(patch.title);

      if (!title) {
        throw _makeApiError("missing_title", 400);
      }

      if (title.length < 2) {
        throw _makeApiError("title_too_short", 400);
      }

      if (title.length > 120) {
        throw _makeApiError("title_too_long", 400);
      }

      next.title = title;
    }

    if (Object.prototype.hasOwnProperty.call(patch, "type")) {
      const type = String(patch.type || "").trim();

      if (!allowedTypes.has(type)) {
        throw _makeApiError("invalid_type", 400);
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
      throw _makeApiError(
        canonicalIdentity.error || "missing_identity",
        400
      );
    }

    next.source = canonicalIdentity.source;
    next.externalId = canonicalIdentity.externalId;

    if (Object.prototype.hasOwnProperty.call(patch, "status")) {
      const status = String(patch.status || "").trim().toLowerCase();

      if (!allowedStatuses.has(status)) {
        throw _makeApiError("invalid_status", 400);
      }
    }

    const rawProgress = Object.prototype.hasOwnProperty.call(patch, "progress")
      ? Number(patch.progress)
      : Number(prev.progress ?? 0);
    const pct = Number.isFinite(rawProgress)
      ? Math.max(0, Math.min(100, rawProgress))
      : 0;
    next.progress = pct;

    next.status = _normalizeLibraryStatus(
      Object.prototype.hasOwnProperty.call(patch, "status") ? patch.status : prev.status,
      next.type,
      pct,
      prev.status
    );

    if (Object.prototype.hasOwnProperty.call(patch, "cover")) {
      next.cover = String(patch.cover || "").trim().slice(0, 500);
    }

    if (Object.prototype.hasOwnProperty.call(patch, "meta")) {
      if (patch.meta !== undefined && (typeof patch.meta !== "object" || Array.isArray(patch.meta))) {
        throw _makeApiError("invalid_meta", 400);
      }

      next.meta = patch.meta && typeof patch.meta === "object" && !Array.isArray(patch.meta)
        ? { ...(prev.meta || {}), ..._sanitizeLibraryMeta(patch.meta) }
        : { ...(prev.meta || {}) };
    } else {
      next.meta = { ...(prev.meta || {}) };
    }

    const duplicate = state.library.find((it) => {
      if (_normalizeDataId(it?.id) === itemId) return false;

      return _isSameLibraryIdentity(it, {
        title: next.title,
        type: next.type,
        source: next.source,
        externalId: next.externalId
      });
    });

    if (duplicate) {
      throw _makeApiError("duplicate_item", 409);
    }

    if (next.progress >= 100) {
      next.progress = 100;
      next.status = "completed";
    }

    // QA-1437H: guardado absoluto atomico, sin fallback.
    if (Object.prototype.hasOwnProperty.call(
      updatedItem, "bookProgressMode"
    )) {
      const pages = updatedItem.meta?.pagesRead;
      const total = updatedItem.meta?.totalPages;

      if (updatedItem.bookProgressMode !== "absolute" ||
          prev.type !== "book" ||
          next.type !== "book" ||
          !logActivity ||
          updatedItem.consumptionPayload != null ||
          !Number.isSafeInteger(pages) ||
          pages < 0 ||
          !Number.isSafeInteger(total) ||
          total <= 0 ||
          pages > total) {
        throw _makeApiError("invalid_book_progress", 400);
      }

      next.meta.pagesRead = pages;
      next.meta.totalPages = total;
      next.progress = (pages / total) * 100;
      next.status = pages === total
        ? "completed"
        : pages === 0
          ? "not_started"
          : "reading";

      if (typeof FakeBackend === "undefined") {
        throw _makeApiError("local_receipt_unavailable", 409);
      }

      const committed = _commitLocalUndoableUpdate(
        state, idx, prev, next, updatedItem
      );

      if (!committed) {
        throw _makeApiError("local_receipt_unavailable", 409);
      }

      try {
        await maybeNotifyStreak();
      } catch (_) {}

      if (updatedItem.includeUndoReceipt !== true) {
        if (committed.undoToken) {
          _localUndoReceipts.delete(committed.undoToken);
        }

        return { ok: true, item: committed.item };
      }

      return committed;
    }

    const explicitReadingSession = logActivity &&
      updatedItem?.consumptionPayload?.eventType === "pages_read";
    const sessionPages = updatedItem?.consumptionPayload?.pages;
    if (explicitReadingSession && (prev.type !== "book" || next.type !== "book" ||
        !Number.isSafeInteger(sessionPages) || sessionPages <= 0)) {
      throw _makeApiError("invalid_consumption_event", 400);
    }

    if (
      logActivity === true &&
      updatedItem.includeUndoReceipt === true &&
      typeof FakeBackend !== "undefined"
    ) {
      const committed = _commitLocalUndoableUpdate(
        state,
        idx,
        prev,
        next,
        updatedItem
      );

      if (committed) {
        try {
          await maybeNotifyStreak();
        } catch (_) {}

        return committed;
      }
    }

    state.library[idx] = next;

    const prevCompleted =
      Number(prev?.progress || 0) >= 100 ||
      prev?.status === "completed";

    const nextCompleted =
      Number(next?.progress || 0) >= 100 ||
      next?.status === "completed";

    const explicitSeriesActivityPayload =
      next.type === "serie" &&
      updatedItem?.activityPayload &&
      typeof updatedItem.activityPayload === "object" &&
      !Array.isArray(updatedItem.activityPayload)
        ? {
          season: Math.max(
            0,
            Number(updatedItem.activityPayload.season || 0) || 0
          ),
          episode: Math.max(
            0,
            Number(updatedItem.activityPayload.episode || 0) || 0
          )
        }
        : null;

    const hasExplicitSeriesActivityPayload =
      explicitSeriesActivityPayload?.season > 0 &&
      explicitSeriesActivityPayload?.episode > 0;

    const activityCreatedAt = new Date().toISOString();

    if (typeof FakeBackend !== "undefined") {
      FakeBackend.saveState(state);

      if (logActivity) {
        if (explicitReadingSession) {
          await addConsumptionHistoryEvent({
            itemId,
            eventType: "pages_read",
            occurredAt: activityCreatedAt,
            meta: { pages: sessionPages }
          });
        }

        const explicitGameConsumptionPayload =
          next.type === "game" &&
          updatedItem?.consumptionPayload &&
          typeof updatedItem.consumptionPayload === "object" &&
          !Array.isArray(updatedItem.consumptionPayload)
            ? updatedItem.consumptionPayload
            : null;

        if (
          explicitGameConsumptionPayload?.eventType === "played" &&
          Number.isFinite(
            Number(explicitGameConsumptionPayload.durationHours)
          ) &&
          Number(explicitGameConsumptionPayload.durationHours) > 0
        ) {
          await addConsumptionHistoryEvent({
            itemId,
            eventType: "played",
            occurredAt: activityCreatedAt,
            meta: {
              durationHours: Number(
                explicitGameConsumptionPayload.durationHours
              )
            }
          });
        }

        const actType =
          pct >= 100 ? "completed" :
          pct > 0 ? "progress" :
          null;

        if (actType) {
          if (
            next.type === "serie" &&
            hasExplicitSeriesActivityPayload
          ) {
            await addConsumptionHistoryEvent({
              itemId,
              eventType: "episode_watched",
              occurredAt: activityCreatedAt,
              meta: explicitSeriesActivityPayload
            });
          }

          if (
            next.type === "pelicula" &&
            prevCompleted === false &&
            nextCompleted === true
          ) {
            await addConsumptionHistoryEvent({
              itemId,
              eventType: "watched",
              occurredAt: activityCreatedAt
            });
          }

          if (
            next.type === "book" &&
            prevCompleted === false &&
            nextCompleted === true
          ) {
            await addConsumptionHistoryEvent({
              itemId,
              eventType: "read_completed",
              occurredAt: activityCreatedAt
            });
          }

          if (
            next.type === "game" &&
            prevCompleted === false &&
            nextCompleted === true
          ) {
            await addConsumptionHistoryEvent({
              itemId,
              eventType: "completed",
              occurredAt: activityCreatedAt
            });
          }

          const rawActivityPayload =
            updatedItem?.activityPayload &&
            typeof updatedItem.activityPayload === "object"
              ? updatedItem.activityPayload
              : next.type === "serie"
                ? {
                  season: next?.meta?.season,
                  episode: next?.meta?.episode
                }
                : null;

          const activitySeason = Math.max(
            0,
            Number(rawActivityPayload?.season || 0) || 0
          );

          const activityEpisode = Math.max(
            0,
            Number(rawActivityPayload?.episode || 0) || 0
          );

          const activityPayload =
            activitySeason > 0 && activityEpisode > 0
              ? {
                season: activitySeason,
                episode: activityEpisode
              }
              : null;

          FakeBackend.addActivity({
            type: actType,
            targetType: "library_item",
            targetId: itemId,
            minutes: 20,
            payload: activityPayload,
            createdAt: activityCreatedAt
          });

          await maybeNotifyStreak();
        }
      }
    }

    await _maybeAddCompletionOpinionPrompt({
      item: next,
      prevCompleted,
      nextCompleted
    });

    _emitDataChanged({ kind: "library", action: "update", itemId });

    return { ok: true, item: next };
  }

  // Restauracion exacta; nunca recurrir al borrado por fechas.
  async function undoLibraryUpdate(itemId, token) {
    const normalizedItemId = _normalizeDataId(itemId);

    if (
      !normalizedItemId ||
      typeof token !== "string" ||
      !/^[a-f0-9]{64}$/.test(token)
    ) {
      return {
        ok: false,
        reason: "undo_unavailable"
      };
    }

    if (!_isHttp()) {
      if (typeof FakeBackend === "undefined") {
        return {
          ok: false,
          reason: "undo_unavailable"
        };
      }

      return _undoLocalLibraryUpdate(
        normalizedItemId,
        token
      );
    }

    const res = await _httpJson(
      "POST",
      `/library/${encodeURIComponent(normalizedItemId)}/undo`,
      { token }
    );

    if (res?.ok !== true) {
      throw _makeApiError("invalid_undo_response", 502);
    }

    const item = _extractLibraryMutationItem(
      res,
      "invalid_undo_response",
      normalizedItemId
    );

    _emitDataChanged({
      kind: "library",
      action: "undo",
      itemId: normalizedItemId
    });

    if ([
      res?.removed?.activities,
      res?.removed?.consumption
    ].some(count => Number.isSafeInteger(count) && count > 0)) {
      await _reconcileHttpUndoStreak(
        res.removed.activities,
        res.removed.consumption
      );
    }

    return {
      ok: true,
      item
    };
  }

  async function deleteLibraryItem(itemId) {
    if (itemId == null) return { ok: false, reason: "missing_id" };

    const idStr = _normalizeDataId(itemId);
    if (!idStr) return { ok: false, reason: "missing_id" };

    // =========================
    // HTTP (backend real)
    // =========================
    if (_isHttp()) {
      const res = await _httpJson("DELETE", `/library/${encodeURIComponent(idStr)}`);
      const deleted = Number(res?.deleted || 0);

      if (!Number.isFinite(deleted) || deleted <= 0) {
        throw _makeApiError("invalid_delete_response", 502);
      }

      _invalidateListsCache();
      _emitDataChanged({ kind: "library", action: "delete", itemId: idStr });

      return { ok: true, deleted };
    }

    // =========================
    // LOCAL (FakeBackend)
    // =========================
    const state = _safeState();
    state.library = state.library || [];
    state.lists = state.lists || [];

    const idx = state.library.findIndex((i) => _normalizeDataId(i?.id) === idStr);
    if (idx === -1) return { ok: false, reason: "not_found" };

    const removed = state.library[idx];

    state.library.splice(idx, 1);

    // integridad: quitar de listas donde aparezca
    state.lists.forEach((list) => {
      const arr = Array.isArray(list.items) ? list.items : [];
      const before = arr.length;

      const filtered = arr.filter((entry) => {
        const id = (typeof entry === "string") ? entry : entry?.id;
        return _normalizeDataId(id) !== idStr;
      });

      if (filtered.length !== before) {
        list.items = filtered;
        list.itemsCount = filtered.length;
        list.updatedAt = new Date().toISOString();
      }
    });

    if (typeof FakeBackend !== "undefined") {
      FakeBackend.saveState(state);
    }

    _invalidateListsCache();
    _emitDataChanged({ kind: "library", action: "delete", itemId: idStr });

    return { ok: true, removed };
  }

  async function restoreLibraryItem(item, { toFront = true } = {}) {
    if (!item?.id) return { ok: false, reason: "missing_id" };
    const restoredItemId = _normalizeDataId(item.id);
    if (!restoredItemId) return { ok: false, reason: "missing_id" };

    if (_isHttp()) {
      const res = await _httpJson("POST", "/library/restore", {
        item,
        toFront
      });
      const restored = _extractLibraryMutationItem(res, "invalid_restore_response", restoredItemId);

      _emitDataChanged({ kind: "library", action: "restore", itemId: restoredItemId });

      return {
        ok: true,
        already: !!res?.already,
        item: restored
      };
    }

    const state = _safeState();
    state.library = state.library || [];

    const exists = state.library.find(
      (i) => _normalizeDataId(i?.id) === restoredItemId
    );

    if (exists) {
      return {
        ok: true,
        already: true,
        item: {
          ...exists,
          alreadyExists: true
        }
      };
    }

    const title = _normalizeContentText(item.title);
    const type = String(item.type || "pelicula").trim().toLowerCase();
    const canonicalIdentity = _normalizeCanonicalIdentity(
      item.source,
      type,
      item.externalId
    );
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

    if (!title) {
      throw _makeApiError("missing_title", 400);
    }

    if (title.length < 2) {
      throw _makeApiError("title_too_short", 400);
    }

    if (title.length > 120) {
      throw _makeApiError("title_too_long", 400);
    }

    if (!allowedTypes.has(type)) {
      throw _makeApiError("invalid_type", 400);
    }

    if (!canonicalIdentity.source || !canonicalIdentity.externalId) {
      throw _makeApiError("missing_identity", 400);
    }

    if (
      Object.prototype.hasOwnProperty.call(item, "status") &&
      item.status != null &&
      String(item.status).trim() !== ""
    ) {
      const status = String(item.status || "").trim().toLowerCase();
      if (!allowedStatuses.has(status)) {
        throw _makeApiError("invalid_status", 400);
      }
    }

    const duplicate = state.library.find((entry) =>
      _isSameLibraryIdentity(entry, {
        title,
        type,
        source: canonicalIdentity.source,
        externalId: canonicalIdentity.externalId
      })
    );

    if (duplicate) {
      return {
        ok: true,
        already: true,
        item: {
          ...duplicate,
          alreadyExists: true
        }
      };
    }

    const rawProgress = Number(item.progress ?? 0);
    const safeProgress = Number.isFinite(rawProgress)
      ? Math.max(0, Math.min(100, rawProgress))
      : 0;
    const nowIso = new Date().toISOString();

    const restored = {
      id: restoredItemId,
      type,
      title,
      source: canonicalIdentity.source,
      externalId: canonicalIdentity.externalId,
      status: _normalizeLibraryStatus(item.status, type, safeProgress),
      progress: safeProgress,
      meta: _sanitizeLibraryMeta(item.meta),
      cover: String(item.cover || "").trim().slice(0, 500),
      createdAt: String(item.createdAt || nowIso),
      updatedAt: nowIso
    };

    if (toFront) state.library.unshift(restored);
    else state.library.push(restored);

    if (typeof FakeBackend !== "undefined") {
      FakeBackend.saveState(state);
      _emitDataChanged({ kind: "library", action: "restore", itemId: restoredItemId });
    }

    return { ok: true, item: restored };
  }

  // === EXPLORE: ocultados (persistente en user) ===
  function _ensureExploreUserState(state) {
    state.user = state.user || {};
    state.user.explore = state.user.explore || {};
    state.user.explore.dismissed = _normalizeExploreDismissedIds(
      state.user.explore.dismissed
    );
    return state.user.explore;
  }

  // === EXPLORE: UI state (filtros/orden/búsqueda) persistente en user ===
  function _ensureExploreUIState(state) {
    const explore = _ensureExploreUserState(state);
    explore.ui = explore.ui && typeof explore.ui === "object" ? explore.ui : {};
    return explore.ui;
  }

  async function getExploreUIState() {
    if (_isHttp()) {
      return _httpJson("GET", "/user/ui/explore");
    }

    const state = _safeState();
    const ui = _ensureExploreUIState(state);

    return {
      typeFilter: (ui.typeFilter && typeof ui.typeFilter === "string") ? ui.typeFilter : "all",
      sortMode: (ui.sortMode && typeof ui.sortMode === "string") ? ui.sortMode : "recent",
      searchTerm: (ui.searchTerm && typeof ui.searchTerm === "string") ? ui.searchTerm : ""
    };
  }

  async function setExploreUIState(patch = {}) {
    if (_isHttp()) {
      return _httpJson("PATCH", "/user/ui/explore", patch);
    }

    const state = _safeState();
    const ui = _ensureExploreUIState(state);

    const next = {
      ...ui,
      ...patch
    };

    // defensivo: solo strings
    if (typeof next.typeFilter !== "string") next.typeFilter = "all";
    if (typeof next.sortMode !== "string") next.sortMode = "recent";
    if (typeof next.searchTerm !== "string") next.searchTerm = "";

    state.user.explore.ui = next;

    if (typeof FakeBackend !== "undefined") FakeBackend.saveState(state);

    return { ok: true, ui: next };
  }

  // === LIBRARY: UI state (orden) persistente en user ===
  function _ensureLibraryUIState(state) {
    state.user = state.user || {};
    state.user.library = state.user.library || {};
    state.user.library.ui = state.user.library.ui && typeof state.user.library.ui === "object"
      ? state.user.library.ui
      : {};
    return state.user.library.ui;
  }

  async function getLibraryUIState() {
    if (_isHttp()) {
      return _httpJson("GET", "/user/ui/library");
    }

    const state = _safeState();
    const ui = _ensureLibraryUIState(state);

    // La migración de keys legacy se hace en FakeBackend._load()
    return {
      sortMode: (ui.sortMode && typeof ui.sortMode === "string") ? ui.sortMode : "recent",
      typeFilter: (ui.typeFilter && typeof ui.typeFilter === "string") ? ui.typeFilter : "all",
      statusFilter: (ui.statusFilter && typeof ui.statusFilter === "string") ? ui.statusFilter : "all",
      searchTerm: (ui.searchTerm && typeof ui.searchTerm === "string") ? ui.searchTerm : ""
    };
  }

  async function setLibraryUIState(patch = {}) {
    if (_isHttp()) {
      return _httpJson("PATCH", "/user/ui/library", patch);
    }

    const state = _safeState();
    const ui = _ensureLibraryUIState(state);

    const next = { ...ui, ...patch };
    if (typeof next.sortMode !== "string") next.sortMode = "recent";
    if (typeof next.typeFilter !== "string") next.typeFilter = "all";
    if (typeof next.statusFilter !== "string") next.statusFilter = "all";
    if (typeof next.searchTerm !== "string") next.searchTerm = "";

    state.user.library.ui = next;
    if (typeof FakeBackend !== "undefined") FakeBackend.saveState(state);

    return { ok: true, ui: next };
  }

  // === QUÉ HAY DE NUEVO: estado de versión vista ===

  // NEW-01B: abandonar definitivamente la bienvenida.
  async function skipHomeOnboarding() {
    if (!_isHttp()) {
      return {
        variant: "habitual"
      };
    }

    const response = await _httpJson(
      "PATCH",
      "/user/ui/home-onboarding",
      { action: "skip" }
    );

    if (response?.variant !== "habitual") {
      throw new Error(
        "invalid_home_onboarding_skip_response"
      );
    }

    return {
      variant: "habitual"
    };
  }

  // NEW-01: estado de bienvenida persistido por cuenta.
  async function getHomeOnboardingState() {
    if (!_isHttp()) {
      return {
        variant: "habitual"
      };
    }

    const response = await _httpJson(
      "GET",
      "/user/ui/home-onboarding"
    );

    if (
      !response ||
      !["new", "habitual"].includes(response.variant)
    ) {
      throw new Error(
        "invalid_home_onboarding_response"
      );
    }

    return {
      variant: response.variant
    };
  }

  async function getHomeOnboardingSteps() {
    if (!_isHttp()) {
      return { variant: "habitual" };
    }

    const response = await _httpJson(
      "GET",
      "/user/ui/home-onboarding/steps"
    );

    if (response?.variant === "habitual") {
      return { variant: "habitual" };
    }

    const steps = response?.steps;

    if (
      response?.variant !== "new" ||
      !steps ||
      typeof steps !== "object" ||
      Array.isArray(steps) ||
      steps.email !== true ||
      typeof steps.library !== "boolean" ||
      typeof steps.import !== "boolean" ||
      typeof steps.privacy !== "boolean" ||
      !Number.isSafeInteger(response.libraryCount) ||
      response.libraryCount < 0 ||
      steps.library !== (response.libraryCount >= 5) ||
      response.total !== 4
    ) {
      throw new Error(
        "invalid_home_onboarding_steps_response"
      );
    }

    const normalized = {
      email: steps.email,
      library: steps.library,
      import: steps.import,
      privacy: steps.privacy
    };

    const completed = Object.values(normalized)
      .filter(value => value === true).length;

    const requiredComplete =
      normalized.email &&
      normalized.library &&
      normalized.privacy;

    if (
      response.completed !== completed ||
      response.requiredComplete !== requiredComplete
    ) {
      throw new Error(
        "invalid_home_onboarding_steps_response"
      );
    }

    return {
      variant: "new",
      steps: normalized,
      libraryCount: response.libraryCount,
      completed,
      total: 4,
      requiredComplete
    };
  }

  async function getWhatsNewUIState() {
    if (_isHttp()) {
      return _httpJson(
        "GET",
        "/user/ui/whats-new"
      );
    }

    return {
      currentVersion: "",
      lastSeenVersion: "",
      available: false,
      unseen: false,
      release: null
    };
  }

  async function markWhatsNewSeen() {
    if (_isHttp()) {
      return _httpJson(
        "PATCH",
        "/user/ui/whats-new",
        {}
      );
    }

    return {
      ok: true,
      ui: {
        lastSeenVersion: ""
      },
      currentVersion: "",
      lastSeenVersion: "",
      available: false,
      unseen: false,
      release: null
    };
  }

  // === LISTS: UI state (filtro + búsqueda) persistente en user ===
  function _ensureListsUIState(state) {
    state.user = state.user || {};
    state.user.lists = state.user.lists && typeof state.user.lists === "object" && !Array.isArray(state.user.lists)
      ? state.user.lists
      : {};
    state.user.lists.ui = state.user.lists.ui && typeof state.user.lists.ui === "object"
      ? state.user.lists.ui
      : {};
    return state.user.lists.ui;
  }

  async function getListsUIState() {
    if (_isHttp()) {
      return _httpJson("GET", "/user/ui/lists");
    }

    const state = _safeState();
    const ui = _ensureListsUIState(state);

    return {
      visibilityFilter: (ui.visibilityFilter && typeof ui.visibilityFilter === "string") ? ui.visibilityFilter : "all",
      searchTerm: (ui.searchTerm && typeof ui.searchTerm === "string") ? ui.searchTerm : "",
      detailSearch: (ui.detailSearch && typeof ui.detailSearch === "string") ? ui.detailSearch : "",
      detailType: (ui.detailType && typeof ui.detailType === "string") ? ui.detailType : "all",
      detailStatus: (ui.detailStatus && typeof ui.detailStatus === "string") ? ui.detailStatus : "all"
    };
  }

  async function setListsUIState(patch = {}) {
    if (_isHttp()) {
      return _httpJson("PATCH", "/user/ui/lists", patch);
    }

    const state = _safeState();
    const ui = _ensureListsUIState(state);

    const next = { ...ui, ...patch };
    if (typeof next.visibilityFilter !== "string") next.visibilityFilter = "all";
    if (typeof next.searchTerm !== "string") next.searchTerm = "";
    if (typeof next.detailSearch !== "string") next.detailSearch = "";
    if (typeof next.detailType !== "string") next.detailType = "all";
    if (typeof next.detailStatus !== "string") next.detailStatus = "all";

    state.user.lists.ui = next;
    if (typeof FakeBackend !== "undefined") FakeBackend.saveState(state);

    return { ok: true, ui: next };
  }

  async function getExploreDismissed() {
    if (_isHttp()) {
      const res = await _httpJson("GET", "/user/explore/dismissed");
      return Array.isArray(res?.dismissed) ? res.dismissed : [];
    }

    const state = _safeState();
    const explore = _ensureExploreUserState(state);
    return [...explore.dismissed];
  }

  async function dismissExploreItem(eid) {
    const key = _normalizeDataId(eid);
    if (!key) return { ok: false };

    if (_isHttp()) {
      return _httpJson("POST", "/user/explore/dismissed", { eid: key });
    }

    const state = _safeState();
    const explore = _ensureExploreUserState(state);

    explore.dismissed = _normalizeExploreDismissedIds([key, ...explore.dismissed]);

    if (typeof FakeBackend !== "undefined") {
      FakeBackend.saveState(state);
    }

    return { ok: true };
  }

  async function clearExploreDismissed() {
    if (_isHttp()) {
      return _httpJson("DELETE", "/user/explore/dismissed");
    }

    const state = _safeState();
    const explore = _ensureExploreUserState(state);
    explore.dismissed = [];

    if (typeof FakeBackend !== "undefined") {
      FakeBackend.saveState(state);
    }

    return { ok: true };
  }

  // === biblioteca ===
  async function createLibraryItem(data = {}) {

    if (_isHttp()) {
      const res = await _httpJson("POST", "/library", data);
      const item = _extractLibraryMutationItem(res, "invalid_create_response");

      _emitDataChanged({ kind: "library", action: "create", itemId: item.id });
      return item;
    }

    const state = _safeState();
    state.library = state.library || [];

    const title = _normalizeContentText(data.title);
    const type = String(data.type || "pelicula").trim().toLowerCase();
    const canonicalIdentity = _normalizeCanonicalIdentity(
      data.source,
      type,
      data.externalId
    );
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

    if (!title) {
      throw _makeApiError("missing_title", 400);
    }

    if (title.length < 2) {
      throw _makeApiError("title_too_short", 400);
    }

    if (title.length > 120) {
      throw _makeApiError("title_too_long", 400);
    }

    if (!allowedTypes.has(type)) {
      throw _makeApiError("invalid_type", 400);
    }

    if (!canonicalIdentity.source || !canonicalIdentity.externalId) {
      throw _makeApiError("missing_identity", 400);
    }

    if (
      Object.prototype.hasOwnProperty.call(data, "status") &&
      data.status != null &&
      String(data.status).trim() !== ""
    ) {
      const status = String(data.status || "").trim().toLowerCase();
      if (!allowedStatuses.has(status)) {
        throw _makeApiError("invalid_status", 400);
      }
    }

    const duplicate = state.library.find((it) =>
      _isSameLibraryIdentity(it, {
        title,
        type,
        source: canonicalIdentity.source,
        externalId: canonicalIdentity.externalId
      })
    );

    if (duplicate) {
      return {
        ...duplicate,
        alreadyExists: true
      };
    }

    const rawProgress = Number(data.progress ?? 0);
    const safeProgress = Number.isFinite(rawProgress)
      ? Math.max(0, Math.min(100, rawProgress))
      : 0;

    const normalizedStatus = _normalizeLibraryStatus(
      data.status,
      type,
      safeProgress
    );
    const nowIso = new Date().toISOString();
    const createdId = data.id != null
      ? _normalizeDataId(data.id)
      : _normalizeDataId(String(Date.now()));

    if (!createdId) {
      throw _makeApiError("missing_id", 400);
    }

    const newItem = {
      id: createdId,
      type,
      title,
      source: canonicalIdentity.source,
      externalId: canonicalIdentity.externalId,
      status: normalizedStatus,
      progress: safeProgress,
      meta: _sanitizeLibraryMeta(data.meta),
      cover: String(data.cover || "").trim().slice(0, 500),
      createdAt: String(data.createdAt || nowIso),
      updatedAt: String(data.updatedAt || nowIso)
    };

    state.library.push(newItem);

    if (typeof FakeBackend !== "undefined") {
      FakeBackend.saveState(state);
    }

    _emitDataChanged({ kind: "library", action: "create", itemId: createdId });

    return newItem;
  }

  // === DASHBOARD HOME: métricas ===
  // HOME-04A: consumo registrado durante la semana civil local.
  // No utiliza porcentajes, estimaciones ni actividades sinteticas.
  function _buildHomeWeeklyConsumptionStats(history, now = new Date()) {
    if (!Array.isArray(history) || !Number.isFinite(now.getTime())) {
      throw new TypeError("invalid_weekly_consumption_input");
    }
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - (start.getDay() + 6) % 7);
    const end = new Date(start);
    end.setDate(end.getDate() + 7);
    const seen = new Set();
    let episodesWatched = 0;
    let moviesWatched = 0;
    let knownPagesRead = 0;
    let pagesTotalUnsafe = false;
    let hasUnquantifiedReading = false;
    let knownGameHours = 0;
    let gameSessionsWithoutDuration = 0;

    for (const event of history) {
      if (!event || typeof event !== "object") continue;
      const id = typeof event.id === "string" ? event.id.trim() : "";
      const itemId = typeof event.itemId === "string" ? event.itemId.trim() : "";
      const occurredAt = typeof event.occurredAt === "string"
        ? new Date(event.occurredAt) : new Date(NaN);
      if (!id || !itemId || !Number.isFinite(occurredAt.getTime()) ||
          occurredAt < start || occurredAt >= end || occurredAt > now || seen.has(id)) continue;

      if (event.contentType === "serie" && event.eventType === "episode_watched") {
        const { season, episode } = event.meta || {};
        if (!Number.isSafeInteger(season) || season <= 0 ||
            !Number.isSafeInteger(episode) || episode <= 0) continue;
        episodesWatched += 1;
      } else if (event.contentType === "pelicula" && event.eventType === "watched") {
        moviesWatched += 1;
      } else if (event.contentType === "book" && event.eventType === "read_completed") {
        hasUnquantifiedReading = true;
      } else if (event.contentType === "book" && event.eventType === "pages_read") {
        const pages = event.meta?.pages;
        if (!Number.isSafeInteger(pages) || pages <= 0) {
          hasUnquantifiedReading = true;
          continue;
        }
        if (Number.isSafeInteger(knownPagesRead + pages)) {
          knownPagesRead += pages;
        } else {
          pagesTotalUnsafe = true;
        }
      } else if (event.contentType === "game" && event.eventType === "played") {
        const hours = event.meta?.durationHours;
        if (Number.isFinite(hours) && hours > 0 && Number.isFinite(knownGameHours + hours)) {
          knownGameHours += hours;
        } else {
          gameSessionsWithoutDuration += 1;
        }
      } else {
        continue;
      }
      seen.add(id);
    }

    return {
      weekStart: start.toISOString(),
      weekEndExclusive: end.toISOString(),
      episodesWatched,
      // Cero registros cuantificados equivale a cero,
      // salvo que exista lectura historica no cuantificable.
      pagesRead: pagesTotalUnsafe ||
        (hasUnquantifiedReading && knownPagesRead === 0)
        ? null
        : knownPagesRead,
      gameHours: gameSessionsWithoutDuration ? null : knownGameHours,
      knownGameHours,
      gameSessionsWithoutDuration,
      moviesWatched
    };
  }

  async function getHomeWeeklyConsumptionStats(now = new Date()) {
    let history;
    if (_isHttp()) {
      // Mismo endpoint autenticado de historial; respuesta estricta para no confundir fallo y cero.
      const res = await _httpJson("GET", "/consumption-history");
      history = Array.isArray(res) ? res : res?.consumptionHistory;
      if (!Array.isArray(history)) throw new TypeError("invalid_consumption_history_response");
    } else {
      const state = _safeState();
      history = state.consumptionHistory ?? [];
      if (!Array.isArray(history)) throw new TypeError("invalid_consumption_history_response");
    }
    return _buildHomeWeeklyConsumptionStats(history, now);
  }

  async function getHomeStats() {
    let library = [];
    let activities = [];

    if (_isHttp()) {
      [library, activities] = await Promise.all([
        getLibrary(),
        _getHttpActivities()
      ]);

      if (activities.length === 0) {
        activities = _buildSyntheticActivitiesFromLibrary(library);
      }
    } else {
      const state = _safeState();
      library = state.library || [];
      activities = state.activities || [];
    }

    const now = new Date();

    const weekAgo = new Date(now);
    weekAgo.setDate(now.getDate() - 7);

    function _dateKeyLocal(d) {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, "0");
      const day = String(d.getDate()).padStart(2, "0");
      return `${y}-${m}-${day}`;
    }

    const todayKey = _dateKeyLocal(now);

    let weeklyMinutes = 0;
    let todayMinutes = 0;
    let completedThisYear = 0;
    let completedToday = 0;

    const MEANINGFUL_ACTIVITY_TYPES = new Set(["progress", "completed"]); // (resume NO cuenta)

    activities.forEach((act) => {
      if (!MEANINGFUL_ACTIVITY_TYPES.has(act.type)) return;
      const d = new Date(act.createdAt);
      const dateKey = _dateKeyLocal(d);

      // minutos esta semana
      if (act.minutes && d >= weekAgo && d <= now) {
        weeklyMinutes += act.minutes;
      }

      // minutos hoy
      if (act.minutes && dateKey === todayKey) {
        todayMinutes += act.minutes;
      }

      // completados este año / hoy
      if (act.type === "completed") {
        if (d.getFullYear() === now.getFullYear()) {
          completedThisYear += 1;
        }
        if (dateKey === todayKey) {
          completedToday += 1;
        }
      }
    });

    const inProgressCount = library.filter((item) => {
      const activityState = _getDashboardActivityStatus(item);
      return activityState.status === "in_progress";
    }).length;

    if (_isHttp()) {
      const completedYearIds = new Set();
      const completedTodayIds = new Set();

      activities.forEach((act) => {
        if (act?.type !== "completed") return;

        const targetId = _normalizeDataId(act?.targetId);
        if (!targetId || !act.createdAt) return;

        const activityDate = new Date(act.createdAt);
        if (Number.isNaN(activityDate.getTime())) return;

        if (activityDate.getFullYear() === now.getFullYear()) {
          completedYearIds.add(targetId);
        }

        if (_dateKeyLocal(activityDate) === todayKey) {
          completedTodayIds.add(targetId);
        }
      });

      library.forEach((item) => {
        if (item.status !== "completed") return;

        const itemId = _normalizeDataId(item?.id);
        const completedAt = item?.lastActivityAt || item?.updatedAt || "";
        const completedDate = completedAt ? new Date(completedAt) : null;

        if (!itemId || !completedDate || Number.isNaN(completedDate.getTime())) return;

        if (completedDate.getFullYear() === now.getFullYear()) {
          completedYearIds.add(itemId);
        }

        if (_dateKeyLocal(completedDate) === todayKey) {
          completedTodayIds.add(itemId);
        }
      });

      completedThisYear = completedYearIds.size;
      completedToday = completedTodayIds.size;
    }

    // racha: días seguidos con al menos una actividad
    const activeDays = new Set(
      activities
        .filter((a) => MEANINGFUL_ACTIVITY_TYPES.has(a.type))
        .map((a) => _dateKeyLocal(new Date(a.createdAt)))
    );

    let streakDays = 0;
    const cursor = new Date();
    cursor.setHours(0, 0, 0, 0);

    while (true) {
      const key = _dateKeyLocal(cursor);
      if (activeDays.has(key)) {
        streakDays += 1;
        cursor.setDate(cursor.getDate() - 1);
      } else {
        break;
      }
    }

    return {
      weeklyMinutes,
      todayMinutes,
      inProgressCount,
      completedThisYear,
      completedToday,
      streakDays
    };
  }


  // HOME-05A: calendario y rachas desde registros reales.
  function _buildHomeConsistencyStats(
    activities,
    consumptionHistory,
    now = new Date()
  ) {
    if (
      !Array.isArray(activities) ||
      !Array.isArray(consumptionHistory) ||
      !now ||
      typeof now.getTime !== "function" ||
      !Number.isFinite(now.getTime())
    ) {
      throw new TypeError("invalid_consistency_history");
    }

    const DAY_MS = 86400000;

    // Convertir una fecha civil local en un ordinal.
    // No dividir timestamps locales entre 24 horas:
    // eso produciria errores con cambios de horario.
    function civilDay(date) {
      const utc = new Date(0);

      utc.setUTCFullYear(
        date.getFullYear(),
        date.getMonth(),
        date.getDate()
      );

      utc.setUTCHours(0, 0, 0, 0);

      return utc.getTime() / DAY_MS;
    }

    function dayKey(ordinal) {
      return new Date(
        ordinal * DAY_MS
      ).toISOString().slice(0, 10);
    }

    const activeDays = new Set();
    const today = civilDay(now);

    function registerDay(timestamp) {
      if (
        typeof timestamp !== "string" ||
        !timestamp.trim()
      ) {
        return;
      }

      const date = new Date(timestamp);

      if (
        !Number.isFinite(date.getTime()) ||
        date.getTime() > now.getTime()
      ) {
        return;
      }

      activeDays.add(civilDay(date));
    }

    // Avances y finalizaciones registrados.
    // Retomar por si solo no cuenta como consumo.
    for (const activity of activities) {
      if (
        !activity ||
        !["progress", "completed"].includes(activity.type) ||
        !String(activity.targetId || "").trim()
      ) {
        continue;
      }

      registerDay(activity.createdAt);
    }

    // Consumo explicito, incluso sin cambio de porcentaje.
    for (const event of consumptionHistory) {
      if (
        !event ||
        typeof event.id !== "string" ||
        !event.id.trim() ||
        typeof event.itemId !== "string" ||
        !event.itemId.trim()
      ) {
        continue;
      }

      let valid = false;

      switch (event.contentType) {
        case "serie":
          valid =
            event.eventType === "episode_watched" &&
            Number.isSafeInteger(event.meta?.season) &&
            event.meta.season > 0 &&
            Number.isSafeInteger(event.meta?.episode) &&
            event.meta.episode > 0;
          break;

        case "book":
          valid =
            event.eventType === "read_completed" ||
            (
              event.eventType === "pages_read" &&
              Number.isSafeInteger(event.meta?.pages) &&
              event.meta.pages > 0
            );
          break;

        case "game":
          // Una sesion antigua puede ser valida aunque
          // no tenga una duracion conocida.
          valid = ["played", "completed"]
            .includes(event.eventType);
          break;

        case "pelicula":
          valid = event.eventType === "watched";
          break;
      }

      if (valid) {
        registerDay(event.occurredAt);
      }
    }

    // Racha actual: conservar la regla existente,
    // comenzar el recuento desde hoy.
    let currentStreak = 0;
    let cursor = today;

    while (activeDays.has(cursor)) {
      currentStreak++;
      cursor--;
    }

    // Record de dias consecutivos de todo el historial
    // disponible, no solo de la semana actual.
    const orderedDays = [...activeDays].sort(
      (a, b) => a - b
    );

    let longestStreak = 0;
    let run = 0;
    let previousDay = null;

    for (const day of orderedDays) {
      run = previousDay !== null &&
        day === previousDay + 1
          ? run + 1
          : 1;

      longestStreak = Math.max(longestStreak, run);

      previousDay = day;
    }

    // Lunes como primer dia de la semana civil local.
    const monday = today - ((now.getDay() + 6) % 7);

    const days = Array.from(
      { length: 7 },
      (_, index) => {
        const day = monday + index;

        return {
          date: dayKey(day),
          active: activeDays.has(day),
          today: day === today,
          future: day > today
        };
      }
    );

    return {
      weekStart: dayKey(monday),
      weekEnd: dayKey(monday + 6),
      currentStreak,
      longestStreak,
      activeDaysThisWeek: days.filter(
        day => day.active
      ).length,
      days
    };
  }

  async function getHomeConsistencyStats(now = new Date()) {
    let activities;
    let history;

    if (_isHttp()) {
      const [activityResponse, historyResponse] =
        await Promise.all([
          _httpJson("GET", "/activities"),
          _httpJson("GET", "/consumption-history")
        ]);

      activities = Array.isArray(activityResponse)
        ? activityResponse
        : activityResponse?.activities;

      history = Array.isArray(historyResponse)
        ? historyResponse
        : historyResponse?.consumptionHistory;

      // Una respuesta incorrecta no es un historial vacio.
      if (
        !Array.isArray(activities) ||
        !Array.isArray(history)
      ) {
        throw new Error("invalid_consistency_response");
      }
    } else {
      const state = _safeState();

      activities = state.activities ?? [];
      history = state.consumptionHistory ?? [];

      if (
        !Array.isArray(activities) ||
        !Array.isArray(history)
      ) {
        throw new Error("invalid_consistency_response");
      }
    }

    return _buildHomeConsistencyStats(
      activities,
      history,
      now
    );
  }

  // === DASHBOARD HOME: última actividad ===
  async function getLastActivityDetailed() {
    let library = [];
    let activities = [];

    if (_isHttp()) {
      [library, activities] = await Promise.all([
        getLibrary(),
        _getHttpActivities({ limit: 50 })
      ]);
    } else {
      if (typeof FakeBackend === "undefined") return null;

      const state = _safeState();
      library = Array.isArray(state.library) ? state.library : [];
      activities = Array.isArray(state.activities) ? state.activities : [];
    }

    const normalizedActivities = (Array.isArray(activities) ? activities : [])
      .map((entry) => _normalizeActivityRecord(entry))
      .filter(Boolean);

    const syntheticActivities = _buildSyntheticActivitiesFromLibrary(library);

    const libraryActivityCandidates = (Array.isArray(library) ? library : [])
      .map((entry) => {
        const itemId = _normalizeDataId(entry?.id);
        if (!itemId) return null;

        const activityState = _getDashboardActivityStatus(entry);
        if (activityState.status !== "in_progress" && activityState.status !== "completed") {
          return null;
        }

        const createdAtRaw = String(entry?.lastActivityAt || entry?.updatedAt || entry?.createdAt || "").trim();
        if (!createdAtRaw) return null;

        const createdAtDate = new Date(createdAtRaw);
        if (Number.isNaN(createdAtDate.getTime())) return null;

        return {
          id: `library-direct:${itemId}`,
          type: activityState.status === "completed" ? "completed" : "progress",
          targetType: "library_item",
          targetId: itemId,
          minutes: 0,
          createdAt: createdAtDate.toISOString()
        };
      })
      .filter(Boolean);

    const candidates = [
      ...normalizedActivities,
      ...syntheticActivities,
      ...libraryActivityCandidates
    ]
      .filter((entry) => entry && _normalizeDataId(entry.targetId) && entry.createdAt)
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    let item = null;
    let activityDate = null;

    for (const candidate of candidates) {
      const candidateTargetId = _normalizeDataId(candidate.targetId);
      const matchedItem = library.find((entry) => (
        _normalizeDataId(entry?.id) === candidateTargetId
      ));

      if (!matchedItem) continue;

      item = matchedItem;
      activityDate = candidate.createdAt;
      break;
    }

    if (!item || !activityDate) return null;

    let meta = "";

    if (item.type === "serie") {
      const s = Number(item.meta?.season);
      const e = Number(item.meta?.episode);

      if (Number.isFinite(s) && s > 0 && Number.isFinite(e) && e > 0) {
        meta = `T${s} · E${e}`;
      } else {
        meta = "";
      }
    }

    if (item.type === "book") {
      const pr = Number(item.meta?.pagesRead);
      const tp = Number(item.meta?.totalPages);

      if (Number.isFinite(pr) && pr > 0 && Number.isFinite(tp) && tp > 0) {
        meta = `${pr} / ${tp} ${_t("home_pages", null, "páginas")}`;
      } else {
        meta = "";
      }
    }

    if (item.type === "game") {
      const hours = Math.max(0, Number(item.meta?.hoursPlayed || 0));
      meta = hours > 0 ? `${hours} h` : "";
    }

    if (item.type === "pelicula") {
      meta = "";
    }

    const progressPercent = Math.max(0, Math.min(100, Number(item.progress ?? 0)));
    const progressLabel = item.type === "game" && Number(item.meta?.hoursPlayed || 0) > 0
      ? `${Math.max(0, Number(item.meta.hoursPlayed || 0))} h`
      : `${Math.round(progressPercent)}%`;

    return {
      id: _normalizeDataId(item.id),
      type: item.type,
      title: item.title,
      meta,
      timeAgo: _formatTimeAgo(activityDate),
      progressPercent,
      progressLabel,
      cover: item.cover || null
    };
  }

  // === DASHBOARD HOME: feed de actividad (lista) ===
  async function getRecentActivitiesDetailed(limit = 30, filter = "all") {
    const MEANINGFUL = new Set(["progress", "completed"]); // resume NO cuenta

    function typeLabel(t) {
      if (t === "progress") return _t("home_activity_filter_progress", null, "Progreso");
      if (t === "completed") return _t("home_last_activity_button_completed", null, "Completado");
      return "Actividad";
    }

    function formatTimeAgo(iso) {
      return _formatTimeAgo(iso);
    }

    function metaForItem(item) {
      if (!item) return "";

      // Serie: T# · E# (sin fallback)
      if (item.type === "serie") {
        const s = Number(item.meta?.season);
        const e = Number(item.meta?.episode);
        if (Number.isFinite(s) && s > 0 && Number.isFinite(e) && e > 0) return `T${s} · E${e}`;
        return "";
      }

      // Libro: X / Y páginas (sin fallback)
      if (item.type === "book") {
        const pr = Number(item.meta?.pagesRead);
        const tp = Number(item.meta?.totalPages);
        if (Number.isFinite(pr) && pr > 0 && Number.isFinite(tp) && tp > 0) {
          return `${pr} / ${tp} ${_t("home_pages", null, "páginas")}`;
        }
        return "";
      }

      // Película / Juego: % real
      if (item.type === "pelicula" || item.type === "game") {
        const pct = Math.max(0, Math.min(100, Number(item.progress ?? 0)));
        return `${Math.round(pct)}%`;
      }

      return "";
    }

    function metaForActivity(activity, item) {
      if (item?.type === "serie") {
        const season = Math.max(0, Number(activity?.payload?.season || 0) || 0);
        const episode = Math.max(0, Number(activity?.payload?.episode || 0) || 0);

        if (season > 0 && episode > 0) {
          return `T${season} · E${episode}`;
        }
      }

      if (item?.type === "pelicula" || item?.type === "game") {
        const historicalProgress = Number(activity?.payload?.progress);

        if (Number.isFinite(historicalProgress)) {
          const pct = Math.max(0, Math.min(100, historicalProgress));
          return `${Math.round(pct)}%`;
        }
      }

      return metaForItem(item);
    }

    if (_isHttp()) {
      const [library, activities] = await Promise.all([
        getLibrary(),
        _getHttpActivities({ limit, filter })
      ]);
      const effectiveActivities = activities.length > 0
        ? activities
        : _buildSyntheticActivitiesFromLibrary(library)
            .filter((entry) => {
              if (filter === "all" || !filter) return true;
              return entry.type === filter;
            });

      if (effectiveActivities.length > 0) {
        return effectiveActivities
          .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
          .slice(0, limit)
          .map((act) => {
            const targetId = _normalizeDataId(act?.targetId);
            const item = library.find((i) => _normalizeDataId(i?.id) === targetId) || null;

            return {
              id: _normalizeDataId(act.id) || `${String(act.type || "activity")}:${targetId}:${String(act.createdAt || "")}`,
              type: act.type,
              label: typeLabel(act.type),
              targetId: targetId || null,
              itemTitle: item?.title || _t("library_item_fallback_title", null, "Contenido"),
              itemMeta: metaForActivity(act, item),
              timeAgo: _formatTimeAgo(act.createdAt)
            };
          });
      }

      const filtered = (library || [])
        .map((item) => {
          const itemId = _normalizeDataId(item?.id);
          const activityState = _getDashboardActivityStatus(item);
          const type = activityState.status === "completed"
            ? "completed"
            : activityState.status === "in_progress"
              ? "progress"
              : null;

          if (!type || !itemId) return null;

          return {
            id: `library:${itemId}`,
            type,
            label: typeLabel(type),
            targetId: itemId,
            itemTitle: item?.title || _t("library_item_fallback_title", null, "Contenido"),
            itemMeta: metaForItem(item),
            timeAgo: formatTimeAgo(item?.lastActivityAt || item?.updatedAt || item?.createdAt || ""),
            createdAt: item?.lastActivityAt || item?.updatedAt || item?.createdAt || ""
          };
        })
        .filter(Boolean)
        .filter((entry) => {
          if (filter === "all" || !filter) return true;
          return entry.type === filter;
        })
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
        .slice(0, limit)
        .map(({ createdAt, ...entry }) => entry);

      return filtered;
    }

    const state = _safeState();
    const activities = Array.isArray(state.activities) ? state.activities : [];
    const library = Array.isArray(state.library) ? state.library : [];

    const filtered = activities
      .filter((a) => MEANINGFUL.has(a.type))
      .filter((a) => {
        if (filter === "all" || !filter) return true;
        return a.type === filter;
      })
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .slice(0, limit)
      .map((act) => {
        const targetId = _normalizeDataId(act?.targetId);
        const item = library.find((i) => _normalizeDataId(i?.id) === targetId) || null;

        return {
          id: _normalizeDataId(act.id) || `${String(act.type || "activity")}:${targetId}:${String(act.createdAt || "")}`,
          type: act.type,
          label: typeLabel(act.type),
          targetId: targetId || null,
          itemTitle: item?.title || _t("library_item_fallback_title", null, "Contenido"),
          itemMeta: metaForActivity(act, item),
          timeAgo: _formatTimeAgo(act.createdAt)
        };
      });

    return filtered;
  }

  // === DASHBOARD HOME: reto mensual ===
  async function getMonthlyChallenge() {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth();

    const end = new Date(year, month + 1, 0, 23, 59, 59);
    const diffMs = end - now;
    const diffD = Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));

    let library = [];
    let state = null;

    if (_isHttp()) {
      library = await getLibrary();
    } else {
      state = _safeState();
      library = state.library || [];
    }

    const fallback = _resolveMonthlyChallengeConfig(month);
    const fallbackGoalId = _normalizeDataId(fallback?.id) || `goal-${year}-${month + 1}`;

    let completedThisMonth = 0;

    if (_isHttp()) {
      const activities = await _getHttpActivities({ filter: "completed" });
      const completedIds = new Set();

      activities.forEach((act) => {
        const targetId = _normalizeDataId(act?.targetId);
        if (!targetId || !act.createdAt) return;

        const activityDate = new Date(act.createdAt);
        if (Number.isNaN(activityDate.getTime())) return;
        if (activityDate.getFullYear() !== year || activityDate.getMonth() !== month) return;

        completedIds.add(targetId);
      });

      library.forEach((item) => {
        if (item.status !== "completed") return;

        const itemId = _normalizeDataId(item?.id);
        const completedAt = item?.lastActivityAt || item?.updatedAt || "";
        const completedDate = completedAt ? new Date(completedAt) : null;

        if (!itemId || !completedDate || Number.isNaN(completedDate.getTime())) return;
        if (completedDate.getFullYear() !== year || completedDate.getMonth() !== month) return;

        completedIds.add(itemId);
      });

      completedThisMonth = completedIds.size;
    } else {
      completedThisMonth = library.filter((item) => {
        if (item.status !== "completed") return false;
        const updatedAt = item.updatedAt ? new Date(item.updatedAt) : null;
        if (!updatedAt || Number.isNaN(updatedAt.getTime())) return false;
        return updatedAt.getFullYear() === year && updatedAt.getMonth() === month;
      }).length;
    }

    return {
      id: fallbackGoalId,
      title: fallback.title,
      description: fallback.description,
      current: Math.min(completedThisMonth, fallback.target),
      target: fallback.target,
      daysRemaining: diffD,
      rewardLabel: fallback.rewardLabel
    };
  }

  // Backlog
  // HOME-09: backlog basado en actividad y consumo registrados.
  function _buildHomeBacklogItems(
    library,
    activities,
    consumptionHistory,
    limit = 4,
    minDays = 5,
    now = new Date()
  ) {
    if (
      !Array.isArray(library) ||
      !Array.isArray(activities) ||
      !Array.isArray(consumptionHistory) ||
      !now ||
      typeof now.getTime !== "function" ||
      !Number.isFinite(now.getTime())
    ) {
      throw new TypeError("invalid_home_backlog");
    }

    const requestedLimit = Number(limit);
    const requestedDays = Number(minDays);

    const safeLimit =
      Number.isSafeInteger(requestedLimit) &&
      requestedLimit > 0
        ? requestedLimit
        : 4;

    const safeMinDays =
      Number.isSafeInteger(requestedDays) &&
      requestedDays >= 0
        ? requestedDays
        : 5;

    const lastActivityMap = new Map();

    const itemTypes = new Map(
      library
        .filter(item => item && _normalizeDataId(item.id))
        .map(item => [
          _normalizeDataId(item.id),
          item.type
        ])
    );

    function validTimestamp(value) {
      if (
        typeof value !== "string" ||
        !value.trim()
      ) {
        return null;
      }

      const time = new Date(value).getTime();

      return Number.isFinite(time) &&
        time <= now.getTime()
          ? time
          : null;
    }

    function remember(itemId, timestamp) {
      const id = _normalizeDataId(itemId);
      const time = validTimestamp(timestamp);

      if (
        !id ||
        !itemTypes.has(id) ||
        time === null
      ) {
        return;
      }

      const previous = lastActivityMap.get(id);

      if (previous === undefined || time > previous) {
        lastActivityMap.set(id, time);
      }
    }

    for (const activity of activities) {
      if (
        !activity ||
        !["progress", "completed"].includes(activity.type) ||
        (activity.targetType &&
          activity.targetType !== "library_item")
      ) {
        continue;
      }

      remember(
        activity.targetId,
        activity.createdAt
      );
    }

    for (const event of consumptionHistory) {
      if (
        !event ||
        typeof event.id !== "string" ||
        !event.id.trim() ||
        itemTypes.get(_normalizeDataId(event.itemId)) !==
          event.contentType
      ) {
        continue;
      }

      const meta = event.meta || {};

      const valid =
        (
          event.contentType === "serie" &&
          event.eventType === "episode_watched" &&
          Number.isSafeInteger(meta.season) &&
          meta.season > 0 &&
          Number.isSafeInteger(meta.episode) &&
          meta.episode > 0
        ) ||
        (
          event.contentType === "book" &&
          (
            event.eventType === "read_completed" ||
            (
              event.eventType === "pages_read" &&
              Number.isSafeInteger(meta.pages) &&
              meta.pages > 0
            )
          )
        ) ||
        (
          event.contentType === "game" &&
          ["played", "completed"].includes(event.eventType)
        ) ||
        (
          event.contentType === "pelicula" &&
          event.eventType === "watched"
        );

      if (!valid) continue;

      remember(
        event.itemId,
        event.occurredAt
      );
    }

    function isActiveLibraryItem(item) {
      const pct = Number(item?.progress ?? 0);
      const status = String(item?.status || "").trim().toLowerCase();
      const type = String(item?.type || "").trim();

      if (!["serie", "book", "game"].includes(type)) {
        return false;
      }

      if (!Number.isFinite(pct) || pct < 0) return false;
      if (pct >= 100 || status === "completed") return false;

      return (
        pct > 0 ||
        status === "in_progress" ||
        status === "watching" ||
        status === "reading" ||
        status === "playing"
      );
    }

    function progressLabelFor(item) {
      const pct = Math.max(0, Math.min(100, Number(item.progress ?? 0)));
      const meta = item.meta || {};

      if (item.type === "serie" && meta) {
        const s = Number(meta.season);
        const e = Number(meta.episode);

        if (
          Number.isSafeInteger(s) && s > 0 &&
          Number.isSafeInteger(e) && e > 0
        ) {
          return `T${s} · E${e}`;
        }
      }

      if (item.type === "book") {
        const pagesRead = Number(meta.pagesRead || 0);
        const totalPages = Number(meta.totalPages || 0);

        if (Number.isFinite(pagesRead) && Number.isFinite(totalPages) && totalPages > 0) {
          return `${Math.max(0, Math.min(totalPages, pagesRead))}/${totalPages} ${_t("home_pages", null, "páginas")}`;
        }
      }

      if (item.type === "game") {
        const hours = Math.max(0, Number(meta.hoursPlayed || 0));

        if (hours > 0 && pct > 0) return `${hours} h · ${pct}%`;
        if (hours > 0) return `${hours} h`;
      }

      return `${pct}% ${_t("library_progress_completed_suffix", null, "completado")}`;
    }

    const candidates = library
      .filter(item => item && isActiveLibraryItem(item))
      .map((item) => {
        const itemId = _normalizeDataId(item?.id);
        if (
          !itemId ||
          typeof item.title !== "string" ||
          !item.title.trim()
        ) {
          return null;
        }

        // La actividad registrada mas reciente prevalece.
        const dates = [
          lastActivityMap.get(itemId),
          validTimestamp(item.lastActivityAt),
          validTimestamp(item.createdAt)
        ].filter(value => Number.isFinite(value));

        // No atribuir una antiguedad ficticia si no hay fecha.
        if (!dates.length) return null;

        const lastDate = Math.max(...dates);

        const days = Math.floor(
          (now.getTime() - lastDate) / 86400000
        );

        if (days < safeMinDays) return null;

        return {
          id: itemId,
          type: item.type,
          title: item.title,
          daysSinceLast: days,
          progressPercent: Math.max(0, Math.min(100, Number(item.progress ?? 0))),
          progressLabel: progressLabelFor(item),
          cover: item.cover || "",
          source: item.source || "",
          externalId: item.externalId || ""
        };
      })
      .filter(Boolean);

    candidates.sort(
      (a, b) =>
        b.daysSinceLast - a.daysSinceLast ||
        a.id.localeCompare(b.id)
    );

    const seenIds = new Set();
    const seenKeys = new Set();

    return candidates.filter(item => {
      if (seenIds.has(item.id)) return false;

      const identity = typeof window !== "undefined"
        ? (
          window.ItemIdentity?.getCanonicalContentKey?.(item) ||
          window.ItemIdentity?.getNormalizedContentKey?.(item) ||
          ""
        )
        : "";

      if (identity && seenKeys.has(identity)) return false;

      seenIds.add(item.id);

      if (identity) seenKeys.add(identity);

      return true;
    }).slice(0, safeLimit);
  }

  async function getBacklogItems(limit = 4, minDays = 5) {
    let library;
    let activities;
    let consumptionHistory;

    if (_isHttp()) {
      const [
        libraryResponse,
        activityResponse,
        historyResponse
      ] = await Promise.all([
        _httpJson("GET", "/library"),
        _httpJson("GET", "/activities"),
        _httpJson("GET", "/consumption-history")
      ]);

      library = Array.isArray(libraryResponse)
        ? libraryResponse
        : libraryResponse?.items;

      activities = Array.isArray(activityResponse)
        ? activityResponse
        : activityResponse?.activities;

      consumptionHistory = Array.isArray(historyResponse)
        ? historyResponse
        : historyResponse?.consumptionHistory;
    } else {
      const state = _safeState();

      library = state.library;
      activities = state.activities ?? [];
      consumptionHistory = state.consumptionHistory ?? [];
    }

    if (
      !Array.isArray(library) ||
      !Array.isArray(activities) ||
      !Array.isArray(consumptionHistory)
    ) {
      throw new Error("invalid_home_backlog_response");
    }

    return _buildHomeBacklogItems(
      library,
      activities,
      consumptionHistory,
      limit,
      minDays
    );
  }

  // === DASHBOARD HOME: sugerencias ===
  async function getSuggestions() {
    if (_isHttp()) {
      return [];
    }

    const state = _safeState();
    const library = state.library || [];
    if (!library.length) return [];

    // Por ahora: coger los 3 primeros como “sugerencias”
    return library
      .slice(0, 3)
      .map((item) => {
        const itemId = _normalizeDataId(item?.id);
        if (!itemId) return null;

        return {
          id: itemId,
          title: item.title,
          note:
            item.status === "watching"
              ? "Serie en progreso."
              : item.status === "reading"
              ? "Lectura en curso."
              : item.status === "playing"
              ? "Partida abierta."
              : "En tu biblioteca."
        };
      })
      .filter(Boolean);
  }

  // === NOTIFICACIONES (dashboard) ===
  async function getNotifications() {
    if (_isHttp()) {
      const res = await _httpJson("GET", "/notifications");
      const list = Array.isArray(res?.notifications)
        ? res.notifications
        : Array.isArray(res)
          ? res
          : [];
      return _cloneCollection(_normalizeNotificationsList(list));
    }

    const state = _safeState();
    state.notifications = _normalizeNotificationsList(state.notifications);
    return _cloneCollection(state.notifications);
  }

  async function dismissNotification(notificationId) {
    if (_isHttp()) {
      const targetNotificationId = _normalizeNotificationId(notificationId);
      if (!targetNotificationId) {
        return { ok: false, reason: "missing_id" };
      }

      await _httpJson("DELETE", `/notifications/${encodeURIComponent(targetNotificationId)}`);
      _emitDataChanged({
        kind: "notifications",
        action: "dismiss",
        notificationId: targetNotificationId
      });
      return { ok: true };
    }

    const targetNotificationId = _normalizeNotificationId(notificationId);
    if (!targetNotificationId) {
      return { ok: false, reason: "missing_id" };
    }

    const state = _safeState();
    state.notifications = _normalizeNotificationsList(state.notifications).filter(
      (n) => _normalizeNotificationId(n.id) !== targetNotificationId
    );

    if (typeof FakeBackend !== "undefined") {
      FakeBackend.saveState(state);
      _emitDataChanged({
        kind: "notifications",
        action: "dismiss",
        notificationId: targetNotificationId
      });
    }

    return { ok: true };
  }

  async function clearNotifications() {
    if (_isHttp()) {
      await _httpJson("DELETE", "/notifications");
      _emitDataChanged({ kind: "notifications", action: "clear_all" });
      return { ok: true };
    }

    const state = _safeState();
    state.notifications = [];

    if (typeof FakeBackend !== "undefined") {
      FakeBackend.saveState(state);
      _emitDataChanged({ kind: "notifications", action: "clear_all" });
    }

    return { ok: true };
  }

  async function setNotifications(nextList = []) {
    if (_isHttp()) {
      const safeList = _normalizeNotificationsList(nextList);
      const res = await _httpJson("PUT", "/notifications", {
        notifications: safeList
      });
      const list = Array.isArray(res?.notifications)
        ? _normalizeNotificationsList(res.notifications)
        : safeList;

      _emitDataChanged({ kind: "notifications", action: "set_all" });
      return { ok: true, count: list.length };
    }

    const state = _safeState();
    state.notifications = _normalizeNotificationsList(nextList);

    if (typeof FakeBackend !== "undefined") {
      FakeBackend.saveState(state);
      _emitDataChanged({ kind: "notifications", action: "set_all" });
    }

    return { ok: true, count: state.notifications.length };
  }

  // === DASHBOARD HOME: "Continúa donde lo dejaste" ===
  async function getContinueWatchingItems() {
    const library = await getLibrary();

    function progressLabelFor(item) {
      const pct = item.progress ?? 0;

      if (pct >= 100) {
        return _completedLabelForType(item.type);
      }

      if (item.type === "serie" && item.meta) {
        const s = item.meta.season || 1;
        const e = item.meta.episode || 1;
        return `T${s} · E${e} · ${pct}%`;
      }

      if (item.type === "book" && item.meta?.pagesRead && item.meta?.totalPages) {
        return `${item.meta.pagesRead}/${item.meta.totalPages} ${_t("home_pages", null, "páginas")}`;
      }

      if (item.type === "game") {
        return `${pct}% ${_t("library_progress_completed_suffix", null, "completado")}`;
      }

      return `${pct}% ${_t("library_progress_completed_suffix", null, "completado")}`;
    }

    return library.map((item) => {
      const itemId = _normalizeDataId(item?.id);
      const pct = Number(item.progress ?? 0);

      const status =
        (pct >= 100 || item.status === "completed")
          ? "completed"
          : (pct <= 0)
            ? "not_started"
            : "in_progress";

      if (!itemId) return null;

      return {
        id: itemId,
        type: item.type,
        title: item.title,
        status,
        progressPercent: pct,
        progressLabel: progressLabelFor(item),
        lastActivityAt: item.lastActivityAt || item.updatedAt || item.createdAt,
        platform: item.meta?.platform || null,
        cover: item.cover || null
      };
    }).filter(Boolean);
  }

  async function applyQuickProgress(
    itemId,
    { includeUndoReceipt = false } = {}
  ) {

    if (itemId == null) {
      return { ok: false, reason: "missing_id" };
    }

    const targetId = _normalizeDataId(itemId);
    if (!targetId) {
      return { ok: false, reason: "missing_id" };
    }

    const item = await getLibraryItemById(targetId);

    if (!item) {
      return { ok: false, reason: "item_not_found" };
    }

    const now = new Date();

    const previousActivity = Date.parse(
      item.lastActivityAt ||
      item.updatedAt ||
      item.createdAt ||
      ""
    );

    const daysSinceLast = Number.isFinite(previousActivity)
      ? Math.max(
          0,
          Math.floor((now.getTime() - previousActivity) / 86400000)
        )
      : 0;

    const prevProgress = Number(item.progress || 0);
    const seriesPatch = item.type === "serie"
      ? _buildSeriesQuickProgressPatch(item)
      : null;
    let nextProgress = seriesPatch ? seriesPatch.progress : prevProgress;
    let meta = seriesPatch ? seriesPatch.meta : { ...(item.meta || {}) };
    let nextStatus = seriesPatch ? seriesPatch.status : item.status;
    let deltaLabel = seriesPatch?.deltaLabel || "";
    let absoluteBookProgress = false;

    switch (item.type) {

      case "serie":
        if (!seriesPatch) {
          nextProgress = Math.min(100, prevProgress + 5);
          deltaLabel = `${Math.round(nextProgress)}%`;
        }
        break;

      case "pelicula":
        nextProgress = Math.min(100, prevProgress + 10);
        deltaLabel = `${Math.round(nextProgress)}%`;
        break;

      case "book":

        const total = Number(meta.totalPages || 0);
        const prevPages = Number(meta.pagesRead || 0);

        if (Number.isSafeInteger(total) && total > 0 &&
            Number.isSafeInteger(prevPages) && prevPages >= 0 &&
            prevPages <= total) {
          const nextPages = prevPages + Math.min(20, total - prevPages);
          meta.pagesRead = nextPages;
          meta.totalPages = total;
          nextProgress = (nextPages / total) * 100;
          nextStatus = nextPages === total ? "completed" : "reading";
          absoluteBookProgress = true;
          deltaLabel = `${nextPages}/${total} ${_t("library_pages", null, "páginas")}`;
        } else {
          nextProgress = Math.min(100, prevProgress + 5);
          deltaLabel = `${Math.round(nextProgress)}%`;
        }

        break;

      case "game":
        nextProgress = Math.min(100, prevProgress + 5);
        deltaLabel = `${Math.round(nextProgress)}%`;
        break;

      default:
        nextProgress = Math.min(100, prevProgress + 5);
        deltaLabel = `${Math.round(nextProgress)}%`;
    }

    const justCompleted = seriesPatch
      ? seriesPatch.justCompleted
      : prevProgress < 100 && nextProgress >= 100;

    const updatedItem = {
      ...item,
      status: nextStatus,
      progress: nextProgress,
      meta,
      ...(seriesPatch?.activityPayload ? { activityPayload: seriesPatch.activityPayload } : {})
    };

    if (absoluteBookProgress) {
      delete updatedItem.consumptionPayload;
      updatedItem.bookProgressMode = "absolute";
      updatedItem.expectedUpdatedAt = item.updatedAt;
      updatedItem.lastActivityAt = now.toISOString();
    }

    if (includeUndoReceipt === true) {
      updatedItem.includeUndoReceipt = true;
      updatedItem.expectedUpdatedAt = item.updatedAt;

      // No heredar la fecha de una actividad anterior.
      updatedItem.lastActivityAt = now.toISOString();
    }

    const result = await updateLibraryItem(updatedItem, { logActivity: true });
    if (!result?.ok) {
      return result || { ok: false, reason: "update_failed" };
    }

    return {
      ok: true,
      itemId: targetId,
      prevProgress,
      nextProgress,
      justCompleted,
      deltaLabel: justCompleted ? _t("library_status_completed", null, "Completado") : deltaLabel,
      ...(includeUndoReceipt === true ? {
        daysSinceLast,
        ...(result.undoToken ? {
          undoToken: result.undoToken
        } : {})
      } : {})
    };

  }

  return {
    login,
    register,
    confirmEmailVerification,
    requestPasswordReset,
    confirmPasswordReset,
    logout,
    // transport (local/http)
    setTransport,
    setBaseUrl,
    getTransportInfo,
    getCurrentSession,
    getCommunityUsers,
    getCommunityProfile,
    updateCommunityFollowing,
    blockCommunityUser,
    // perfil
    getUser,
    updateUser,
    getUserPrivacy,
    updateUserPrivacy,
    getModeratorAccess,
    getModerationReports,
    decideModerationReport,
    getBlockedUsers,
    unblockUser,
    getFollowRequests,
    getListInvites,
    getListMembers,
    acceptListInvite,
    rejectListInvite,
    inviteListMember,
    createListLinkInvite,
    revokeListLinkInvite,
    acceptListLinkInvite,
    removeListMember,
    leaveCollaborativeList,
    acceptFollowRequest,
    rejectFollowRequest,
    getRecommendations,
    getHomeRecommendations,
    getHomeRecentActivity,
    resolveRecommendation,
    getUserFavorites,
    addUserFavorite,
    replaceUserFavorite,
    moveUserFavorite,
    removeUserFavorite,
    getUserPreferences,
    setUserTheme,
    setUserLanguage,
    // explorar
    getExploreFeed,
    getExploreDismissed,
    getHomeTrendingLibrary,
    getHomeWeeklyTrending,
    getWeeklyFeaturedExploreFeed,
    dismissExploreItem,
    clearExploreDismissed,
    getListsCountByLibraryMatch,
    getExploreUIState,
    setExploreUIState,
    getExploreItemDetail,
    getExploreItemSeasonDetail,
    getListsCountMapByLibraryKey,
    getLibraryUIState,
    setLibraryUIState,
    getListsUIState,
    setListsUIState,
    getHomeOnboardingState,
    skipHomeOnboarding,
    getHomeOnboardingSteps,
    getWhatsNewUIState,
    markWhatsNewSeen,
    // listas
    getLists,
    getListsForNavigation,
    getListsContainingItem,
    createList,
    createListPoll,
    voteListPoll,
    closeListPoll,
    getListPollResults,
    updateList,
    deleteList,
    addLibraryItemToList,
    removeLibraryItemFromList,
    setLists,
    getRecentActivitiesDetailed,
    // libreria
    createLibraryItem,
    previewLibraryImport,
    confirmLibraryImport,
    getLibrary,
    getLibraryItemById,
    getLibraryItemActivities,
    updateLibraryItem,
    undoLibraryUpdate,
    deleteLibraryItem,
    restoreLibraryItem,
    // dashboard
    getHomeStats,
    getHomeConsistencyStats,
    getHomeSeriesNews,
    getHomeWeeklyConsumptionStats,
    getLastActivityDetailed,
    getMonthlyChallenge,
    getSuggestions,
    getContinueWatchingItems,
    getBacklogItems,

    // notificaciones
    getNotifications,
    dismissNotification,
    clearNotifications,
    setNotifications,
    addNotification,

    // acciones
    completeLibraryItem,
    resumeLibraryItem,
    progressLibraryItem,
    applyQuickProgress,
    undoActivitiesForItemSince,
    getConsumptionHistory,
    setSeriesEpisodeWatched,
    setSeriesSeasonWatched,
    getSeriesConsumptionSummary,
    addConsumptionHistoryEvent,
    undoConsumptionHistoryForItemSince,
    getOpinions,
    saveOpinion,
    deleteOpinion,
    maybeNotifyStreak
  };
})();

// Exponer el cliente para los inicializadores del navegador.
window.ApiClient = ApiClient;
