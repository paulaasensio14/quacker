// assets/js/app/app-core.js
// Punto de entrada del dashboard.

const $ = (selector, root = document) => root.querySelector(selector);
const $all = (selector, root = document) => Array.from(root.querySelectorAll(selector));

function _normalizeAppEventId(value) {
  const normalizedId = String(value ?? "").trim();
  return normalizedId || null;
}

document.addEventListener("DOMContentLoaded", async () => {
  await UITheme.init();
  window.I18n?.init?.();

  try {
    const session = await ApiClient.getCurrentSession();

    if (!session?.user) {
      throw new Error("SESSION_REQUIRED");
    }

    const savedLang = localStorage.getItem("quacker:lang");
    const sessionLang = session?.user?.language;

    if (!savedLang && (sessionLang === "en" || sessionLang === "es")) {
      window.I18n.setLang(sessionLang);
    }
  } catch (e) {
    console.error("Session bootstrap error", e);
    window.location.href = "index.html";
    return;
  }

  // La autorización no debe retrasar las vistas normales.
  // Solo esperamos cuando hay que restaurar Moderación.
  const requestedView = String(
    window.location.hash || ""
  ).replace(/^#/, "").trim();

  const storedView = (() => {
    try {
      return String(
        window.sessionStorage.getItem(
          "quacker:last-view"
        ) || ""
      ).trim();
    } catch (_) {
      return "";
    }
  })();

  // El hash explícito prevalece sobre la vista guardada.
  const restoreModeration =
    requestedView === "moderation" ||
    (!requestedView && storedView === "moderation");

  try {
    const moderationInit =
      window.ModerationModule?.init?.();

    if (restoreModeration) {
      // Esperar para que Router pueda restaurar
      // únicamente las vistas autorizadas.
      await moderationInit;
    } else {
      // En el resto de vistas, continuar la carga
      // mientras se comprueban los permisos.
      moderationInit?.catch?.((error) => {
        console.error(
          "ModerationModule.init error",
          error
        );
      });
    }
  } catch (error) {
    console.error(
      "ModerationModule.init error",
      error
    );
  }

  Router.init();
  document.documentElement?.classList?.remove?.("quacker-booting");

  // 2) Iniciar módulos después
  try { window.LibraryUI?.init?.(); } catch (e) { console.error("LibraryUI.init error", e); }
  try { window.ListsModule?.init?.(); } catch (e) { console.error("ListsModule.init error", e); }
  try { window.SidebarLists?.init?.(); } catch (e) { console.error("SidebarLists.init error", e); }
  // Mostrar una invitacion pendiente solo despues
  // de verificar la sesion autenticada.
  try {
    window.addEventListener("hashchange", () => {
      try {
        window.ListLinkInvitePrompt?.init?.();
      } catch (error) {
        console.error(
          "ListLinkInvitePrompt.hashchange error",
          error
        );
      }
    });

    window.ListLinkInvitePrompt?.init?.();
  } catch (error) {
    console.error(
      "ListLinkInvitePrompt.init error",
      error
    );
  }
  try { window.ProfileModule?.init?.(); } catch (e) { console.error("ProfileModule.init error", e); }
  try { window.DetailModule?.init?.(); } catch (e) { console.error("DetailModule.init error", e); }
  try { window.ExploreModule?.init?.(); } catch (e) { console.error("ExploreModule.init error", e); }
  try { window.CommunityModule?.init?.(); } catch (e) { console.error("CommunityModule.init error", e); }
  try { window.CommunityProfileModule?.init?.(); } catch (e) { console.error("CommunityProfileModule.init error", e); }
  try { window.HomeUI?.init?.(); } catch (e) { console.error("HomeUI.init error", e); }
  try { window.WhatsNewModule?.init?.(); } catch (e) { console.error("WhatsNewModule.init error", e); }

  let homeRefreshScheduled = false;
  let notificationsRefreshScheduled = false;
  let libraryRefreshPromise = null;
  let listsRefreshPromise = null;

  function scheduleHomeRefresh() {
    if (homeRefreshScheduled) return;
    homeRefreshScheduled = true;

    queueMicrotask(() => {
      homeRefreshScheduled = false;
      document.dispatchEvent(new CustomEvent("quacker:home-refresh"));
    });
  }

  function scheduleNotificationsRefresh() {
    if (notificationsRefreshScheduled) return;
    notificationsRefreshScheduled = true;

    queueMicrotask(() => {
      notificationsRefreshScheduled = false;
      window.NotificationsUI?.render?.().catch?.(console.error);
    });
  }

  function scheduleLibraryRefresh() {
    if (libraryRefreshPromise) return libraryRefreshPromise;

    libraryRefreshPromise = Promise.resolve()
      .then(() => window.LibraryUI?.load?.())
      .then(() => window.LibraryUI?.render?.())
      .catch(console.error)
      .finally(() => {
        libraryRefreshPromise = null;
      });

    return libraryRefreshPromise;
  }

  function scheduleListsRefresh() {
    if (listsRefreshPromise) return listsRefreshPromise;

    listsRefreshPromise = Promise.resolve()
      .then(() => window.ListsModule?.load?.())
      .catch(console.error)
      .finally(() => {
        listsRefreshPromise = null;
      });

    return listsRefreshPromise;
  }

  // ===== REFRESCO GLOBAL (una sola fuente de verdad) =====
  // Cuando ApiClient cambia datos reales (biblioteca/listas/notificaciones),
  // emitimos refrescos oficiales para mantener Home / Explore / Listas sincronizados.
  document.addEventListener("quacker:data-changed", (e) => {
    const detail = e?.detail || {};
    const kind = String(detail.kind || "").trim();
    const action = String(detail.action || "").trim();
    const itemId = _normalizeAppEventId(detail.itemId);
    const listId = _normalizeAppEventId(detail.listId);

    // 1) Home + notificaciones solo cuando cambia contenido real (no para ajustes de usuario)
    const affectsHome =
      kind === "library" ||
      kind === "lists" ||
      kind === "notifications" ||
      kind === "activities";

    if (affectsHome) {
      scheduleHomeRefresh();
      scheduleNotificationsRefresh();
    }

    // HOME-04B3A: sesiones, relecturas y visionados independientes.
    // Usar el mismo planificador; no duplicar listeners ni refrescar notificaciones.
    if (kind === "consumptionHistory") {
      scheduleHomeRefresh();
    }

    // 1.b) Si estás en Perfil y cambia el usuario, recargamos el formulario
    const isProfileActive = document.querySelector("#view-profile")?.classList.contains("is-active");
    if (isProfileActive && kind === "user") {
      // Perfil no expone load público ahora, así que re-inicializamos de forma defensiva:
      // (solo recarga datos del formulario; no duplica listeners porque init ya los bindea una vez)
      try {
        // si más adelante expones ProfileModule.load(), cambiamos esto por load().
        window.ProfileModule?.load?.() || window.ProfileModule?.init?.();
      } catch (e) {
        console.error(e);
      }
    }

    // 3) Explore: actualizar contadores "En X listas" cuando cambian listas o biblioteca
    if (kind === "lists" || kind === "library") {
      document.dispatchEvent(new CustomEvent("quacker:lists-changed", {
        detail: { itemId, listId }
      }));
    }

    // 4) Si estás en Biblioteca, recargar solo cuando hace falta de verdad.
    // Para add/remove de items en listas usamos parche local en LibraryUI.
    const isLibraryActive = document.querySelector("#view-library")?.classList.contains("is-active");
    const isListMembershipMutation =
      kind === "lists" &&
      (action === "add_item" || action === "remove_item");

    if (
      isLibraryActive &&
      (
        kind === "library" ||
        kind === "opinions" ||
        (kind === "lists" && !isListMembershipMutation)
      )
    ) {
      scheduleLibraryRefresh();
    }

    // 5) Si estás en Listas, recargar solo cuando cambian listas o biblioteca
    const isListsActive = document.querySelector("#view-lists")?.classList.contains("is-active");
    if (isListsActive && (kind === "lists" || kind === "library")) {
      scheduleListsRefresh();
    }
  });

  document.addEventListener("quacker:view-change", (e) => {
    const viewId = e?.detail?.viewId;

    try {
      if (viewId === "home") {
        window.HomeUI?.refresh?.();
        return;
      }

      if (viewId === "library") {
        scheduleLibraryRefresh();
        return;
      }

      if (viewId === "lists") {
        scheduleListsRefresh();
        return;
      }

      if (viewId === "explore") {
        return;
      }

      if (viewId === "profile") {
        window.ProfileModule?.load?.() || window.ProfileModule?.init?.();
        return;
      }

      if (viewId === "opinions") {
        window.ProfileModule?.loadOpinionsView?.();
      }
    } catch (err) {
      console.error("View change refresh error:", err);
    }
  });

  // ===== SIDEBAR TOGGLE =====
  const sidebar = document.getElementById("sidebar");
  const sidebarToggle = document.getElementById("sidebarToggle");
  const SIDEBAR_COLLAPSED_KEY = "quacker:sidebar-collapsed";

  function applySidebarCollapsed(collapsed) {
    if (!sidebar || !sidebarToggle) return;
    sidebar.classList.toggle("collapsed", collapsed);
    sidebarToggle.setAttribute(
      "aria-label",
      window.I18n?.t?.(collapsed ? "sidebar_expand" : "sidebar_collapse") || ""
    );
    sidebarToggle.setAttribute("aria-expanded", String(!collapsed));
  }

  if (sidebar && sidebarToggle) {
    const savedCollapsed = window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "true";
    applySidebarCollapsed(savedCollapsed);

    sidebarToggle.addEventListener("click", () => {
      const collapsed = !sidebar.classList.contains("collapsed");
      applySidebarCollapsed(collapsed);
      window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(collapsed));
    });

    // QA-007: cerrar el menú móvil al seleccionar una sección.
    // En escritorio se conserva el comportamiento existente.
    document.querySelectorAll(".nav-item-btn[data-view]").forEach((button) => {
      button.addEventListener("click", () => {
        if (!window.matchMedia("(max-width: 640px)").matches) {
          return;
        }

        if (sidebar.classList.contains("collapsed")) {
          return;
        }

        applySidebarCollapsed(true);
        window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, "true");
      });
    });
  }

  // ===== PROFILE MENU (chip arriba derecha) =====
  const profileChip = $("#profileChip");
  const profileMenu = $("#profileMenu");

  if (profileChip && profileMenu) {
    // Abrir/cerrar al hacer click en el chip
    profileChip.addEventListener("click", (e) => {
      e.stopPropagation();
      const isOpen = profileMenu.classList.toggle("is-open");
      profileMenu.setAttribute("aria-hidden", String(!isOpen));

      // Si abro el menú de perfil, cierro las notificaciones
      const notifPanelEl = document.getElementById("notifPanel");
      if (isOpen && notifPanelEl) {
        notifPanelEl.classList.remove("is-open");
      }
    });

    // Cerrar al clicar fuera
    document.addEventListener("click", (e) => {
      if (!profileMenu.classList.contains("is-open")) return;
      if (!profileMenu.contains(e.target) && !profileChip.contains(e.target)) {
        profileMenu.classList.remove("is-open");
        profileMenu.setAttribute("aria-hidden", "true");
      }
    });

    // Cerrar con Escape
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        profileMenu.classList.remove("is-open");
        profileMenu.setAttribute("aria-hidden", "true");
      }
    });

    // Acciones del menú
    profileMenu.addEventListener("click", async (e) => {
      const item = e.target.closest(".profile-menu-item");
      if (!item) return;

      const action = item.dataset.profileAction;

      switch (action) {
        case "profile": {
          const profileBtn = document.querySelector('.nav-item-btn[data-view="profile"]');
          if (profileBtn) profileBtn.click();
          break;
        }

        case "whats-new": {
          window.WhatsNewModule?.open?.();
          break;
        }

        case "theme": {
          const themeToggle = $("#themeToggle");
          if (themeToggle) themeToggle.click();
          break;
        }

        case "logout": {
          try {
            await ApiClient.logout();
          } catch (err) {
            console.error(err);
          } finally {
            window.location.href = "index.html";
          }
          break;
        }
      }

      profileMenu.classList.remove("is-open");
      profileMenu.setAttribute("aria-hidden", "true");
    });

    // ===== LANG TOGGLE (persistente en user via ApiClient) =====
    const langBtns = $all(".lang-btn");

    function applyActiveLang(lang) {
      langBtns.forEach(b => b.classList.toggle("active", b.dataset.lang === lang));
    }

    // Cargar preferencia inicial
    (async () => {
      try {
        const transport = String(ApiClient.getTransportInfo?.()?.transport || "").trim().toLowerCase();
        if (transport === "http") {
          const prefs = await ApiClient.getUserPreferences?.();
          const lang = (prefs?.language === "en" || prefs?.language === "es")
            ? prefs.language
            : (window.I18n?.getLang?.() || "es");

          window.I18n?.setLang?.(lang);
          applyActiveLang(lang);
          return;
        }

        const savedLang = localStorage.getItem("quacker:lang");

        if (savedLang === "en" || savedLang === "es") {
          applyActiveLang(savedLang);
          return;
        }

        const prefs = await ApiClient.getUserPreferences?.();
        const lang = (prefs?.language === "en" || prefs?.language === "es")
          ? prefs.language
          : (window.I18n?.getLang?.() || "es");

        window.I18n?.setLang?.(lang);
        applyActiveLang(lang);
      } catch (e) {
        console.error(e);
        const fallbackLang = window.I18n?.getLang?.() || "es";
        window.I18n?.setLang?.(fallbackLang);
        applyActiveLang(fallbackLang);
      }
    })();

    // Click: guardar preferencia
    langBtns.forEach(btn => {
      if (btn.__quackerBound) return;
      btn.__quackerBound = true;
      btn.addEventListener("click", async () => {
        const lang = btn.dataset.lang;
        if (!lang) return;
        window.I18n?.setLang?.(lang);
        applyActiveLang(lang);
        try {
          await ApiClient.setUserLanguage(lang);
          window.toast?.({
            title: window.I18n?.t?.("settings_language_updated"),
            message: window.I18n?.t?.("settings_language_saved"),
            type: "success",
            duration: 2000
          });
        } catch (e) {
          console.error(e);
          window.toast?.({
            title: window.I18n?.t?.("settings_language_save_error"),
            message: window.I18n?.t?.("home_notif_try_again"),
            type: "error",
            duration: 3000
          });
        }
      });
    });
  }
});
