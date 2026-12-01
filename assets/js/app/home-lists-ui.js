// Helpers globales (no sobrescribir si ya existen)
window.$ = window.$ || ((sel) => document.querySelector(sel));
window.$all = window.$all || ((sel) => document.querySelectorAll(sel));

// Labels globales (no sobrescribir si ya existen)
window.TYPE_LABELS = window.TYPE_LABELS || {
  serie: () => window.I18n.t("home_type_series"),
  pelicula: () => window.I18n.t("home_type_movie"),
  book: () => window.I18n.t("home_type_book"),
  game: () => window.I18n.t("home_type_game")
};

window.typeLabel = window.typeLabel || ((t) => {
  const i18n = window.I18n;
  const map = {
    serie: "home_type_series",
    pelicula: "home_type_movie",
    book: "home_type_book",
    game: "home_type_game"
  };
  return i18n.t(map[t]) || window.TYPE_LABELS[t]?.() || i18n.t("lists_type_content");
});

function assertHomeMutationOk(result, fallbackReason = "mutation_failed") {
  if (result && result.ok !== false) return result;
  throw new Error(result?.reason || result?.error || fallbackReason);
}

function _normalizeHomeItemId(value) {
  return String(value ?? "").trim();
}

function _getHomeSafeItemId(value) {
  const normalizedItemId = _normalizeHomeItemId(value);
  if (!normalizedItemId) return "";
  return (window.CSS && CSS.escape) ? CSS.escape(normalizedItemId) : normalizedItemId;
}

// Meta visible (serie/libro/otros) para cards del Home
function formatMetaLine(item) {
  const type = item?.type || "";
  const meta = item?.meta || {};
  const t = window.I18n?.t?.bind(window.I18n) || ((key) => key);

  if (type === "serie") {
    const s = Number(meta.season || 0);
    const e = Number(meta.episode || 0);
    if (s > 0 && e > 0) return `T${s} · E${e}`;
    return "";
  }

  if (type === "book") {
    const read = Number(meta.pagesRead || 0);
    const total = Number(meta.totalPages || 0);
    if (total > 0) return `${read} / ${total} ${t("home_pages")}`;
    return "";
  }

  if (type === "pelicula") {
    return "";
  }

  if (type === "game") {
    const hours = Math.max(0, Number(meta.hoursPlayed || 0));
    return hours > 0 ? `${hours} h` : "";
  }

  return "";
}

// ===== HOME DASHBOARD RENDER (usando ApiClient) =====
function formatMinutesLabel(totalMinutes) {
  const m = totalMinutes || 0;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  const t = window.I18n?.t?.bind(window.I18n) || ((key) => key);
  if (!h) return `${rest} ${t("home_minutes_short")}`;
  if (!rest) return `${h} ${t("home_hours_short")}`;
  return `${h}${t("home_hours_short")} ${rest}${t("home_minutes_compact_short")}`;
}

function getWeekdayLabelEs(date = new Date()) {
  const t = window.I18n?.t?.bind(window.I18n) || ((key) => key);
  const dias = [
    t("home_weekday_sunday"),
    t("home_weekday_monday"),
    t("home_weekday_tuesday"),
    t("home_weekday_wednesday"),
    t("home_weekday_thursday"),
    t("home_weekday_friday"),
    t("home_weekday_saturday")
  ];
  return dias[date.getDay()];
}

// HOME-01: fecha y saludo segun hora local e idioma activo.
function updateHomeGreeting(date = new Date()) {
  const lang = window.I18n?.getLang?.() === "en" ? "en" : "es";
  const welcomeDayLabel = $("#welcomeDayLabel");
  const greeting = $("#welcomeGreeting");
  const hour = date.getHours();
  const key = hour >= 6 && hour < 12
    ? "home_greeting_morning"
    : hour >= 12 && hour < 20
      ? "home_greeting_afternoon"
      : "home_greeting_evening";

  if (welcomeDayLabel) {
    welcomeDayLabel.textContent = new Intl.DateTimeFormat(
      lang === "en" ? "en-GB" : "es-ES",
      { weekday: "long", day: "numeric", month: "long", year: "numeric" }
    ).format(date);
  }
  if (greeting) {
    greeting.setAttribute("data-i18n", key);
    greeting.textContent = window.I18n.t(key);
  }
}

// Utiliza la misma cuenta real que las metricas; nunca deduce cero de una carga.
function updateHomeGreetingSummary(stats) {
  const subtitleEl = $("#welcomeSubtitle");
  const welcomeInProgress = $("#welcomeInProgress");
  const validCount = value => Number.isSafeInteger(value) && value >= 0;
  const count = stats?.inProgressCount;
  const completed = stats?.completedToday;
  if (welcomeInProgress) {
    welcomeInProgress.textContent = validCount(count) ? String(count) : "";
  }
  if (!subtitleEl) return;
  subtitleEl.textContent = "";
  if (!validCount(count)) return;

  const t = key => window.I18n.t(key);
  const completion = validCount(completed) && completed > 0
    ? t(completed === 1 ? "home_greeting_completed_single" : "home_greeting_completed_plural")
        .replace("{count}", String(completed))
    : "";
  if (count === 0) {
    subtitleEl.textContent = completion || t("home_welcome_subtitle_empty");
    return;
  }
  // HTML procede exclusivamente de traducciones incluidas en el codigo.
  // El unico valor interpolado es un entero no negativo validado.
  subtitleEl.innerHTML = t(count === 1 ? "home_welcome_subtitle_single" : "home_welcome_subtitle_plural")
    .replace("{count}", String(count));
  if (completion) subtitleEl.append(". " + completion);
}

// Icono del botón de última actividad para cuentas sin progreso.
function getCheckIconSvg() {
  return `
    <svg width="16" height="16" viewBox="0 0 24 24"
      fill="none" stroke="currentColor" stroke-width="2.4"
      stroke-linecap="round" stroke-linejoin="round"
      aria-hidden="true">
      <path d="M20 6 9 17l-5-5"></path>
    </svg>
  `;
}


// Navegacion accesible de Ultima actividad.
// Los listeners consultan siempre los datos de la tarjeta actual.
function updateLastActivityNavigation(activity) {
  const card = document.querySelector(".last-activity-card");
  const openBtn = document.getElementById(
    "btnOpenLastActivityLibrary"
  );

  const itemId = _normalizeHomeItemId(activity?.id);
  const title = String(activity?.title ?? "").trim();

  if (openBtn) {
    openBtn.disabled = !itemId || !card;
  }

  if (!card) return;

  card.classList.toggle("is-clickable", Boolean(itemId));
  card.classList.toggle("is-empty", !itemId);

  // La tarjeta deja de ser un boton que contiene otro boton.
  card.removeAttribute("role");
  card.removeAttribute("tabindex");
  card.removeAttribute("aria-label");

  card.dataset.itemId = itemId;
  card.dataset.itemTitle = itemId ? title : "";

  if (card.__quackerBound) return;

  const goToLibrary = () => {
    const currentId = _normalizeHomeItemId(card.dataset.itemId);
    const currentTitle = String(
      card.dataset.itemTitle ?? ""
    ).trim();

    if (!currentId) return;

    if (window.Router && typeof window.Router.showView === "function") {
      window.Router.showView("library");
    } else {
      document.querySelector(
        '.nav-item-btn[data-view="library"]'
      )?.click();
    }

    window.setTimeout(() => {
      if (window.LibraryUI &&
          typeof window.LibraryUI.setSearchTerm === "function") {
        window.LibraryUI.setSearchTerm(currentTitle);
      } else {
        const global = document.getElementById("globalSearch");
        if (global) global.value = currentTitle;
      }

      const target = Array.from(
        document.querySelectorAll(".lib-card[data-id]")
      ).find(node => (
        _normalizeHomeItemId(node.dataset.id) === currentId
      ));

      if (target) {
        target.scrollIntoView({ behavior: "smooth", block: "center" });
        target.classList.add("is-highlight");

        window.setTimeout(
          () => target.classList.remove("is-highlight"),
          900
        );
      }
    }, 60);
  };

  card.addEventListener("click", event => {
    const button = event.target?.closest?.("button");

    // El boton de progreso y otros controles no navegan.
    if (button && button.id !== "btnOpenLastActivityLibrary") {
      return;
    }

    if (button?.disabled) return;

    goToLibrary();
  });

  // El boton nativo genera click con Enter y Espacio.
  // No se interceptan las teclas de otros controles.
  card.__quackerBound = true;
}

function setHomeDashboardLoading(isLoading) {
  if (isLoading) {
    updateLastActivityNavigation(null);
    updateHomeGreeting();
    updateHomeGreetingSummary(null);
  }
  const t = window.I18n?.t?.bind(window.I18n) || ((key) => key);
  const homeView = document.getElementById("view-home");
  if (homeView) {
    homeView.classList.toggle("is-loading", isLoading);
    homeView.setAttribute("aria-busy", isLoading ? "true" : "false");
  }

  // Solo finalizar la carga global.
  // Los refrescos posteriores no vuelven a activarla.
  if (!isLoading) {
    const skeleton = document.getElementById("ds09HomeSkeleton");

    if (skeleton) skeleton.hidden = true;
  }

  const markBtn = document.querySelector("#btnMarkLastActivity");
  if (markBtn && isLoading) {
    markBtn.dataset.itemId = "";
    markBtn.innerHTML = t("home_loading");
    markBtn.disabled = true;
    markBtn.classList.remove("completed");
  }

  const backlogContainer = $("#backlogList");
  if (
    backlogContainer &&
    isLoading &&
    !backlogContainer.innerHTML?.trim()
  ) {
    backlogContainer.innerHTML = `
      <article class="home-empty-card home-empty-card--compact" aria-live="polite">
        <h3>${t("home_backlog_loading_title")}</h3>
        <p>${t("home_backlog_loading_text")}</p>
      </article>
    `;
  }

  if (!isLoading) return;

  const textTargets = [
    ["#metricWeeklyTime", t("home_loading")],
    ["#metricInProgress", "…"],
    ["#metricCompletedYear", "…"],
    ["#lastActivityTitle", t("home_last_activity_loading_title")],
    ["#lastActivityMeta", t("home_last_activity_loading_text")],
    ["#lastActivityTime", ""],
    ["#lastActivityProgressLabel", ""],
    ["#challengeTitle", t("home_challenge_loading_title")],
    ["#challengeDescription", t("home_challenge_loading_text")]
  ];

  textTargets.forEach(([selector, value]) => {
    const el = $(selector);
    if (el) el.textContent = value;
  });

  const lastActivityBar = $("#lastActivityProgressFill");
  if (lastActivityBar) lastActivityBar.value = 0;

  const challengeBar = $("#challengeProgressFill");
  if (challengeBar) challengeBar.value = 0;
}

function setHomeDashboardError(hasError) {
  const t = window.I18n?.t?.bind(window.I18n) || ((key) => key);
  const errorState = document.getElementById("homeDashboardError");

  if (errorState) errorState.hidden = !hasError;
  if (!hasError) return;

  updateLastActivityNavigation(null);
  updateHomeGreetingSummary(null);

  const metricTargets = [
    "#metricWeeklyTime",
    "#metricInProgress",
    "#metricCompletedYear"
  ];

  metricTargets.forEach((selector) => {
    const el = $(selector);
    if (el) el.textContent = "–";
  });

  const lastActivityTitle = $("#lastActivityTitle");
  const lastActivityMeta = $("#lastActivityMeta");
  const challengeTitle = $("#challengeTitle");
  const challengeDescription = $("#challengeDescription");

  if (lastActivityTitle) {
    lastActivityTitle.textContent = t("home_dashboard_error_title");
  }

  if (lastActivityMeta) {
    lastActivityMeta.textContent = t("home_dashboard_error_text");
  }

  if (challengeTitle) {
    challengeTitle.textContent = t("home_dashboard_error_title");
  }

  if (challengeDescription) {
    challengeDescription.textContent = t("home_dashboard_error_text");
  }

  const backlogContainer = $("#backlogList");
  if (backlogContainer) {
    backlogContainer.innerHTML = `
      <article class="home-empty-card home-empty-card--compact" aria-live="polite">
        <h3>${t("home_dashboard_error_title")}</h3>
        <p>${t("home_dashboard_error_text")}</p>
      </article>
    `;
  }
}

function _normalizeHomeCoverUrl(value) {
  const url = String(value || "").trim();
  if (!url || /[\u0000-\u001f]/.test(url)) return "";

  if (/^\/api\/library\/[^/?#]+\/legacy-cover$/.test(url)) {
    return url;
  }

  return /^https:\/\//i.test(url) ? url : "";
}

function _escapeHomeAttribute(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

// HOME-04C: panel semanal de consumo real.
// HOME-06B: novedades personalizadas desde Biblioteca.
// HOME-08: historial compacto, sin actividad sintetica.
let homeRecentActivityGeneration = 0;

function selectHomeRecentActivity(data) {
  if (!Array.isArray(data?.activities)) {
    throw new TypeError("invalid_home_recent_activity");
  }

  const seen = new Set();
  const rows = [];

  for (const entry of data.activities) {
    if (
      !entry ||
      typeof entry.id !== "string" ||
      !entry.id.trim() ||
      typeof entry.itemTitle !== "string" ||
      !entry.itemTitle.trim() ||
      !["progress", "completed"].includes(entry.type) ||
      !["serie", "pelicula", "book", "game"]
        .includes(entry.contentType) ||
      typeof entry.createdAt !== "string" ||
      !Number.isFinite(new Date(entry.createdAt).getTime())
    ) {
      continue;
    }

    if (seen.has(entry.id)) continue;

    seen.add(entry.id);
    rows.push(entry);
  }

  return rows
    .sort(
      (a, b) =>
        new Date(b.createdAt).getTime() -
        new Date(a.createdAt).getTime() ||
        a.id.localeCompare(b.id)
    )
    .slice(0, 4);
}

function formatHomeRecentActivityTime(
  timestamp,
  locale,
  now = new Date()
) {
  const date = new Date(timestamp);
  const elapsed = now.getTime() - date.getTime();

  if (
    !Number.isFinite(elapsed) ||
    elapsed < 0
  ) {
    return "—";
  }

  const formatter = new Intl.RelativeTimeFormat(
    locale,
    { numeric: "auto" }
  );

  const minutes = Math.floor(elapsed / 60000);

  if (minutes < 60) {
    return formatter.format(-minutes, "minute");
  }

  const hours = Math.floor(elapsed / 3600000);

  if (hours < 24) {
    return formatter.format(-hours, "hour");
  }

  const days = Math.floor(elapsed / 86400000);

  if (days < 7) {
    return formatter.format(-days, "day");
  }

  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    year: "numeric"
  }).format(date);
}

function createHomeRecentActivityRow(
  templateRow,
  entry,
  locale,
  now = new Date()
) {
  const row = templateRow.cloneNode(true);
  const t = key => window.I18n.t(key);

  row.dataset.contentType = entry.contentType;

  const icon = row.querySelector(
    "[data-ds09-activity-icon]"
  );

  const title = row.querySelector(
    "[data-ds09-activity-title]"
  );

  const meta = row.querySelector(
    "[data-ds09-activity-meta]"
  );

  const time = row.querySelector(
    "[data-ds09-activity-time]"
  );

  const marker = document.createElement("span");

  marker.className = "ds09-activity-type-marker";

  const labels = {
    serie: "TV",
    pelicula: "P",
    book: "L",
    game: "J"
  };

  const englishLabels = {
    serie: "TV",
    pelicula: "M",
    book: "B",
    game: "G"
  };

  marker.textContent = (
    locale === "en-GB" ? englishLabels : labels
  )[entry.contentType];

  icon.replaceChildren(marker);

  title.textContent = entry.itemTitle;

  const parts = [
    t(
      entry.type === "completed"
        ? "home_last_activity_button_completed"
        : "home_recent_progress"
    )
  ];

  if (
    entry.contentType === "serie" &&
    Number.isSafeInteger(entry.season) &&
    entry.season > 0 &&
    Number.isSafeInteger(entry.episode) &&
    entry.episode > 0
  ) {
    parts.push(
      t("home_news_episode")
        .replace("{season}", String(entry.season))
        .replace("{episode}", String(entry.episode))
    );
  } else if (
    typeof entry.progress === "number" &&
    Number.isFinite(entry.progress) &&
    entry.progress >= 0 &&
    entry.progress <= 100
  ) {
    parts.push(
      new Intl.NumberFormat(locale, {
        maximumFractionDigits: 1
      }).format(entry.progress) + "%"
    );
  }

  meta.textContent = parts.join(" · ");

  time.textContent = formatHomeRecentActivityTime(
    entry.createdAt,
    locale,
    now
  );

  time.title = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short"
  }).format(new Date(entry.createdAt));

  return row;
}

function ensureHomeRecentActivityPanel() {
  const mount = document.getElementById(
    "ds09HomeRecentActivityMount"
  );

  const template = document.getElementById(
    "ds09HomeRecentActivityTemplate"
  );

  if (!mount || !template?.content) return null;

  const templateRow = template.content.querySelector(
    ".ds09-social-row"
  );

  if (!templateRow) return null;

  let panel = mount.querySelector(".ds09-social-panel");

  if (!panel) {
    const fragment = template.content.cloneNode(true);

    panel = fragment.querySelector(".ds09-social-panel");

    const list = panel?.querySelector(".ds09-social-list");

    const action = panel?.querySelector(
      "[data-ds09-activity-action]"
    );

    if (!panel || !list || !action) return null;

    list.replaceChildren();

    const button = document.createElement("button");

    button.type = "button";
    button.className =
      "ds09-social-action ds09-activity-view-all";

    button.addEventListener("click", () => {
      __openActivityModal();
    });

    action.replaceWith(button);

    const feedback = document.createElement("p");

    feedback.className = "ds09-activity-feedback";
    feedback.setAttribute("role", "status");
    feedback.setAttribute("aria-live", "polite");
    feedback.setAttribute("tabindex", "-1");

    const retry = document.createElement("button");

    retry.type = "button";
    retry.className = "ds09-activity-retry";
    retry.hidden = true;

    retry.addEventListener("click", () => {
      void refreshHomeRecentActivity();
    });

    panel.append(feedback, retry);
    mount.replaceChildren(fragment);
  }

  mount.hidden = false;

  return {
    panel,
    templateRow,
    list: panel.querySelector(".ds09-social-list"),
    button: panel.querySelector(".ds09-activity-view-all"),
    feedback: panel.querySelector(".ds09-activity-feedback"),
    retry: panel.querySelector(".ds09-activity-retry")
  };
}

function renderHomeRecentActivity(data, state = "ready") {
  const elements = ensureHomeRecentActivityPanel();

  if (!elements) return;

  const {
    panel,
    templateRow,
    list,
    button,
    feedback,
    retry
  } = elements;

  const t = key => window.I18n.t(key);

  const locale = window.I18n?.getLang?.() === "en"
    ? "en-GB"
    : "es-ES";

  panel.querySelector("h3").textContent =
    t("home_ds09_recent_activity_title");

  button.textContent = t("home_recent_view_all");

  button.setAttribute(
    "aria-label",
    t("home_last_activity_view_all")
  );

  retry.textContent = t("home_activity_error_cta");

  let rows = [];

  if (state === "ready") {
    try {
      rows = selectHomeRecentActivity(data);
    } catch (_) {
      state = "error";
    }
  }

  const fragment = document.createDocumentFragment();

  const now = new Date();

  if (state === "ready") {
    for (const entry of rows) {
      fragment.append(
        createHomeRecentActivityRow(
          templateRow,
          entry,
          locale,
          now
        )
      );
    }
  }

  const hadFocus = document.activeElement === retry;

  panel.setAttribute(
    "aria-busy",
    state === "loading" ? "true" : "false"
  );

  list.replaceChildren(fragment);
  list.hidden = rows.length === 0;

  retry.hidden = state !== "error";

  if (state === "loading") {
    feedback.textContent = t("home_loading");
  } else if (state === "error") {
    feedback.textContent = t("home_activity_error_title");
  } else if (!rows.length) {
    feedback.textContent = t("home_activity_empty_text");
  } else {
    feedback.textContent = "";
  }

  if (hadFocus) {
    button.focus({ preventScroll: true });
  }
}

async function refreshHomeRecentActivity() {
  if (
    !document.getElementById(
      "ds09HomeRecentActivityMount"
    )
  ) {
    return;
  }

  const generation = ++homeRecentActivityGeneration;

  renderHomeRecentActivity(null, "loading");

  try {
    const data = await ApiClient.getHomeRecentActivity();

    if (generation !== homeRecentActivityGeneration) return;

    renderHomeRecentActivity(data);
  } catch (_) {
    if (generation !== homeRecentActivityGeneration) return;

    renderHomeRecentActivity(null, "error");
  }
}

// HOME-07B: recomendaciones pendientes reales.
let homeRecommendationsGeneration = 0;

const homeRecommendationActions = new Set();

function selectHomeRecommendations(data) {
  if (
    !data ||
    typeof data.supported !== "boolean" ||
    !Array.isArray(data.recommendations)
  ) {
    throw new TypeError("invalid_home_recommendations");
  }

  if (!data.supported) {
    return {
      supported: false,
      rows: [],
      total: 0
    };
  }

  const seen = new Set();
  const entries = [];

  for (const entry of data.recommendations) {
    if (
      !entry ||
      typeof entry.id !== "string" ||
      !entry.id.trim() ||
      typeof entry.title !== "string" ||
      !entry.title.trim() ||
      typeof entry.sender?.username !== "string" ||
      !entry.sender.username.trim() ||
      !["serie", "pelicula", "book", "game"]
        .includes(entry.contentType) ||
      typeof entry.createdAt !== "string" ||
      !Number.isFinite(new Date(entry.createdAt).getTime())
    ) {
      continue;
    }

    const id = entry.id.trim();

    if (seen.has(id)) continue;

    seen.add(id);

    entries.push({
      ...entry,
      id
    });
  }

  entries.sort(
    (a, b) =>
      new Date(b.createdAt).getTime() -
      new Date(a.createdAt).getTime() ||
      a.id.localeCompare(b.id)
  );

  return {
    supported: true,
    rows: entries.slice(0, 3),
    total: entries.length
  };
}

async function addHomeRecommendation(id, button) {
  if (
    typeof id !== "string" ||
    !id.trim() ||
    !button ||
    button.disabled ||
    homeRecommendationActions.has(id)
  ) {
    return false;
  }

  homeRecommendationActions.add(id);
  button.disabled = true;

  const t = key => window.I18n.t(key);

  let success = false;

  try {
    const result = await ApiClient.resolveRecommendation(
      id,
      "added"
    );

    if (
      result?.recommendation?.id !== id ||
      result.recommendation.status !== "added" ||
      !result.item?.id
    ) {
      throw new Error("invalid_recommendation_result");
    }

    success = true;

    window.toast?.({
      title: t("home_rec_added"),
      type: "success"
    });
  } catch (_) {
    window.toast?.({
      title: t("home_rec_add_error"),
      type: "error"
    });
  } finally {
    homeRecommendationActions.delete(id);
    button.disabled = false;

    // El servidor es la fuente de verdad.
    // Tambien refrescar ante un 404, conflicto o bloqueo.
    if (
      document.querySelector("#view-home")
        ?.classList.contains("is-active")
    ) {
      await refreshHomeRecommendations();
    }
  }

  return success;
}

function createHomeRecommendationRow(templateRow, entry) {
  const row = templateRow.cloneNode(true);

  const t = key => window.I18n.t(key);

  const cover = row.querySelector("[data-ds09-rec-avatar]");
  const sender = row.querySelector("[data-ds09-rec-sender]");
  const title = row.querySelector("[data-ds09-rec-title]");
  const message = row.querySelector("[data-ds09-rec-message]");
  const action = row.querySelector("[data-ds09-rec-action]");

  const senderName =
    typeof entry.sender.name === "string" &&
    entry.sender.name.trim()
      ? entry.sender.name.trim()
      : `@${entry.sender.username}`;

  sender.textContent = t("home_rec_from")
    .replace("{name}", () => senderName);

  title.textContent = entry.title;

  message.textContent = typeof entry.message === "string"
    ? entry.message
    : "";

  message.hidden = !message.textContent.trim();

  function showFallback() {
    const fallback = document.createElement("span");

    fallback.className = "ds09-rec-cover-fallback";
    fallback.textContent =
      Array.from(entry.title.trim())[0]?.toUpperCase() || "•";

    cover.replaceChildren(fallback);
  }

  const coverUrl = _normalizeHomeCoverUrl(entry.cover);

  if (coverUrl) {
    const image = document.createElement("img");

    image.alt = "";
    image.loading = "lazy";
    image.decoding = "async";

    image.addEventListener(
      "error",
      showFallback,
      { once: true }
    );

    image.src = coverUrl;

    cover.replaceChildren(image);
  } else {
    showFallback();
  }

  const button = document.createElement("button");

  button.type = "button";
  button.className = "ds09-social-action ds09-rec-add-button";

  button.setAttribute("data-ds09-rec-action", "");

  button.textContent = t("home_rec_add");

  button.setAttribute(
    "aria-label",
    `${t("home_rec_add")}: ${entry.title}`
  );

  button.disabled = homeRecommendationActions.has(entry.id);

  button.addEventListener("click", () => {
    void addHomeRecommendation(entry.id, button);
  });

  action.replaceWith(button);

  return row;
}

function ensureHomeRecommendationsPanel() {
  const mount = document.getElementById(
    "ds09HomeRecommendationsMount"
  );

  const template = document.getElementById(
    "ds09HomeRecommendationsTemplate"
  );

  if (!mount || !template?.content) return null;

  const templateRow = template.content.querySelector(
    ".ds09-social-row"
  );

  if (!templateRow) return null;

  let panel = mount.querySelector(".ds09-social-panel");

  if (!panel) {
    const fragment = template.content.cloneNode(true);

    panel = fragment.querySelector(".ds09-social-panel");

    const list = panel?.querySelector(".ds09-social-list");

    if (!panel || !list) return null;

    list.replaceChildren();

    const feedback = document.createElement("p");

    feedback.className = "ds09-rec-feedback";
    feedback.setAttribute("role", "status");
    feedback.setAttribute("aria-live", "polite");
    feedback.setAttribute("tabindex", "-1");

    const retry = document.createElement("button");

    retry.type = "button";
    retry.className = "ds09-rec-retry";
    retry.hidden = true;

    retry.addEventListener("click", () => {
      void refreshHomeRecommendations();
    });

    panel.append(feedback, retry);

    mount.replaceChildren(fragment);
  }

  mount.hidden = false;

  return {
    panel,
    templateRow,
    list: panel.querySelector(".ds09-social-list"),
    feedback: panel.querySelector(".ds09-rec-feedback"),
    retry: panel.querySelector(".ds09-rec-retry")
  };
}

function renderHomeRecommendations(data, state = "ready") {
  const elements = ensureHomeRecommendationsPanel();

  if (!elements) return;

  const {
    panel,
    templateRow,
    list,
    feedback,
    retry
  } = elements;

  const t = key => window.I18n.t(key);

  panel.querySelector("h3").textContent =
    t("home_ds09_recommendations_title");

  retry.textContent = t("home_rec_retry");

  let selected = {
    supported: true,
    rows: [],
    total: 0
  };

  if (state === "ready") {
    try {
      selected = selectHomeRecommendations(data);
    } catch (_) {
      state = "error";
    }
  }

  const hadFocus =
    list.contains(document.activeElement) ||
    document.activeElement === retry;

  const fragment = document.createDocumentFragment();

  if (state === "ready" && selected.supported) {
    for (const entry of selected.rows) {
      fragment.append(
        createHomeRecommendationRow(templateRow, entry)
      );
    }
  }

  panel.setAttribute(
    "aria-busy",
    state === "loading" ? "true" : "false"
  );

  list.replaceChildren(fragment);
  list.hidden = selected.rows.length === 0;

  retry.hidden = state !== "error";

  if (state === "loading") {
    feedback.textContent = t("home_loading");
  } else if (state === "error") {
    feedback.textContent = t("home_rec_error");
  } else if (!selected.supported) {
    feedback.textContent = t("home_rec_unsupported");
  } else if (!selected.rows.length) {
    feedback.textContent = t("home_rec_empty");
  } else {
    feedback.textContent = t("home_rec_count")
      .replace("{shown}", String(selected.rows.length))
      .replace("{total}", String(selected.total));
  }

  if (hadFocus) {
    feedback.focus({ preventScroll: true });
  }
}

async function refreshHomeRecommendations() {
  if (
    !document.getElementById(
      "ds09HomeRecommendationsMount"
    )
  ) {
    return;
  }

  const generation = ++homeRecommendationsGeneration;

  renderHomeRecommendations(null, "loading");

  try {
    const data = await ApiClient.getHomeRecommendations();

    if (generation !== homeRecommendationsGeneration) return;

    renderHomeRecommendations(data);
  } catch (_) {
    if (generation !== homeRecommendationsGeneration) return;

    renderHomeRecommendations(null, "error");
  }
}

let homeSeriesNewsGeneration = 0;

function selectHomeSeriesNewsRows(data) {
  if (
    !data ||
    !Array.isArray(data.upcoming) ||
    !Array.isArray(data.recent)
  ) {
    throw new TypeError("invalid_home_series_news");
  }

  const seen = new Set();

  function select(rows, kind) {
    const result = [];

    for (const row of rows) {
      if (
        !row ||
        row.kind !== kind ||
        row.type !== "serie" ||
        typeof row.itemId !== "string" ||
        !row.itemId.trim() ||
        typeof row.title !== "string" ||
        !row.title.trim() ||
        !Number.isSafeInteger(row.season) ||
        row.season <= 0 ||
        !Number.isSafeInteger(row.episode) ||
        row.episode <= 0 ||
        !Number.isSafeInteger(row.daysUntil) ||
        typeof row.date !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(row.date)
      ) {
        continue;
      }

      const date = new Date(`${row.date}T00:00:00Z`);

      if (
        !Number.isFinite(date.getTime()) ||
        date.toISOString().slice(0, 10) !== row.date ||
        (kind === "upcoming" &&
          (row.daysUntil < 0 || row.daysUntil > 30)) ||
        (kind === "recent" &&
          (row.daysUntil > 0 || row.daysUntil < -6))
      ) {
        continue;
      }

      const key = JSON.stringify([
        row.itemId,
        row.season,
        row.episode
      ]);

      if (seen.has(key)) continue;

      seen.add(key);
      result.push(row);
    }

    return result;
  }

  const upcoming = select(data.upcoming, "upcoming");
  const recent = select(data.recent, "recent");

  return {
    rows: [
      ...upcoming.slice(0, 3),
      ...recent.slice(0, 3)
    ],
    total: upcoming.length + recent.length
  };
}

function formatHomeSeriesNewsDate(row, locale) {
  const date = new Date(`${row.date}T00:00:00Z`);

  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC"
  }).format(date);
}

async function openHomeSeriesNewsItem(itemId, button) {
  if (
    !itemId ||
    !button ||
    button.disabled ||
    typeof window.LibraryUI?.openDetailByItemId !== "function"
  ) {
    return false;
  }

  button.disabled = true;

  try {
    const result = await window.LibraryUI.openDetailByItemId(
      itemId,
      { triggerEl: button }
    );

    if (result?.ok !== true) {
      throw new Error("home_news_detail_unavailable");
    }

    return true;
  } catch (_) {
    window.toast?.({
      title: window.I18n.t("home_news_open_error"),
      type: "error"
    });

    return false;
  } finally {
    button.disabled = false;
  }
}

function createHomeSeriesNewsRow(templateRow, entry, locale) {
  const row = templateRow.cloneNode(true);
  const t = key => window.I18n.t(key);

  row.dataset.kind = entry.kind;

  const cover = row.querySelector("[data-ds09-update-cover]");
  const title = row.querySelector("[data-ds09-update-title]");
  const description = row.querySelector("[data-ds09-update-description]");
  const date = row.querySelector("[data-ds09-update-date]");
  const status = row.querySelector("[data-ds09-update-status]");
  const action = row.querySelector("[data-ds09-update-action]");

  title.textContent = entry.title;

  description.textContent = t("home_news_episode")
    .replace("{season}", String(entry.season))
    .replace("{episode}", String(entry.episode));

  date.textContent = formatHomeSeriesNewsDate(entry, locale);

  const statusKey = entry.kind === "recent"
    ? "home_news_recent"
    : entry.daysUntil === 0
      ? "home_news_today"
      : entry.daysUntil === 1
        ? "home_news_tomorrow"
        : "home_news_upcoming";

  status.textContent = t(statusKey);

  function showCoverFallback() {
    const fallback = document.createElement("span");

    fallback.className = "ds09-update-cover-fallback";
    fallback.textContent = "TV";

    cover.replaceChildren(fallback);
  }

  const coverUrl = _normalizeHomeCoverUrl(entry.cover);

  if (coverUrl) {
    const image = document.createElement("img");

    image.alt = "";
    image.loading = "lazy";
    image.decoding = "async";

    image.addEventListener(
      "error",
      showCoverFallback,
      { once: true }
    );

    image.src = coverUrl;

    cover.replaceChildren(image);
  } else {
    showCoverFallback();
  }

  const button = document.createElement("button");

  button.type = "button";
  button.className = "ds09-update-action";

  button.setAttribute("data-ds09-update-action", "");

  button.textContent = t("home_news_open");

  button.setAttribute(
    "aria-label",
    `${t("home_news_open")}: ${entry.title}`
  );

  button.addEventListener("click", () => {
    void openHomeSeriesNewsItem(entry.itemId, button);
  });

  action.replaceWith(button);

  return row;
}

function ensureHomeSeriesNewsPanel() {
  const mount = document.getElementById("ds09HomeUpdatesMount");
  const template = document.getElementById("ds09HomeUpdatesTemplate");

  if (!mount || !template?.content) return null;

  const templateRow = template.content.querySelector(".ds09-update-row");

  if (!templateRow) return null;

  let panel = mount.querySelector(".ds09-updates-panel");

  if (!panel) {
    const fragment = template.content.cloneNode(true);

    panel = fragment.querySelector(".ds09-updates-panel");

    if (!panel) return null;

    const list = panel.querySelector(".ds09-updates-list");

    if (!list) return null;

    // Retirar la fila vacia del molde.
    list.replaceChildren();

    const feedback = document.createElement("p");

    feedback.className = "ds09-updates-feedback";
    feedback.setAttribute("role", "status");
    feedback.setAttribute("aria-live", "polite");
    feedback.setAttribute("tabindex", "-1");

    panel.append(feedback);
    mount.replaceChildren(fragment);
  }

  mount.hidden = false;

  return {
    panel,
    templateRow,
    list: panel.querySelector(".ds09-updates-list"),
    feedback: panel.querySelector(".ds09-updates-feedback")
  };
}

function renderHomeSeriesNews(data, state = "ready") {
  const elements = ensureHomeSeriesNewsPanel();

  if (!elements) return;

  const { panel, templateRow, list, feedback } = elements;
  const t = key => window.I18n.t(key);

  const locale = window.I18n?.getLang?.() === "en"
    ? "en-GB"
    : "es-ES";

  panel.querySelector("h3").textContent =
    t("home_followed_updates_title");

  let selected = { rows: [], total: 0 };

  if (state === "ready") {
    try {
      selected = selectHomeSeriesNewsRows(data);
    } catch (_) {
      state = "error";
    }
  }

  const hadFocus = list.contains(document.activeElement);

  const fragment = document.createDocumentFragment();

  if (state === "ready") {
    for (const entry of selected.rows) {
      fragment.append(
        createHomeSeriesNewsRow(
          templateRow,
          entry,
          locale
        )
      );
    }
  }

  panel.setAttribute(
    "aria-busy",
    state === "loading" ? "true" : "false"
  );

  list.replaceChildren(fragment);
  list.hidden = selected.rows.length === 0;

  if (state === "loading") {
    feedback.textContent = t("home_loading");
  } else if (state === "error") {
    feedback.textContent = t("home_news_error");
  } else if (data?.partial === true) {
    feedback.textContent = t(
      selected.rows.length
        ? "home_news_partial"
        : "home_news_error"
    );
  } else if (!selected.rows.length) {
    feedback.textContent = t("home_news_empty");
  } else {
    feedback.textContent = t("home_news_count")
      .replace("{shown}", String(selected.rows.length))
      .replace("{total}", String(selected.total));
  }

  // No perder el foco al actualizar una fila activa.
  if (hadFocus) {
    feedback.focus({ preventScroll: true });
  }
}

async function refreshHomeSeriesNews() {
  if (!document.getElementById("ds09HomeUpdatesMount")) return;

  const generation = ++homeSeriesNewsGeneration;

  renderHomeSeriesNews(null, "loading");

  try {
    const data = await ApiClient.getHomeSeriesNews();

    if (generation !== homeSeriesNewsGeneration) return;

    renderHomeSeriesNews(data, "ready");
  } catch (_) {
    if (generation !== homeSeriesNewsGeneration) return;

    renderHomeSeriesNews(null, "error");
  }
}

let homeWeeklyMetricsGeneration = 0;

function renderHomeWeeklyMetrics(stats, state = "ready") {
  const panel = document.getElementById("ds09WeeklyMetrics");

  if (!panel) return;

  const t = key => window.I18n.t(key);

  const locale = window.I18n?.getLang?.() === "en"
    ? "en-GB"
    : "es-ES";

  const number = new Intl.NumberFormat(locale, {
    maximumFractionDigits: 2
  });

  function setText(id, value) {
    const element = document.getElementById(id);

    if (element) element.textContent = value;
  }

  function setValue(id, value, hours = false) {
    const element = document.getElementById(id);

    if (!element) return;

    const valid = hours
      ? typeof value === "number" &&
        Number.isFinite(value) &&
        value >= 0
      : Number.isSafeInteger(value) &&
        value >= 0;

    element.dataset.unknown = valid ? "false" : "true";

    if (!valid) {
      element.textContent = state === "loading" ? "…" : "—";
      return;
    }

    const formatted =
      hours && value > 0 && value < 0.01
        ? `< ${number.format(0.01)}`
        : number.format(value);

    element.textContent = hours
      ? `${formatted} h`
      : formatted;
  }

  let start = null;
  let end = null;

  if (state === "ready") {
    if (
      !stats ||
      typeof stats.weekStart !== "string" ||
      typeof stats.weekEndExclusive !== "string"
    ) {
      state = "error";
    } else {
      start = new Date(stats.weekStart);
      end = new Date(stats.weekEndExclusive);

      if (
        !Number.isFinite(start.getTime()) ||
        !Number.isFinite(end.getTime()) ||
        end <= start
      ) {
        state = "error";
      }
    }
  }

  panel.setAttribute(
    "aria-busy",
    state === "loading" ? "true" : "false"
  );

  const data = state === "ready" ? stats : null;

  setValue("ds09WeeklyEpisodes", data?.episodesWatched);
  setValue("ds09WeeklyPages", data?.pagesRead);
  setValue("ds09WeeklyGames", data?.gameHours, true);
  setValue("ds09WeeklyMovies", data?.moviesWatched);

  setText("ds09WeeklyPagesNote", "");
  setText("ds09WeeklyGamesNote", "");
  setText("ds09WeeklyRange", "");

  if (state === "loading") {
    setText("ds09WeeklyStatus", t("home_loading"));
    return;
  }

  if (state === "error") {
    setText(
      "ds09WeeklyStatus",
      t("home_weekly_error")
    );

    return;
  }

  // El extremo final es exclusivo: mostrar el domingo.
  const lastDay = new Date(end.getTime());

  lastDay.setDate(lastDay.getDate() - 1);

  const dateFormat = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    year: "numeric"
  });

  const range = typeof dateFormat.formatRange === "function"
    ? dateFormat.formatRange(start, lastDay)
    : `${dateFormat.format(start)} – ${dateFormat.format(lastDay)}`;

  setText("ds09WeeklyRange", range);

  if (
    !Number.isSafeInteger(data.pagesRead) ||
    data.pagesRead < 0
  ) {
    setText(
      "ds09WeeklyPagesNote",
      t("home_weekly_pages_unknown")
    );
  }

  if (
    typeof data.gameHours !== "number" ||
    !Number.isFinite(data.gameHours) ||
    data.gameHours < 0
  ) {
    setText(
      "ds09WeeklyGamesNote",
      t("home_weekly_games_unknown")
    );
  }

  setText(
    "ds09WeeklyStatus",
    t("home_weekly_recorded_note")
  );
}

async function refreshHomeWeeklyMetrics() {
  if (!document.getElementById("ds09WeeklyMetrics")) return;

  const generation = ++homeWeeklyMetricsGeneration;

  renderHomeWeeklyMetrics(null, "loading");

  try {
    const stats = await ApiClient.getHomeWeeklyConsumptionStats();

    if (generation !== homeWeeklyMetricsGeneration) return;

    renderHomeWeeklyMetrics(stats, "ready");
  } catch (_) {
    if (generation !== homeWeeklyMetricsGeneration) return;

    renderHomeWeeklyMetrics(null, "error");
  }
}

// HOME-05C: calendario y rachas desde el motor compartido.
let homeConsistencyGeneration = 0;

function validateHomeConsistencyStats(stats) {
  if (
    !stats ||
    !Number.isSafeInteger(stats.currentStreak) ||
    stats.currentStreak < 0 ||
    !Number.isSafeInteger(stats.longestStreak) ||
    stats.longestStreak < stats.currentStreak ||
    !Array.isArray(stats.days) ||
    stats.days.length !== 7
  ) {
    return false;
  }

  let previous = null;
  let todayIndex = -1;

  for (let index = 0; index < 7; index++) {
    const day = stats.days[index];

    if (
      !day ||
      typeof day.date !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(day.date) ||
      typeof day.active !== "boolean" ||
      typeof day.today !== "boolean" ||
      typeof day.future !== "boolean" ||
      (day.active && day.future)
    ) {
      return false;
    }

    const date = new Date(`${day.date}T00:00:00Z`);
    const time = date.getTime();

    if (
      !Number.isFinite(time) ||
      date.toISOString().slice(0, 10) !== day.date ||
      (index === 0 && date.getUTCDay() !== 1) ||
      (previous !== null && time - previous !== 86400000)
    ) {
      return false;
    }

    previous = time;

    if (day.today) {
      if (todayIndex !== -1 || day.future) return false;
      todayIndex = index;
    }
  }

  if (todayIndex === -1) return false;

  if (stats.days.some(
    (day, index) => day.future !== (index > todayIndex)
  )) {
    return false;
  }

  return (
    stats.weekStart === stats.days[0].date &&
    stats.weekEnd === stats.days[6].date &&
    stats.activeDaysThisWeek ===
      stats.days.filter(day => day.active).length &&
    (stats.currentStreak > 0) === stats.days[todayIndex].active
  );
}

function renderHomeConsistencyPanel(stats, state = "ready") {
  const panel = document.getElementById("ds09ConsistencyPanel");

  if (!panel) return;

  const t = key => window.I18n.t(key);

  const locale = window.I18n?.getLang?.() === "en"
    ? "en-GB"
    : "es-ES";

  if (state === "ready" && !validateHomeConsistencyStats(stats)) {
    state = "error";
  }

  const ready = state === "ready";

  function setText(id, value) {
    const element = document.getElementById(id);

    if (element) element.textContent = value;
  }

  function dayCount(value) {
    const formatted = new Intl.NumberFormat(locale).format(value);

    return `${formatted} ${t(
      value === 1 ? "home_day_singular" : "home_day_plural"
    )}`;
  }

  const placeholder = state === "loading" ? "…" : "—";

  const current = ready
    ? dayCount(stats.currentStreak)
    : placeholder;

  const record = ready
    ? dayCount(stats.longestStreak)
    : placeholder;

  panel.setAttribute(
    "aria-busy",
    state === "loading" ? "true" : "false"
  );

  setText("ds09ConsistencyCurrent", current);
  setText("ds09ConsistencyRecord", record);
  setText("ds09ConsistencyRange", "");

  // Evitar cifras distintas entre el saludo y el nuevo panel.
  setText("metricStreak", current);

  const chip = document.getElementById("welcomeStreakChip");

  if (chip) {
    const visible = ready && stats.currentStreak >= 3;

    chip.classList.toggle("is-hidden", !visible);

    chip.classList.toggle(
      "is-warm",
      visible && stats.currentStreak < 7
    );

    chip.classList.toggle(
      "is-hot",
      visible && stats.currentStreak >= 7
    );

    chip.textContent = visible
      ? `${t("home_streak_label")}: ${current}`
      : "";

    chip.dataset.prevStreak = ready
      ? String(stats.currentStreak)
      : "0";
  }

  const fullDate = new Intl.DateTimeFormat(locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC"
  });

  const shortDay = new Intl.DateTimeFormat(locale, {
    weekday: "short",
    timeZone: "UTC"
  });

  for (let index = 0; index < 7; index++) {
    const element = document.getElementById(
      `ds09ConsistencyDay${index}`
    );

    if (!element) continue;

    element.removeAttribute("aria-current");

    if (!ready) {
      element.dataset.state = "unknown";

      setText(`ds09ConsistencyWeekday${index}`, "—");
      setText(`ds09ConsistencyMarker${index}`, placeholder);
      setText(`ds09ConsistencyLabel${index}`, "");

      continue;
    }

    const day = stats.days[index];

    const date = new Date(`${day.date}T00:00:00Z`);

    const status = day.active
      ? "active"
      : day.future
        ? "future"
        : "inactive";

    element.dataset.state = status;

    if (day.today) {
      element.setAttribute("aria-current", "date");
    }

    setText(
      `ds09ConsistencyWeekday${index}`,
      shortDay.format(date)
    );

    setText(
      `ds09ConsistencyMarker${index}`,
      day.active ? "✓" : String(date.getUTCDate())
    );

    const accessibleLabel = [
      fullDate.format(date),
      t(`home_consistency_${status}`),
      ...(day.today ? [t("home_today")] : [])
    ].join(", ");

    setText(
      `ds09ConsistencyLabel${index}`,
      accessibleLabel
    );
  }

  if (!ready) {
    setText(
      "ds09ConsistencyStatus",
      t(state === "loading"
        ? "home_loading"
        : "home_consistency_error")
    );

    return;
  }

  const rangeFormatter = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC"
  });

  const start = new Date(`${stats.weekStart}T00:00:00Z`);
  const end = new Date(`${stats.weekEnd}T00:00:00Z`);

  setText(
    "ds09ConsistencyRange",
    typeof rangeFormatter.formatRange === "function"
      ? rangeFormatter.formatRange(start, end)
      : `${rangeFormatter.format(start)} – ${rangeFormatter.format(end)}`
  );

  setText(
    "ds09ConsistencyStatus",
    t("home_consistency_week_count")
      .replace("{count}", String(stats.activeDaysThisWeek))
  );
}

async function refreshHomeConsistencyPanel() {
  if (!document.getElementById("ds09ConsistencyPanel")) return;

  const generation = ++homeConsistencyGeneration;

  renderHomeConsistencyPanel(null, "loading");

  try {
    const stats = await ApiClient.getHomeConsistencyStats();

    if (generation !== homeConsistencyGeneration) return;

    renderHomeConsistencyPanel(stats);
  } catch (_) {
    if (generation !== homeConsistencyGeneration) return;

    renderHomeConsistencyPanel(null, "error");
  }
}

async function renderHomeDashboard() {
  setHomeDashboardError(false);
  setHomeDashboardLoading(true);

  // Carga paralela, independiente del resumen anterior.
  const weeklyMetricsTask = refreshHomeWeeklyMetrics();
  const consistencyTask = refreshHomeConsistencyPanel();
  const seriesNewsTask = refreshHomeSeriesNews();
  const recommendationsTask = refreshHomeRecommendations();
  const recentActivityTask = refreshHomeRecentActivity();

  try {
    const [
      stats,
      lastActivity,
      challenge,
      backlog
    ] = await Promise.all([
      ApiClient.getHomeStats(),
      ApiClient.getLastActivityDetailed(),
      ApiClient.getMonthlyChallenge(),
      ApiClient.getBacklogItems(6,1)
    ]);

    window._lastActivityForButton = lastActivity;

    // Métricas
    const weeklyTimeEl = $("#metricWeeklyTime");
    const inProgressEl = $("#metricInProgress");
    const completedEl = $("#metricCompletedYear");
    const welcomeTodayTimeChip = $("#welcomeTodayTimeChip");
    const weeklyTodayPill = $("#metricWeeklyTodayPill");
    const completedTodayPill = $("#metricCompletedTodayPill");

    if (stats) {
      // Tiempo semana
      if (weeklyTimeEl) weeklyTimeEl.textContent = formatMinutesLabel(stats.weeklyMinutes);

      // Tiempo hoy (pill)
      if (weeklyTodayPill) {
        if (stats.todayMinutes && stats.todayMinutes > 0) {
          weeklyTodayPill.textContent = `${window.I18n.t("home_today")}: ${formatMinutesLabel(stats.todayMinutes)}`;
        } else {
          weeklyTodayPill.textContent = `${window.I18n.t("home_today")}: 0 ${window.I18n.t("home_minutes_short")}`;
        }
      }

      // Contenidos en progreso
      if (inProgressEl) animateNumber(inProgressEl, stats.inProgressCount ?? 0);

      // Completados este año
      if (completedEl) animateNumber(completedEl, stats.completedThisYear ?? 0);

      // Completados hoy (pill)
      if (completedTodayPill) {
        const n = stats.completedToday ?? 0;
        completedTodayPill.textContent = `${window.I18n.t("home_today")}: ${n}`;
      }


    }

    updateHomeGreeting();
    updateHomeGreetingSummary(stats);

      if (welcomeTodayTimeChip) {
        const mins = stats?.todayMinutes;
        welcomeTodayTimeChip.textContent = Number.isFinite(mins) && mins >= 0
          ? `${window.I18n.t("home_today_label")}: ${formatMinutesLabel(mins)}`
          : "";
      }

      // Última actividad
    {
      const titleEl = $("#lastActivityTitle");
      const metaEl = $("#lastActivityMeta");
      const timeEl = $("#lastActivityTime");
      const barFill = $("#lastActivityProgressFill");
      const labelEl = $("#lastActivityProgressLabel");
      const coverImg = $("#lastActivityCoverImage");
      const typeIconEl = $("#lastActivityTypeIcon");

      const hasLast = !!(lastActivity && typeof lastActivity === "object" && lastActivity.id);

      if (!hasLast) {
        if (titleEl) titleEl.textContent = window.I18n.t("home_last_activity_empty_title");
        if (metaEl) metaEl.textContent = window.I18n.t("home_last_activity_empty_text");
        if (timeEl) timeEl.textContent = "";
        if (barFill) barFill.value = 0;
        if (labelEl) labelEl.textContent = "";

        if (coverImg) {
          coverImg.removeAttribute("src");
          coverImg.hidden = true;
        }
        if (typeIconEl) typeIconEl.innerHTML = getTypeIconSvg("book"); // icono neutro

      } else {
        if (titleEl) titleEl.textContent = lastActivity.title || window.I18n.t("common_empty_value");
        if (metaEl) metaEl.textContent = lastActivity.meta || window.I18n.t("common_empty_value");
        if (timeEl) timeEl.textContent = lastActivity.timeAgo || "";
        if (barFill) {
          const rawProgress = Number(lastActivity.progressPercent ?? 0);
          barFill.value = Number.isFinite(rawProgress)
            ? Math.max(0, Math.min(100, rawProgress))
            : 0;
        }
        if (labelEl) labelEl.textContent = lastActivity.progressLabel || "";

        if (coverImg) {
          const coverUrl = _normalizeHomeCoverUrl(lastActivity.cover);
          if (coverUrl) {
            coverImg.src = coverUrl;
            coverImg.hidden = false;
          } else {
            coverImg.removeAttribute("src");
            coverImg.hidden = true;
          }
        }

        if (typeIconEl) {
          typeIconEl.innerHTML = getTypeIconSvg(lastActivity.type);
        }
      }

      updateLastActivityNavigation(lastActivity);
    }

    // Reto mensual
    if (challenge) {
      const titleEl = $("#challengeTitle");
      const descEl = $("#challengeDescription");
      const countEl = $("#challengeCount");
      const daysEl = $("#challengeDays");
      const barFill = $("#challengeProgressFill");
      const rewardEl = $("#challengeReward");
      const cardEl = document.querySelector(".challenge-card");

      const pct =
        challenge.target > 0
          ? Math.max(0, Math.min(100, (challenge.current / challenge.target) * 100))
          : 0;

      const isCompleted =
        challenge.target > 0 && challenge.current >= challenge.target;

      if (titleEl) titleEl.textContent = challenge.title;
      if (descEl) descEl.textContent = challenge.description;

      // Chip de progreso
      if (countEl) {
        if (isCompleted) {
          countEl.textContent = window.I18n.t("home_challenge_completed");
        } else {
          countEl.textContent = `${challenge.current}/${challenge.target} ${window.I18n.t("home_challenge_completed_count_suffix")}`;
        }
      }

      // Chip de días
      if (daysEl) {
        if (isCompleted) {
          daysEl.textContent = window.I18n.t("home_challenge_goal_achieved");
        } else {
          const d = challenge.daysRemaining ?? 0;
          const dayKey = d === 1 ? "home_challenge_day_remaining_singular" : "home_challenge_day_remaining_plural";
          daysEl.textContent = `${d} ${window.I18n.t(dayKey)}`;
        }
      }

      // Barra de progreso
      if (barFill) {
        barFill.value = pct;
      }

      // Recompensa
      if (rewardEl) {
        if (isCompleted) {
          rewardEl.textContent = `${window.I18n.t("home_challenge_reward_completed_prefix")} · ${challenge.rewardLabel}`;
        } else {
          rewardEl.textContent = challenge.rewardLabel || window.I18n.t("common_empty_value");
        }
      }

      // Clase visual de tarjeta completada
      if (cardEl) {
        cardEl.classList.toggle("challenge-card--completed", isCompleted);
      }
    }

    // --- Estado del botón según progreso ---
    const markBtn = document.querySelector("#btnMarkLastActivity");

    if (markBtn) {
      // Guardamos el id para usarlo en el listener global
      if (lastActivity && lastActivity.id) {
        markBtn.dataset.itemId = _normalizeHomeItemId(lastActivity.id);
      } else {
        markBtn.dataset.itemId = "";
      }

      if (!lastActivity?.id) {
        markBtn.innerHTML = `
          <span class="btn-icon" aria-hidden="true">
            ${getCheckIconSvg()}
          </span>
          ${window.I18n.t("home_last_activity_button_idle")}
        `;
        markBtn.disabled = true;
        markBtn.classList.remove("completed");
      } else if ((lastActivity?.progressPercent || 0) >= 100) {
        // Ya está completado
        markBtn.innerHTML = window.I18n.t("home_last_activity_button_completed");
        markBtn.disabled = true;
        markBtn.classList.add("completed");
      } else {
        // Aún no completado
        markBtn.innerHTML = window.I18n.t("home_last_activity_button_progress_done");
        markBtn.disabled = false;
        markBtn.classList.remove("completed");
      }
    }

    // Glow en la barra si está completado
    const barFill = $("#lastActivityProgressFill");
    const isCompleted = (lastActivity?.progressPercent || 0) >= 100;
    if (barFill) {
      barFill.classList.toggle("complete", isCompleted);
    }

    // Evitar duplicados con dato (no DOM):
    // cwVisibleIds contiene los IDs realmente visibles en “Continúa” (limit + filtros).
    const backlogClean = (backlog || []).filter((it) => {
      if (!it || !it.id) return false;
      return true;
    });

    // Backlog olvidado
    const backlogContainer = $("#backlogList");
    if (backlogContainer) {

      // Dedupe defensivo: por ID y por identidad de contenido.
      // Si existe identidad canónica, no colapsamos items distintos con el mismo título.
      const seenIds = new Set();
      const seenKeys = new Set();

      const backlogUnique = (backlogClean || []).filter((it) => {
        if (!it) return false;

        // 1) Dedupe por ID (si viene duplicado desde datos)
        const itemId = _normalizeHomeItemId(it.id);
        if (itemId) {
          if (seenIds.has(itemId)) return false;
          seenIds.add(itemId);
        }

        // 2) Dedupe por identidad compartida, con fallback legacy
        const title = String(it.title || "").trim().toLowerCase();
        if (!title) return false; // si no hay título, no pintamos

        const key =
          window.ItemIdentity?.getCanonicalContentKey?.(it) ||
          window.ItemIdentity?.getNormalizedContentKey?.(it) ||
          "";

        if (!key) return false;
        if (seenKeys.has(key)) return false;
        seenKeys.add(key);

        return true;
      });

      if (!backlogUnique || !backlogUnique.length) {
        // Empty state útil: no duplicamos “Continúa”, pero mantenemos el bloque vivo.
        // Si el usuario tiene cosas en progreso pero no cumplen “olvidado”, se lo explicamos.
        const hasInProgress = (cwAllItems || []).some((it) => {
          const pct = Number(it?.progressPercent ?? 0);
          return pct > 0 && pct < 100;
        });

        const title = hasInProgress
          ? window.I18n.t("home_backlog_empty_in_progress_title")
          : window.I18n.t("home_backlog_empty_idle_title");

        const text = hasInProgress
          ? window.I18n.t("home_backlog_empty_in_progress_text")
          : window.I18n.t("home_backlog_empty_idle_text");

        backlogContainer.innerHTML = `
        <div class="empty-state home-backlog-empty">
          <div class="empty-state-card" role="status" aria-live="polite">
            <div class="empty-state-icon" aria-hidden="true">

              <svg width="22" height="22" viewBox="0 0 24 24" fill="none"
                stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M21 15a4 4 0 0 1-4 4H7l-4 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4z"></path>
                <path d="M8 9h8"></path>
                <path d="M8 13h6"></path>
              </svg>
            </div>
            <div class="empty-state-main">
              <h3 class="empty-state-title">${title}</h3>
                <p class="empty-state-text">${text}</p>
                <div class="empty-state-actions">
                  <button type="button" class="btn-secondary btn-sm" id="btnBacklogGoLibrary">
                    ${window.I18n.t("home_backlog_go_library")}
                  </button>

                  <button type="button" class="btn-secondary btn-sm" id="btnBacklogGoExplore">
                    ${window.I18n.t("home_backlog_go_explore")}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
        `;
      } else {
        backlogContainer.innerHTML = backlogUnique
          .map((item) => {
            const itemId = _normalizeHomeItemId(item.id);
            if (!itemId) return "";
            const typeName = item.type
              ? (window.typeLabel(item.type) || window.I18n.t("lists_type_content"))
              : window.I18n.t("lists_type_content");

            const typeIcon = getTypeIconSvg(item.type);

            // Chip de días olvidado (limpio: sin SVG dentro del texto)
            const days = Number(item.daysSinceLast || 0);
            const isHot = days >= 14; // 2 semanas
            const isWarm = days >= 7; // 1 semana
            const dayKey = days === 1 ? "home_day_singular" : "home_day_plural";

            let backlogChip = "";

            if (isHot) {
              backlogChip = `<span class="backlog-chip chip-hot">${days} ${window.I18n.t(dayKey)}</span>`;
            } else if (isWarm) {
              backlogChip = `<span class="backlog-chip chip-warm">${days} ${window.I18n.t(dayKey)}</span>`;
            }

            const pct = Math.max(0, Math.min(100, item.progressPercent || 0));
            // QA-DS09-06: formato visual, sin redondear el dato.
            const progressPercentLabel = new Intl.NumberFormat(
              window.I18n?.getLang?.() === "en" ? "en-US" : "es-ES",
              { style: "percent", maximumFractionDigits: 1 }
            ).format((pct < 100 ? Math.min(pct, 99.9) : pct) / 100);
            const progressText =
              pct >= 100
              ? window.I18n.t("home_continue_completed")
              : `${progressPercentLabel} · ${item.progressLabel || ""}`;

            const coverUrl = _normalizeHomeCoverUrl(item.cover);
            const coverHtml = coverUrl
              ? `<img class="backlog-card-cover-image" src="${_escapeHomeAttribute(coverUrl)}" alt="" loading="lazy" decoding="async" aria-hidden="true">`
              : "";

            return `
              <article class="backlog-card" data-id="${_escapeHomeAttribute(itemId)}" data-type="${_escapeHomeAttribute(item.type)}">
                <div class="backlog-card-cover">${coverHtml}</div>
                  <div class="backlog-card-body">
                    <div class="backlog-card-type-row">
                      <span class="backlog-type-chip">
                        ${typeIcon}
                        <span>${_escapeHomeAttribute(typeName)}</span>
                      </span>
                      ${backlogChip}
                    </div>
                    <h4 class="backlog-card-title">${_escapeHomeAttribute(item.title)}</h4>

                    <div class="backlog-meta">${_escapeHomeAttribute(formatMetaLine(item))}</div>
                    <div class="backlog-card-progress-text">${_escapeHomeAttribute(progressText)}</div>
                    <div class="backlog-card-progress-bar">
                      <progress
                        class="backlog-card-progress-fill"
                        value="${pct}"
                        max="100"
                        aria-label="${progressPercentLabel}"
                      ></progress>
                    </div>

                    <button class="btn-retomar" data-id="${_escapeHomeAttribute(itemId)}">
                      <span class="btn-retomar-icon">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none"
                          stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
                          <polyline points="1 4 1 10 7 10"></polyline>
                          <path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 4"></path>
                        </svg>
                      </span>
                      ${window.I18n.t("home_backlog_resume")}
                    </button>
                  </div>
                </article>
              `;
            })
          .join("");

          // Listeners Retomar (Backlog)
          backlogContainer.querySelectorAll(".btn-retomar").forEach((btn) => {
            btn.addEventListener("click", () => {
              const id = _normalizeHomeItemId(btn.dataset.id);
              if (!id) return;

              const card = btn.closest(".backlog-card");
              if (!card) return;

              retomarItem(id, card);
            });
          });

      }
      // Navegación desde empty state (si existe)
      const btnGoLib = document.getElementById("btnBacklogGoLibrary");
      if (btnGoLib) {
        btnGoLib.onclick = () => {
          const btn = document.querySelector('.nav-item-btn[data-view="library"]');
          if (btn) btn.click();
        };
      }

      const btnGoExplore = document.getElementById("btnBacklogGoExplore");
      if (btnGoExplore) {
        btnGoExplore.onclick = () => {
          const btn = document.querySelector('.nav-item-btn[data-view="explore"]');
          if (btn) btn.click();
        };
      }
    }
  } catch (err) {
    console.error("Error al renderizar el dashboard de inicio", err);
    setHomeDashboardError(true);
  } finally {
    setHomeDashboardLoading(false);

    await weeklyMetricsTask;
    await consistencyTask;
    await seriesNewsTask;
    await recommendationsTask;
    await recentActivityTask;
  }
}

  function animateNumber(el, to, suffix = "", duration = 400) {
    if (!el) return;
    const start = 0;
    const startTime = performance.now();
    const target = typeof to === "number" ? to : parseInt(to, 10) || 0;

    function frame(now) {
      const progress = Math.min(1, (now - startTime) / duration);
      const value = Math.round(start + (target - start) * progress);
      el.textContent = value + suffix;
      if (progress < 1) {
        requestAnimationFrame(frame);
      }
    }

    requestAnimationFrame(frame);
  }


    // ===== CONTINÚA DONDE LO DEJASTE =====
  const CONTINUE_LIMIT = 4; // <-- ajusta a 6, 8, 10...
  const continueGrid = $("#continueGrid");
  const cwTypeButtons = $all(".cw-type-pill");
  const cwStatusButtons = $all(".cw-status-pill");
  const continueCountLabel = $("#continueCountLabel");

  let cwAllItems = [];
  let cwVisibleIds = new Set();
  let cwTypeFilter = "all";
  let cwStatusFilter = "in_progress";
  let lastResumedItemId = null;

  function renderContinueSkeleton(count = CONTINUE_LIMIT) {
    if (!continueGrid) return;

    const n = Math.max(1, Math.min(8, Number(count) || CONTINUE_LIMIT));

    continueGrid.innerHTML = Array.from({ length: n })
      .map(() => {
        return `
          <article class="cw-card cw-card--skeleton" aria-hidden="true">
            <div class="cw-cover skel"></div>
            <div class="cw-body">
              <div class="cw-skel-chip skel"></div>
              <div class="cw-skel-line lg skel cw-skel-title"></div>
              <div class="cw-skel-line sm skel"></div>
              <div class="cw-skel-line skel cw-skel-line-primary"></div>
              <div class="cw-skel-line skel cw-skel-line-secondary"></div>
              <div class="cw-footer-row cw-skel-footer">
                <div class="cw-skel-line sm skel cw-skel-footer-count"></div>
                <div class="cw-skel-btn skel"></div>
              </div>
            </div>
          </article>
        `;
      })
      .join("");
  }

  function renderBacklogSkeleton(count = 3) {
    const backlogContainer = document.querySelector("#backlogList");
    if (!backlogContainer) return;

    const n = Math.max(1, Math.min(6, Number(count) || 3));

    backlogContainer.innerHTML = Array.from({ length: n })
      .map(() => {
        return `
          <article class="backlog-card backlog-card--skeleton" aria-hidden="true">
            <div class="backlog-card-cover skel"></div>
            <div class="backlog-card-body">
              <div class="backlog-skel-head">
                <div class="bg-skel-chip skel"></div>
                <div class="bg-skel-line sm skel bg-skel-count"></div>
              </div>

              <div class="bg-skel-line lg skel bg-skel-title"></div>
              <div class="bg-skel-line sm skel"></div>

              <div class="bg-skel-line skel bg-skel-line-primary"></div>
              <div class="bg-skel-line skel bg-skel-line-secondary"></div>

              <div class="bg-skel-btn skel"></div>
            </div>
          </article>
        `;
      })
      .join("");
  }

  function getTypeIconSvg(type) {
    switch (type) {
      case "serie":
        // Pantalla / TV
        return `
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none"
                stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <rect x="3" y="5" width="18" height="12" rx="2"></rect>
            <path d="M8 19h8"></path>
          </svg>
        `;
      case "pelicula":
        // Claqueta
        return `
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none"
                stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <rect x="3" y="7" width="18" height="13" rx="2"></rect>
            <path d="M3 7l3-4 4 4 3-4 4 4 3-4"></path>
          </svg>
        `;
      case "book":
        // Libro abierto
        return `
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none"
                stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M4 5h7a3 3 0 0 1 3 3v11H7a3 3 0 0 0-3-3V5z"></path>
            <path d="M20 5h-7a3 3 0 0 0-3 3v11h7a3 3 0 0 1 3-3V5z"></path>
          </svg>
        `;
      case "game":
        // Mando
        return `
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none"
                stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M6 15l2-2h8l2 2"></path>
            <path d="M7 9h2"></path>
            <path d="M8 8v2"></path>
            <circle cx="16.5" cy="9.5" r="1"></circle>
            <circle cx="19" cy="11" r="1"></circle>
          </svg>
        `;
      default:
        // Contenido genérico
        return `
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none"
                stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <rect x="4" y="4" width="16" height="16" rx="3"></rect>
          </svg>
        `;
    }
  }

  function statusMatches(item, statusFilter) {
    if (statusFilter === "in_progress") {
      return ["watching", "reading", "playing", "in_progress"].includes(item.status);
    }
    if (statusFilter === "not_started") {
      return item.status === "not_started";
    }
    if (statusFilter === "completed") {
      return item.status === "completed";
    }
    return true;
  }

  // HOME-04B3B.6: restaurar exclusivamente la operacion emitida.
  function createHomeQuickUndo(itemId, token) {
    if (
      typeof token !== "string" ||
      !/^[a-f0-9]{64}$/.test(token) ||
      typeof ApiClient.undoLibraryUpdate !== "function"
    ) {
      return null;
    }

    let busy = false;
    let done = false;

    return async () => {
      if (busy || done) return;

      busy = true;

      try {
        assertHomeMutationOk(
          await ApiClient.undoLibraryUpdate(itemId, token),
          "undo_failed"
        );

        done = true;

        // Los efectos visuales no condicionan la restauracion.
        try {
          const safeId = _getHomeSafeItemId(itemId);

          const pending = safeId
            ? document.querySelector(
                `.cw-card.is-pending[data-id="${safeId}"]`
              )
            : null;

          if (pending) pending.remove();

          if (
            _normalizeHomeItemId(lastResumedItemId) ===
            _normalizeHomeItemId(itemId)
          ) {
            lastResumedItemId = null;
          }
        } catch (_) {}

        window.toast?.({
          title: window.I18n.t("home_quick_progress_undo_success_title"),
          message: window.I18n.t("home_quick_progress_undo_success_message"),
          type: "success",
          duration: 2400
        });
      } catch (error) {
        const reason =
          error?.body?.error ||
          error?.reason ||
          error?.result?.reason ||
          "";

        window.toast?.({
          title: window.I18n.t("home_quick_progress_undo_error_title"),
          message: window.I18n.t(
            reason === "undo_unavailable"
              ? "library_undo_error_unavailable"
              : "common_try_again"
          ),
          type: "error",
          duration: 3200
        });
      } finally {
        busy = false;
      }
    };
  }

  async function applyProgressTick(itemId, sourceBtn = null) {
    if (!itemId) return;

    // Evitar doble click.
    if (sourceBtn && sourceBtn.dataset.busy === "1") return;
    if (sourceBtn) sourceBtn.dataset.busy = "1";

    const prevHtml = sourceBtn ? sourceBtn.innerHTML : null;
    if (sourceBtn) {
      sourceBtn.disabled = true;
      sourceBtn.innerHTML = `
        <span class="btn-spinner" aria-hidden="true"></span>
        <span>${window.I18n.t("home_quick_progress_updating")}</span>
      `;
    }

    try {
      const res = assertHomeMutationOk(
        await ApiClient.applyQuickProgress(
          itemId,
          { includeUndoReceipt: true }
        ),
        "quick_progress_failed"
      );

      const title = res?.justCompleted
        ? window.I18n.t("home_quick_progress_completed_title")
        : window.I18n.t("home_quick_progress_updated_title");

      const message = res?.justCompleted
        ? window.I18n.t("home_quick_progress_completed_message")
        : (res?.deltaLabel
            ? window.I18n.t("home_quick_progress_updated_with_label", { label: res.deltaLabel })
            : window.I18n.t("home_quick_progress_updated_message"));

      if (res?.justCompleted) {
        playCompleteFx(itemId);
      }

      const undo = createHomeQuickUndo(
        itemId,
        res?.undoToken
      );

      window.toast?.({
        title,
        message,
        type: res?.justCompleted ? "success" : "info",
        duration: 5200,
        actionLabel: undo ? window.I18n.t("common_undo") : null,
        onAction: undo
      });

    } catch (e) {
      console.error(e);
      window.toast?.({
        title: window.I18n.t("home_quick_progress_save_error_title"),
        message: window.I18n.t("common_try_again"),
        type: "error",
        duration: 3600
      });
    } finally {
      if (sourceBtn) {
        sourceBtn.disabled = false;
        sourceBtn.dataset.busy = "0";
        sourceBtn.innerHTML = prevHtml || sourceBtn.innerHTML;
      }
    }
  }

  function playCompleteFx(itemId) {
    const normalizedItemId = _normalizeHomeItemId(itemId);
    if (!normalizedItemId) return;
    const safeItemId = _getHomeSafeItemId(normalizedItemId);

    // 1) Botón de última actividad (si coincide)
    const lastBtn = document.querySelector("#btnMarkLastActivity");
    if (lastBtn && _normalizeHomeItemId(lastBtn.dataset.itemId) === normalizedItemId) {
      lastBtn.classList.remove("btn-complete-fx");
      void lastBtn.offsetWidth;
      lastBtn.classList.add("btn-complete-fx");

      const bar = document.querySelector("#lastActivityProgressFill");
      if (bar) {
        bar.classList.remove("complete-fx-bar");
        void bar.offsetWidth;
        bar.classList.add("complete-fx-bar");
      }
    }

    // 2) Card del grid “Continúa donde lo dejaste”
    const cwCard = safeItemId
      ? document.querySelector(`.cw-card[data-id="${safeItemId}"]`)
      : null;
    if (cwCard) {
      cwCard.classList.remove("complete-fx");
      void cwCard.offsetWidth;
      cwCard.classList.add("complete-fx");
    }

    // 3) Botón “Progreso hecho” del grid
    const cwBtn = safeItemId
      ? document.querySelector(`.cw-tick-btn[data-id="${safeItemId}"]`)
      : null;
    if (cwBtn) {
      cwBtn.classList.remove("btn-complete-fx");
      void cwBtn.offsetWidth;
      cwBtn.classList.add("btn-complete-fx");
    }

    // Limpieza por si se queda pegada la clase
    setTimeout(() => {
      if (cwCard) cwCard.classList.remove("complete-fx");
      if (cwBtn) cwBtn.classList.remove("btn-complete-fx");
      if (lastBtn) lastBtn.classList.remove("btn-complete-fx");
      const bar = document.querySelector("#lastActivityProgressFill");
      if (bar) bar.classList.remove("complete-fx-bar");
    }, 700);
  }

  // Helper defensivo (por si no existe en este archivo)
  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  async function retomarItem(itemId, card) {
    if (!itemId || !card) return;

    // Evitar doble click.
    if (card.dataset.busy === "1") return;

    const btn = card.querySelector(".btn-retomar");
    const prevBtnHtml = btn ? btn.innerHTML : "";

    if (btn && btn.dataset.busy === "1") return;

    card.dataset.busy = "1";

    if (btn) btn.dataset.busy = "1";

    if (btn) {
      btn.disabled = true;
      btn.innerHTML = `
        <span class="btn-spinner" aria-hidden="true"></span>
        <span>${window.I18n.t("home_backlog_resuming")}</span>
      `;
    }

    card.classList.add("is-removing");

    try {
      await new Promise((r) => setTimeout(r, 220));

      const progRes = assertHomeMutationOk(
        await ApiClient.applyQuickProgress(
          itemId,
          { includeUndoReceipt: true }
        ),
        "quick_progress_failed"
      );

      const days = Math.max(0, Number(progRes?.daysSinceLast ?? 0));
      const dayKey = days === 1 ? "home_day_singular" : "home_day_plural";
      const delta = progRes?.deltaLabel
        ? `${window.I18n.t("home_quick_progress_updated_prefix")} ${progRes.deltaLabel}`
        : window.I18n.t("home_quick_progress_updated_fallback");
      const toastTitle = progRes?.justCompleted
        ? window.I18n.t("home_quick_progress_completed_title")
        : (days >= 7
            ? window.I18n.t("home_quick_progress_resumed_after")
                .replace("{days}", String(days))
                .replace("{unit}", window.I18n.t(dayKey))
            : window.I18n.t("home_quick_progress_resumed_title"));
      const toastMessage = progRes?.justCompleted
        ? window.I18n.t("home_quick_progress_completed_message")
        : delta;

      const undo = createHomeQuickUndo(
        itemId,
        progRes?.undoToken
      );

      window.toast?.({
        title: toastTitle,
        message: toastMessage,
        type: "success",
        duration: 5200,
        actionLabel: undo ? window.I18n.t("common_undo") : null,
        onAction: undo
      });

      lastResumedItemId = _normalizeHomeItemId(itemId);

    } catch (err) {

      card.classList.remove("is-removing");

      if (btn) {
        btn.disabled = false;
        btn.innerHTML = prevBtnHtml || window.I18n.t("home_backlog_resume");
      }

      if (btn) btn.dataset.busy = "0";

      card.dataset.busy = "0";

      window.toast?.({
        title: window.I18n.t("home_backlog_resume_error_title"),
        message: window.I18n.t("common_try_again"),
        type: "error",
        duration: 3600
      });

      console.error("[Home] resumeLibraryItem failed", err);
    }
  }

  function renderContinueWatching() {
    if (!continueGrid) return;

    let items = cwAllItems.slice();

    // Filtros (con progreso real)
    items = items.filter((item) => {
      const pct = Number(item.progressPercent ?? 0);

      // Tipo
      if (cwTypeFilter !== "all" && item.type !== cwTypeFilter) return false;

      // Estado basado en progreso real
      if (cwStatusFilter === "in_progress") {
        // SOLO 1..99
        if (!(pct > 0 && pct < 100)) return false;
      } else if (cwStatusFilter === "not_started") {
        // SOLO 0
        if (!(pct <= 0)) return false;
      } else if (cwStatusFilter === "completed") {
        // SOLO 100
        if (!(pct >= 100 || item.status === "completed")) return false;
      } else {
        // all -> no hacemos nada
      }

      // Además, respetamos tu statusMatches por compatibilidad
      if (!statusMatches(item, cwStatusFilter)) return false;

      return true;
    });

    // Ordenar por última actividad (más reciente primero)
    items.sort((a, b) => new Date(b.lastActivityAt) - new Date(a.lastActivityAt));
    const total = items.length;
    const showAllBtn = document.getElementById("btnGoLibraryFromContinue");
    const hasMoreThanLimit = total > CONTINUE_LIMIT;
    const visibleItems = items.slice(0, CONTINUE_LIMIT);

    // Guardar IDs visibles (los que realmente se pintan en "Continúa")
    cwVisibleIds = new Set(visibleItems.map((it) => it.id));

    // Contador
    if (continueCountLabel) {
      const countKey =
        total === 1
          ? "home_continue_count_singular"
          : "home_continue_count_plural";

      continueCountLabel.textContent = `${total} ${window.I18n.t(countKey)}`;
    }

    // Botón "Ver todo"
    if (showAllBtn) {
      showAllBtn.hidden = !hasMoreThanLimit;
    }

    if (!total) {
      const hasLibraryItems = Array.isArray(cwAllItems) && cwAllItems.length > 0;
      const isFilteredView = cwTypeFilter !== "all" || cwStatusFilter !== "in_progress";

      const emptyTitle = hasLibraryItems
        ? (isFilteredView
            ? window.I18n.t("home_continue_empty_filtered_title")
            : window.I18n.t("home_continue_empty_title"))
        : window.I18n.t("home_continue_empty_idle_title");

      const emptyText = hasLibraryItems
        ? (isFilteredView
            ? window.I18n.t("home_continue_empty_filtered_text")
            : window.I18n.t("home_continue_empty_text"))
        : window.I18n.t("home_continue_empty_idle_text");

      const primaryActionHtml = isFilteredView
        ? `
            <button type="button" class="btn-primary btn-sm" id="btnContinueResetFilters">
              ${window.I18n.t("home_continue_reset_filters")}
            </button>
          `
        : `
            <button type="button" class="btn-primary btn-sm" id="btnContinueGoLibrary">
              ${window.I18n.t("home_continue_go_library")}
            </button>
          `;

      const secondaryActionHtml = `
        <button type="button" class="btn-secondary btn-sm" id="btnContinueGoExplore">
          ${window.I18n.t("home_continue_go_explore")}
        </button>
      `;

      continueGrid.innerHTML = `
        <div class="empty-state home-continue-empty">
          <div class="empty-state-card" role="status" aria-live="polite">
            <div class="empty-state-icon" aria-hidden="true">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none"
                stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path>
                <path d="M6.5 17A2.5 2.5 0 0 0 4 14.5V6.5A2.5 2.5 0 0 1 6.5 4H20v13"></path>
              </svg>
            </div>

            <div class="empty-state-main">
              <h3 class="empty-state-title">${emptyTitle}</h3>
              <p class="empty-state-text">${emptyText}</p>

              <div class="empty-state-actions">
                ${primaryActionHtml}
                ${secondaryActionHtml}
              </div>
            </div>
          </div>
        </div>
      `;

      const btnContinueResetFilters = document.getElementById("btnContinueResetFilters");
      if (btnContinueResetFilters) {
        btnContinueResetFilters.addEventListener("click", () => {
          cwTypeFilter = "all";
          cwStatusFilter = "in_progress";

          document.querySelectorAll(".cw-type-pill").forEach((btn) => {
            btn.classList.toggle("active", btn.dataset.type === "all");
          });

          document.querySelectorAll(".cw-status-pill").forEach((btn) => {
            btn.classList.toggle("active", btn.dataset.status === "in_progress");
          });

          renderContinueWatching();
        });
      }

      const btnContinueGoLibrary = document.getElementById("btnContinueGoLibrary");
      if (btnContinueGoLibrary) {
        btnContinueGoLibrary.addEventListener("click", () => {
          const libraryBtn = document.querySelector('.nav-item-btn[data-view="library"]');
          if (libraryBtn) libraryBtn.click();
          document.querySelector("main.app-main")?.scrollTo({ top: 0, behavior: "smooth" });
        });
      }

      const btnContinueGoExplore = document.getElementById("btnContinueGoExplore");
      if (btnContinueGoExplore) {
        btnContinueGoExplore.addEventListener("click", () => {
          const exploreBtn = document.querySelector('.nav-item-btn[data-view="explore"]');
          if (exploreBtn) exploreBtn.click();
          document.querySelector("main.app-main")?.scrollTo({ top: 0, behavior: "smooth" });
        });
      }

      return;
    }

    continueGrid.innerHTML = visibleItems
    .map((item) => {
      const itemId = _normalizeHomeItemId(item.id);
      if (!itemId) return "";
      const pct = Math.max(0, Math.min(100, item.progressPercent || 0));
      // QA-DS09-06: formato visual, sin redondear el dato.
      const progressPercentLabel = new Intl.NumberFormat(
        window.I18n?.getLang?.() === "en" ? "en-US" : "es-ES",
        { style: "percent", maximumFractionDigits: 1 }
      ).format((pct < 100 ? Math.min(pct, 99.9) : pct) / 100);
      const disabled = pct >= 100 ? "disabled" : "";
      const completedClass = pct >= 100 ? " cw-card--completed" : "";
      const platformHtml = item.platform
        ? `<span class="cw-platform-pill">${_escapeHomeAttribute(item.platform)}</span>`
        : "";
      const footerLabel = pct >= 100 ? window.I18n.t("home_continue_completed") : progressPercentLabel;
      const isCompleted = pct >= 100;
      const typeIconSvg = window.LibraryUI?.renderLibraryTypeIcon?.(item.type) || getTypeIconSvg(item.type);
      const typeIconLabel = typeLabel(item.type);
      const buttonInnerHtml = isCompleted
        ? window.I18n.t("home_continue_completed")
        : `  ${window.I18n.t("home_continue_progress_done")} `;;

      const coverUrl = _normalizeHomeCoverUrl(item.cover);
      const coverHtml = coverUrl
        ? `<img class="cw-cover-image" src="${_escapeHomeAttribute(coverUrl)}" alt="" loading="lazy" decoding="async" aria-hidden="true">`
        : "";

      return `
      <article class="cw-card${completedClass}" data-id="${_escapeHomeAttribute(itemId)}">
        <div class="cw-cover">
          ${coverHtml}

        </div>
        <div class="cw-body">
          <span class="cw-cover-type-badge" data-kind="${_escapeHomeAttribute(item.type)}" role="img" aria-label="${_escapeHomeAttribute(typeIconLabel)}" title="${_escapeHomeAttribute(typeIconLabel)}">
            ${typeIconSvg}
            <span>${_escapeHomeAttribute(typeIconLabel)}</span>
          </span>
          <div class="cw-title-row">
            <div class="cw-title-with-icon">
              <div class="cw-title">${_escapeHomeAttribute(item.title)}</div>
            </div>
            ${platformHtml}
          </div>
          <div class="cw-meta">${_escapeHomeAttribute(formatMetaLine(item))}</div>
          <div class="cw-progress-label cw-progress-summary">
            <span>${_escapeHomeAttribute(item.progressLabel)}</span>
            <span class="cw-progress-percent">${_escapeHomeAttribute(footerLabel)}</span>
          </div>
          <div class="cw-progress-bar">
            <progress
              class="cw-progress-fill"
              value="${pct}"
              max="100"
              aria-label="${progressPercentLabel}"
            ></progress>
          </div>
          <div class="cw-footer-row">
            <button type="button" class="btn-secondary cw-register-btn" aria-haspopup="dialog" data-id="${_escapeHomeAttribute(itemId)}">
              ${_escapeHomeAttribute(getHomeCardProgressLabel(item.type))}
            </button>

            <button class="cw-tick-btn" data-id="${_escapeHomeAttribute(itemId)}" ${disabled}>
              ${buttonInnerHtml}
            </button>
          </div>
        </div>
      </article>
    `;
    })
    .join("");

    // Micro-feedback: resaltar el item retomado cuando aparece en "Continúa..."
    if (lastResumedItemId) {
      const safeLastResumedItemId = _getHomeSafeItemId(lastResumedItemId);
      const el = safeLastResumedItemId
        ? continueGrid.querySelector(`.cw-card[data-id="${safeLastResumedItemId}"]`)
        : null;

      if (el) {
        el.classList.remove("is-highlight");
        void el.offsetWidth; // reinicia animación
        el.classList.add("is-highlight");

        // Scroll suave solo si no está visible
        const rect = el.getBoundingClientRect();
        if (rect.top < 0 || rect.bottom > window.innerHeight) {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      }

      // Importante: limpiar para que solo ocurra una vez
      lastResumedItemId = null;
    }

    // HOME-03: el editor existente guarda solo tras confirmacion.
    continueGrid.querySelectorAll(".cw-register-btn").forEach((btn) => {
      btn.addEventListener("click", () => { void openHomeCardProgress(btn); });
    });

    // Listeners de los ticks
    continueGrid.querySelectorAll(".cw-tick-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = _normalizeHomeItemId(btn.dataset.id);
        if (!id) return;
        if (btn.disabled) return;
        if (btn.dataset.busy === "1") return;

        // --- 1) ANIMACIÓN POP SUAVE DEL BOTÓN ---
        btn.classList.remove("btn-progress-anim");
        void btn.offsetWidth; // reinicia animación
        btn.classList.add("btn-progress-anim");

        // --- 2) LÓGICA DEL PROGRESO ---
        invalidateHomeCardProgress();
        applyProgressTick(id, btn);

        // (El re-render lo hace applyProgressTick internamente)
      });
    });
  }

  async function initContinueWatching() {
    try {
      cwAllItems = await ApiClient.getContinueWatchingItems();

      // Orden inteligente: más reciente primero
      cwAllItems.sort((a, b) => {
        const ap = Number(a.progressPercent ?? 0);
        const bp = Number(b.progressPercent ?? 0);

        const aBucket = ap >= 100 ? 2 : ap <= 0 ? 1 : 0; // 0=in_progress,1=not_started,2=completed
        const bBucket = bp >= 100 ? 2 : bp <= 0 ? 1 : 0;

        if (aBucket !== bBucket) return aBucket - bBucket;

        const aDate = new Date(a.lastActivityAt || a.updatedAt || a.createdAt || 0).getTime();
        const bDate = new Date(b.lastActivityAt || b.updatedAt || b.createdAt || 0).getTime();
        return bDate - aDate;
      });

      renderContinueWatching();
    } catch (e) {
      console.error("Error cargando 'Continúa donde lo dejaste'", e);

      if (continueGrid) {
        continueGrid.innerHTML = `
          <div class="empty-card">
            <div class="empty-card-title">${window.I18n.t("home_continue_error_title")}</div>

            <div class="empty-card-text">${window.I18n.t("home_continue_error_text")}</div>
          </div>
        `;
      }
    }
  }

// NEW-02: seleccion de Inicio antes de cargar sus paneles.
let homeVariantGeneration = 0;
let homeCurrentVariant = "loading";
let homeWelcomeExited = false;
let homeWelcomeSkipBusy = false;
let homeWelcomeName = "";

function homeVariantElements() {
  return {
    habitual: document.getElementById("ds09HabitualHomeMount"),
    mount: document.getElementById("ds09NewHomeMount"),
    status: document.getElementById("ds09HomeVariantStatus"),
    message: document.getElementById("ds09HomeVariantMessage"),
    retry: document.getElementById("ds09HomeVariantRetry")
  };
}

function setHomeVariantStatus(key = "", retry = false) {
  const elements = homeVariantElements();

  if (!elements.status || !elements.message || !elements.retry) {
    return;
  }

  // DS-09: carga inicial de Inicio.
  // El skeleton no determina la variante del usuario.
  const skeleton = document.getElementById("ds09HomeSkeleton");

  if (skeleton) {
    const wasVisible = !skeleton.hidden;

    if (retry || homeCurrentVariant === "new") {
      skeleton.hidden = true;

      if (wasVisible) {
        document.getElementById("view-home")
          ?.setAttribute("aria-busy", "false");
      }

    } else if (
      key === "home_loading" &&
      homeCurrentVariant === "loading"
    ) {
      skeleton.hidden = false;

      document.getElementById("view-home")
        ?.setAttribute("aria-busy", "true");
    }
  }

  elements.status.hidden = !key;
  elements.retry.hidden = !retry;

  if (key) {
    elements.message.dataset.i18n = key;
    elements.message.textContent = window.I18n.t(key);
  }
}

function showHabitualHomeVariant() {
  const { habitual, mount } = homeVariantElements();

  // Nunca volver a montar bienvenida durante este documento.
  homeWelcomeExited = true;
  homeCurrentVariant = "habitual";
  homeWelcomeName = "";
  invalidateHomeSteps();
  homeStepsCache = null;

  if (typeof invalidateHomePopular === "function") {
    invalidateHomePopular(true);
  }

  if (typeof invalidateHomeNewProgress === "function") {
    invalidateHomeNewProgress(true);
  }

  if (mount) {
    mount.hidden = true;
    mount.replaceChildren();
  }

  if (habitual) habitual.hidden = false;

  setHomeVariantStatus();
}

function updateHomeWelcomeGreeting() {
  const { mount } = homeVariantElements();

  const greeting = mount?.querySelector(
    "[data-ds09-new-greeting]"
  );

  if (!greeting) return;

  const t = key => window.I18n.t(key);

  greeting.textContent = homeWelcomeName
    ? t("home_new_personal_greeting")
        .replace("{name}", () => homeWelcomeName)
        .replace("{title}", () => t("home_ds09_new_title"))
    : t("home_ds09_new_title");

  // Evitar que la traduccion generica sobrescriba
  // el saludo personalizado en un cambio de idioma.
  greeting.removeAttribute("data-i18n");

  const button = mount.querySelector("#ds09WelcomeSkip");

  if (button) {
    button.textContent = t("home_new_skip");
    button.disabled = homeWelcomeSkipBusy;
  }
}

function renderHomeWelcomeVariant() {
  if (homeWelcomeExited) return false;

  const { habitual, mount } = homeVariantElements();

  const template = document.getElementById("ds09NewHomeTemplate");

  if (!habitual || !mount || !template?.content) {
    throw new Error("home_welcome_template_unavailable");
  }

  let header = mount.querySelector(".ds09-new-header");

  if (!header) {
    const fragment = template.content.cloneNode(true);

    header = fragment.querySelector(".ds09-new-header");

    const layout = fragment.querySelector(".ds09-new-layout");

    if (!header || !layout) {
      throw new Error("invalid_home_welcome_template");
    }

    // NEW-03/04/05/06 activaran los espacios progresivamente.
    // No mostrar acciones ni datos de demostracion.
    const pending = document.createElement("div");

    pending.hidden = true;
    pending.setAttribute("data-ds09-new-pending", "");

    layout.replaceWith(pending);
    pending.append(layout);

    const button = document.createElement("button");

    button.type = "button";
    button.id = "ds09WelcomeSkip";
    button.className = "ds09-welcome-skip";

    button.addEventListener("click", () => {
      void leaveHomeWelcome();
    });

    const feedback = document.createElement("p");

    feedback.className = "ds09-welcome-feedback";
    feedback.setAttribute("role", "status");
    feedback.setAttribute("aria-live", "polite");

    header.append(button, feedback);
    mount.replaceChildren(fragment);
  }

  window.I18n.applyTranslations?.(mount);

  updateHomeWelcomeGreeting();

  habitual.hidden = true;
  mount.hidden = false;
  homeCurrentVariant = "new";

  setHomeVariantStatus();

  return true;
}

async function resolveHomeVariant() {
  // QA-DS09-03: una salida ya confirmada permite cargar
  // el Inicio habitual aunque el finally siga pendiente.
  if (homeWelcomeExited) {
    return true;
  }

  if (homeWelcomeSkipBusy) return false;

  const generation = ++homeVariantGeneration;

  if (homeCurrentVariant !== "new") {
    setHomeVariantStatus("home_loading");
  }

  try {
    const state = await ApiClient.getHomeOnboardingState();

    if (
      generation !== homeVariantGeneration ||
      homeWelcomeSkipBusy
    ) {
      return false;
    }

    if (state?.variant === "habitual") {
      showHabitualHomeVariant();
      return true;
    }

    if (state?.variant !== "new") {
      throw new Error("invalid_home_variant");
    }

    if (!renderHomeWelcomeVariant()) return false;

    // Mostrar inmediatamente el boton de saltar.
    // La personalizacion del nombre no bloquea la salida.
    if (!homeWelcomeName) {
      try {
        const user = await ApiClient.getUser();

        if (
          generation === homeVariantGeneration &&
          !homeWelcomeExited &&
          homeCurrentVariant === "new"
        ) {
          homeWelcomeName =
            typeof user?.name === "string"
              ? user.name.trim()
              : "";

          updateHomeWelcomeGreeting();
        }
      } catch (_) {
        // Sin nombre disponible: saludo generico.
      }
    }

    return false;
  } catch (_) {
    if (generation !== homeVariantGeneration) {
      return false;
    }

    // Si ya estaba visible, conservar la bienvenida
    // y su boton incluso cuando falle la lectura.
    setHomeVariantStatus(
      "home_new_variant_error",
      true
    );

    return false;
  }
}

async function leaveHomeWelcome() {
  if (
    homeWelcomeExited ||
    homeWelcomeSkipBusy ||
    homeCurrentVariant !== "new"
  ) {
    return false;
  }

  const { mount } = homeVariantElements();

  const button = mount?.querySelector("#ds09WelcomeSkip");

  const feedback = mount?.querySelector(
    ".ds09-welcome-feedback"
  );

  if (!button || !feedback) return false;

  homeWelcomeSkipBusy = true;

  // Invalidar lecturas iniciadas antes de pulsar saltar.
  ++homeVariantGeneration;
  invalidateHomeSteps();

  if (typeof invalidateHomePopular === "function") {
    invalidateHomePopular();
  }

  if (typeof invalidateHomeNewProgress === "function") {
    invalidateHomeNewProgress();
  }

  button.disabled = true;

  feedback.textContent = window.I18n.t(
    "home_new_skip_saving"
  );

  try {
    const result = await ApiClient.skipHomeOnboarding();

    if (result?.variant !== "habitual") {
      throw new Error("invalid_home_skip_result");
    }

    showHabitualHomeVariant();

    if (
      document.querySelector("#view-home")
        ?.classList.contains("is-active")
    ) {
      const heading = document.getElementById("welcomeName")
        ?.closest("h2");

      if (heading) {
        heading.setAttribute("tabindex", "-1");
        heading.focus({ preventScroll: true });
      }

      // Reutilizar el refresco habitual y su cola existente.
      void refreshHomeIfActive({ silent: true }).catch(
        console.error
      );
    }

    return true;
  } catch (_) {
    feedback.textContent = window.I18n.t(
      "home_new_skip_error"
    );

    return false;
  } finally {
    homeWelcomeSkipBusy = false;
    button.disabled = false;

    if (
      !homeWelcomeExited &&
      mount?.querySelector(".ds09-steps-panel")
    ) {
      void refreshHomeWelcomeSteps()
        .catch(console.error);

      if (typeof refreshHomePopular === "function") {
        void refreshHomePopular();
      }

      if (typeof refreshHomeNewProgress === "function") {
        void refreshHomeNewProgress();
      }

      if (typeof activateHomeNewCollaboration === "function") {
        activateHomeNewCollaboration();
      }
    }
  }
}

function initHomeVariantControls() {
  document.getElementById("ds09HomeVariantRetry")
    ?.addEventListener("click", () => {
      void refreshHomeIfActive().catch(console.error);
    });
}

// NEW-03B: primeros pasos funcionales.
let homeStepsGeneration = 0;
let homeStepsCache = null;
let homeStepsActionBusy = false;

function homeStepsIsActive() {
  return document.querySelector("#view-home")
    ?.classList.contains("is-active") === true;
}

function ensureHomeStepsPanel() {
  const { mount } = homeVariantElements();

  const panel = mount?.querySelector(
    ".ds09-steps-panel"
  );

  if (!panel) return null;

  if (homeStepsCache?.panel === panel) {
    return homeStepsCache;
  }

  const pending = mount.querySelector(
    "[data-ds09-new-pending]"
  );

  const layout = mount.querySelector(
    ".ds09-new-layout"
  );

  const aside = mount.querySelector(
    ".ds09-new-aside"
  );

  const list = panel.querySelector(
    ".ds09-steps-list"
  );

  const progress = panel.querySelector(
    "[data-ds09-steps-progress]"
  );

  const count = panel.querySelector(
    "[data-ds09-steps-count]"
  );

  if (
    !pending || !layout || !aside ||
    !list || !progress || !count
  ) {
    throw new Error("home_steps_template_invalid");
  }

  const actions = {
    library: "home_ds09_step_add_action",
    import: "library_import_cta",
    privacy: "home_ds09_step_review_action"
  };

  const rows = {};

  // Validar todos los marcadores antes de modificar el DOM.
  for (const key of [
    "email", "library", "import", "privacy"
  ]) {
    const row = panel.querySelector(
      `[data-ds09-step="${key}"]`
    );

    const status = row?.querySelector(
      `[data-ds09-step-action="${key}"]`
    );

    const content = row?.querySelector(
      ".ds09-step-content"
    );

    if (!row || !status || !content) {
      throw new Error("home_steps_row_invalid");
    }

    rows[key] = {
      row,
      status,
      content,
      button: null,
      detail: null,
      actionKey: actions[key]
    };
  }

  for (const [key, entry] of Object.entries(rows)) {
    const originalClass = entry.status.className;

    entry.status.removeAttribute("data-i18n");
    entry.status.removeAttribute("data-ds09-step-action");

    entry.status.className = "ds09-step-status";
    entry.status.hidden = true;
    entry.status.textContent = "";

    if (key !== "email") {
      const button = document.createElement("button");

      button.type = "button";
      button.className = originalClass;
      button.hidden = true;

      button.setAttribute(
        "data-ds09-step-action",
        key
      );

      button.addEventListener("click", () => {
        void openHomeStepsAction(key);
      });

      entry.row.append(button);
      entry.button = button;
    }

    if (key === "library") {
      const detail = document.createElement("span");

      detail.className = "ds09-step-detail";

      entry.content.append(detail);
      entry.detail = detail;
    }
  }

  const feedback = document.createElement("p");

  feedback.className = "ds09-steps-feedback";
  feedback.setAttribute("role", "status");
  feedback.setAttribute("aria-live", "polite");
  feedback.setAttribute("tabindex", "-1");

  const retry = document.createElement("button");

  retry.type = "button";
  retry.className = "ds09-step-action ds09-steps-retry";
  retry.hidden = true;

  retry.addEventListener("click", () => {
    void refreshHomeIfActive({ silent: true })
      .catch(console.error);
  });

  panel.append(feedback, retry);

  // Activar exclusivamente primeros pasos.
  for (const key of [
    "popular", "progress", "collaboration"
  ]) {
    const slot = mount.querySelector(
      `[data-ds09-new-slot="${key}"]`
    );

    if (slot) slot.hidden = true;
  }

  aside.hidden = true;

  layout.setAttribute(
    "data-ds09-steps-only",
    ""
  );

  list.hidden = true;
  count.hidden = true;
  progress.hidden = true;

  pending.hidden = false;

  homeStepsCache = {
    panel,
    list,
    count,
    progress,
    feedback,
    retry,
    rows,
    ready: false
  };

  return homeStepsCache;
}

function invalidateHomeSteps() {
  ++homeStepsGeneration;

  if (!homeStepsCache) return;

  homeStepsCache.ready = false;

  homeStepsCache.panel.removeAttribute("aria-busy");

  for (const entry of Object.values(
    homeStepsCache.rows
  )) {
    entry.button?.setAttribute(
      "aria-disabled",
      "true"
    );
  }
}

function renderHomeStepsState(elements, state) {
  const t = key => window.I18n.t(key);

  elements.progress.value = state.completed;

  elements.count.textContent =
    t("home_new_steps_count")
      .replace("{count}", String(state.completed))
      .replace("{total}", String(state.total));

  let moveFocus = false;

  for (const [key, entry] of Object.entries(
    elements.rows
  )) {
    const completed = state.steps[key] === true;

    entry.row.dataset.state =
      completed ? "completed" : "pending";

    entry.status.textContent =
      completed ? t("home_new_steps_completed") : "";

    entry.status.hidden = !completed;

    if (entry.button) {
      if (
        completed &&
        document.activeElement === entry.button
      ) {
        moveFocus = true;
      }

      entry.button.textContent = t(entry.actionKey);
      entry.button.hidden = completed;

      entry.button.removeAttribute(
        "aria-disabled"
      );
    }

    if (entry.detail) {
      entry.detail.textContent =
        t("home_new_steps_library_count")
          .replace(
            "{count}",
            String(Math.min(5, state.libraryCount))
          )
          .replace("{total}", "5");
    }
  }

  if (document.activeElement === elements.retry) {
    moveFocus = true;
  }

  elements.list.hidden = false;
  elements.count.hidden = false;
  elements.progress.hidden = false;
  elements.retry.hidden = true;
  elements.ready = true;

  elements.feedback.textContent =
    state.requiredComplete
      ? t("home_new_steps_ready")
      : "";

  if (moveFocus) {
    elements.feedback.focus();
  }
}

async function refreshHomeWelcomeSteps() {
  if (
    homeWelcomeExited ||
    homeWelcomeSkipBusy ||
    homeCurrentVariant !== "new" ||
    !homeStepsIsActive()
  ) {
    return false;
  }

  const elements = ensureHomeStepsPanel();

  if (!elements) return false;

  invalidateHomeSteps();

  const generation = homeStepsGeneration;
  const variantGeneration = homeVariantGeneration;

  const current = () =>
    generation === homeStepsGeneration &&
    variantGeneration === homeVariantGeneration &&
    !homeWelcomeExited &&
    !homeWelcomeSkipBusy &&
    homeCurrentVariant === "new" &&
    homeStepsIsActive();

  const t = key => window.I18n.t(key);

  elements.panel.setAttribute("aria-busy", "true");

  elements.feedback.textContent =
    t("home_new_steps_loading");

  elements.retry.textContent =
    t("home_new_steps_retry");

  elements.retry.disabled = true;

  try {
    const state =
      await ApiClient.getHomeOnboardingSteps();

    if (!current()) return false;

    if (state?.variant === "habitual") {
      showHabitualHomeVariant();
      return true;
    }

    if (state?.variant !== "new") {
      throw new Error("home_steps_invalid_state");
    }

    renderHomeStepsState(elements, state);

    return true;
  } catch (_) {
    if (!current()) return false;

    const moveFocus = elements.list.contains(
      document.activeElement
    );

    elements.progress.removeAttribute("value");
    elements.progress.hidden = true;

    elements.count.textContent = "";
    elements.count.hidden = true;
    elements.list.hidden = true;
    elements.ready = false;

    elements.feedback.textContent =
      t("home_new_steps_error");

    elements.retry.hidden = false;
    elements.retry.disabled = false;

    if (moveFocus) elements.retry.focus();

    return false;
  } finally {
    if (generation === homeStepsGeneration) {
      elements.panel.removeAttribute("aria-busy");
      elements.retry.disabled = false;
    }
  }
}

async function openHomeStepsAction(key) {
  if (
    homeWelcomeExited ||
    homeWelcomeSkipBusy ||
    homeStepsActionBusy ||
    homeCurrentVariant !== "new" ||
    !homeStepsIsActive()
  ) {
    return false;
  }

  const elements = homeStepsCache;
  const entry = elements?.rows[key];

  if (
    !elements?.ready ||
    !entry?.button ||
    entry.button.hidden ||
    elements.list.hidden ||
    entry.row.dataset.state !== "pending"
  ) {
    return false;
  }

  homeStepsActionBusy = true;

  try {
    if (typeof window.Router?.showView !== "function") {
      throw new Error("home_steps_router_unavailable");
    }

    const views = {
      library: "explore",
      import: "library",
      privacy: "profile"
    };

    const view = views[key];

    if (!view) return false;

    // Router.showView es sincrono, confirmado en 1407A.
    window.Router.showView(view);

    if (
      !document.querySelector(`#view-${view}`)
        ?.classList.contains("is-active")
    ) {
      throw new Error("home_steps_navigation_failed");
    }

    if (key === "import") {
      const trigger = document.getElementById(
        "btnImportLibrary"
      );

      if (!trigger || trigger.disabled) {
        throw new Error("home_steps_import_unavailable");
      }

      trigger.focus();
      trigger.click();

      if (
        !document.getElementById("importLibraryModal")
          ?.classList.contains("is-open")
      ) {
        throw new Error("home_steps_import_not_opened");
      }
    }

    if (key === "privacy") {
      const trigger = document.querySelector(
        '#view-profile [data-profile-tab="privacidad"]'
      );

      if (!trigger || trigger.disabled) {
        throw new Error("home_steps_privacy_unavailable");
      }

      // Reutilizar el listener de profile-tabs.js.
      trigger.click();

      const layout = document.querySelector(
        "#view-profile .profile-layout"
      );

      if (
        layout?.dataset.activeProfileTab !== "privacidad" ||
        trigger.getAttribute("aria-pressed") !== "true"
      ) {
        throw new Error("home_steps_privacy_not_activated");
      }

      trigger.focus();
    }

    // Navegar nunca completa una tarea.
    return true;
  } catch (_) {
    const message = window.I18n.t(
      "home_new_steps_action_error"
    );

    elements.feedback.textContent = message;

    if (!homeStepsIsActive()) {
      window.toast?.({
        title: message,
        type: "error"
      });
    }

    return false;
  } finally {
    homeStepsActionBusy = false;
  }
}

function initHomeStepsControls() {
  document.addEventListener(
    "quacker:view-change",
    event => {
      if (event.detail?.viewId !== "home") {
        invalidateHomeSteps();
      }
    }
  );

  document.addEventListener(
    "quacker:data-changed",
    event => {
      if (
        homeWelcomeExited ||
        homeCurrentVariant !== "new" ||
        !["library", "privacy"].includes(
          event.detail?.kind
        )
      ) {
        return;
      }

      invalidateHomeSteps();

      if (homeStepsIsActive()) {
        void refreshHomeIfActive({ silent: true })
          .catch(console.error);
      }
    }
  );

  document.addEventListener(
    "quacker:lang-change",
    invalidateHomeSteps
  );
}
// FIN NEW-03B: primeros pasos funcionales.

// FIN NEW-02: controlador de variante.

// NEW-04B: populares funcionales.

let homePopularPanel = null;
let homePopularGeneration = 0;
let homePopularController = null;
let homePopularFeedCache = null;

const homePopularPendingAdds = new Set();
const HOME_POPULAR_TTL = 3 * 60 * 1000;

function homePopularEligible() {
  return !homeWelcomeExited &&
    !homeWelcomeSkipBusy &&
    homeCurrentVariant === "new" &&
    homeStepsIsActive() &&
    homeVariantElements().status?.hidden === true;
}

function homePopularText(key, title = "") {
  return window.I18n.t(key)
    .replace("{title}", () => title);
}

function homePopularCover(value) {
  if (typeof value !== "string") return "";

  try {
    const url = new URL(value);

    if (
      url.protocol !== "https:" ||
      url.hostname !== "image.tmdb.org" ||
      url.username ||
      url.password ||
      url.port ||
      !url.pathname.startsWith("/t/p/")
    ) return "";

    return url.href;
  } catch (_) {
    return "";
  }
}

function homePopularIdentity(item) {
  const identity =
    window.ItemIdentity?.normalizeContentIdentity?.(item);

  if (
    !identity?.ok ||
    identity.source !== "tmdb" ||
    !["serie", "pelicula"].includes(identity.type)
  ) return null;

  return identity;
}

function normalizeHomePopularItems(items, library) {
  const matches = new Map();

  for (const entry of library) {
    const identity = homePopularIdentity(entry);
    const id = String(entry?.id ?? "").trim();

    if (identity && id) {
      matches.set(identity.key, entry);
    }
  }

  const seen = new Set();
  const counts = { serie: 0, pelicula: 0 };
  const normalized = [];

  for (const item of items) {
    const identity = homePopularIdentity(item);

    if (
      !identity ||
      typeof item.title !== "string" ||
      !item.title.trim() ||
      seen.has(identity.key) ||
      counts[identity.type] >= 3
    ) continue;

    const existing = matches.get(identity.key);

    const next = {
      ...item,
      source: identity.source,
      type: identity.type,
      externalId: identity.externalId,
      title: item.title.trim(),
      cover: homePopularCover(item.cover),
      backdrop: homePopularCover(item.backdrop),
      __inLibrary: Boolean(existing),
      __libraryItemId: existing
        ? String(existing.id).trim()
        : "",
      __saving: false
    };

    if (existing) {
      next.status = existing.status;
      next.progress = existing.progress;

      next.meta = {
        ...(item.meta || {}),
        ...(existing.meta || {})
      };
    }

    next.eid = window.ItemIdentity.getExploreEid(next);

    if (!next.eid) continue;

    seen.add(identity.key);
    counts[identity.type]++;

    normalized.push({
      key: identity.key,
      item: next
    });
  }

  return normalized;
}

function ensureHomePopularPanel() {
  const { mount } = homeVariantElements();

  const slot = mount?.querySelector(
    '[data-ds09-new-slot="popular"]'
  );

  const panel = slot?.querySelector(".ds09-popular-panel");
  const grid = panel?.querySelector(".ds09-popular-grid");

  if (!slot || !panel || !grid) return null;

  if (homePopularPanel?.panel === panel) {
    return homePopularPanel;
  }

  const status = document.createElement("p");
  status.className = "ds09-popular-feedback";
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");

  const actionStatus = document.createElement("p");
  actionStatus.className = "ds09-popular-feedback";
  actionStatus.setAttribute("role", "status");
  actionStatus.setAttribute("aria-live", "polite");

  const retry = document.createElement("button");
  retry.type = "button";
  retry.className = "ds09-popular-retry";
  retry.hidden = true;

  retry.addEventListener("click", () => {
    homePopularFeedCache = null;
    void refreshHomePopular();
  });

  // Retirar la unica tarjeta inerte de la plantilla.
  grid.replaceChildren();
  grid.hidden = true;

  panel.append(status, actionStatus, retry);

  homePopularPanel = {
    slot,
    panel,
    grid,
    status,
    actionStatus,
    retry,
    entries: new Map(),
    ready: false
  };

  slot.hidden = false;

  return homePopularPanel;
}

function syncHomePopularButtons(panel = homePopularPanel) {
  if (!panel) return;

  for (const entry of panel.entries.values()) {
    const pending = homePopularPendingAdds.has(entry.key);
    const added = entry.item.__inLibrary === true;

    entry.open.setAttribute(
      "aria-disabled",
      String(!panel.ready)
    );

    entry.add.setAttribute(
      "aria-disabled",
      String(!panel.ready || pending || added)
    );

    entry.add.setAttribute("aria-busy", String(pending));

    entry.add.setAttribute(
      "data-state",
      added ? "added" : pending ? "saving" : "available"
    );

    entry.add.textContent = added ? "✓" : pending ? "…" : "+";

    entry.add.setAttribute(
      "aria-label",
      homePopularText(
        added
          ? "home_new_popular_added"
          : "home_new_popular_add",
        entry.item.title
      )
    );

    entry.open.setAttribute(
      "aria-label",
      homePopularText(
        "home_new_popular_open",
        entry.item.title
      )
    );
  }
}

function invalidateHomePopular(clear = false) {
  ++homePopularGeneration;

  homePopularController?.abort();
  homePopularController = null;

  if (homePopularPanel) {
    homePopularPanel.ready = false;
    homePopularPanel.panel.removeAttribute("aria-busy");
    syncHomePopularButtons();
  }

  if (clear === true) {
    homePopularPanel = null;
    homePopularFeedCache = null;
  }
}

function createHomePopularCard(key, item) {
  const card = document.createElement("li");
  card.className = "ds09-popular-card";

  const poster = document.createElement("div");
  poster.className = "ds09-popular-poster";

  const open = document.createElement("button");
  open.type = "button";
  open.className = "ds09-popular-cover";
  open.setAttribute("data-ds09-popular-cover", "");

  const type = document.createElement("span");
  type.className = "ds09-popular-type";
  type.setAttribute("data-ds09-popular-type", "");

  const add = document.createElement("button");
  add.type = "button";
  add.className = "ds09-popular-action";
  add.setAttribute("data-ds09-popular-action", "");

  const title = document.createElement("h4");
  title.className = "ds09-popular-title";
  title.setAttribute("data-ds09-popular-title", "");

  const year = document.createElement("p");
  year.className = "ds09-popular-year";
  year.setAttribute("data-ds09-popular-year", "");

  const entry = {
    key, item, card, poster, open, add, type, title, year,
    renderedCover: null
  };

  open.addEventListener("click", () => {
    if (
      !homePopularEligible() ||
      !homePopularPanel?.ready ||
      homePopularPanel.entries.get(key) !== entry
    ) return;

    window.DetailModule?.open?.(entry.item, {
      originView: "home",
      triggerEl: open
    });
  });

  add.addEventListener("click", () => {
    void addHomePopularItem(entry);
  });

  poster.append(open, type, add);
  card.append(poster, title, year);

  return entry;
}

function updateHomePopularCard(entry, item) {
  entry.item = item;

  entry.title.textContent = item.title;

  entry.type.textContent = window.I18n.t(
    item.type === "serie"
      ? "home_type_series"
      : "home_type_movie"
  );

  const year = /^(\d{4})(?:$|[-/])/.exec(
    String(item.releaseDate || item.meta?.year || "")
  )?.[1] || "";

  entry.year.textContent = year;

  if (entry.renderedCover !== item.cover) {
    entry.renderedCover = item.cover;

    if (item.cover) {
      const image = document.createElement("img");

      image.className = "ds09-popular-image";
      image.alt = "";
      image.loading = "lazy";
      image.decoding = "async";

      image.addEventListener("error", () => {
        if (entry.renderedCover !== item.cover) return;

        entry.open.replaceChildren();
        entry.open.textContent =
          entry.item.title.slice(0, 1).toUpperCase();
      });

      image.src = item.cover;

      entry.open.replaceChildren(image);
    } else {
      entry.open.replaceChildren();
      entry.open.textContent =
        item.title.slice(0, 1).toUpperCase();
    }
  }
}

function renderHomePopularCards(panel, records) {
  const previousKeys = [...panel.entries.keys()];
  const nextKeys = records.map(record => record.key);

  const sameOrder =
    previousKeys.length === nextKeys.length &&
    previousKeys.every((key, index) => key === nextKeys[index]);

  const focused = document.activeElement;
  const next = new Map();

  for (const record of records) {
    const entry =
      panel.entries.get(record.key) ||
      createHomePopularCard(record.key, record.item);

    updateHomePopularCard(entry, record.item);
    next.set(record.key, entry);
  }

  if (!sameOrder) {
    panel.grid.replaceChildren(
      ...[...next.values()].map(entry => entry.card)
    );

    if (focused && panel.grid.contains(focused)) {
      focused.focus?.({ preventScroll: true });
    }
  }

  panel.entries = next;
  panel.grid.hidden = records.length === 0;
  panel.ready = true;

  syncHomePopularButtons(panel);
}

async function refreshHomePopular() {
  if (!homePopularEligible()) return false;

  const panel = ensureHomePopularPanel();

  if (!panel) return false;

  invalidateHomePopular();

  const generation = homePopularGeneration;
  const variant = homeVariantGeneration;
  const controller = new AbortController();

  homePopularController = controller;

  const current = () =>
    generation === homePopularGeneration &&
    variant === homeVariantGeneration &&
    homePopularPanel === panel &&
    homePopularEligible();

  panel.panel.setAttribute("aria-busy", "true");

  panel.retry.hidden = true;
  panel.retry.textContent =
    homePopularText("home_new_popular_retry");

  panel.status.textContent =
    homePopularText("home_new_popular_loading");

  try {
    const cache = homePopularFeedCache;

    const useCache = cache &&
      Date.now() - cache.timestamp < HOME_POPULAR_TTL;

    const [result, library] = await Promise.all([
      useCache
        ? Promise.resolve(cache.result)
        : ApiClient.getHomeWeeklyTrending({
            signal: controller.signal
          }),

      ApiClient.getHomeTrendingLibrary({
        signal: controller.signal
      })
    ]);

    if (!current()) return false;

    if (
      !result ||
      typeof result.supported !== "boolean" ||
      !Array.isArray(result.items) ||
      !Array.isArray(result.failedTypes) ||
      !Array.isArray(library)
    ) {
      throw new Error("invalid_home_popular_response");
    }

    if (!result.supported) {
      renderHomePopularCards(panel, []);

      panel.status.textContent =
        homePopularText("home_new_popular_unsupported");

      return true;
    }

    const records = normalizeHomePopularItems(
      result.items,
      library
    );

    if (result.failedTypes.length === 0) {
      if (!useCache) {
        homePopularFeedCache = {
          timestamp: Date.now(),
          result
        };
      }
    } else {
      homePopularFeedCache = null;
    }

    renderHomePopularCards(panel, records);

    if (result.failedTypes.length > 0) {
      panel.status.textContent = homePopularText(
        records.length > 0
          ? "home_new_popular_partial"
          : "home_new_popular_error"
      );

      panel.retry.hidden = false;
    } else {
      panel.status.textContent = records.length > 0
        ? ""
        : homePopularText("home_new_popular_empty");
    }

    return true;
  } catch (_) {
    if (!current()) return false;

    controller.abort();

    panel.ready = false;
    panel.grid.hidden = true;

    syncHomePopularButtons(panel);

    panel.status.textContent =
      homePopularText("home_new_popular_error");

    panel.retry.hidden = false;

    return false;
  } finally {
    if (generation === homePopularGeneration) {
      panel.panel.removeAttribute("aria-busy");
      homePopularController = null;
    }
  }
}

async function addHomePopularItem(entry) {
  const panel = homePopularPanel;

  if (
    !entry ||
    !homePopularEligible() ||
    !panel?.ready ||
    panel.entries.get(entry.key) !== entry ||
    entry.item.__inLibrary ||
    homePopularPendingAdds.has(entry.key)
  ) return false;

  const generation = homePopularGeneration;

  homePopularPendingAdds.add(entry.key);
  panel.actionStatus.textContent = "";

  syncHomePopularButtons(panel);

  let success = false;

  try {
    const result =
      await window.ExploreModule.ensureHomeTrendingLibraryItem(
        entry.item
      );

    const id = String(result?.createdId ?? "").trim();

    if (!result?.ok || !id) {
      throw new Error("home_popular_add_failed");
    }

    success = true;

    if (
      homePopularEligible() &&
      homePopularPanel === panel &&
      generation === homePopularGeneration
    ) {
      entry.item = {
        ...entry.item,
        __inLibrary: true,
        __libraryItemId: id
      };
    }

    return true;
  } catch (_) {
    if (
      homePopularEligible() &&
      homePopularPanel === panel &&
      panel.entries.get(entry.key) === entry
    ) {
      panel.actionStatus.textContent =
        homePopularText("home_new_popular_add_error");
    }

    return false;
  } finally {
    homePopularPendingAdds.delete(entry.key);

    if (
      homePopularEligible() &&
      homePopularPanel === panel
    ) {
      syncHomePopularButtons(panel);

      // Si el evento library ya inicio otra lectura,
      // no duplicar el refresco.
      if (success && generation === homePopularGeneration) {
        await refreshHomePopular();
      }
    }
  }
}

function initHomePopularControls() {
  document.addEventListener(
    "quacker:view-change",
    event => {
      if (event.detail?.viewId !== "home") {
        invalidateHomePopular();
      }
    }
  );

  document.addEventListener(
    "quacker:data-changed",
    event => {
      if (
        !homeWelcomeExited &&
        homeCurrentVariant === "new" &&
        event.detail?.kind === "library"
      ) {
        invalidateHomePopular();
      }
    }
  );

  document.addEventListener(
    "quacker:lang-change",
    () => invalidateHomePopular()
  );
}

// FIN NEW-04B: populares funcionales.

// NEW-05: progreso de bienvenida.

let homeNewProgressPanel = null;
let homeNewProgressGeneration = 0;

function homeNewProgressEligible() {
  return !homeWelcomeExited &&
    !homeWelcomeSkipBusy &&
    homeCurrentVariant === "new" &&
    homeStepsIsActive() &&
    homeVariantElements().status?.hidden === true;
}

function homeNewProgressText(key) {
  return window.I18n.t(key);
}

function ensureHomeNewProgressPanel() {
  const { mount } = homeVariantElements();

  const slot = mount?.querySelector(
    '[data-ds09-new-slot="progress"]'
  );

  const panel = slot?.querySelector(
    ".ds09-new-progress-panel"
  );

  if (!slot || !panel) return null;

  if (homeNewProgressPanel?.panel === panel) {
    return homeNewProgressPanel;
  }

  const layout = mount.querySelector(".ds09-new-layout");
  const aside = mount.querySelector(".ds09-new-aside");

  const illustration = panel.querySelector(
    ".ds09-progress-illustration"
  );

  const heading = panel.querySelector(
    "#ds09NewProgressTitle"
  );

  const intro = panel.querySelector(
    '[data-i18n="home_ds09_new_progress_text"]'
  );

  if (
    !layout || !aside || !illustration ||
    !heading || !intro
  ) return null;

  const range = document.createElement("p");
  range.className = "ds09-new-progress-range";
  range.hidden = true;

  const grid = document.createElement("dl");
  grid.className = "ds09-new-progress-grid";
  grid.hidden = true;

  const definitions = [
    ["episodes", "home_weekly_episodes"],
    ["movies", "home_weekly_movies"],
    ["pages", "home_weekly_pages"],
    ["games", "home_weekly_games"]
  ];

  const metrics = {};

  for (const [key, translation] of definitions) {
    const card = document.createElement("div");
    card.className = "ds09-new-progress-metric";

    const label = document.createElement("dt");
    label.className = "ds09-new-progress-label";

    const value = document.createElement("dd");
    value.className = "ds09-new-progress-value";

    const note = document.createElement("dd");
    note.className = "ds09-new-progress-note";
    note.hidden = true;

    card.setAttribute("data-metric", key);
    card.append(label, value, note);

    metrics[key] = {
      label,
      value,
      note,
      translation
    };

    grid.append(card);
  }

  const status = document.createElement("p");
  status.className = "ds09-new-progress-feedback";
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");

  const retry = document.createElement("button");
  retry.type = "button";
  retry.className = "ds09-new-progress-retry";
  retry.hidden = true;

  retry.addEventListener("click", () =>
    refreshHomeNewProgress()
  );

  const note = document.createElement("p");
  note.className = "ds09-new-progress-footnote";
  note.hidden = true;

  panel.append(range, grid, note, status, retry);

  homeNewProgressPanel = {
    slot,
    panel,
    illustration,
    heading,
    intro,
    range,
    grid,
    metrics,
    status,
    retry,
    note
  };

  // Activar la columna secundaria, sin modificar
  // la visibilidad de la tarjeta de colaboracion.
  layout.removeAttribute("data-ds09-steps-only");

  slot.hidden = false;
  aside.hidden = false;

  return homeNewProgressPanel;
}

function invalidateHomeNewProgress(clear = false) {
  ++homeNewProgressGeneration;

  if (homeNewProgressPanel) {
    homeNewProgressPanel.panel.removeAttribute("aria-busy");
    homeNewProgressPanel.retry.disabled = false;
  }

  if (clear === true) {
    homeNewProgressPanel = null;
  }
}

function validHomeNewProgressStats(stats) {
  const count = value =>
    Number.isSafeInteger(value) && value >= 0;

  const hours = value =>
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0;

  if (
    !stats ||
    typeof stats.weekStart !== "string" ||
    typeof stats.weekEndExclusive !== "string" ||
    !count(stats.episodesWatched) ||
    !count(stats.moviesWatched) ||
    !(stats.pagesRead === null || count(stats.pagesRead)) ||
    !(stats.gameHours === null || hours(stats.gameHours)) ||
    !hours(stats.knownGameHours) ||
    !count(stats.gameSessionsWithoutDuration)
  ) return false;

  const start = new Date(stats.weekStart);
  const end = new Date(stats.weekEndExclusive);

  if (
    !Number.isFinite(start.getTime()) ||
    !Number.isFinite(end.getTime()) ||
    end <= start
  ) return false;

  if (stats.gameSessionsWithoutDuration > 0) {
    return stats.gameHours === null;
  }

  return stats.gameHours === stats.knownGameHours;
}

function renderHomeNewProgress(panel, state, stats = null) {
  const t = homeNewProgressText;

  const locale = window.I18n?.getLang?.() === "en"
    ? "en-GB"
    : "es-ES";

  const number = new Intl.NumberFormat(locale, {
    maximumFractionDigits: 2
  });

  const ready = state === "ready";
  const empty = state === "empty";

  panel.panel.setAttribute("data-state", state);

  panel.panel.setAttribute(
    "aria-busy",
    String(state === "loading")
  );

  const headingKey = empty
    ? "home_ds09_new_progress_title"
    : "home_weekly_title";

  panel.heading.setAttribute("data-i18n", headingKey);
  panel.heading.textContent = t(headingKey);

  // QA-DS09-01: SVG no refleja necesariamente
  // la propiedad hidden como un HTMLElement.
  panel.illustration.hidden = !empty;

  if (empty) {
    panel.illustration.removeAttribute("hidden");
  } else {
    panel.illustration.setAttribute("hidden", "");
  }
  panel.intro.hidden = !empty;

  panel.intro.setAttribute(
    "data-i18n",
    "home_new_progress_empty"
  );

  panel.intro.textContent = t("home_new_progress_empty");

  panel.grid.hidden = !ready;
  panel.range.hidden = !ready;
  panel.note.hidden = !ready;
  panel.retry.hidden = state !== "error";
  panel.retry.disabled = state === "loading";

  panel.retry.textContent = t("home_new_progress_retry");

  panel.status.textContent =
    state === "loading"
      ? t("home_new_progress_loading")
      : state === "error"
        ? t("home_weekly_error")
        : "";

  panel.range.textContent = "";
  panel.note.textContent = t("home_weekly_recorded_note");

  for (const metric of Object.values(panel.metrics)) {
    metric.label.textContent = t(metric.translation);
    metric.value.textContent = "";
    metric.value.removeAttribute("data-unknown");
    metric.note.hidden = true;
    metric.note.textContent = "";
  }

  if (!ready) return;

  const dateFormat = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short"
  });

  const start = new Date(stats.weekStart);

  const end = new Date(
    new Date(stats.weekEndExclusive).getTime() - 1
  );

  panel.range.textContent =
    `${dateFormat.format(start)} – ${dateFormat.format(end)}`;

  const values = {
    episodes: stats.episodesWatched,
    movies: stats.moviesWatched,
    pages: stats.pagesRead,
    games: stats.gameHours
  };

  for (const [key, value] of Object.entries(values)) {
    const metric = panel.metrics[key];
    const unknown = value === null;

    metric.value.setAttribute(
      "data-unknown",
      String(unknown)
    );

    if (unknown) {
      metric.value.textContent = "—";
      metric.note.hidden = false;

      metric.note.textContent = t(
        key === "pages"
          ? "home_weekly_pages_unknown"
          : "home_weekly_games_unknown"
      );

      continue;
    }

    const formatted = key === "games" &&
      value > 0 && value < 0.01
        ? `< ${number.format(0.01)}`
        : number.format(value);

    metric.value.textContent = key === "games"
      ? `${formatted} h`
      : formatted;
  }
}

async function refreshHomeNewProgress() {
  if (!homeNewProgressEligible()) return false;

  const panel = ensureHomeNewProgressPanel();

  if (!panel) return false;

  const generation = ++homeNewProgressGeneration;
  const variant = homeVariantGeneration;

  const current = () =>
    generation === homeNewProgressGeneration &&
    variant === homeVariantGeneration &&
    homeNewProgressPanel === panel &&
    homeNewProgressEligible();

  renderHomeNewProgress(panel, "loading");

  try {
    const stats = await ApiClient.getHomeWeeklyConsumptionStats();

    if (!current()) return false;

    if (!validHomeNewProgressStats(stats)) {
      throw new Error("invalid_home_new_progress");
    }

    // El motor semanal no contabiliza todo tipo de
    // actividad. Solo distinguir consumo cuantificado
    // o sesiones de juego registradas sin duracion.
    const hasConsumption =
      stats.episodesWatched > 0 ||
      stats.moviesWatched > 0 ||
      (stats.pagesRead !== null && stats.pagesRead > 0) ||
      stats.knownGameHours > 0 ||
      stats.gameSessionsWithoutDuration > 0;

    renderHomeNewProgress(
      panel,
      hasConsumption ? "ready" : "empty",
      stats
    );

    return true;
  } catch (_) {
    if (!current()) return false;

    renderHomeNewProgress(panel, "error");

    return false;
  }
}

function initHomeNewProgressControls() {
  document.addEventListener(
    "quacker:view-change",
    event => {
      if (event.detail?.viewId !== "home") {
        invalidateHomeNewProgress();
      }
    }
  );

  document.addEventListener(
    "quacker:data-changed",
    event => {
      if (
        homeWelcomeExited ||
        homeCurrentVariant !== "new" ||
        !["library", "consumptionHistory"].includes(
          event.detail?.kind
        )
      ) return;

      invalidateHomeNewProgress();

      // Los eventos library ya disparan el refresco
      // general desde el controlador de primeros pasos.
      if (
        event.detail?.kind === "consumptionHistory" &&
        homeNewProgressEligible()
      ) {
        void refreshHomeIfActive({ silent: true })
          .catch(console.error);
      }
    }
  );

  document.addEventListener(
    "quacker:lang-change",
    () => invalidateHomeNewProgress()
  );
}

// FIN NEW-05: progreso de bienvenida.

// NEW-06: colaboracion de bienvenida.

function homeNewCollaborationEligible() {
  return !homeWelcomeExited &&
    !homeWelcomeSkipBusy &&
    homeCurrentVariant === "new" &&
    homeStepsIsActive() &&
    homeVariantElements().status?.hidden === true;
}

function activateHomeNewCollaboration() {
  if (!homeNewCollaborationEligible()) {
    return false;
  }

  const { mount } = homeVariantElements();

  const slot = mount?.querySelector(
    '[data-ds09-new-slot="collaboration"]'
  );

  const panel = slot?.querySelector(
    ".ds09-new-collaboration-panel"
  );

  const placeholder = panel?.querySelector(
    "[data-ds09-new-collaboration-action]"
  );

  const layout = mount?.querySelector(
    ".ds09-new-layout"
  );

  const aside = mount?.querySelector(
    ".ds09-new-aside"
  );

  if (
    !slot ||
    !panel ||
    !placeholder ||
    !layout ||
    !aside
  ) return false;

  if (placeholder.tagName !== "BUTTON") {
    const button = document.createElement("button");

    button.type = "button";
    button.className = placeholder.className;

    button.setAttribute(
      "data-ds09-new-collaboration-action",
      ""
    );

    button.append(...placeholder.childNodes);

    const feedback = document.createElement("p");

    feedback.className =
      "ds09-new-collaboration-feedback";

    feedback.setAttribute("role", "status");
    feedback.setAttribute("aria-live", "polite");

    button.addEventListener("click", () => {
      if (
        !homeNewCollaborationEligible() ||
        !homeVariantElements().mount?.contains(button) ||
        slot.hidden ||
        document.querySelector(".modal-overlay.is-open")
      ) return;

      feedback.textContent = "";
      feedback.removeAttribute("data-i18n");

      try {
        document.dispatchEvent(
          new CustomEvent(
            "quacker:lists-create-request",
            {
              detail: {
                origin: "home-onboarding",
                triggerEl: button
              }
            }
          )
        );

        const modal = document.getElementById(
          "listModal"
        );

        const visibility = document.getElementById(
          "lm_visibility"
        );

        if (
          !modal?.classList.contains("is-open") ||
          visibility?.value !== "collab"
        ) {
          throw new Error(
            "home_collaboration_open_failed"
          );
        }
      } catch (_) {
        feedback.setAttribute(
          "data-i18n",
          "home_new_steps_action_error"
        );

        feedback.textContent = window.I18n.t(
          "home_new_steps_action_error"
        );
      }
    });

    placeholder.replaceWith(button);
    panel.append(feedback);
  }

  layout.removeAttribute("data-ds09-steps-only");

  slot.hidden = false;
  aside.hidden = false;

  return true;
}

// FIN NEW-06: colaboracion de bienvenida.




  // ===== INITS HOME =====

  // Anti-parpadeo: agrupar refreshs si llegan en ráfaga
  let __homeRefreshInFlight = false;
  let __homeRefreshQueued = false;

  async function refreshHomeIfActive(opts = {}) {
    const isHomeActive = document.querySelector("#view-home")?.classList.contains("is-active");
    if (!isHomeActive) return;

    // Si ya hay un refresh corriendo, lo encolamos (evita doble repintado)
    if (__homeRefreshInFlight) {
      __homeRefreshQueued = true;
      return;
    }
    __homeRefreshInFlight = true;

    // Estado visual mínimo mientras carga (sin recargar página)
    const weeklyTimeEl = document.querySelector("#metricWeeklyTime");
    const inProgressEl = document.querySelector("#metricInProgress");
    const completedYearEl = document.querySelector("#metricCompletedYear");
    const streakEl = document.querySelector("#metricStreak");

    function setMetricLoading(el, on) {
      if (!el) return;
      if (on) {
        el.classList.add("is-skeleton");
        // texto “base” para evitar saltos de ancho antes de que el CSS aplique
        el.textContent = "000";
      } else {
        el.classList.remove("is-skeleton");
      }
    }

    if (!opts.silent) {
      setMetricLoading(weeklyTimeEl, true);
      setMetricLoading(inProgressEl, true);
      setMetricLoading(completedYearEl, true);
      setMetricLoading(streakEl, true);
    }

    try {
      
      const habitualVariant = await resolveHomeVariant();

      if (
        !habitualVariant &&
        homeCurrentVariant === "new" &&
        !homeWelcomeSkipBusy &&
        homeVariantElements().status?.hidden &&
        homeStepsIsActive()
      ) {
        try {
          await refreshHomeWelcomeSteps();

          if (
            homeStepsCache &&
            homePopularEligible()
          ) {
            void refreshHomePopular();
          }

          if (
            homeStepsCache &&
            typeof refreshHomeNewProgress === "function"
          ) {
            void refreshHomeNewProgress();
          }

          if (
            homeStepsCache &&
            typeof activateHomeNewCollaboration === "function"
          ) {
            activateHomeNewCollaboration();
          }

          if (homeCurrentVariant === "habitual") {
            __homeRefreshQueued = true;
          }
        } catch (_) {
          setHomeVariantStatus(
            "home_new_variant_error",
            true
          );
        }
      }

      if (
        !habitualVariant ||
        !document.querySelector("#view-home")
          ?.classList.contains("is-active")
      ) {
        setMetricLoading(weeklyTimeEl, false);
        setMetricLoading(inProgressEl, false);
        setMetricLoading(completedYearEl, false);
        setMetricLoading(streakEl, false);
        return;
      }

      // Soft refresh: si ya hay contenido pintado, NO metemos skeletons otra vez (evita parpadeo)
      const backlogContainer = document.querySelector("#backlogList");

      const hasContinueContent = !!(continueGrid && (
        continueGrid.querySelector(".cw-card:not(.cw-card--skeleton)") ||
        continueGrid.querySelector(".empty-state, .empty-card")
      ));

      const hasBacklogContent = !!(backlogContainer && (
        backlogContainer.querySelector(".backlog-card:not(.backlog-card--skeleton)") ||
        backlogContainer.querySelector(".empty-card")
      ));

      // Solo usamos skeletons si NO es silent y todavía no hay contenido real visible
      const shouldUseSkeletons = !opts.silent && !(hasContinueContent && hasBacklogContent);

      if (shouldUseSkeletons) {
        renderContinueSkeleton(CONTINUE_LIMIT);
        renderBacklogSkeleton(3);
      } else {
        // Feedback mínimo mientras refresca (sin borrar contenido)
        continueGrid?.classList.add("is-loading");
        backlogContainer?.classList.add("is-loading");
      }

      // 1) Primero pinta “Continúa…” (y rellena cwVisibleIds)
      await initContinueWatching();

      // 2) Después pinta métricas + última actividad + backlog (sin duplicar)
      await renderHomeDashboard();

      setMetricLoading(weeklyTimeEl, false);
      setMetricLoading(inProgressEl, false);
      setMetricLoading(completedYearEl, false);
      setMetricLoading(streakEl, false);

    } catch (e) {
      console.error(e);

      setMetricLoading(weeklyTimeEl, false);
      setMetricLoading(inProgressEl, false);
      setMetricLoading(completedYearEl, false);
      setMetricLoading(streakEl, false);

      // Si falla, vuelve a un estado neutro (defensivo)
      if (weeklyTimeEl) weeklyTimeEl.textContent = "–";
      if (inProgressEl) inProgressEl.textContent = "–";
      if (completedYearEl) completedYearEl.textContent = "–";
      if (streakEl) streakEl.textContent = "–";

      // Si falla la carga antes del render habitual,
      // no dejar una pantalla de skeleton permanente.
      const skeleton = document.getElementById("ds09HomeSkeleton");

      if (skeleton && !skeleton.hidden) {
        if (homeCurrentVariant === "habitual") {
          try {
            setHomeDashboardError(true);
          } finally {
            setHomeDashboardLoading(false);
          }
        } else {
          setHomeVariantStatus(
            "home_new_variant_error",
            true
          );
        }
      }
    } finally {
      // Quitar estados de loading suaves (si se pusieron)
      continueGrid?.classList.remove("is-loading");
      document.querySelector("#backlogList")?.classList.remove("is-loading");

      // Liberar el lock del refresh
      __homeRefreshInFlight = false;

      // Si llegó otro refresh mientras estábamos pintando, lanzamos UNO más (silencioso)
      if (__homeRefreshQueued) {
        __homeRefreshQueued = false;
        refreshHomeIfActive({ silent: true }).catch(console.error);
      }
    }
  }

  // ===== Modal: Actividad (toda la actividad) =====
  let __activityFilter = "all";

  function __isActivityModalOpen() {
    const modal = document.getElementById("activityModal");
    return !!(modal && modal.classList.contains("is-open"));
  }

  let __activityRefreshQueued = false;

  function __refreshActivityModalIfOpen() {
    if (!__isActivityModalOpen()) return;
    if (__activityRefreshQueued) return;

    __activityRefreshQueued = true;

    // Micro-debounce para agrupar varios "home-refresh" seguidos
    requestAnimationFrame(() => {
      __activityRefreshQueued = false;
      __renderActivityModal({ preserveScroll: true, soft: true }).catch(console.error);
    });
  }

  function __activityIconSvg(type) {
    if (type === "completed") {
      return `
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none"
          stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M20 6L9 17l-5-5"></path>
        </svg>
      `;
    }
    // progress
    return `
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none"
        stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M12 6v6l4 2"></path>
        <circle cx="12" cy="12" r="9"></circle>
      </svg>
    `;
  }

async function __renderActivityModal({ preserveScroll = false, soft = false } = {}) {
  const activityList = document.getElementById("activityList");
  const activityEmpty = document.getElementById("activityEmpty");
  const activityError = document.getElementById("activityError");
  const activityLoading = document.getElementById("activityLoading");

  if (!activityList || !activityEmpty || !activityError) return;

  if (typeof ApiClient === "undefined" || typeof ApiClient.getRecentActivitiesDetailed !== "function") {
    if (activityLoading) activityLoading.hidden = true;
    activityList.innerHTML = "";
    activityEmpty.hidden = true;
    activityError.hidden = false;
    return;
  }

  // "Todo" no se pasa como "all" al ApiClient
  const apiFilter = __activityFilter === "all" ? undefined : __activityFilter;

  const prevScrollTop = preserveScroll ? activityList.scrollTop : 0;

  try {
    // Estado: loading suave
    if (activityLoading) activityLoading.hidden = false;
    activityEmpty.hidden = true;
    activityError.hidden = true;

    // Soft refresh: NO vaciamos la lista al inicio (evita parpadeo)
    if (soft) {
      activityList.classList.add("is-loading");
    } else {
      activityList.innerHTML = "";
    }

    const items = await ApiClient.getRecentActivitiesDetailed(40, apiFilter);

    if (!items || items.length === 0) {
      activityList.innerHTML = "";
      activityEmpty.hidden = false;
      activityError.hidden = true;
      if (activityLoading) activityLoading.hidden = true;
      activityList.classList.remove("is-loading");
      return;
    }

    activityEmpty.hidden = true;
    activityError.hidden = true;
    if (activityLoading) activityLoading.hidden = true;

    activityList.innerHTML = items
      .map((a) => {
        const meta = [a.label, a.itemMeta].filter(Boolean).join(" · ");
        const itemId = _normalizeHomeItemId(a.targetId);
        return `
          <div class="activity-row" role="button" tabindex="0" data-item-id="${escapeHtml(itemId)}">
            <div class="activity-ico">${__activityIconSvg(a.type)}</div>
            <div class="activity-main">
              <p class="activity-title">${escapeHtml(a.itemTitle || window.I18n.t("lists_type_content"))}</p>
              <p class="activity-meta">${escapeHtml(meta)}</p>
            </div>
            <div class="activity-time">${escapeHtml(a.timeAgo || "")}</div>
          </div>
        `;
      })
      .join("");

    activityList.classList.remove("is-loading");

    // Restaurar scroll si procede
    if (preserveScroll) {
      activityList.scrollTop = prevScrollTop;
    }
  } catch (err) {
    console.error(err);

    if (activityLoading) activityLoading.hidden = true;

    activityList.classList.remove("is-loading");
    activityList.innerHTML = "";
    activityEmpty.hidden = true;
    activityError.hidden = false;
  }
}

function __openActivityModal() {
  const modal = document.getElementById("activityModal");
  if (!modal) return;

  // Reset a "Todo" al abrir
  __activityFilter = "all";
  document.querySelectorAll("[data-activity-filter]").forEach(b => b.classList.remove("active"));
  document.querySelector('[data-activity-filter="all"]')?.classList.add("active");

  __renderActivityModal().catch(console.error);

  window.UIModal?.open(modal, {
    initialFocusSelector: "#closeActivityModal"
  });
}

function __closeActivityModal({ restoreFocus = true } = {}) {
  const modal = document.getElementById("activityModal");
  if (!modal) return;

  window.UIModal?.close(modal, { restoreFocus });
}

// HOME-03: acciones de registro explicitas; ninguna mutacion antes de guardar.
let homeCardProgressGeneration = 0;

function getHomeCardProgressLabel(type) {
  const keys = {
    serie: "home_card_register_episode",
    book: "home_card_register_pages",
    game: "home_card_register_session",
    pelicula: "home_card_register_movie"
  };
  return window.I18n.t(Object.hasOwn(keys, type)
    ? keys[type] : "home_progress_picker_open");
}

function invalidateHomeCardProgress() {
  homeCardProgressGeneration += 1;
}

async function openHomeCardProgress(button) {
  const id = _normalizeHomeItemId(button?.dataset?.id);
  if (!id || button.disabled || !button.isConnected ||
      typeof openProgressModal !== "function") return false;
  const isHome = () => document.getElementById("view-home")?.classList.contains("is-active");
  const isOpen = id => document.getElementById(id)?.classList.contains("is-open");
  if (!isHome() || isOpen("homeProgressPicker") || isOpen("progressModal")) return false;
  const token = ++homeCardProgressGeneration;
  const canOpen = () => token === homeCardProgressGeneration &&
    button.isConnected && isHome() && !isOpen("homeProgressPicker") && !isOpen("progressModal");
  button.disabled = true;
  button.setAttribute("aria-busy", "true");
  try {
    return Boolean(await openProgressModal(id, { lastFocusEl: button, canOpen }));
  } catch (error) {
    if (canOpen()) {
      window.toast?.({
        title: window.I18n.t("home_progress_picker_error"),
        type: "error", duration: 3000
      });
    }
    return false;
  } finally {
    button.disabled = false;
    button.removeAttribute("aria-busy");
  }
}

function initHomeCardProgress() {
  document.getElementById("btnHomeRegisterProgress")?.addEventListener("click", invalidateHomeCardProgress);
  document.addEventListener("quacker:view-change", event => {
    if (event.detail?.viewId !== "home") invalidateHomeCardProgress();
  });
  document.addEventListener("quacker:lang-change", invalidateHomeCardProgress);
}

// HOME-02: selector de biblioteca; reutiliza el editor existente sin mutaciones propias.
function initHomeProgressPicker() {
  const trigger = document.getElementById("btnHomeRegisterProgress");
  const modal = document.getElementById("homeProgressPicker");
  const select = document.getElementById("homeProgressPickerSelect");
  const confirm = document.getElementById("confirmHomeProgressPicker");
  const status = document.getElementById("homeProgressPickerStatus");
  if (!trigger || !modal || !select || !confirm || !status ||
      !window.UIModal || typeof openProgressModal !== "function" ||
      typeof ApiClient.getLibrary !== "function") return;

  let generation = 0;
  let busy = false;
  let ids = new Set();
  const t = key => window.I18n.t(key);
  const isCurrent = token => token === generation && modal.classList.contains("is-open");
  const sync = () => {
    select.disabled = busy || ids.size === 0;
    confirm.disabled = busy || !ids.has(select.value);
  };
  const invalidate = () => {
    generation += 1;
    busy = false;
    ids = new Set();
    select.replaceChildren();
    status.textContent = "";
    sync();
  };
  const closePicker = (restoreFocus = true) => {
    window.UIModal.close(modal, { restoreFocus });
    invalidate();
  };

  window.UIModal.bind("homeProgressPicker", {
    closeSelectors: ["#closeHomeProgressPicker", "#cancelHomeProgressPicker"],
    initialFocusSelector: "#cancelHomeProgressPicker",
    closeOnBackdrop: true,
    onDismiss: invalidate
  });
  trigger.disabled = false;

  trigger.addEventListener("click", async () => {
    if (modal.classList.contains("is-open")) return;
    invalidate();
    const token = generation;
    busy = true;
    sync();
    status.textContent = t("home_loading");
    window.UIModal.open(modal, {
      initialFocusSelector: "#cancelHomeProgressPicker",
      lastFocusEl: trigger
    });
    try {
      const items = await ApiClient.getLibrary();
      if (!isCurrent(token)) return;
      if (!Array.isArray(items)) throw new Error("invalid_library");
      const placeholder = document.createElement("option");
      placeholder.value = "";
      placeholder.textContent = t("home_progress_picker_placeholder");
      select.append(placeholder);
      const types = new Set(["serie", "pelicula", "book", "game"]);
      for (const item of items) {
        const id = _normalizeHomeItemId(item?.id);
        const title = String(item?.title ?? "").trim();
        if (!id || !title || !types.has(item.type) || ids.has(id)) continue;
        ids.add(id);
        const option = document.createElement("option");
        option.value = id;
        option.textContent = `${title} · ${window.typeLabel(item.type)}`;
        select.append(option);
      }
      select.value = "";
      status.textContent = ids.size ? "" : t("home_progress_picker_unavailable");
    } catch (error) {
      if (!isCurrent(token)) return;
      ids.clear();
      select.replaceChildren();
      status.textContent = t("home_progress_picker_unavailable");
    } finally {
      if (isCurrent(token)) {
        busy = false;
        sync();
      }
    }
  });
  select.addEventListener("change", sync);
  confirm.addEventListener("click", async () => {
    const id = select.value;
    if (busy || !modal.classList.contains("is-open") || !ids.has(id)) return;
    const token = generation;
    busy = true;
    sync();
    status.textContent = t("home_loading");
    try {
      const opened = await openProgressModal(id, {
        lastFocusEl: trigger,
        canOpen: () => isCurrent(token)
      });
      if (!isCurrent(token)) return;
      if (opened) {
        closePicker(false);
      } else {
        status.textContent = t("home_progress_picker_error");
      }
    } catch (error) {
      if (isCurrent(token)) status.textContent = t("home_progress_picker_error");
    } finally {
      if (isCurrent(token)) {
        busy = false;
        sync();
      }
    }
  });
  document.addEventListener("quacker:view-change", event => {
    if (event.detail?.viewId !== "home" && modal.classList.contains("is-open")) {
      closePicker(false);
    }
  });
  document.addEventListener("quacker:lang-change", () => {
    if (modal.classList.contains("is-open")) closePicker();
  });
}

// HOME-05D: detectar cambios de fecha sin consultar el servidor
// mientras no cambie el dia civil local.
function createHomeCivilDayWatcher({
  now = () => new Date(),
  isActive,
  refresh,
  setTimer,
  clearTimer
}) {
  let timer = null;
  let lastDay = null;

  function cancel() {
    if (timer !== null) {
      clearTimer(timer);
      timer = null;
    }
  }

  function check({ coveredByRefresh = false } = {}) {
    cancel();

    if (!isActive()) return false;

    const date = now();

    if (
      !date ||
      typeof date.getTime !== "function" ||
      !Number.isFinite(date.getTime())
    ) {
      return false;
    }

    const day = [
      date.getFullYear(),
      date.getMonth() + 1,
      date.getDate()
    ].join("-");

    const changed =
      lastDay !== null &&
      lastDay !== day;

    lastDay = day;

    // La navegacion a Inicio ya ejecuta su propio refresco.
    // No duplicarlo desde el observador de fecha.
    if (changed && !coveredByRefresh) {
      try {
        Promise.resolve(refresh()).catch(() => {});
      } catch (_) {}
    }

    // Calcular la siguiente medianoche civil.
    // setHours(24...) respeta cambios de horario.
    const midnight = new Date(date.getTime());

    midnight.setHours(24, 0, 0, 0);

    // Como maximo una comprobacion local por minuto.
    // Esto tambien permite detectar cambios manuales de reloj.
    const delay = Math.max(
      250,
      Math.min(
        60000,
        midnight.getTime() - date.getTime() + 50
      )
    );

    timer = setTimer(() => {
      timer = null;
      check();
    }, delay);

    return changed;
  }

  return {
    check,
    suspend: cancel
  };
}

function initHomeCivilDayWatcher() {
  let pageSuspended = false;

  const watcher = createHomeCivilDayWatcher({
    isActive: () =>
      !pageSuspended &&
      document.visibilityState !== "hidden" &&
      !!document.querySelector("#view-home")
        ?.classList.contains("is-active"),

    refresh: () =>
      refreshHomeIfActive({ silent: true }),

    setTimer: (callback, delay) =>
      window.setTimeout(callback, delay),

    clearTimer: timer =>
      window.clearTimeout(timer)
  });

  document.addEventListener(
    "visibilitychange",
    () => watcher.check()
  );

  window.addEventListener(
    "focus",
    () => watcher.check()
  );

  window.addEventListener("pagehide", () => {
    pageSuspended = true;
    watcher.suspend();
  });

  window.addEventListener("pageshow", () => {
    pageSuspended = false;
    watcher.check();
  });

  document.addEventListener(
    "quacker:view-change",
    event => watcher.check({
      coveredByRefresh:
        event.detail?.viewId === "home"
    })
  );

  // El refresco inicial de HomeUI sigue siendo el responsable
  // de cargar los datos al abrir el dashboard.
  watcher.check({ coveredByRefresh: true });
}

window.HomeUI = {
    init() {
    // Evitar doble init
    if (window.HomeUI?._inited) return;
    window.HomeUI._inited = true;

    initHomeProgressPicker();
    initHomeCivilDayWatcher();
    initHomeVariantControls();
    initHomeStepsControls();
    initHomePopularControls();
    initHomeNewProgressControls();
    initHomeCardProgress();

    // ===== Home: listeners principales (solo una vez) =====

    // Filtros de "Continúa donde lo dejaste"
    cwTypeButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        cwTypeButtons.forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        cwTypeFilter = btn.dataset.type || "all";
        renderContinueWatching();
      });
    });

    cwStatusButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        cwStatusButtons.forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        cwStatusFilter = btn.dataset.status || "in_progress";
        renderContinueWatching();
      });
    });

    // Cada vez que volvemos a Home
    document.addEventListener("quacker:view-change", (e) => {
      if (e.detail?.viewId === "home") {
        refreshHomeIfActive();
      }
    });

    document.addEventListener("quacker:data-changed", event => {
      if (event.detail?.kind !== "user_blocks") return;
      if (!homeWelcomeExited) return;

      if (
        document.querySelector("#view-home")
          ?.classList.contains("is-active")
      ) {
        void refreshHomeRecommendations();
      }
    });

    document.addEventListener("quacker:home-refresh", () => {
      refreshHomeIfActive();
      __refreshActivityModalIfOpen();
    });

    document.addEventListener("quacker:lang-change", () => {
      refreshHomeIfActive({ silent: true });
      __refreshActivityModalIfOpen();
    });

    document.getElementById("homeDashboardRetry")?.addEventListener("click", () => {
      refreshHomeIfActive().catch(console.error);
    });

    // Render inicial defensivo (por si el router aún no disparó el primer view-change)
    refreshHomeIfActive();

    // Botón "Ver todo" -> ir a Mi Biblioteca
    const btnGoLibraryFromContinue = document.getElementById("btnGoLibraryFromContinue");
    if (btnGoLibraryFromContinue) {
      btnGoLibraryFromContinue.addEventListener("click", () => {
        const libraryBtn = document.querySelector('.nav-item-btn[data-view="library"]');
        if (libraryBtn) libraryBtn.click();
        document.querySelector("main.app-main")?.scrollTo({ top: 0, behavior: "smooth" });
      });
    }

    // Botón de "Progreso hecho" en Última actividad
    const markLastActivityBtn = document.querySelector("#btnMarkLastActivity");
    if (markLastActivityBtn) {
      markLastActivityBtn.addEventListener("click", () => {
        // Guard clauses (premium): si está deshabilitado o ocupado, no hacemos nada
        if (markLastActivityBtn.disabled) return;
        if (markLastActivityBtn.dataset.busy === "1") return;

        const itemId = _normalizeHomeItemId(markLastActivityBtn.dataset.itemId);
        if (!itemId) return;

        // Micro-FX solo si realmente vamos a ejecutar la acción
        markLastActivityBtn.classList.remove("btn-progress-anim");
        void markLastActivityBtn.offsetWidth;
        markLastActivityBtn.classList.add("btn-progress-anim");

        applyProgressTick(itemId, markLastActivityBtn);
      });
    }

    function __jumpToLibraryFromActivity({ itemId, searchText }) {
      const normalizedItemId = _normalizeHomeItemId(itemId);
      if (!normalizedItemId) return;

      // 1) Ir a Biblioteca
      if (window.Router?.showView) window.Router.showView("library");

      // 2) Aplicar búsqueda en globalSearch + LibraryUI (sin depender solo de eventos)
      const global = document.getElementById("globalSearch");
      const text = (searchText || "").trim();

      // Esperamos un tick para asegurar que Router ya habilitó el input y que Biblioteca está activa
      window.setTimeout(() => {
        if (global) {
          global.value = text;
          // Disparamos input para reusar el listener existente en library.js
          global.dispatchEvent(new Event("input", { bubbles: true }));
          global.focus();
          if (typeof global.select === "function") global.select();
        }

        // Además, si existe el API público, lo aplicamos directamente (más robusto)
        if (window.LibraryUI?.setSearchTerm) {
          window.LibraryUI.setSearchTerm(text);
        }

        // 3) Scroll + highlight del card (con reintentos suaves por si aún no se pintó)
        const safeId = _getHomeSafeItemId(normalizedItemId);

        let tries = 0;
        const maxTries = 10;

        const tryFind = () => {
          tries += 1;

          const target = document.querySelector(`.lib-card[data-id="${safeId}"]`);
          if (target) {
            target.scrollIntoView({ behavior: "smooth", block: "center" });
            target.classList.remove("is-highlight");
            void target.offsetWidth;
            target.classList.add("is-highlight");
            window.setTimeout(() => target.classList.remove("is-highlight"), 950);
            return;
          }

          if (tries < maxTries) {
            requestAnimationFrame(tryFind);
          }
        };

        requestAnimationFrame(tryFind);
      }, 60);
    }

    // Modal Activity: listeners (solo una vez)
    if (!document.__quackerActivityModalBound) {

      // Botón "Ver toda la actividad" (ojo)
      const btnViewAllActivity = document.getElementById("btnViewAllActivity");
      if (btnViewAllActivity) {
        btnViewAllActivity.addEventListener("click", () => {
          __openActivityModal();
        });
      }

      // Cierres del modal
      document.getElementById("closeActivityModal")?.addEventListener("click", () => __closeActivityModal());
      document.getElementById("closeActivityModalFooter")?.addEventListener("click", () => __closeActivityModal());

      // Reintentar una carga fallida de actividad
      document.getElementById("activityErrorRetry")?.addEventListener("click", () => {
        __renderActivityModal().catch(console.error);
      });

      // Click fuera
      document.getElementById("activityModal")?.addEventListener("click", (e) => {
        if (e.target && e.target.id === "activityModal") __closeActivityModal();
      });

      // Filtros
      document.querySelectorAll("[data-activity-filter]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          document.querySelectorAll("[data-activity-filter]").forEach(b => b.classList.remove("active"));
          btn.classList.add("active");
          __activityFilter = btn.dataset.activityFilter || "all";
          await __renderActivityModal();
        });
      });

      // Click en fila -> ir a Biblioteca + buscar + highlight
      document.getElementById("activityList")?.addEventListener("click", (e) => {
        const row = e.target.closest(".activity-row");
        if (!row) return;

        const itemId = _normalizeHomeItemId(row.dataset.itemId);
        if (!itemId) return;

        const titleEl = row.querySelector(".activity-title");
        const searchText = (titleEl?.textContent || "").trim();

        __closeActivityModal({ restoreFocus: false });

        __jumpToLibraryFromActivity({ itemId, searchText });
      });

      // Teclado en filas
      document.getElementById("activityList")?.addEventListener("keydown", (e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        const row = e.target.closest(".activity-row");
        if (!row) return;
        e.preventDefault();
        row.click();
      });

      document.__quackerActivityModalBound = true;
    }

  },
  refresh: refreshHomeIfActive
};

if (!document.documentElement.dataset.homeListsLangBound) {

  document.documentElement.dataset.homeListsLangBound = "1";

  document.addEventListener("quacker:lang-change", () => {

    if (window.Router?.currentView !== "home") return;

    // El listener de HomeUI.init controla el refresco normal.
    // Esta ruta solo actua antes de la inicializacion.
    if (!window.HomeUI?._inited) {
      void refreshHomeIfActive({ silent: true }).catch(
        console.error
      );
    }
  });
}
