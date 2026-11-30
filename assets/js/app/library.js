// assets/js/app/library.js
// UI de “Mi Biblioteca” (filtros + búsqueda + orden + render)

let __progressModalLastFocus = null;
let __addLibraryModalLastFocus = null;
let __importLibraryModalLastFocus = null;
let __addToListModalLastFocus = null;
let __libraryImportPreviewState = null;

const LIBRARY_FILTERS_KEY = "quacker_library_filters";

function saveLibraryFilters() {
  try {
    const activeType = document.querySelector(".lib-type-pill.active")?.dataset.type || "all";
    const activeStatus = document.querySelector(".lib-status-pill.active")?.dataset.status || "all";
    const sort = document.getElementById("librarySort")?.value || "recent";

    localStorage.setItem(
      LIBRARY_FILTERS_KEY,
      JSON.stringify({
        type: activeType,
        status: activeStatus,
        sort
      })
    );
  } catch (_) {}
}

function loadLibraryFilters() {
  try {
    const raw = localStorage.getItem(LIBRARY_FILTERS_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (_) {
    return null;
  }
}

function _showAddLibError(msg = "") {
  const box = document.getElementById("addLib_errors");
  if (!box) return;
  box.classList.toggle("is-initially-hidden", !msg);
  box.textContent = msg || "";
}

function _addLibraryT(key, params) {
  return window.I18n?.t?.(key, params) ?? key;
}

function _escapeLibraryHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function _libraryHtmlT(key, params) {
  return _escapeLibraryHtml(_addLibraryT(key, params));
}

function _safeNumberInputValue(value, fallback = 0) {
  const number = Number(value ?? fallback);
  return _escapeLibraryHtml(Number.isFinite(number) ? number : fallback);
}

function _normalizeLibraryItemId(value) {
  return String(value ?? "").trim();
}

function _normalizeLibraryListId(value) {
  return String(value ?? "").trim();
}

function _getLibrarySafeItemId(itemId) {
  const normalizedItemId = _normalizeLibraryItemId(itemId);
  if (!normalizedItemId) return "";
  return (window.CSS && CSS.escape) ? CSS.escape(normalizedItemId) : normalizedItemId;
}

function _getAddLibraryDynamicFieldsRoot() {
  return document.getElementById("addLib_dynamicFields");
}

function _renderAddLibraryDynamicFields(type = "serie") {
  const root = _getAddLibraryDynamicFieldsRoot();
  if (!root) return;

  if (type === "book") {
    root.innerHTML = `
      <div class="modal-field">
        <label>${_libraryHtmlT("library_add_modal_author_label")}</label>
        <input
          id="addLib_author"
          type="text"
          placeholder="${_libraryHtmlT("library_add_modal_author_placeholder")}"
        />
      </div>
      <div class="modal-field-grid">
        <div class="modal-field">
          <label>${_libraryHtmlT("library_add_modal_total_pages_label")}</label>
          <input id="addLib_totalPages" type="number" min="1" inputmode="numeric" />
        </div>
        <div class="modal-field">
          <label>${_libraryHtmlT("library_add_modal_pages_read_label")}</label>
          <input id="addLib_pagesRead" type="number" min="0" inputmode="numeric" />
        </div>
      </div>
    `;
    return;
  }

  if (type === "serie") {
    root.innerHTML = `
      <div class="modal-field-grid">
        <div class="modal-field">
          <label>${_libraryHtmlT("library_add_modal_total_seasons_label")}</label>
          <input id="addLib_totalSeasons" type="number" min="1" inputmode="numeric" />
        </div>
        <div class="modal-field">
          <label>${_libraryHtmlT("library_add_modal_total_episodes_label")}</label>
          <input id="addLib_totalEpisodes" type="number" min="1" inputmode="numeric" />
        </div>
      </div>
    `;
    return;
  }

  if (type === "game") {
    root.innerHTML = `
      <div class="modal-field">
        <label>${_libraryHtmlT("library_add_modal_platform_label")}</label>
        <input
          id="addLib_platform"
          type="text"
          placeholder="${_libraryHtmlT("library_add_modal_platform_placeholder")}"
        />
      </div>
    `;
    return;
  }

  root.innerHTML = "";
}

function _buildAddLibraryExtras(type = "pelicula") {
  const meta = {};
  let progress = 0;
  let focusSelector = "";
  const errors = [];

  const setFirstError = (message, selector) => {
    errors.push(message);
    if (!focusSelector) focusSelector = selector;
  };

  const readText = (id) => String(document.getElementById(id)?.value || "").trim();

  if (type === "book") {
    const author = readText("addLib_author");
    const rawTotalPages = readText("addLib_totalPages");
    const rawPagesRead = readText("addLib_pagesRead");

    if (author) {
      meta.author = author.slice(0, 120);
    }

    let totalPages = null;

    if (rawTotalPages) {
      totalPages = Number(rawTotalPages);
      if (!Number.isInteger(totalPages) || totalPages <= 0) {
        setFirstError(_addLibraryT("library_add_invalid_total_pages"), "#addLib_totalPages");
      } else {
        meta.totalPages = totalPages;
      }
    }

    if (rawPagesRead) {
      const pagesRead = Number(rawPagesRead);

      if (!Number.isInteger(pagesRead) || pagesRead < 0) {
        setFirstError(_addLibraryT("library_add_invalid_pages_read"), "#addLib_pagesRead");
      } else if (!Number.isInteger(totalPages) || totalPages <= 0) {
        setFirstError(_addLibraryT("library_add_pages_read_requires_total"), "#addLib_totalPages");
      } else if (pagesRead > totalPages) {
        setFirstError(_addLibraryT("library_add_pages_read_exceeds_total"), "#addLib_pagesRead");
      } else {
        meta.pagesRead = pagesRead;
        progress = totalPages > 0
          ? Math.max(0, Math.min(100, Math.round((pagesRead / totalPages) * 100)))
          : 0;
      }
    }
  }

  if (type === "serie") {
    const rawTotalSeasons = readText("addLib_totalSeasons");
    const rawTotalEpisodes = readText("addLib_totalEpisodes");

    if (rawTotalSeasons) {
      const totalSeasons = Number(rawTotalSeasons);
      if (!Number.isInteger(totalSeasons) || totalSeasons <= 0) {
        setFirstError(_addLibraryT("library_add_invalid_total_seasons"), "#addLib_totalSeasons");
      } else {
        meta.totalSeasons = totalSeasons;
      }
    }

    if (rawTotalEpisodes) {
      const totalEpisodes = Number(rawTotalEpisodes);
      if (!Number.isInteger(totalEpisodes) || totalEpisodes <= 0) {
        setFirstError(_addLibraryT("library_add_invalid_total_episodes"), "#addLib_totalEpisodes");
      } else {
        meta.totalEpisodes = totalEpisodes;
      }
    }
  }

  if (type === "game") {
    const platform = readText("addLib_platform");
    if (platform) {
      meta.platform = platform.slice(0, 120);
    }
  }

  return {
    errors,
    focusSelector,
    meta,
    progress
  };
}

function _libraryImportErrorMessage(
  error,
  fallbackCode = "library_import_preview_failed"
) {
  const code =
    String(
      error?.error ||
      error?.code ||
      error?.message ||
      error ||
      fallbackCode
    ).trim();

  const keys = {
    file_required:
      "library_import_error_file_required",
    missing_import_text:
      "library_import_error_file_required",
    unsupported_import_format:
      "library_import_error_unsupported_format",
    csv_unclosed_quote:
      "library_import_error_unclosed_quote",
    csv_empty:
      "library_import_error_invalid_headers",
    csv_empty_header:
      "library_import_error_invalid_headers",
    csv_duplicate_header:
      "library_import_error_invalid_headers",
    csv_missing_required_headers:
      "library_import_error_invalid_headers",
    csv_unsupported_header:
      "library_import_error_invalid_headers",
    csv_column_count_mismatch:
      "library_import_error_column_count",
    library_import_preview_failed:
      "library_import_error_preview_failed",
    library_import_confirm_failed:
      "library_import_error_confirm_failed",
    missing_import_rows:
      "library_import_error_confirm_failed"
  };

  return _addLibraryT(
    keys[code] ||
    keys[fallbackCode] ||
    "library_import_error_preview_failed"
  );
}

function _showLibraryImportError(message = "") {
  const box =
    document.getElementById(
      "importLibraryErrors"
    );

  if (!box) return;

  const normalized =
    String(message || "").trim();

  box.textContent = normalized;
  box.classList.toggle(
    "is-initially-hidden",
    !normalized
  );
}

function _resetLibraryImportPreview() {
  _showLibraryImportError("");
  __libraryImportPreviewState = null;

  const preview =
    document.getElementById(
      "importLibraryPreview"
    );

  const summary =
    document.getElementById(
      "importLibraryPreviewSummary"
    );

  const rows =
    document.getElementById(
      "importLibraryRows"
    );

  preview?.classList.add(
    "is-initially-hidden"
  );

  if (summary) {
    summary.innerHTML = "";
  }

  if (rows) {
    rows.innerHTML = "";
  }

  const confirmButton =
    document.getElementById(
      "confirmImportLibraryBtn"
    );

  if (confirmButton) {
    confirmButton.disabled = true;
    confirmButton.classList.remove(
      "is-initially-hidden"
    );
  }

  const analyzeButton =
    document.getElementById(
      "analyzeImportLibraryBtn"
    );

  if (analyzeButton) {
    analyzeButton.disabled = false;
    analyzeButton.classList.remove(
      "is-initially-hidden"
    );
  }

  const closeButton =
    document.getElementById(
      "cancelImportLibraryModal"
    );

  if (closeButton) {
    closeButton.setAttribute(
      "data-i18n",
      "common_cancel"
    );
    closeButton.textContent =
      _addLibraryT(
        "common_cancel"
      );
  }

  const result =
    document.getElementById(
      "importLibraryResult"
    );

  if (result) {
    result.innerHTML = "";
    result.classList.add(
      "is-initially-hidden"
    );
  }
}

function _renderLibraryImportResult(
  result = {}
) {
  const root =
    document.getElementById(
      "importLibraryResult"
    );

  if (!root) return;

  const summary =
    result?.summary &&
    typeof result.summary === "object"
      ? result.summary
      : {};

  const summaryItems = [
    [
      "library_import_result_total",
      summary.total
    ],
    [
      "library_import_result_imported",
      summary.imported
    ],
    [
      "library_import_result_duplicate",
      summary.duplicate
    ],
    [
      "library_import_result_skipped",
      summary.skipped
    ],
    [
      "library_import_result_failed",
      summary.failed
    ]
  ];

  root.innerHTML = `
    <div class="library-import-result-panel">
      <h4>${_escapeLibraryHtml(
        _addLibraryT(
          "library_import_result_title"
        )
      )}</h4>

      <div class="library-import-summary">
        ${summaryItems.map(
          ([key, value]) => `
            <div class="library-import-summary-item">
              <span>${_libraryHtmlT(key)}</span>
              <strong>${_escapeLibraryHtml(
                Number.isFinite(Number(value))
                  ? Number(value)
                  : 0
              )}</strong>
            </div>
          `
        ).join("")}
      </div>
    </div>
  `;

  root.classList.remove(
    "is-initially-hidden"
  );

  const preview =
    document.getElementById(
      "importLibraryPreview"
    );

  preview?.classList.add(
    "is-initially-hidden"
  );

  const confirmButton =
    document.getElementById(
      "confirmImportLibraryBtn"
    );

  if (confirmButton) {
    confirmButton.disabled = true;
    confirmButton.classList.add(
      "is-initially-hidden"
    );
  }

  const analyzeButton =
    document.getElementById(
      "analyzeImportLibraryBtn"
    );

  if (analyzeButton) {
    analyzeButton.disabled = true;
    analyzeButton.classList.add(
      "is-initially-hidden"
    );
  }

  const closeButton =
    document.getElementById(
      "cancelImportLibraryModal"
    );

  if (closeButton) {
    closeButton.setAttribute(
      "data-i18n",
      "common_close"
    );
    closeButton.textContent =
      _addLibraryT(
        "common_close"
      );
  }
}

function _recalculateLibraryImportSummary(
  preview = __libraryImportPreviewState
) {
  if (!preview || typeof preview !== "object") {
    return null;
  }

  const rows =
    Array.isArray(preview.rows)
      ? preview.rows
      : [];

  const summary = {
    total: rows.length,
    matched: 0,
    doubtful: 0,
    notFound: 0,
    duplicate: 0,
    invalid: 0
  };

  for (const row of rows) {
    const status =
      String(row?.status || "");

    if (status === "matched") {
      summary.matched += 1;
    } else if (status === "doubtful") {
      summary.doubtful += 1;
    } else if (status === "not_found") {
      summary.notFound += 1;
    } else if (status === "duplicate") {
      summary.duplicate += 1;
    } else if (status === "invalid") {
      summary.invalid += 1;
    }
  }

  preview.summary = summary;

  return summary;
}

function _applyLibraryImportManualMatch(
  rowNumber,
  candidateIndex
) {
  if (
    !__libraryImportPreviewState ||
    !Array.isArray(
      __libraryImportPreviewState.rows
    )
  ) {
    return false;
  }

  const normalizedRowNumber =
    Number(rowNumber);

  const normalizedCandidateIndex =
    Number(candidateIndex);

  const row =
    __libraryImportPreviewState.rows.find(
      (entry) =>
        Number(entry?.rowNumber) ===
        normalizedRowNumber
    );

  if (
    !row ||
    !Array.isArray(row.candidates) ||
    !Number.isInteger(
      normalizedCandidateIndex
    ) ||
    normalizedCandidateIndex < 0 ||
    normalizedCandidateIndex >=
      row.candidates.length
  ) {
    return false;
  }

  const candidate =
    row.candidates[
      normalizedCandidateIndex
    ];

  if (
    !candidate ||
    typeof candidate !== "object"
  ) {
    return false;
  }

  Object.assign(row, {
    status: "matched",
    confidence: 1,
    reason: "manual_selection",
    match: candidate,
    duplicate: null,
    errors: []
  });

  _recalculateLibraryImportSummary(
    __libraryImportPreviewState
  );

  _renderLibraryImportPreview(
    __libraryImportPreviewState
  );

  return true;
}

function _libraryImportStatusLabel(status = "") {
  const keys = {
    matched:
      "library_import_preview_matched",
    doubtful:
      "library_import_preview_doubtful",
    not_found:
      "library_import_preview_not_found",
    duplicate:
      "library_import_preview_duplicate",
    invalid:
      "library_import_preview_invalid"
  };

  return _addLibraryT(
    keys[status] ||
      "library_import_preview_invalid"
  );
}

function _renderLibraryImportPreview(
  preview = {}
) {
  const root =
    document.getElementById(
      "importLibraryPreview"
    );

  const summaryRoot =
    document.getElementById(
      "importLibraryPreviewSummary"
    );

  const rowsRoot =
    document.getElementById(
      "importLibraryRows"
    );

  if (
    !root ||
    !summaryRoot ||
    !rowsRoot
  ) {
    return;
  }

  const summary =
    preview?.summary &&
    typeof preview.summary === "object"
      ? preview.summary
      : {};

  const summaryItems = [
    [
      "library_import_preview_total",
      summary.total
    ],
    [
      "library_import_preview_matched",
      summary.matched
    ],
    [
      "library_import_preview_doubtful",
      summary.doubtful
    ],
    [
      "library_import_preview_not_found",
      summary.notFound
    ],
    [
      "library_import_preview_duplicate",
      summary.duplicate
    ],
    [
      "library_import_preview_invalid",
      summary.invalid
    ]
  ];

  summaryRoot.innerHTML =
    summaryItems.map(
      ([key, value]) => `
        <div class="library-import-summary-item">
          <span>${_libraryHtmlT(key)}</span>
          <strong>${_escapeLibraryHtml(
            Number.isFinite(Number(value))
              ? Number(value)
              : 0
          )}</strong>
        </div>
      `
    ).join("");

  const rows =
    Array.isArray(preview?.rows)
      ? preview.rows
      : [];

  rowsRoot.innerHTML =
    rows.map((row) => {
      const data =
        row?.data &&
        typeof row.data === "object"
          ? row.data
          : {};

      const match =
        row?.match &&
        typeof row.match === "object"
          ? row.match
          : null;

      const title =
        match?.title ||
        data.title ||
        "";

      const year =
        match?.meta?.year ??
        data.year ??
        "";

      const status =
        String(row?.status || "");

      const errorCodes =
        Array.isArray(row?.errors)
          ? row.errors
          : [];

      const candidates =
        Array.isArray(row?.candidates)
          ? row.candidates
          : [];

      const candidateSelector =
        status === "doubtful" &&
        candidates.length
          ? `
            <select
              data-import-candidate-select
              data-import-row="${_escapeLibraryHtml(
                row?.rowNumber ?? ""
              )}"
            >
              <option value="">
                ${_escapeLibraryHtml(
                  _libraryImportStatusLabel(
                    "doubtful"
                  )
                )}
              </option>

              ${candidates.map(
                (candidate, index) => {
                  const candidateTitle =
                    candidate?.title || "";

                  const candidateYear =
                    candidate?.meta?.year ??
                    "";

                  const candidateSource =
                    candidate?.source || "";

                  const label = [
                    candidateTitle,
                    candidateYear,
                    candidateSource
                  ].filter(Boolean).join(" · ");

                  return `
                    <option value="${index}">
                      ${_escapeLibraryHtml(
                        label
                      )}
                    </option>
                  `;
                }
              ).join("")}
            </select>
          `
          : "";

      const details = [
        data.type,
        year,
        errorCodes.join(", ")
      ].filter(Boolean);

      return `
        <article
          class="library-import-row"
          data-import-row="${_escapeLibraryHtml(
            row?.rowNumber ?? ""
          )}"
          data-import-status="${_escapeLibraryHtml(
            status
          )}"
        >
          <div class="library-import-row-main">
            <strong>${_escapeLibraryHtml(
              title
            )}</strong>
            <span>${_escapeLibraryHtml(
              details.join(" · ")
            )}</span>
          </div>

          <div class="library-import-row-resolution">
            <span class="library-import-row-status">
              ${_escapeLibraryHtml(
                _libraryImportStatusLabel(
                  status
                )
              )}
            </span>

            ${candidateSelector}
          </div>
        </article>
      `;
    }).join("");

  root.classList.remove(
    "is-initially-hidden"
  );

  const confirmButton =
    document.getElementById(
      "confirmImportLibraryBtn"
    );

  if (confirmButton) {
    confirmButton.disabled =
      Number(summary?.matched || 0) <= 0;
  }
}

function openImportLibraryModal() {
  const modal = document.getElementById("importLibraryModal");
  if (!modal) return;

  __importLibraryModalLastFocus = document.activeElement;

  const fileInput = document.getElementById("importLibraryFile");
  if (fileInput) fileInput.value = "";

  _resetLibraryImportPreview();

  if (window.UIModal && typeof window.UIModal.open === "function") {
    window.UIModal.open(modal, {
      initialFocusSelector: "#importLibraryFile",
      lastFocusEl: __importLibraryModalLastFocus
    });
    return;
  }

  modal.classList.add("is-open");
  modal.setAttribute("aria-hidden", "false");
  document.body.classList.add("modal-open");

  requestAnimationFrame(() => {
    fileInput?.focus?.();
  });
}

function closeImportLibraryModal() {
  const modal = document.getElementById("importLibraryModal");
  if (!modal) return;

  if (window.UIModal && typeof window.UIModal.close === "function") {
    window.UIModal.close(modal);
  } else {
    modal.classList.remove("is-open");
    modal.setAttribute("aria-hidden", "true");
    document.body.classList.remove("modal-open");

    if (
      __importLibraryModalLastFocus &&
      typeof __importLibraryModalLastFocus.focus === "function"
    ) {
      requestAnimationFrame(() => __importLibraryModalLastFocus.focus());
    }
  }

  __importLibraryModalLastFocus = null;

  const fileInput = document.getElementById("importLibraryFile");
  if (fileInput) fileInput.value = "";
}

function openAddLibraryModal() {
  const modal = document.getElementById("addLibraryModal");
  if (!modal) return;

  _showAddLibError("");
  __addLibraryModalLastFocus = document.activeElement;

  const titleInput = document.getElementById("addLib_title");
  const typeSelect = document.getElementById("addLib_type");

  if (titleInput) titleInput.value = "";
  if (typeSelect) typeSelect.value = "serie";
  _renderAddLibraryDynamicFields("serie");

  if (window.UIModal && typeof window.UIModal.open === "function") {
    window.UIModal.open(modal, {
      initialFocusSelector: "#addLib_title",
      lastFocusEl: __addLibraryModalLastFocus
    });
    return;
  }

  modal.classList.add("is-open");
  modal.setAttribute("aria-hidden", "false");
  document.body.classList.add("modal-open");

  requestAnimationFrame(() => {
    if (titleInput && typeof titleInput.focus === "function") {
      titleInput.focus();
    }
  });
}

function closeAddLibraryModal() {
  const modal = document.getElementById("addLibraryModal");
  if (!modal) return;

  if (window.UIModal && typeof window.UIModal.close === "function") {
    window.UIModal.close(modal);
  } else {
    modal.classList.remove("is-open");
    modal.setAttribute("aria-hidden", "true");
    document.body.classList.remove("modal-open");

    if (__addLibraryModalLastFocus && typeof __addLibraryModalLastFocus.focus === "function") {
      requestAnimationFrame(() => __addLibraryModalLastFocus.focus());
    }
  }

  __addLibraryModalLastFocus = null;
  _showAddLibError("");
  _renderAddLibraryDynamicFields("");
}

function _showAddToListError(msg = "") {
  const box = document.getElementById("atl_errors");
  if (!box) return;
  box.classList.toggle("is-initially-hidden", !msg);
  box.textContent = msg || "";
}

async function openAddToListModal(itemId) {
  const normalizedItemId = _normalizeLibraryItemId(itemId);
  const modal = document.getElementById("addToListModal");
  if (modal) {
    modal.dataset.itemId = normalizedItemId;
  }
  
  const optionsEl = document.getElementById("atl_listOptions");
  if (!modal || !optionsEl) return;

  _showAddToListError("");
  modal.dataset.itemId = normalizedItemId;

  // Defensivo: si el modal se abre desde un flujo que no viene de click directo
  if (!__addToListModalLastFocus) {
    __addToListModalLastFocus = document.activeElement;
  }

  let lists = [];
  let listsLoadFailed = false;

  try {
    lists = await ApiClient.getLists();
  } catch (e) {
    console.error(e);
    lists = [];
    listsLoadFailed = true;
  }

  // Deshabilitar listas donde ya está el item
  let alreadyIn = [];
  try {
    alreadyIn = await ApiClient.getListsContainingItem(normalizedItemId);
  } catch (e) {
    console.error(e);
    alreadyIn = [];
  }
  const alreadyIds = new Set((alreadyIn || []).map((l) => _normalizeLibraryListId(l?.id)));

  optionsEl.innerHTML = "";
  optionsEl.onchange = null;
  let initialFocusSelector = "#confirmAddToListModal";

  const updateConfirmState = () => {
    const confirmBtn = document.getElementById("confirmAddToListModal");
    const hasSelection = !!optionsEl.querySelector('input[type="checkbox"]:not(:disabled):checked');
    if (confirmBtn) confirmBtn.disabled = !hasSelection;
  };

  if (listsLoadFailed) {
    _showAddToListError("");

    optionsEl.innerHTML = `
      <div class="atl-empty-state">
        <div class="atl-empty-icon" aria-hidden="true">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none"
              stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="9"></circle>
            <path d="M12 8v5"></path>
            <path d="M12 16h.01"></path>
          </svg>
        </div>

        <div class="atl-empty-title">${_libraryHtmlT("library_add_to_list_load_error_title")}</div>
        <div class="atl-empty-sub">${_libraryHtmlT("library_add_to_list_load_error_text")}</div>

        <button type="button" class="btn-primary" id="atlRetryLoadListsBtn">${_libraryHtmlT("library_retry")}</button>
      </div>
    `;

    const confirmBtn = document.getElementById("confirmAddToListModal");
    if (confirmBtn) confirmBtn.disabled = true;

    window.UIModal?.open(modal, {
      initialFocusSelector: "#atlRetryLoadListsBtn",
      lastFocusEl: __addToListModalLastFocus
    });

    const retryBtn = document.getElementById("atlRetryLoadListsBtn");

    if (retryBtn) {
      retryBtn.replaceWith(retryBtn.cloneNode(true));

      document
        .getElementById("atlRetryLoadListsBtn")
        ?.addEventListener("click", () => {
          openAddToListModal(normalizedItemId);
        });
    }

    return;
  }

  if (!lists.length) {
    _showAddToListError("");
    initialFocusSelector = "#atlCreateListBtn";

    optionsEl.innerHTML = `
      <div class="atl-empty-state">
        <div class="atl-empty-icon" aria-hidden="true">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none"
              stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="9"></circle>
            <path d="M12 8v5"></path>
            <path d="M12 16h.01"></path>
          </svg>
        </div>

        <div class="atl-empty-title">${_libraryHtmlT("library_add_to_list_empty_title")}</div>
        <div class="atl-empty-sub">${_libraryHtmlT("library_add_to_list_empty_text")}</div>

        <button type="button" class="btn-primary" id="atlCreateListBtn">${_libraryHtmlT("library_add_to_list_empty_cta")}</button>
      </div>
    `;

    const confirmBtn = document.getElementById("confirmAddToListModal");
    if (confirmBtn) confirmBtn.disabled = true;

    const createBtn = document.getElementById("atlCreateListBtn");

    createBtn?.addEventListener("click", () => {
      closeAddToListModal();

      const listsNavBtn = document.querySelector('.nav-item-btn[data-view="lists"]');
      if (listsNavBtn) listsNavBtn.click();
      else window.Router?.showView?.("lists");

      requestAnimationFrame(() => {
        document.dispatchEvent(new CustomEvent("quacker:lists-create-request", {
          detail: { returnToAddToListItemId: normalizedItemId }
        }));
      });
    });
  } else {
    lists.forEach((l) => {
      const id = _normalizeLibraryListId(l?.id);
      const name = l.name || t("lists_untitled");
      const isAlready = alreadyIds.has(id);

      const row = document.createElement("label");
      row.className = "atl-option";

      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.value = id;
      cb.disabled = isAlready;
      cb.checked = false;

      // Si acabamos de crear una lista desde este flujo, la preseleccionamos
      if (window.__quackerPreselectListId && _normalizeLibraryListId(window.__quackerPreselectListId) === id && !isAlready) {
        cb.checked = true;
      }

      const text = document.createElement("span");
      text.className = "atl-option-text";
      text.textContent = isAlready ? `${name} (${t("library_add_to_list_already_in_list")})` : name;

      row.appendChild(cb);
      row.appendChild(text);
      optionsEl.appendChild(row);
    });

    optionsEl.onchange = (event) => {
      if (!event.target?.matches?.('input[type="checkbox"]')) return;
      _showAddToListError("");
      updateConfirmState();
    };

    updateConfirmState();
    if (!optionsEl.querySelector('input[type="checkbox"]:not(:disabled)')) {
      initialFocusSelector = "#cancelAddToListModal";
    }

    // Limpiamos la preselección después de pintar la lista
    window.__quackerPreselectListId = null;
  }

  window.UIModal?.open(modal, {
    initialFocusSelector,
    lastFocusEl: __addToListModalLastFocus
  });

  // foco: primera opción seleccionable si existe
  setTimeout(() => {
    const firstEnabled = optionsEl.querySelector('input[type="checkbox"]:not(:disabled)');
    if (firstEnabled) firstEnabled.focus();
  }, 0);
}

async function _refreshAddToListModalIfOpen(libraryItemId) {
  const modal = document.getElementById("addToListModal");
  if (!modal || !modal.classList.contains("is-open")) return;

  const currentItemId = _normalizeLibraryItemId(modal.dataset.itemId);
  const normalizedLibraryItemId = _normalizeLibraryItemId(libraryItemId);
  if (!normalizedLibraryItemId || currentItemId !== normalizedLibraryItemId) return;

  try {
    await openAddToListModal(normalizedLibraryItemId);
  } catch (err) {
    console.error("[Library] failed to refresh AddToList modal", err);
  }
}

function closeAddToListModal() {
  const modal = document.getElementById("addToListModal");
  if (!modal) return;

  window.UIModal?.close(modal);
  modal.dataset.itemId = "";
  __addToListModalLastFocus = null;

  _showAddToListError("");
}

function createLibraryMutationError(result, fallbackReason = "mutation_failed") {
  const reason = result?.reason || result?.error || fallbackReason;
  const err = new Error(reason);

  err.error = reason;
  err.reason = reason;
  err.body = { error: reason };
  err.result = result;

  return err;
}

function assertLibraryMutationOk(result, fallbackReason = "mutation_failed") {
  if (result && result.ok !== false) return result;
  throw createLibraryMutationError(result, fallbackReason);
}

function assertLibraryItemWithId(result, fallbackReason = "missing_item_id") {
  const mutation = assertLibraryMutationOk(result, fallbackReason);
  const item = mutation?.item && typeof mutation.item === "object"
    ? mutation.item
    : mutation;
  const itemId = _normalizeLibraryItemId(item?.id);

  if (!itemId) {
    throw createLibraryMutationError({ ok: false, reason: fallbackReason }, fallbackReason);
  }

  return {
    ...item,
    id: itemId
  };
}

function getLibraryActionErrorMessage(err, fallback = _addLibraryT("common_try_again")) {
  const errorCode =
    err?.body?.error ||
    err?.error ||
    err?.reason ||
    err?.result?.reason ||
    "";

  if (errorCode === "not_found") {
    return _addLibraryT("library_error_not_found");
  }

  if (errorCode === "invalid_status") {
    return _addLibraryT("library_error_invalid_status");
  }

  if (errorCode === "invalid_type") {
    return _addLibraryT("library_error_invalid_type");
  }

  if (errorCode === "missing_title" || errorCode === "title_too_short" || errorCode === "title_too_long") {
    return _addLibraryT("library_error_invalid_title_data");
  }

  return fallback;
}

function getLibraryUndoErrorMessage(err, fallback = _addLibraryT("common_try_again")) {
  const errorCode =
    err?.body?.error ||
    err?.error ||
    err?.reason ||
    err?.result?.reason ||
    "";

  if (errorCode === "undo_unavailable") {
    return _addLibraryT("library_undo_error_unavailable");
  }

  if (errorCode === "not_found") {
    return _addLibraryT("library_undo_error_not_found");
  }

  if (errorCode === "invalid_status") {
    return _addLibraryT("library_undo_error_invalid_status");
  }

  if (errorCode === "invalid_type") {
    return _addLibraryT("library_undo_error_invalid_type");
  }

  if (
    errorCode === "missing_title" ||
    errorCode === "title_too_short" ||
    errorCode === "title_too_long"
  ) {
    return _addLibraryT("library_undo_error_invalid_title_data");
  }

  if (errorCode === "duplicate_item") {
    return _addLibraryT("library_undo_error_duplicate");
  }

  return fallback;
}

const LibraryUI = (() => {
  const t = (key, params) => window.I18n?.t?.(key, params) ?? key;

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function normalizeImageUrl(value) {
    const url = String(value || "").trim();
    if (!url || /[\u0000-\u001f]/.test(url)) return "";

    if (
      /^https?:\/\//i.test(url) ||
      /^data:image\//i.test(url) ||
      /^blob:/i.test(url) ||
      url.startsWith("/") ||
      url.startsWith("./") ||
      url.startsWith("../")
    ) {
      return url;
    }

    return "";
  }

  function buildCoverMarkup(cover, type) {
    const url = normalizeImageUrl(cover);
    if (!url) return "";

    const safeUrl = escapeHtml(url);
    const fitClass = type === "game" ? " lib-cover-image--game" : "";

    return `<img class="lib-cover-image${fitClass}" src="${safeUrl}" alt="" loading="lazy" decoding="async" aria-hidden="true">`;
  }

  function clampProgress(value) {
    const progress = Number(value ?? 0);
    return Number.isFinite(progress)
      ? Math.max(0, Math.min(100, progress))
      : 0;
  }

  function safeDateString(value) {
    const text = String(value || "").trim();
    if (!text) return "";

    const timestamp = new Date(text).getTime();
    return Number.isFinite(timestamp) ? text : "";
  }

  function safeTimestamp(value) {
    const timestamp = new Date(value || 0).getTime();
    return Number.isFinite(timestamp) ? timestamp : 0;
  }

  function normalizeLibraryItemForView(item) {
    if (!item || typeof item !== "object" || item.id == null) return null;
    const normalizedItemId = _normalizeLibraryItemId(item.id);
    if (!normalizedItemId) return null;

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
    const type = allowedTypes.has(String(item.type || "").trim())
      ? String(item.type).trim()
      : "pelicula";
    const meta = item.meta && typeof item.meta === "object" && !Array.isArray(item.meta)
      ? { ...item.meta }
      : {};

    let progress = clampProgress(item.progress);
    let status = allowedStatuses.has(String(item.status || "").trim())
      ? String(item.status).trim()
      : "not_started";

    const isStartedStatus =
      status === "in_progress" ||
      status === "watching" ||
      status === "reading" ||
      status === "playing";

    if (type === "book") {
      const read = Number(meta.pagesRead || 0);
      const total = Number(meta.totalPages || 0);

      if (Number.isFinite(read) && Number.isFinite(total) && total > 0) {
        meta.totalPages = total;
        meta.pagesRead = Math.max(0, Math.min(total, read));

        if (isStartedStatus && meta.pagesRead <= 0) {
          meta.pagesRead = 1;
        }

        progress = clampProgress((meta.pagesRead / total) * 100);
      } else if (isStartedStatus && progress <= 0) {
        progress = 10;
      }
    }

    if (type === "pelicula") {
      progress = status === "completed" || progress >= 100 ? 100 : 0;
      status = progress >= 100 ? "completed" : "not_started";
    }

    if ((type === "game" || type === "serie") && isStartedStatus && progress <= 0) {
      progress = 10;
    }

    if (progress >= 100) {
      progress = 100;
      status = "completed";
    } else if (status === "completed") {
      status = progress > 0 ? "in_progress" : "not_started";
    }

    return {
      ...item,
      id: normalizedItemId,
      title: String(item.title || "").replace(/\s+/g, " ").trim(),
      type,
      status,
      progress,
      meta,
      cover: normalizeImageUrl(item.cover || item.backdrop),
      createdAt: safeDateString(item.createdAt),
      updatedAt: safeDateString(item.updatedAt)
    };
  }

  const savedFilters = loadLibraryFilters();

  if (savedFilters) {
    requestAnimationFrame(() => {
      const typeBtn = document.querySelector(`.lib-type-pill[data-type="${savedFilters.type}"]`);
      if (typeBtn) typeBtn.click();

      const statusBtn = document.querySelector(`.lib-status-pill[data-status="${savedFilters.status}"]`);
      if (statusBtn) statusBtn.click();

      const sortSelect = document.getElementById("librarySort");
      if (sortSelect && savedFilters.sort) {
        sortSelect.value = savedFilters.sort;
        sortSelect.dispatchEvent(new Event("change"));
      }
    });
  }

  const TYPE_LABELS = {
    serie: t("library_type_series"),
    pelicula: t("library_type_movie"),
    book: t("library_type_book"),
    game: t("library_type_game")
  };

  const IN_PROGRESS = new Set(["watching", "reading", "playing", "in_progress"]);

  function logicalStatus(item) {
    const pct = Number(item?.progress ?? 0);
    const status = String(item?.status || "").trim().toLowerCase();
    const type = String(item?.type || "").trim();

    if (type === "pelicula") {
      return pct >= 100 || status === "completed" ? "completed" : "not_started";
    }

    // completado manda siempre
    if (pct >= 100 || status === "completed") return "completed";

    // si el usuario ha pulsado Empezar, el estado manda aunque el progreso siga en 0
    if (
      status === "in_progress" ||
      status === "watching" ||
      status === "reading" ||
      status === "playing"
    ) {
      return "in_progress";
    }

    // si no hay progreso ni estado activo, sigue sin empezar
    if (pct <= 0) return "not_started";

    // si hay progreso pero no está al 100, es "en progreso"
    return "in_progress";
  }

  let allItems = [];
  let itemsInAnyList = new Set();
  let opinionsByItemId = new Map();

  function buildLibraryPersonalRatingMarkup(itemId) {
    const normalizedItemId = _normalizeLibraryItemId(itemId);
    if (!normalizedItemId) return "";

    const opinion = opinionsByItemId.get(normalizedItemId);
    const rating = opinion?.rating;

    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return "";
    }

    const ariaLabel = escapeHtml(
      t("detail_opinion_rating_value").replace("{value}", String(rating))
    );

    return `
      <div class="lib-personal-rating" aria-label="${ariaLabel}">
        <img
          class="lib-personal-rating-duck"
          src="assets/img/quacker-rating.png"
          alt=""
          aria-hidden="true"
        />
        <strong class="lib-personal-rating-value">${rating}/5</strong>
      </div>
    `;
  }

  function buildLibraryDetailItem(item) {
    if (!item || typeof item !== "object") return null;

    const libraryItemId = _normalizeLibraryItemId(item.id);
    if (!libraryItemId) return null;

    const eid = window.ItemIdentity?.getExploreEid?.(item) || "";
    if (!eid) return null;

    return {
      ...item,
      eid,
      __fromLibrary: true,
      __inLibrary: true,
      __libraryItemId: libraryItemId
    };
  }
  let typeFilter = "all";
  let statusFilter = "all";

  function _handleLibraryItemStateChanged(event) {
    const detail = event?.detail || {};
    if (detail.kind !== "item_state") return;

    const action = String(detail.action || "").trim();
    const libraryItemId = _normalizeLibraryItemId(detail.itemId);
    if (!libraryItemId) return;

    let didChange = false;
    const hasAuthoritativeInAnyList = typeof detail.inAnyList === "boolean";

    if (hasAuthoritativeInAnyList) {
      if (detail.inAnyList) {
        if (!itemsInAnyList.has(libraryItemId)) {
          itemsInAnyList.add(libraryItemId);
          didChange = true;
        }
      } else {
        if (itemsInAnyList.has(libraryItemId)) {
          itemsInAnyList.delete(libraryItemId);
          didChange = true;
        }
      }
    } else {
      if (action === "list_item_added") {
        if (!itemsInAnyList.has(libraryItemId)) {
          itemsInAnyList.add(libraryItemId);
          didChange = true;
        }
      }

      if (action === "list_item_removed") {
        if (itemsInAnyList.has(libraryItemId)) {
          itemsInAnyList.delete(libraryItemId);
          didChange = true;
        }
      }
    }

    if (!didChange) return;

    _refreshAddToListModalIfOpen(libraryItemId);

    const isLibraryActive = document.querySelector("#view-library")?.classList.contains("is-active");
    if (!isLibraryActive) return;

    render();
  }

  let sortMode = "recent";
  let searchTerm = "";

  async function _saveUIState() {
    try {
      await ApiClient.setLibraryUIState?.({ sortMode, typeFilter, statusFilter, searchTerm });
    } catch (e) {
      console.error("LibraryUI: failed to persist UI state", e);
    }
  }

  function statusToLabel(item) {
    const st = logicalStatus(item);
    if (st === "completed") return t("library_status_completed");
    if (st === "not_started") return t("library_status_not_started");
    return t("library_status_in_progress");
  }

  function progressText(item) {
    const pct = Number(item.progress ?? 0);

    if (pct >= 100 || item.status === "completed") {
      if (item.type === "book") return t("library_progress_book_completed");
      if (item.type === "serie") return t("library_progress_series_completed");
      if (item.type === "game") return t("library_progress_game_completed");
      if (item.type === "pelicula") return t("library_progress_movie_completed");
      return t("library_status_completed");
    }

    if (item.type === "serie" && item.meta) {
      const s = item.meta.season || 1;
      const e = item.meta.episode || 1;
      return `T${s} · E${e} · ${pct}%`;
    }

    if (item.type === "book") {
      const pagesRead = Number(item.meta?.pagesRead ?? 0);
      const totalPages = Number(item.meta?.totalPages ?? 0);

      if (Number.isFinite(pagesRead) && Number.isFinite(totalPages) && totalPages > 0) {
        return `${Math.max(0, Math.min(totalPages, pagesRead))}/${totalPages} ${t("library_pages")}`;
      }
    }

    if (item.type === "game") {
      const hours = Math.max(0, Number(item.meta?.hoursPlayed || 0));
      if (hours > 0) return `${hours} h`;
    }

    return `${pct}% ${t("library_progress_completed_suffix")}`;
  }

  function formatLibraryMeta(item) {
    const type = item?.type || "";
    const meta = item?.meta || {};

    if (type === "serie") {
      const s = Number(meta.season || 0);
      const e = Number(meta.episode || 0);
      if (s > 0 && e > 0) return `T${s} · E${e}`;
      return "";
    }

    if (type === "book") {
      const read = Number(meta.pagesRead || 0);
      const total = Number(meta.totalPages || 0);
      if (total > 0) return `${read} / ${total} ${t("library_pages")}`;
      if (String(meta.author || "").trim()) return String(meta.author).trim();
      return "";
    }

    if (type === "pelicula") {
      return "";
    }

    if (type === "game") {
      const hours = Math.max(0, Number(meta.hoursPlayed || 0));

      if (hours > 0) return `${hours} h`;
      if (String(meta.platform || "").trim()) return String(meta.platform).trim();
      return "";
    }

    return "";
  }

  function renderLibraryTypeIcon(type) {
    if (type === "serie") {
      return `
        <svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40" fill="none">
          <g opacity="0.12">
            <path d="M28.6668 3.33331C31.4671 3.33331 32.8672 3.33331 33.9368 3.87828C34.8776 4.35765 35.6425 5.12255 36.1219 6.06336C36.6668 7.13292 36.6668 8.53305 36.6668 11.3333V11.6666L3.3335 11.6666L3.3335 11.3333C3.3335 8.53305 3.3335 7.13292 3.87846 6.06336C4.35783 5.12255 5.12274 4.35765 6.06355 3.87828C7.1331 3.33331 8.53323 3.33331 11.3335 3.33331L28.6668 3.33331Z" fill="#0A0A0A"/>
            <path d="M28.6668 36.6666C31.4671 36.6666 32.8672 36.6666 33.9368 36.1217C34.8776 35.6423 35.6425 34.8774 36.1219 33.9366C36.6668 32.867 36.6668 31.4669 36.6668 28.6666V28.3333H3.3335L3.3335 28.6666C3.3335 31.4669 3.3335 32.867 3.87846 33.9366C4.35783 34.8774 5.12273 35.6423 6.06354 36.1217C7.1331 36.6666 8.53323 36.6666 11.3335 36.6666H28.6668Z" fill="#0A0A0A"/>
          </g>
          <path d="M20.0002 36.6666V3.33331M11.6668 36.6666V28.3333M11.6668 11.6666V3.33331M28.3335 36.6666V28.3333M28.3335 11.6666V3.33331M3.3335 11.6666H36.6668M3.3335 28.3333H36.6668M36.6668 28.6666V11.3333C36.6668 8.53305 36.6668 7.13292 36.1219 6.06336C35.6425 5.12255 34.8776 4.35765 33.9368 3.87828C32.8672 3.33331 31.4671 3.33331 28.6668 3.33331L11.3335 3.33331C8.53323 3.33331 7.1331 3.33331 6.06354 3.87828C5.12273 4.35765 4.35783 5.12255 3.87846 6.06336C3.3335 7.13292 3.3335 8.53305 3.3335 11.3333L3.3335 28.6666C3.3335 31.4669 3.3335 32.867 3.87846 33.9366C4.35783 34.8774 5.12273 35.6423 6.06354 36.1217C7.1331 36.6666 8.53323 36.6666 11.3335 36.6666H28.6668C31.4671 36.6666 32.8672 36.6666 33.9368 36.1217C34.8776 35.6423 35.6425 34.8774 36.1219 33.9366C36.6668 32.867 36.6668 31.4669 36.6668 28.6666Z" stroke="#0A0A0A" stroke-width="3.33333" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      `;
    }

    if (type === "pelicula") {
      return `
        <svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40" fill="none">
          <path opacity="0.12" d="M3.33325 13C3.33325 10.1997 3.33325 8.79961 3.87822 7.73005C4.35759 6.78924 5.12249 6.02433 6.0633 5.54497C7.13286 5 8.53299 5 11.3333 5H28.6666C31.4668 5 32.867 5 33.9365 5.54497C34.8773 6.02433 35.6423 6.78924 36.1216 7.73005C36.6666 8.79961 36.6666 10.1997 36.6666 13V13.3333H3.33325V13Z" fill="#0A0A0A"/>
          <path d="M14.9999 5L13.3333 13.3333M26.6666 5L24.9999 13.3333M36.6666 13.3333H3.33325M11.3333 35H28.6666C31.4668 35 32.867 35 33.9365 34.455C34.8773 33.9757 35.6423 33.2108 36.1216 32.27C36.6666 31.2004 36.6666 29.8003 36.6666 27V13C36.6666 10.1997 36.6666 8.79961 36.1216 7.73005C35.6423 6.78924 34.8773 6.02433 33.9365 5.54497C32.867 5 31.4668 5 28.6666 5H11.3333C8.53299 5 7.13286 5 6.0633 5.54497C5.12249 6.02433 4.35759 6.78924 3.87822 7.73005C3.33325 8.79961 3.33325 10.1997 3.33325 13V27C3.33325 29.8003 3.33325 31.2004 3.87822 32.27C4.35759 33.2108 5.12249 33.9757 6.0633 34.455C7.13286 35 8.53299 35 11.3333 35Z" stroke="#0A0A0A" stroke-width="3.33333" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      `;
    }

    if (type === "book") {
      return `
        <svg xmlns="http://www.w3.org/2000/svg" width="800px" height="800px" viewBox="0 0 24 24" fill="none">
          <path d="M12 10.4V20M12 10.4C12 8.15979 12 7.03969 11.564 6.18404C11.1805 5.43139 10.5686 4.81947 9.81596 4.43597C8.96031 4 7.84021 4 5.6 4H4.6C4.03995 4 3.75992 4 3.54601 4.10899C3.35785 4.20487 3.20487 4.35785 3.10899 4.54601C3 4.75992 3 5.03995 3 5.6V16.4C3 16.9601 3 17.2401 3.10899 17.454C3.20487 17.6422 3.35785 17.7951 3.54601 17.891C3.75992 18 4.03995 18 4.6 18H7.54668C8.08687 18 8.35696 18 8.61814 18.0466C8.84995 18.0879 9.0761 18.1563 9.29191 18.2506C9.53504 18.3567 9.75977 18.5065 10.2092 18.8062L12 20M12 10.4C12 8.15979 12 7.03969 12.436 6.18404C12.8195 5.43139 13.4314 4.81947 14.184 4.43597C15.0397 4 16.1598 4 18.4 4H19.4C19.9601 4 20.2401 4 20.454 4.10899C20.6422 4.20487 20.7951 4.35785 20.891 4.54601C21 4.75992 21 5.03995 21 5.6V16.4C21 16.9601 21 17.2401 20.891 17.454C20.7951 17.6422 20.6422 17.7951 20.454 17.891C20.2401 18 19.9601 18 19.4 18H16.4533C15.9131 18 15.643 18 15.3819 18.0466C15.15 18.0879 14.9239 18.1563 14.7081 18.2506C14.465 18.3567 14.2402 18.5065 13.7908 18.8062L12 20" stroke="#000000" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      `;
    }

    if (type === "game") {
      return `
        <svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" version="1.1" id="Layer_1" x="0px" y="0px" viewBox="0 0 512 512" xml:space="preserve" width="512" height="512">
          <path d="M473.759,107.286c-19.12-31.867-53.112-53.112-91.353-53.112H127.469c-38.241,0-72.232,21.245-91.353,53.112  C12.747,149.776,0,196.515,0,245.378c0,116.846,46.739,212.448,106.224,212.448c31.867,0,57.361-29.743,76.481-91.353  c2.124-8.498,10.622-14.871,21.245-14.871h104.1c8.498,0,16.996,6.373,21.245,14.871c19.12,61.61,44.614,91.353,76.481,91.353  c59.485,0,106.224-95.602,106.224-212.448C509.876,196.515,497.129,149.776,473.759,107.286z M403.651,415.336  c-6.373,0-21.245-16.996-36.116-61.61c-8.498-27.618-33.992-44.614-61.61-44.614H203.95c-27.618,0-53.112,19.12-61.61,44.614  c-14.871,44.614-29.743,61.61-36.116,61.61c-21.245,0-63.734-65.859-63.734-169.958c0-40.365,10.622-80.73,29.743-116.846  c12.747-19.12,33.992-31.867,55.237-31.867h254.938c21.245,0,42.49,12.747,55.237,31.867c19.12,36.116,29.743,76.481,29.743,116.846  C467.386,349.477,424.896,415.336,403.651,415.336z"/>
          <path d="M192,192h-21.333v-21.333c0-12.8-8.533-21.333-21.333-21.333c-12.8,0-21.333,8.533-21.333,21.333V192h-21.333  c-12.8,0-21.333,8.533-21.333,21.333c0,12.8,8.533,21.333,21.333,21.333H128V256c0,12.8,8.533,21.333,21.333,21.333  c12.8,0,21.333-8.533,21.333-21.333v-21.333H192c12.8,0,21.333-8.533,21.333-21.333C213.333,200.533,204.8,192,192,192z"/>
          <circle cx="394.667" cy="181.333" r="32"/>
          <circle cx="330.667" cy="245.333" r="32"/>
        </svg>
      `;
    }

    return "";
  }

  function primaryButtonLabel(item) {
    const st = logicalStatus(item);
    if (st === "completed") return "";
    if (st === "not_started") return t("library_action_start");
    return t("library_action_continue");
  }

  function normalizeSearchText(value) {
    return String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim()
      .replace(/\s+/g, " ");
  }

  function clearLibrarySearch() {
    searchTerm = "";
    _saveUIState();

    const localSearchInput = document.querySelector(".library-search-input");
    if (localSearchInput) localSearchInput.value = "";

    const topbarSearchInput = document.getElementById("globalSearch");
    if (topbarSearchInput) topbarSearchInput.value = "";

    const topbarSearchBox = document.getElementById("globalSearchBox");
    if (topbarSearchBox) topbarSearchBox.classList.remove("has-value");
  }

  function getEmptyStateConfig() {
    const hasSearch = !!normalizeSearchText(searchTerm);
    const hasFilters = typeFilter !== "all" || statusFilter !== "all";

    if (hasSearch && hasFilters) {
      return {
        title: t("library_empty_results_title"),
        description: t("library_empty_results_text"),
        actionLabel: t("library_empty_results_cta"),
        action: "reset_all"
      };
    }

    if (hasSearch) {
      return {
        title: t("library_empty_search_title"),
        description: t("library_empty_search_text").replace("{query}", searchTerm.trim()),
        actionLabel: t("library_empty_search_cta"),
        action: "clear_search"
      };
    }

    return {
      title: t("library_empty_filters_title"),
      description: t("library_empty_filters_text"),
      actionLabel: t("library_empty_filters_cta"),
      action: "reset_filters"
    };
  }

  function matchesFilters(item) {
    if (typeFilter !== "all" && item.type !== typeFilter) return false;

    const st = logicalStatus(item);
    if (statusFilter !== "all" && st !== statusFilter) return false;

    // búsqueda
    if (searchTerm) {
      const q = normalizeSearchText(searchTerm);
      const haystack = normalizeSearchText([
        item.title,
        item.meta?.author,
        item.meta?.platform,
        item.meta?.studio,
        item.meta?.year
      ].filter(Boolean).join(" "));

      if (!haystack.includes(q)) return false;
    }

    return true;
  }

  function sortItems(items) {
    const arr = items.slice();

    function recentTs(item) {
      return safeTimestamp(item.updatedAt || item.createdAt);
    }

    function createdTs(item) {
      return safeTimestamp(item.createdAt);
    }

    function titleText(item) {
      return String(item.title || "").toLocaleLowerCase("es");
    }

    function stableCompare(a, b) {
      const byTitle = titleText(a).localeCompare(titleText(b), "es");
      if (byTitle !== 0) return byTitle;

      return _normalizeLibraryItemId(a?.id).localeCompare(
        _normalizeLibraryItemId(b?.id),
        "es"
      );
    }

    if (sortMode === "az") {
      arr.sort((a, b) => stableCompare(a, b));
      return arr;
    }

    if (sortMode === "progress") {
      arr.sort((a, b) => {
        const byProgress = Number(b.progress ?? 0) - Number(a.progress ?? 0);
        if (byProgress !== 0) return byProgress;

        const byRecent = recentTs(b) - recentTs(a);
        if (byRecent !== 0) return byRecent;

        return stableCompare(a, b);
      });
      return arr;
    }

    if (sortMode === "added_desc") {
      arr.sort((a, b) => {
        const byCreated = createdTs(b) - createdTs(a);
        if (byCreated !== 0) return byCreated;

        return stableCompare(a, b);
      });
      return arr;
    }

    if (sortMode === "added_asc") {
      arr.sort((a, b) => {
        const byCreated = createdTs(a) - createdTs(b);
        if (byCreated !== 0) return byCreated;

        return stableCompare(a, b);
      });
      return arr;
    }

    // recent (default): updatedAt / createdAt
    arr.sort((a, b) => {
      const byRecent = recentTs(b) - recentTs(a);
      if (byRecent !== 0) return byRecent;

      const byCreated = createdTs(b) - createdTs(a);
      if (byCreated !== 0) return byCreated;

      return stableCompare(a, b);
    });

    return arr;
  }

  function renderLibrarySkeleton(){
    const grid = document.getElementById("libraryGrid");
    if(!grid) return;

    grid.innerHTML = "";

    for(let i=0;i<8;i++){
      const card = document.createElement("article");
      card.className = "lib-card is-skeleton";
      card.setAttribute("aria-hidden", "true");

      card.innerHTML = `
        <div class="lib-cover"></div>
        <div class="lib-body">
          <div class="lib-title"></div>
          <div class="lib-meta"></div>
        </div>
      `;

      grid.appendChild(card);
    }
  }

  function renderLibraryLoadError() {
    const grid = document.getElementById("libraryGrid");
    if (!grid) return;

    const countInline = document.getElementById("libraryCountInline");
    if (countInline) {
      countInline.classList.add("is-initially-hidden");
      countInline.textContent = "";
    }

    const safeKicker = escapeHtml(t("nav_library"));
    const safeTitle = escapeHtml(t("library_load_error_title"));
    const safeText = escapeHtml(t("library_load_error_text"));
    const safeRetryLabel = escapeHtml(t("library_retry"));

    grid.innerHTML = `
      <div class="lib-empty-state">
        <div class="lib-empty-state-card lib-empty-state-card--error" role="status" aria-live="polite">
          <div class="lib-empty-state-icon" aria-hidden="true">!</div>
          <div class="lib-empty-state-kicker">${safeKicker}</div>
          <div class="lib-empty-state-title">${safeTitle}</div>
          <div class="lib-empty-state-text">
            ${safeText}
          </div>
          <div class="empty-state-actions">
            <button type="button" class="btn-primary" id="libRetryLoadBtn">
              ${safeRetryLabel}
            </button>
          </div>
        </div>
      </div>
    `;

    requestAnimationFrame(() => {
      document.getElementById("libRetryLoadBtn")?.addEventListener("click", () => {
        load();
      });
    });
  }

  document.addEventListener("quacker:lang-change", () => {
    render();
  });

  document.addEventListener("quacker:data-changed", _handleLibraryItemStateChanged);

  function render() {
    const grid = $("#libraryGrid");
    if (!grid) return;

    // 1) Filtrado + orden
    const filtered = sortItems(allItems.filter(matchesFilters));

    // 2) Contador inline en topbar (solo en biblioteca)
    const countInline = document.getElementById("libraryCountInline");
    const isLibraryActive = document.querySelector("#view-library")?.classList.contains("is-active");

    if (countInline && isLibraryActive) {
      const countKey =
        filtered.length === 1
          ? "library_count_singular"
          : "library_count_plural";

      const fallbackLabel = filtered.length === 1
        ? "contenido"
        : "contenidos";

      const translatedLabel = t(countKey);
      const safeLabel = translatedLabel && translatedLabel !== countKey
        ? translatedLabel
        : fallbackLabel;

      countInline.classList.remove("is-initially-hidden");
      countInline.textContent =
        ` · ${filtered.length} ${safeLabel}`;
    }

    if (!isLibraryActive) return;

    // 3) Empty state
    if (!filtered.length) {
      const hasAnyItems = Array.isArray(allItems) && allItems.length > 0;

      if (!hasAnyItems) {
        const safeKicker = escapeHtml(t("nav_library"));
        const safeTitle = escapeHtml(t("library_empty_initial_title"));
        const safeText = escapeHtml(t("library_empty_initial_text"));
        const safeCta = escapeHtml(t("library_empty_initial_import_cta"));

        grid.innerHTML = `
          <div class="lib-empty-state">
            <div class="lib-empty-state-card" role="status" aria-live="polite">
              <div class="lib-empty-state-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" class="lib-empty-state-icon-svg"
                  width="24" height="24" fill="none"
                  stroke="currentColor" stroke-width="1.8"
                  stroke-linecap="round" stroke-linejoin="round"
                  focusable="false" aria-hidden="true">
                  <path d="M4 4v16"/>
                  <path d="M8 8v12"/>
                  <path d="M12 6v14"/>
                  <path d="m16 6 4 14"/>
                </svg>
              </div>
              <div class="lib-empty-state-kicker">${safeKicker}</div>
              <h3 class="lib-empty-state-title">${safeTitle}</h3>
              <p class="lib-empty-state-text">
                ${safeText}
              </p>
              <div class="lib-empty-state-actions">
                <button id="libEmptyImportBtn" class="btn btn-primary">${safeCta}</button>
              </div>
            </div>
          </div>
        `;

        requestAnimationFrame(() => {
          document.getElementById("libEmptyImportBtn")?.addEventListener("click", () => {
            document.getElementById("btnImportLibrary")?.click();
          });
        });
        return;
      }

      const emptyState = getEmptyStateConfig();
      const safeTitle = escapeHtml(emptyState.title);
      const safeDescription = escapeHtml(emptyState.description);
      const safeActionLabel = escapeHtml(emptyState.actionLabel);

      grid.innerHTML = `
        <div class="lib-empty-state">
          <div class="lib-empty-state-card" role="status" aria-live="polite">
            <h3 class="lib-empty-state-title">${safeTitle}</h3>
            <p class="lib-empty-state-text">${safeDescription}</p>
            <div class="lib-empty-state-actions">
              <button id="libEmptyResetBtn" class="btn btn-secondary">${safeActionLabel}</button>
            </div>
          </div>
        </div>
      `;

      requestAnimationFrame(() => {
        document.getElementById("libEmptyResetBtn")?.addEventListener("click", () => {
          if (emptyState.action === "clear_search" || emptyState.action === "reset_all") {
            clearLibrarySearch();
          }

          if (emptyState.action === "reset_filters" || emptyState.action === "reset_all") {
            document.querySelector('.lib-type-pill[data-type="all"]')?.click();
            document.querySelector('.lib-status-pill[data-status="all"]')?.click();

            const sort = document.getElementById("librarySort");
            if (sort) {
              sort.value = "recent";
              sort.dispatchEvent(new Event("change"));
            }
          }

          render();
        });
      });

      return;
    }

    // 4) Render de cards
    grid.innerHTML = filtered.map((item) => {
      const rawPct = Number(item.progress ?? 0);
      const pct = Number.isFinite(rawPct)
        ? Math.max(0, Math.min(100, rawPct))
        : 0;
      const typeName = TYPE_LABELS[item.type] || t("lists_type_content");
      const typeIcon = renderLibraryTypeIcon(item.type);
      const statusKey = logicalStatus(item);
      const statusLabel = statusToLabel(item);
      const pText = progressText(item);
      const btnLabel = primaryButtonLabel(item);
      const itemId = _normalizeLibraryItemId(item.id);
      const safeItemId = escapeHtml(itemId);
      const safeTitle = escapeHtml(item.title || t("common_untitled"));
      const safeTypeName = escapeHtml(typeName);
      const safeStatusLabel = escapeHtml(statusLabel);
      const safeProgressText = escapeHtml(pText);
      const safeBtnLabel = escapeHtml(btnLabel || "");
      const coverMarkup = buildCoverMarkup(item.cover, item.type);
      const isInAnyList = itemsInAnyList.has(itemId);
      const listLabel = isInAnyList ? t("library_card_in_lists") : t("lists_detail_title");
      const listAriaLabel = isInAnyList ? t("library_card_remove_from_lists") : t("library_card_add_to_lists");
      const safeListLabel = escapeHtml(listLabel);
      const safeListAriaLabel = escapeHtml(listAriaLabel);
      const safeEditProgressLabel = escapeHtml(t("library_edit_progress"));
      const safeEditLabel = escapeHtml(t("library_edit"));
      const safeMarkCompletedLabel = escapeHtml(t("library_mark_completed"));
      const personalRatingMarkup = buildLibraryPersonalRatingMarkup(itemId);
      const isHighlighted = _normalizeLibraryItemId(window.__lastCreatedLibraryItemId) === itemId;
      
      return `
        <article class="lib-card ${isHighlighted ? "is-highlight" : ""}" data-id="${safeItemId}">
          <div class="lib-cover">
            ${coverMarkup}
            <button
              class="lib-cover-list-btn lib-list-btn ${isInAnyList ? "is-added" : ""}"
              type="button"
              data-action="add-to-list"
              data-id="${safeItemId}"
              aria-label="${safeListAriaLabel}"
              title="${safeListLabel}"
            >
              <svg
                viewBox="0 0 24 24"
                aria-hidden="true"
                focusable="false"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <path d="M6 4h12a1 1 0 0 1 1 1v16l-7-5-7 5V5a1 1 0 0 1 1-1Z"></path>
              </svg>
              <span class="lib-list-label sr-only">${safeListLabel}</span>
            </button>

            <span class="lib-cover-type-icon" role="img" aria-label="${safeTypeName}" title="${safeTypeName}">
              ${typeIcon}
            </span>

            <button
              class="lib-cover-menu-btn"
              type="button"
              data-action="edit-progress"
              data-id="${safeItemId}"
              aria-label="${safeEditProgressLabel}"
              title="${safeEditLabel}"
            >
              <span aria-hidden="true">⋮</span>
            </button>

            <progress
              class="lib-cover-progress"
              value="${pct}"
              max="100"
              aria-hidden="true"
            ></progress>
          </div>

          <div class="lib-body">
            <div class="lib-title">${safeTitle}</div>

            ${personalRatingMarkup}

            <div class="lib-meta-row">
              <span class="lib-status-badge is-${statusKey}">${safeStatusLabel}</span>
              ${statusKey !== "completed" ? `<div class="lib-progress-text">${safeProgressText}</div>` : ``}
            </div>

            <div class="lib-footer">

              <!-- FILA: botones -->
              <div class="lib-footer-actions">
                ${
                  btnLabel
                    ? `<button
                        class="lib-primary-btn"
                        type="button"
                        data-action="primary"
                        data-id="${safeItemId}"
                      >
                        <span>${safeBtnLabel}</span>
                      </button>`
                    : ""
                }

                ${
                  logicalStatus(item) !== "completed"
                    ? `
                      <button
                        class="lib-complete-btn"
                        type="button"
                        data-id="${safeItemId}"
                        aria-label="${safeMarkCompletedLabel}"
                        title="${safeMarkCompletedLabel}"
                      >
                        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                          <path d="M5 13l4 4L19 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
                        </svg>
                      </button>`
                    : ""
                }
              </div>
            </div>
          </div>
        </article>
      `;
    }).join("");

    // UX: si venimos de una acción que pudo reordenar, mantenemos la card “anclada”
    requestAnimationFrame(() => {
      try { applyLibraryAnchorIfAny(); } catch (_) {}
    });

    if (window.__lastCreatedLibraryItemId) {
      setTimeout(() => {
        window.__lastCreatedLibraryItemId = null;
      }, 1000);
    }
  }

  function setLibraryRefreshing(isRefreshing) {
    const veil = document.getElementById("libRefreshVeil");
    const isLibraryActive = document.querySelector("#view-library")?.classList.contains("is-active");
    if (!veil || !isLibraryActive) return;

    veil.hidden = !isRefreshing;

    const grid = document.getElementById("libraryGrid");
    if (grid) {
      grid.classList.toggle("is-refreshing", isRefreshing);
    }
  }

  async function load() {
    const grid = document.getElementById("libraryGrid");
    const shouldRenderSkeleton = !grid || grid.children.length === 0;

    try {
      setLibraryRefreshing(true);

      if (shouldRenderSkeleton) {
        renderLibrarySkeleton();
      }

      allItems = (await ApiClient.getLibrary())
        .map(normalizeLibraryItemForView)
        .filter(Boolean);

      opinionsByItemId = new Map();

      try {
        const opinions = await ApiClient.getOpinions();

        (Array.isArray(opinions) ? opinions : []).forEach((opinion) => {
          const opinionItemId = _normalizeLibraryItemId(opinion?.itemId);
          if (!opinionItemId) return;

          opinionsByItemId.set(opinionItemId, opinion);
        });
      } catch (err) {
        console.error("LibraryUI: failed to load opinions", err);
      }

      // Construimos un Set con todos los itemId que ya están en alguna lista
      itemsInAnyList = new Set();
      try {
        const lists = await ApiClient.getLists();
        (lists || []).forEach((l) => {
          const arr = Array.isArray(l.items) ? l.items : [];
          arr.forEach((entry) => {
            const id = typeof entry === "string" ? entry : entry?.id;
            const normalizedId = _normalizeLibraryItemId(id);
            if (normalizedId) itemsInAnyList.add(normalizedId);
          });
        });
      } catch (err) {
        console.error("LibraryUI: failed to load lists for relationship state", err);
      }

      render();
    } catch (e) {
      console.error("LibraryUI.load error", e);
      renderLibraryLoadError();
    } finally {
      setLibraryRefreshing(false);
    }
  }

  // ===== UX: anclaje para evitar saltos al reordenar (recent) =====
  let __pendingAnchor = null;

  function __getScrollContainer() {
    // Preferimos el scroller real del documento
    const docScroller = document.scrollingElement || document.documentElement;

    // Si la app usa un contenedor scrollable propio, lo detectamos
    const appScroller = document.querySelector("main.app-main");

    return appScroller || docScroller;
  }

  function captureLibraryAnchor(itemId) {
    const normalizedItemId = _normalizeLibraryItemId(itemId);
    if (!normalizedItemId) return;

    const safeId = _getLibrarySafeItemId(normalizedItemId);

    const card = document.querySelector(`.lib-card[data-id="${safeId}"]`);
    const scroller = __getScrollContainer();

    if (!card) {
      __pendingAnchor = { itemId: normalizedItemId, prevScrollTop: scroller.scrollTop, prevTop: null };
      return;
    }

    const rect = card.getBoundingClientRect();

    __pendingAnchor = {
      itemId: normalizedItemId,
      prevScrollTop: scroller.scrollTop,
      prevTop: rect.top
    };
  }

  function applyLibraryAnchorIfAny() {
    if (!__pendingAnchor) return;

    const { itemId, prevScrollTop, prevTop } = __pendingAnchor;
    __pendingAnchor = null;

    const safeId = _getLibrarySafeItemId(itemId);
    if (!safeId) return;

    const card = document.querySelector(`.lib-card[data-id="${safeId}"]`);
    const scroller = __getScrollContainer();

    if (!card) return;

    // Si no teníamos rect previo, al menos intentamos mantener scroll estable
    if (prevTop == null) {
      scroller.scrollTop = prevScrollTop;
      flashLibraryCard(itemId);
      return;
    }

    const newTop = card.getBoundingClientRect().top;
    const delta = newTop - prevTop;

    // Ajuste para mantener la card en el mismo sitio visual
    scroller.scrollTop = scroller.scrollTop + delta;

    // Micro-feedback: el ojo la encuentra instantáneo
    flashLibraryCard(itemId);
  }

  function flashLibraryCard(itemId) {
    const normalizedItemId = _normalizeLibraryItemId(itemId);
    if (!normalizedItemId) return;

    const safeId = _getLibrarySafeItemId(normalizedItemId);

    const card = document.querySelector(`.lib-card[data-id="${safeId}"]`);
    if (!card) return;

    // Limpieza defensiva por si venía de una animación previa
    card.classList.remove("is-removing");
    card.dataset.busy = "0";

    // Re-disparar animación
    card.classList.remove("is-highlight");
    void card.offsetWidth;
    card.classList.add("is-highlight");

    setTimeout(() => {
      card.classList.remove("is-highlight");
    }, 950);
  }

  function setListButtonState(itemId, isAdded, { pulse = false } = {}) {
    const normalizedItemId = _normalizeLibraryItemId(itemId);
    if (!normalizedItemId) return;

    const safeId = _getLibrarySafeItemId(normalizedItemId);

    const btn = document.querySelector(
      `.lib-list-btn[data-action="add-to-list"][data-id="${safeId}"]`
    );
    if (!btn) return;

    btn.classList.toggle("is-added", !!isAdded);

    const label = btn.querySelector(".lib-list-label");
    if (label) {
      label.textContent = isAdded
        ? t("library_card_in_lists")
        : t("lists_detail_title");
    }

    if (pulse) {
      btn.classList.remove("is-pulse");
      void btn.offsetWidth; // re-disparar animación
      btn.classList.add("is-pulse");
    }
  }

  function playLibraryQuickFx(itemId, kind = "progress") {
    const normalizedItemId = _normalizeLibraryItemId(itemId);
    if (!normalizedItemId) return;

    const safeId = _getLibrarySafeItemId(normalizedItemId);

    const card = document.querySelector(`.lib-card[data-id="${safeId}"]`);
    if (!card) return;

    const cls = (kind === "complete") ? "is-complete-fx" : "is-progress-fx";

    // Re-disparar animación aunque ya estuviera aplicada
    card.classList.remove(cls);
    void card.offsetWidth;
    card.classList.add(cls);

    window.setTimeout(() => {
      try { card.classList.remove(cls); } catch (_) {}
    }, 520);
  }

  function normalizeLibrarySeasonBreakdown(meta = {}) {
    return (Array.isArray(meta.seasonBreakdown) ? meta.seasonBreakdown : [])
      .map((season) => ({
        seasonNumber: Math.max(1, Number(season?.seasonNumber || 0) || 0),
        episodeCount: Math.max(0, Number(season?.episodeCount || 0) || 0)
      }))
      .filter((season) => season.seasonNumber > 0 && season.episodeCount > 0)
      .sort((a, b) => a.seasonNumber - b.seasonNumber);
  }

  function getLibraryAbsoluteEpisodeFromMeta(meta = {}, seasonBreakdown = []) {
    const safeSeason = Math.max(1, Number(meta.season || 1) || 1);
    const safeEpisode = Math.max(0, Number(meta.episode || 0) || 0);
    let episodesBeforeSeason = 0;

    for (const season of seasonBreakdown) {
      if (season.seasonNumber === safeSeason) {
        return episodesBeforeSeason + Math.min(safeEpisode, season.episodeCount);
      }

      episodesBeforeSeason += season.episodeCount;
    }

    return safeEpisode;
  }

  function getLibraryEpisodePositionFromAbsolute(seasonBreakdown = [], absoluteEpisode = 1) {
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

  function buildLibrarySeriesProgressPatch(item, summary = null) {
    const meta = item?.meta && typeof item.meta === "object" ? item.meta : {};
    const seasonBreakdown = normalizeLibrarySeasonBreakdown(meta);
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
        justCompleted: true
      };
    }

    if (!seasonBreakdown.length || totalEpisodes <= 0) {
      return null;
    }

    const currentProgress = Math.max(0, Math.min(100, Number(item.progress || 0)));
    const progressAbsoluteEpisode = currentProgress > 0
      ? Math.round((currentProgress / 100) * totalEpisodes)
      : 0;
    const metaAbsoluteEpisode = currentProgress > 0
      ? getLibraryAbsoluteEpisodeFromMeta(meta, seasonBreakdown)
      : 0;
    const currentAbsoluteEpisode = Math.max(
      0,
      Math.min(totalEpisodes, Math.max(progressAbsoluteEpisode, metaAbsoluteEpisode))
    );
    const nextAbsoluteEpisode = Math.min(totalEpisodes, currentAbsoluteEpisode + 1);
    const nextPosition = getLibraryEpisodePositionFromAbsolute(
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
      }
    };
  }

  // HOME-04B3B.7: deshacer la operacion exacta del servidor.
  function createLibraryQuickUndo(itemId, token) {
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
        assertLibraryMutationOk(
          await ApiClient.undoLibraryUpdate(itemId, token),
          "undo_failed"
        );

        done = true;

        try {
          flashLibraryCard(itemId);
        } catch (_) {}

        window.toast?.({
          title: t("library_quick_progress_undo_success_title"),
          message: t("library_quick_progress_undo_success_message"),
          type: "success",
          duration: 2400
        });
      } catch (error) {
        console.error(error);

        window.toast?.({
          title: t("library_quick_progress_undo_error_title"),
          message: getLibraryUndoErrorMessage(error),
          type: "error",
          duration: 3200
        });
      } finally {
        busy = false;
      }
    };
  }

  async function applyQuickProgressWithUndo(itemId) {
    const normalizedItemId = _normalizeLibraryItemId(itemId);
    const safeId = _getLibrarySafeItemId(normalizedItemId);
    const card = document.querySelector(`.lib-card[data-id="${safeId}"]`);
    if (card?.dataset.busy === "1") return;

    if (card) card.dataset.busy = "1";

    try {
      if (!normalizedItemId) return { ok: false };

      // Snapshot antes del progreso rápido (para Deshacer)
      let snapshotBefore = null;
      try {
        snapshotBefore = await ApiClient.getLibraryItemById(normalizedItemId);
        if (!snapshotBefore || !snapshotBefore.id) snapshotBefore = null;
      } catch (_) {
        snapshotBefore = null;
      }

      const sourceItem = snapshotBefore || allItems.find((item) => (
        _normalizeLibraryItemId(item?.id) === normalizedItemId
      ));

      if (!sourceItem) {
        throw createLibraryMutationError({ ok: false, reason: "not_found" }, "not_found");
      }

      let seriesConsumptionSummary = null;

      if (sourceItem.type === "serie") {
        seriesConsumptionSummary =
          await ApiClient.getSeriesConsumptionSummary(normalizedItemId);

        if (!seriesConsumptionSummary) {
          throw createLibraryMutationError(
            { ok: false, reason: "series_history_unavailable" },
            "series_history_unavailable"
          );
        }
      }

      const nowIso = new Date().toISOString();
      const nextItem = {
        ...sourceItem,
        meta: {
          ...(sourceItem.meta || {})
        },
        lastActivityAt: nowIso
      };

      const currentProgress = Math.max(0, Math.min(100, Number(sourceItem.progress ?? 0)));
      let nextProgress = currentProgress;

      if (nextItem.type === "pelicula") {
        nextProgress = 100;
        nextItem.status = "completed";
      } else if (nextItem.type === "book") {
        const totalPages = Number(nextItem.meta.totalPages || 0);
        const currentPages = Number(nextItem.meta.pagesRead || 0);

        if (Number.isSafeInteger(totalPages) && totalPages > 0 &&
            Number.isSafeInteger(currentPages) && currentPages >= 0 &&
            currentPages <= totalPages) {
          const stepPages = Math.max(1, Math.ceil(totalPages * 0.1));
          const nextPages = currentPages +
            Math.min(stepPages, totalPages - currentPages);

          nextItem.meta.totalPages = totalPages;
          nextItem.meta.pagesRead = nextPages;
          nextProgress = (nextPages / totalPages) * 100;
          delete nextItem.consumptionPayload;
          nextItem.bookProgressMode = "absolute";
        } else {
          nextProgress = Math.min(100, Math.max(10, currentProgress + 10));
        }

        nextItem.status = nextProgress >= 100 ? "completed" : "reading";
      } else if (nextItem.type === "serie") {
        const seriesPatch = buildLibrarySeriesProgressPatch(
          nextItem,
          seriesConsumptionSummary
        );

        if (seriesPatch) {
          nextItem.meta = seriesPatch.meta;
          nextItem.status = seriesPatch.status;
          nextProgress = seriesPatch.progress;
          nextItem.activityPayload = seriesPatch.activityPayload;
        } else {
          const currentEpisode = Math.max(0, Math.round(Number(nextItem.meta.episode || 0)));
          const totalEpisodes = Math.max(0, Math.round(Number(nextItem.meta.totalEpisodes || 0)));
          const nextEpisode = totalEpisodes > 0
            ? Math.min(totalEpisodes, currentEpisode + 1)
            : currentEpisode + 1;

          nextItem.meta.episode = Math.max(1, nextEpisode);
          nextItem.activityPayload = {
            season: Math.max(1, Number(nextItem.meta.season || 1) || 1),
            episode: Math.max(1, Number(nextItem.meta.episode || 1) || 1)
          };

          if (totalEpisodes > 0) {
            nextItem.meta.totalEpisodes = totalEpisodes;
            nextProgress = Math.round((nextItem.meta.episode / totalEpisodes) * 100);
            nextItem.status =
              nextItem.meta.episode >= totalEpisodes
                ? "completed"
                : "watching";
          } else {
            nextProgress = Math.max(0, Math.min(99, currentProgress));
            nextItem.status = "watching";
          }
        }
      } else if (nextItem.type === "game") {
        const currentHours = Math.max(0, Number(nextItem.meta.hoursPlayed || 0));

        nextItem.meta.hoursPlayed = currentHours + 1;
        nextItem.consumptionPayload = {
          eventType: "played",
          durationHours: 1
        };
        nextProgress = Math.min(100, Math.max(10, currentProgress + 10));
        nextItem.status = nextProgress >= 100 ? "completed" : "playing";
      } else {
        nextProgress = Math.min(100, Math.max(10, currentProgress + 10));
        nextItem.status = nextProgress >= 100 ? "completed" : "watching";
      }

      nextItem.progress = Math.max(0, Math.min(100, nextProgress));

      nextItem.includeUndoReceipt = true;

      if (typeof sourceItem.updatedAt === "string") {
        nextItem.expectedUpdatedAt = sourceItem.updatedAt;
      }

      const mutation = assertLibraryMutationOk(
        await ApiClient.updateLibraryItem(nextItem, { logActivity: true }),
        "resume_failed"
      );

      const updatedItem = assertLibraryItemWithId(
        mutation,
        "resume_failed"
      );

      const undo = createLibraryQuickUndo(
        normalizedItemId,
        mutation.undoToken
      );

      const res = {
        ok: true,
        item: updatedItem,
        justCompleted: Number(updatedItem.progress ?? 0) >= 100 || updatedItem.status === "completed",
        deltaLabel: nextItem.type === "book" && Number(nextItem.meta?.totalPages || 0) > 0
          ? `${nextItem.meta.pagesRead}/${nextItem.meta.totalPages} ${t("library_pages")}`
          : nextItem.type === "game"
            ? `${nextItem.meta.hoursPlayed} h`
            : nextItem.type === "serie"
              ? `T${nextItem.meta.season || 1} · E${nextItem.meta.episode || 1}`
              : nextItem.type === "pelicula"
                ? t("library_progress_movie_completed")
                : `${Math.round(Number(updatedItem.progress ?? 0))}%`
      };

      const justCompleted = !!res?.justCompleted;
      const title = justCompleted
        ? t("library_quick_progress_completed_title")
        : t("library_quick_progress_updated_title");

      const message = justCompleted
        ? t("library_quick_progress_completed_message")
        : (
      res?.deltaLabel
        ? t("library_quick_progress_updated_with_label", { label: String(res.deltaLabel) })
        : t("library_quick_progress_updated_message")
          );

      // Micro-feedback visual en la card
      playLibraryQuickFx(normalizedItemId, justCompleted ? "complete" : "progress");

      window.toast?.({
        title,
        message,
        type: justCompleted ? "success" : "info",
        duration: 5200,
        actionLabel: undo ? t("common_undo") : null,
        onAction: undo
      });

      return { ok: true, res };
    } catch (e) {
      console.error(e);

      window.toast?.({
        title: t("library_quick_progress_error_title"),
        message: getLibraryActionErrorMessage(e),
        type: "error",
        duration: 3600
      });

      return { ok: false };
    } finally {
      if (card) card.dataset.busy = "0";
    }
  }

  async function markAsCompletedWithUndo(itemId) {
    const normalizedItemId = _normalizeLibraryItemId(itemId);

    try {
      if (!normalizedItemId) return { ok: false };

      const res = assertLibraryMutationOk(
        await ApiClient.completeLibraryItem(
          normalizedItemId,
          { includeUndoReceipt: true }
        ),
        "complete_failed"
      );

      const undo = createLibraryQuickUndo(
        normalizedItemId,
        res.undoToken
      );

      // Feedback visual inmediato
      playLibraryQuickFx(normalizedItemId, "complete");

      window.toast?.({
        title: t("library_quick_progress_completed_title"),
        message: t("library_quick_progress_completed_message"),
        type: "success",
        duration: 5200,
        actionLabel: undo ? t("common_undo") : null,
        onAction: undo
      });

      return { ok: true, res };
    } catch (e) {
      console.error(e);

      window.toast?.({
        title: t("library_complete_error_title"),
        message: getLibraryActionErrorMessage(e),
        type: "error",
        duration: 3600
      });

      return { ok: false };
    }
  }

  function bind() {
    // Abrir Detail desde una tarjeta de Mi Biblioteca.
    // Los controles internos conservan sus propias acciones.
    document.addEventListener("click", (e) => {
      const card = e.target.closest(".lib-card[data-id]");
      if (!card) return;

      const isLibraryActive =
        document.querySelector("#view-library")?.classList.contains("is-active");
      if (!isLibraryActive) return;

      const interactiveTarget = e.target.closest(
        "button, a, input, select, textarea, [data-action]"
      );
      if (interactiveTarget) return;

      const itemId = _normalizeLibraryItemId(card.dataset.id);
      if (!itemId) return;

      const item = allItems.find(
        (entry) => _normalizeLibraryItemId(entry?.id) === itemId
      );
      if (!item) return;

      const detailItem = buildLibraryDetailItem(item);
      if (!detailItem) return;

      e.preventDefault();

      window.DetailModule?.open?.(detailItem, {
        originView: "library",
        triggerEl: card
      });
    });

    // Bind modales (una sola fuente de verdad: UIModal)
    window.UIModal?.bind("progressModal", {
      closeSelectors: ["#closeProgressModal", "#cancelProgressBtn"],
      initialFocusSelector: "#saveProgressBtn",
      closeOnBackdrop: true
    });

    window.UIModal?.bind("addLibraryModal", {
      closeSelectors: ["#closeAddLibraryModal", "#cancelAddLibraryModal"],
      initialFocusSelector: "#addLib_title",
      closeOnBackdrop: true
    });

    window.UIModal?.bind("importLibraryModal", {
      closeSelectors: ["#closeImportLibraryModal", "#cancelImportLibraryModal"],
      initialFocusSelector: "#importLibraryFile",
      closeOnBackdrop: true
    });

    window.UIModal?.bind("addToListModal", {
      closeSelectors: ["#closeAddToListModal", "#cancelAddToListModal"],
      initialFocusSelector: "#confirmAddToListModal",
      closeOnBackdrop: true
    });

    // búsqueda
    const global = $("#globalSearch");
    if (global) {
      global.addEventListener("input", () => {
        const isLibraryActive =
          document.querySelector("#view-library")?.classList.contains("is-active");
        if (!isLibraryActive) return;

        // Centralizamos: actualiza estado + persiste + render
        setSearchTerm(global.value || "");
      });
    }
    
    // Botón "Importar" (delegado, robusto)
    document.addEventListener("click", (e) => {
      const btn = e.target.closest("#btnImportLibrary");
      if (!btn) return;
      e.preventDefault();
      openImportLibraryModal();
    });

    document.addEventListener("change", (e) => {
      const select =
        e.target.closest('[data-import-candidate-select]');

      if (!select) return;

      const candidateIndex =
        Number(select.value);

      if (!Number.isInteger(candidateIndex)) {
        return;
      }

      _applyLibraryImportManualMatch(
        select.dataset.importRow,
        candidateIndex
      );
    });

    document.getElementById("analyzeImportLibraryBtn")?.addEventListener("click", async () => {
      const file =
        document.getElementById(
          "importLibraryFile"
        )?.files?.[0];

      const button =
        document.getElementById(
          "analyzeImportLibraryBtn"
        );

      if (!file) {
        _resetLibraryImportPreview();
        _showLibraryImportError(
          _libraryImportErrorMessage(
            "file_required"
          )
        );
        return;
      }

      if (button?.dataset.busy === "1") {
        return;
      }

      const previousHtml =
        button?.innerHTML || "";

      if (button) {
        button.disabled = true;
        button.dataset.busy = "1";
      }

      _resetLibraryImportPreview();

      try {
        const text =
          await file.text();

        const preview =
          await ApiClient.previewLibraryImport(text);

        __libraryImportPreviewState =
          preview;

        _renderLibraryImportPreview(
          preview
        );
      } catch (error) {
        console.error(
          "[Library import preview]",
          error
        );

        _showLibraryImportError(
          _libraryImportErrorMessage(
            error,
            "library_import_preview_failed"
          )
        );
      } finally {
        if (button) {
          button.disabled = false;
          delete button.dataset.busy;
          button.innerHTML =
            previousHtml ||
            _escapeLibraryHtml(
              _addLibraryT(
                "library_import_analyze"
              )
            );
        }
      }
    });

    document.getElementById("confirmImportLibraryBtn")?.addEventListener("click", async () => {
      if (
        !__libraryImportPreviewState ||
        !Array.isArray(
          __libraryImportPreviewState.rows
        )
      ) {
        return;
      }

      const matchedRows =
        __libraryImportPreviewState.rows.filter(
          (row) =>
            String(row?.status || "") ===
            "matched"
        );

      if (!matchedRows.length) {
        return;
      }

      const button =
        document.getElementById(
          "confirmImportLibraryBtn"
        );

      if (button?.dataset.busy === "1") {
        return;
      }

      const previousHtml =
        button?.innerHTML || "";

      if (button) {
        button.disabled = true;
        button.dataset.busy = "1";
      }

      _showLibraryImportError("");

      try {
        const result =
          await ApiClient.confirmLibraryImport(
            __libraryImportPreviewState.rows
          );

        _renderLibraryImportResult(
          result
        );

        __libraryImportPreviewState = null;
      } catch (error) {
        console.error(
          "[Library import confirm]",
          error
        );

        _showLibraryImportError(
          _libraryImportErrorMessage(
            error,
            "library_import_confirm_failed"
          )
        );
      } finally {
        if (button) {
          delete button.dataset.busy;
          button.innerHTML =
            previousHtml ||
            _escapeLibraryHtml(
              _addLibraryT(
                "library_import_confirm"
              )
            );

          if (
            __libraryImportPreviewState
          ) {
            button.disabled =
              Number(
                __libraryImportPreviewState
                  ?.summary
                  ?.matched || 0
              ) <= 0;
          }
        }
      }
    });

    // Abrir modal "Añadir a lista"
    document.addEventListener("click", (e) => {
      const btn = e.target.closest('[data-action="add-to-list"]');
      if (!btn) return;
      const id = _normalizeLibraryItemId(btn.dataset.id);
      if (!id) return;
      __addToListModalLastFocus = btn;
      openAddToListModal(id);
    });

    // Confirmar añadir a lista
    document.getElementById("confirmAddToListModal")?.addEventListener("click", async () => {
      const modal = document.getElementById("addToListModal");
      const itemId = _normalizeLibraryItemId(modal?.dataset.itemId);
      const optionsEl = document.getElementById("atl_listOptions");
      const selected = Array.from(optionsEl?.querySelectorAll('input[type="checkbox"]:checked') || [])
        .map((el) => String(el.value || "").trim())
        .filter(Boolean);

      if (!itemId) return;

      if (!selected.length) {
        _showAddToListError(t("library_add_to_list_select_one"));
        return;
      }

      const btn = document.getElementById("confirmAddToListModal");
      const cancelBtn = document.getElementById("cancelAddToListModal");
      const closeBtn = document.getElementById("closeAddToListModal");
      const prevHtml = btn?.innerHTML || t("library_add_to_list_confirm");

      if (btn?.dataset.busy === "1") return;

      if (btn) {
        btn.disabled = true;
        btn.dataset.busy = "1";
        btn.innerHTML = `  ${t("library_add_to_list_loading")} `;
      }

      if (cancelBtn) cancelBtn.disabled = true;
      if (closeBtn) closeBtn.disabled = true;

      const wasInAnyList = itemsInAnyList.has(itemId);

      // Snapshot de listas para Undo (antes de mutar)
      let listsSnapshot = null;
      try {
        const before = await ApiClient.getLists();
        // Copia profunda defensiva para que no se mute por referencia
        listsSnapshot = JSON.parse(JSON.stringify(before || []));
      } catch (e) {
        console.error(e);
        listsSnapshot = null;
      }

      try {
        const settledResults = await Promise.allSettled(
          selected.map((listId) => ApiClient.addLibraryItemToList(listId, itemId))
        );
        const results = settledResults.map((entry) =>
          entry.status === "fulfilled"
            ? entry.value
            : { ok: false, error: entry.reason }
        );

        const addedCount = results.filter(r => r?.ok && !r?.already).length;
        const alreadyCount = results.filter(r => r?.ok && r?.already).length;
        const failedCount = results.filter(r => !r?.ok).length;

        // Si alguna falló, restauramos snapshot para no dejar listas a medio actualizar.
        if (failedCount > 0) {
          if (listsSnapshot) {
            try {
              assertLibraryMutationOk(
                await ApiClient.setLists(listsSnapshot),
                "add_to_list_rollback_failed"
              );
            } catch (rollbackErr) {
              console.error("[Library] add-to-list rollback failed", rollbackErr);
            }
          }

          if (wasInAnyList) {
            itemsInAnyList.add(itemId);
          } else {
            itemsInAnyList.delete(itemId);
          }
          setListButtonState(itemId, wasInAnyList);

          _showAddToListError(t("library_add_to_list_partial_error"));
          return;
        }

        // Mensaje de feedback (sin emojis)
        if (addedCount === 0 && alreadyCount > 0) {
          itemsInAnyList.add(itemId);
          setListButtonState(itemId, true);

          window.toast?.({
            title: t("library_add_to_list_no_changes_title"),
            message: t("library_add_to_list_no_changes_message"),
            type: "info",
            duration: 2400
          });
          closeAddToListModal();
          return;
        }

        const nextIsInAnyList = wasInAnyList || addedCount > 0;

        if (nextIsInAnyList) {
          itemsInAnyList.add(itemId);
          setListButtonState(itemId, true, { pulse: addedCount > 0 });
        }

        const msg = addedCount === 1
          ? t("library_add_to_list_success_one")
          : t("library_add_to_list_success_many").replace("{count}", addedCount);

        window.toast?.({
          title: t("library_add_to_list_updated_title"),
          message: msg,
          type: "success",
          icon: "list",
          duration: 5200,
          actionLabel: listsSnapshot ? t("common_undo") : null,
          onAction: listsSnapshot ? async () => {
            try {
              assertLibraryMutationOk(
                await ApiClient.setLists(listsSnapshot),
                "undo_failed"
              );

              if (!wasInAnyList) {
                itemsInAnyList.delete(itemId);
                setListButtonState(itemId, false, { pulse: true });
              }

              window.toast?.({
                title: t("library_add_to_list_undo_success_title"),
                message: t("library_add_to_list_undo_success_message"),
                type: "success",
                duration: 2400
              });
            } catch (e) {
              console.error(e);
              window.toast?.({
                title: t("library_add_to_list_undo_error_title"),
                message: t("home_notif_try_again"),
                type: "error",
                duration: 3200
              });
            }
          } : null
        });

        closeAddToListModal();

      } catch (e) {
        console.error(e);
        _showAddToListError(t("library_add_to_list_generic_error"));
      } finally {
        if (btn) {
          btn.disabled = false;
          btn.dataset.busy = "0";
          btn.innerHTML = prevHtml;
        }

        if (cancelBtn) cancelBtn.disabled = false;
        if (closeBtn) closeBtn.disabled = false;
      }
    });

    // Guardar
    document.getElementById("addLib_type")?.addEventListener("change", (e) => {
      const nextType = String(e?.target?.value || "serie");
      _renderAddLibraryDynamicFields(nextType);
      _showAddLibError("");
    });

    document.getElementById("saveAddLibraryModal")?.addEventListener("click", async () => {
      const titleInput = document.getElementById("addLib_title");
      const typeSelect = document.getElementById("addLib_type");

      const rawTitle = titleInput?.value || "";
      const normalizedTitle = rawTitle.replace(/\s+/g, " ").trim();
      const type = String(typeSelect?.value || "pelicula");

      const allowedTypes = new Set(["serie", "pelicula", "book", "game"]);

      if (titleInput && titleInput.value !== normalizedTitle) {
        titleInput.value = normalizedTitle;
      }

      _showAddLibError("");

      if (!normalizedTitle) {
        _showAddLibError(t("library_add_missing_title"));
        titleInput?.focus?.();
        return;
      }

      if (normalizedTitle.length < 2) {
        _showAddLibError(t("library_add_title_too_short"));
        titleInput?.focus?.();
        return;
      }

      if (normalizedTitle.length > 120) {
        _showAddLibError(t("library_add_title_too_long"));
        titleInput?.focus?.();
        return;
      }

      if (!allowedTypes.has(type)) {
        _showAddLibError(t("library_add_invalid_type"));
        typeSelect?.focus?.();
        return;
      }

      const extraPayload = _buildAddLibraryExtras(type);
      if (extraPayload.errors.length) {
        _showAddLibError(extraPayload.errors[0]);
        if (extraPayload.focusSelector) {
          document.querySelector(extraPayload.focusSelector)?.focus?.();
        }
        return;
      }

      const btn = document.getElementById("saveAddLibraryModal");
      const cancelBtn = document.getElementById("cancelAddLibraryModal");
      const closeBtn = document.getElementById("closeAddLibraryModal");

      if (btn?.dataset.busy === "1") return;

      const prevHtml = btn?.innerHTML || t("library_add_confirm");

      if (btn) {
        btn.disabled = true;
        btn.dataset.busy = "1";
        btn.innerHTML = `  ${t("library_add_saving")} `;
      }

      if (cancelBtn) cancelBtn.disabled = true;
      if (closeBtn) closeBtn.disabled = true;

      try {
        const payload = {
          title: normalizedTitle,
          type
        };

        if (Object.keys(extraPayload.meta || {}).length > 0) {
          payload.meta = extraPayload.meta;
        }

        if (Number.isFinite(Number(extraPayload.progress)) && Number(extraPayload.progress) > 0) {
          payload.progress = Number(extraPayload.progress);
        }

        const created = assertLibraryItemWithId(
          await ApiClient.createLibraryItem(payload),
          "create_failed"
        );

        window.__lastCreatedLibraryItemId = _normalizeLibraryItemId(created.id);

        closeAddLibraryModal();

        window.toast?.({
          title: t("library_add_success_title"),
          message: t("library_add_success_message").replace("{title}", (created?.title || normalizedTitle).trim()),
          type: "success",
          duration: 2400
        });
      } catch (err) {
        console.error(err);

        const errorCode = err?.body?.error || err?.error || "";

        if (errorCode === "missing_title") {
          _showAddLibError(t("library_add_missing_title"));
          titleInput?.focus?.();
        } else if (errorCode === "title_too_short") {
          _showAddLibError(t("library_add_title_too_short"));
          titleInput?.focus?.();
        } else if (errorCode === "title_too_long") {
          _showAddLibError(t("library_add_title_too_long"));
          titleInput?.focus?.();
        } else if (errorCode === "invalid_type") {
          _showAddLibError(t("library_add_invalid_type"));
          typeSelect?.focus?.();
        } else if (errorCode === "duplicate_item") {
          _showAddLibError(t("library_add_duplicate"));
          titleInput?.focus?.();
        } else {
          _showAddLibError(t("library_add_generic_error"));
        }
      } finally {
        if (btn) {
          btn.disabled = false;
          btn.dataset.busy = "0";
          btn.innerHTML = prevHtml;
        }
        if (cancelBtn) cancelBtn.disabled = false;
        if (closeBtn) closeBtn.disabled = false;
      }
    });

    // orden
    const sort = $("#librarySort");
    if (sort) {
      sort.addEventListener("change", async () => {
        sortMode = sort.value || "recent";
        await _saveUIState();
        saveLibraryFilters();
        render();
      });
    }

    // filtros tipo
    const typeBtns = $all(".lib-type-pill");
    typeBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        typeBtns.forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        typeFilter = btn.dataset.type || "all";
        _saveUIState();
        saveLibraryFilters();
        render();
      });
    });

    // filtros estado
    const statusBtns = $all(".lib-status-pill");
    statusBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        statusBtns.forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        statusFilter = btn.dataset.status || "all";
        _saveUIState();
        saveLibraryFilters();
        render();
      });
    });

    // Acción botón principal (Empezar / Continuar)
    document.addEventListener("click", async (e) => {
      const btn = e.target.closest('.lib-primary-btn[data-action="primary"]');
      if (!btn) return;

      const id = _normalizeLibraryItemId(btn.dataset.id);
      if (!id) return;

      captureLibraryAnchor(id);

      // Evitar doble click
      if (btn.dataset.busy === "1") return;
      btn.dataset.busy = "1";

      const prevHtml = btn.innerHTML;
      btn.disabled = true;
      btn.innerHTML = `
        <span class="btn-spinner" aria-hidden="true"></span>
        <span>${t("library_progress_updating")}</span>
      `;

      try {
        // Progreso rápido con "Deshacer"
        await applyQuickProgressWithUndo(id);

        // No hacemos load() manual:
        // ApiClient emite quacker:data-changed y app-core recarga Biblioteca si está activa.
      } finally {
        btn.disabled = false;
        btn.dataset.busy = "0";
        btn.innerHTML = prevHtml;
      }
    });

    document.addEventListener("quacker:view-change", (e) => {
      const viewId = e.detail?.viewId;

      // Limpieza defensiva: si salimos de Biblioteca, no dejamos highlight pendiente
      if (viewId !== "library" && window.__lastCreatedLibraryItemId) {
        window.__lastCreatedLibraryItemId = null;
      }

      if (viewId !== "library") return;

      const global = $("#globalSearch");
      searchTerm = (global?.value || "").trim().toLowerCase();

      const sort = $("#librarySort");
      if (sort) sort.value = sortMode;
    });

    // Abrir modal "Editar progreso"
    document.addEventListener("click", (e) => {
      const btn = e.target.closest('[data-action="edit-progress"]');
      if (!btn) return;
      const itemId = _normalizeLibraryItemId(btn.dataset.id);
      if (!itemId) return;

      __progressModalLastFocus = btn;
      openProgressModal(itemId);
    });

    // Cerrar/guardar modal
    document.addEventListener("click", async (e) => {
      const btn = e.target.closest('[data-action="record-reread"]');
      if (!btn) return;

      const modal = document.getElementById("progressModal");
      const itemId = _normalizeLibraryItemId(modal?.dataset.itemId);
      const input = modal?.querySelector('[name="rereadAt"]');
      const rereadAt = String(input?.value || "").trim();

      if (!itemId || !rereadAt) return;
      if (btn.dataset.busy === "1") return;

      btn.dataset.busy = "1";
      btn.disabled = true;

      try {
        const result = await recordBookReread(itemId, rereadAt);

        if (!result?.ok) {
          throw new Error(result?.reason || "record_reread_failed");
        }

        window.toast?.({
          title: t("library_reread_success_title"),
          message: t("library_reread_success_message"),
          type: "success",
          duration: 3200
        });

        closeProgressModal();
      } catch (error) {
        console.error("[Library] record reread failed", error);

        window.toast?.({
          title: t("library_reread_error_title"),
          message: t("common_try_again"),
          type: "error",
          duration: 3600
        });
      } finally {
        if (document.body.contains(btn)) {
          btn.dataset.busy = "0";
          btn.disabled = false;
        }
      }
    });

    document.addEventListener("click", async (e) => {
      const btn = e.target.closest('[data-action="record-game-completion"]');
      if (!btn) return;

      const modal = document.getElementById("progressModal");
      const itemId = _normalizeLibraryItemId(modal?.dataset.itemId);
      const input = modal?.querySelector('[name="gameCompletionAt"]');
      const gameCompletionAt = String(input?.value || "").trim();

      if (!itemId || !gameCompletionAt) return;
      if (btn.dataset.busy === "1") return;

      btn.dataset.busy = "1";
      btn.disabled = true;

      try {
        const result = await recordGameCompletion(itemId, gameCompletionAt);

        if (!result?.ok) {
          throw new Error(result?.reason || "record_game_completion_failed");
        }

        window.toast?.({
          title: t("library_game_completion_success_title"),
          message: t("library_game_completion_success_message"),
          type: "success",
          duration: 3200
        });

        closeProgressModal();
      } catch (error) {
        console.error("[Library] record game completion failed", error);

        window.toast?.({
          title: t("library_game_completion_error_title"),
          message: t("common_try_again"),
          type: "error",
          duration: 3600
        });
      } finally {
        if (document.body.contains(btn)) {
          btn.dataset.busy = "0";
          btn.disabled = false;
        }
      }
    });

    document.addEventListener("click", async (e) => {
      const btn = e.target.closest('[data-action="record-rewatch"]');
      if (!btn) return;

      const modal = document.getElementById("progressModal");
      const itemId = _normalizeLibraryItemId(modal?.dataset.itemId);
      const input = modal?.querySelector('[name="rewatchAt"]');
      const rewatchAt = String(input?.value || "").trim();

      if (!itemId || !rewatchAt) return;
      if (btn.dataset.busy === "1") return;

      btn.dataset.busy = "1";
      btn.disabled = true;

      try {
        const result = await recordMovieRewatch(itemId, rewatchAt);

        if (!result?.ok) {
          throw new Error(result?.reason || "record_rewatch_failed");
        }

        window.toast?.({
          title: t("library_rewatch_success_title"),
          message: t("library_rewatch_success_message"),
          type: "success",
          duration: 3200
        });

        closeProgressModal();
      } catch (error) {
        console.error("[Library] record rewatch failed", error);

        window.toast?.({
          title: t("library_rewatch_error_title"),
          message: t("common_try_again"),
          type: "error",
          duration: 3600
        });
      } finally {
        if (document.body.contains(btn)) {
          btn.dataset.busy = "0";
          btn.disabled = false;
        }
      }
    });

    document.getElementById("closeProgressModal")?.addEventListener("click", closeProgressModal);
    document.getElementById("cancelProgressBtn")?.addEventListener("click", closeProgressModal);
    document.getElementById("saveProgressBtn")?.addEventListener("click", saveProgressModal);

    // Eliminar (con animación) + Toast "Deshacer"
    document.getElementById("deleteItemBtn")?.addEventListener("click", async () => {
      const modal = document.getElementById("progressModal");
      const itemId = _normalizeLibraryItemId(modal?.dataset.itemId);
      if (!itemId) return;

      const btn = document.getElementById("deleteItemBtn");
      if (btn?.dataset.busy === "1") return;

      if (btn) {
        btn.dataset.busy = "1";
        btn.disabled = true;
      }

      try {
        const itemToRestore = await ApiClient.getLibraryItemById(itemId);

        let listsToRestore = [];
        try {
          listsToRestore = await ApiClient.getListsContainingItem(itemId);
        } catch (e) {
          console.error(e);
          listsToRestore = [];
        }

        // Si no existe, borramos sin undo
        if (!itemToRestore) {
          await deleteLibraryItemAnimated(itemId, { silentToast: false, silentError: true });
          return;
        }

        // Borrado animado (silencioso: el toast con undo lo gestionamos aquí)
        await deleteLibraryItemAnimated(itemId, { silentToast: true, silentError: true });

        // Toast con botón deshacer
        window.toast?.({
          title: t("library_delete_success_title"),
          message: itemToRestore.title || t("library_item_fallback_title"),
          type: "info",
          duration: 5000,
          actionLabel: t("common_undo"),
          onAction: async () => {
            try {
              const restored = assertLibraryItemWithId(
                await ApiClient.restoreLibraryItem({
                  id: itemToRestore.id,
                  type: itemToRestore.type,
                  title: itemToRestore.title,
                  source: itemToRestore.source || "",
                  externalId: itemToRestore.externalId || "",
                  status: itemToRestore.status,
                  progress: itemToRestore.progress,
                  meta: itemToRestore.meta || {},
                  cover: itemToRestore.cover || "",
                  createdAt: itemToRestore.createdAt,
                  updatedAt: itemToRestore.updatedAt
                }),
                "restore_missing_item_id"
              );

              const restoredItemId = _normalizeLibraryItemId(restored.id);

              for (const list of listsToRestore || []) {
                const listId = _normalizeLibraryListId(list?.id);
                if (!listId || !restoredItemId) continue;
                assertLibraryMutationOk(
                  await ApiClient.addLibraryItemToList(listId, restoredItemId),
                  "restore_list_membership_failed"
                );
              }

              window.__lastCreatedLibraryItemId = restoredItemId;

              window.toast?.({
                title: t("library_restore_success_title"),
                message: t("library_restore_success_message"),
                type: "success",
                duration: 2400
              });
            } catch (e) {
              console.error(e);
              window.toast?.({
                title: t("library_restore_error_title"),
                message: getLibraryUndoErrorMessage(e),
                type: "error",
                duration: 3000
              });
            }
          }
        });
      } catch (e) {
        console.error(e);
        window.toast?.({
          title: t("library_delete_error_title"),
          message: getLibraryActionErrorMessage(e),
          type: "error",
          duration: 3000
        });
      } finally {
        if (btn && document.body.contains(btn)) {
          btn.dataset.busy = "0";
          btn.disabled = false;
        }
      }
    });

    document.addEventListener("click", async (e) => {
      const btn = e.target.closest(".lib-complete-btn");
      if (!btn) return;

      const itemId = _normalizeLibraryItemId(btn.dataset.id);
      if (!itemId) return;

      captureLibraryAnchor(itemId);

      const card = btn.closest(".lib-card");
      if (!card) return;

      // Evitar doble click por card
      if (card.dataset.busy === "1") return;
      card.dataset.busy = "1";

      const prevBtnHtml = btn.innerHTML;

      btn.disabled = true;
      btn.innerHTML = `
        <span class="btn-spinner" aria-hidden="true"></span>
        <span>${t("library_progress_completing")}</span>
      `;

      try {
        // Completado con snapshot + undo + micro-FX (patrón unificado)
        const result = await markAsCompletedWithUndo(itemId);

        // La función ya muestra su propio error si falla.
        if (result && result.ok === false) {
          return;
        }

        // No hacemos load() manual:
        // ApiClient emite "quacker:data-changed" y app-core refresca Biblioteca si está activa.
      } catch (err) {
        window.toast?.({
          title: t("library_complete_error_title"),
          message: t("common_try_again"),
          type: "error",
          duration: 3600
        });

        console.error("[Library] complete failed", err);
      } finally {
        // SIEMPRE desbloquear la card y restaurar botón
        card.dataset.busy = "0";

        if (document.body.contains(btn)) {
          btn.disabled = false;
          btn.innerHTML = prevBtnHtml;
        }
      }
    });

    // Volver al flujo: si se crea una lista desde "Añadir a listas",
    // volvemos a Biblioteca y reabrimos el modal preseleccionando la lista creada.
    document.addEventListener("quacker:lists-created", (e) => {
      const detail = e?.detail || {};
      const itemId = _normalizeLibraryItemId(detail.returnToAddToListItemId);
      const listId = _normalizeLibraryListId(detail.listId) || null;

      if (!itemId) return;

      // Guardamos la lista a preseleccionar en la próxima apertura
      window.__quackerPreselectListId = listId;

      // Navegar a Biblioteca
      const libNavBtn = document.querySelector('.nav-item-btn[data-view="library"]');
      if (libNavBtn) libNavBtn.click();
      else window.Router?.showView?.("library");

      // Reabrir modal "Añadir a listas" para el mismo item
      requestAnimationFrame(() => {
        openAddToListModal(itemId);
      });
    });

  }

  function init() {
    (async () => {
      // 1) cargar UI state persistente (estado único)
      try {
        const ui = await ApiClient.getLibraryUIState?.();
        if (ui && typeof ui === "object") {
          if (typeof ui.sortMode === "string") sortMode = ui.sortMode;
          if (typeof ui.typeFilter === "string") typeFilter = ui.typeFilter;
          if (typeof ui.statusFilter === "string") statusFilter = ui.statusFilter;
          if (typeof ui.searchTerm === "string") searchTerm = ui.searchTerm;
        }
      } catch (e) {
        console.error("LibraryUI: no se pudo cargar UI state", e);
      }

      // 2) bind listeners
      bind();

      // 3) cargar datos y render
      await load();

      // 4) aplicar UI visual (select + pills + search local si existe)
      const sort = $("#librarySort");
      if (sort) sort.value = sortMode;

      const typeBtns = $all(".lib-type-pill");
      typeBtns.forEach((b) => b.classList.toggle("active", (b.dataset.type || "all") === typeFilter));

      const statusBtns = $all(".lib-status-pill");
      statusBtns.forEach((b) => b.classList.toggle("active", (b.dataset.status || "all") === statusFilter));

      const localInput = document.querySelector(".library-search input");
      if (localInput) localInput.value = searchTerm;

      // 5) si estamos en Biblioteca, alinear buscador global también
      const isLibraryActive = document.querySelector("#view-library")?.classList.contains("is-active");
      const global = document.getElementById("globalSearch");
      if (isLibraryActive && global) global.value = searchTerm;

      render();
    })();
  }

  async function openDetailByItemId(
    itemId,
    { triggerEl = null } = {}
  ) {
    const normalizedItemId =
      _normalizeLibraryItemId(itemId);

    if (!normalizedItemId) {
      return {
        ok: false,
        reason: "missing_id"
      };
    }

    const item =
      await getLibraryItemById(normalizedItemId);

    if (!item) {
      return {
        ok: false,
        reason: "not_found"
      };
    }

    const detailItem =
      buildLibraryDetailItem(item);

    if (!detailItem) {
      return {
        ok: false,
        reason: "invalid_detail_item"
      };
    }

    if (
      typeof window.DetailModule?.open !== "function"
    ) {
      return {
        ok: false,
        reason: "detail_unavailable"
      };
    }

    window.DetailModule?.open?.(detailItem, {
      originView: "library",
      triggerEl
    });

    return {
      ok: true,
      item: detailItem
    };
  }

  // Nueva función para aplicar filtros desde fuera
  function setExternalFilters(filters = {}) {
    if (filters.type) typeFilter = filters.type;
    if (filters.status) statusFilter = filters.status;
    
    // Actualizamos visualmente los selectores (pills) para que coincidan
    const typePill = document.querySelector(`.library-pills[data-filter-type] .pill-btn[data-value="${typeFilter}"]`);
    if (typePill) {
      typePill.parentElement.querySelectorAll('.pill-btn').forEach(b => b.classList.remove('active'));
      typePill.classList.add('active');
    }
    _saveUIState();
    render(); // Dibujamos la biblioteca con el filtro aplicado
  }

  // Esta función recibe el texto del buscador global
  function setSearchTerm(text) {
    searchTerm = (text || "").toLowerCase();

    const localInput = document.querySelector(".library-search input");
    if (localInput) localInput.value = text;

    _saveUIState();
    render();
  }

  return {
    init,
    load,
    render,
    openDetailByItemId,
    setExternalFilters,
    setSearchTerm,
    showProgressErrors,
    renderLibraryTypeIcon,
    _captureAnchor: captureLibraryAnchor,
    _playQuickFx: playLibraryQuickFx
  };
})();

// Exponer al scope global (Router lo necesita)
window.LibraryUI = LibraryUI;

const t = (key, params) => window.I18n?.t?.(key, params) ?? key;

// ===============================
// PROGRESS MODAL (Library)
// ===============================
async function getLibraryItemById(id) {
  try {
    return await ApiClient.getLibraryItemById(id);
  } catch (e) {
    console.error(e);
    return null;
  }
}

function showProgressItemLoadError() {
  window.toast?.({
    title: t("library_progress_load_error_title"),
    message: t("library_progress_item_not_found"),
    type: "error",
    duration: 3000
  });
}

function normalizeProgressModalMeta(meta) {
  return meta && typeof meta === "object" && !Array.isArray(meta)
    ? { ...meta }
    : {};
}

async function saveLibraryItem(updatedItem) {
  if (!updatedItem?.id) return { ok: false };

  // UX: evitar salto si el guardado cambia updatedAt y reordena
  try { window.LibraryUI?._captureAnchor?.(updatedItem.id); } catch (_) {}

  // Solicitar un recibo emitido por el servidor.
  // No solicitar snapshots al cliente ni borrar por fechas.
  updatedItem = {
    ...updatedItem,
    includeUndoReceipt: true
  };

  try {
    const res = assertLibraryMutationOk(
      await ApiClient.updateLibraryItem(updatedItem, { logActivity: true }),
      "update_failed"
    );

    const undoToken =
      typeof res.undoToken === "string" &&
      /^[a-f0-9]{64}$/.test(res.undoToken)
        ? res.undoToken
        : null;

    let undoInFlight = false;
    let undoDone = false;

    closeProgressModal();

    const justCompleted = Number(updatedItem.progress ?? 0) >= 100 || updatedItem.status === "completed";

    // Micro-feedback visual inmediato
    window.LibraryUI?._playQuickFx?.(updatedItem.id, justCompleted ? "complete" : "progress");

    window.toast?.({
      title: justCompleted ? t("library_progress_completed_title") : t("library_progress_updated_title"),
      message: justCompleted ? t("library_progress_completed_message") : t("library_progress_updated_message"),
      type: justCompleted ? "success" : "info",
      duration: 5200,
      actionLabel: undoToken ? t("common_undo") : null,
      onAction: undoToken ? async () => {
        if (undoInFlight || undoDone) return;

        undoInFlight = true;

        try {
          assertLibraryMutationOk(
            await ApiClient.undoLibraryUpdate(
              updatedItem.id,
              undoToken
            ),
            "undo_failed"
          );

          undoDone = true;

          flashLibraryCard(updatedItem.id);

          window.toast?.({
            title: t("library_progress_undo_success_title"),
            message: t("library_progress_undo_success_message"),
            type: "success",
            duration: 2400
          });
        } catch (e) {
          console.error(e);
          window.toast?.({
            title: t("library_progress_undo_error_title"),
            message: getLibraryUndoErrorMessage(e),
            type: "error",
            duration: 3200
          });
        } finally {
          undoInFlight = false;
        }
      } : null
    });

    return res;
  } catch (e) {
    console.error(e);
    window.toast?.({
      title: t("library_progress_save_error_title"),
      message: getLibraryActionErrorMessage(e),
      type: "error",
      duration: 3000
    });
    return { ok: false };
  }
}

function deleteLibraryItemAnimated(itemId, opts = {}) {
  const normalizedItemId = _normalizeLibraryItemId(itemId);
  if (!normalizedItemId) return Promise.resolve({ ok: false, reason: "missing_id" });

  const safeId = _getLibrarySafeItemId(normalizedItemId);

  const card = document.querySelector(`.lib-card[data-id="${safeId}"]`);

  if (card) card.classList.add("is-removing");

  const doDelete = async () => {
    try {
      const result = assertLibraryMutationOk(
        await ApiClient.deleteLibraryItem(normalizedItemId),
        "delete_failed"
      );
      closeProgressModal();

      // Toast SOLO si no es silencioso
      if (!opts.silentToast) {
        window.toast?.({
          title: t("library_delete_success_title"),
          message: t("library_delete_success_message"),
          type: "success",
          duration: 2400
        });
      }

      return result || { ok: true };
    } catch (e) {
      console.error(e);

      if (!opts.silentError) {
        window.toast?.({
          title: t("library_delete_error_title"),
          message: getLibraryActionErrorMessage(e),
          type: "error",
          duration: 3000
        });
      }

      if (card) card.classList.remove("is-removing");
      throw e;
    }
  };

  if (!card) {
    return doDelete();
  }

  return new Promise((resolve, reject) => {
    let done = false;
    let timerId = null;

    const finish = () => {
      if (done) return;
      done = true;
      card.removeEventListener("transitionend", onEnd);
      if (timerId) clearTimeout(timerId);

      doDelete().then(resolve).catch(reject);
    };

    const onEnd = (e) => {
      if (e.propertyName === "opacity") finish();
    };

    card.addEventListener("transitionend", onEnd);
    timerId = setTimeout(finish, 250);
  });
}

function computeProgressForItem(item) {
  // Libro: % desde páginas
  if (item.type === "book") {
    const read = Number(item.meta?.pagesRead ?? 0);
    const total = Number(item.meta?.totalPages ?? 0);
    item.progress = total > 0 ? (read / total) * 100 : 0;
  }

  // Película: 0 o 100
  if (item.type === "pelicula") {
    item.progress = item.status === "completed" ? 100 : 0;
  }

  // Clamp siempre
  item.progress = Math.max(0, Math.min(100, Number(item.progress ?? 0)));
}

function normalizeStatus(item) {
  const pct = Number(item.progress ?? 0);
  if (pct >= 100) item.status = "completed";
  else if (item.status === "completed") item.status = "in_progress";
}

function showProgressErrors(errors) {
  const box = document.getElementById("progressModalErrors");
  const saveBtn = document.getElementById("saveProgressBtn");

  if (!box || !saveBtn) return;

  if (!errors || errors.length === 0) {
    box.classList.add("is-initially-hidden");
    box.innerHTML = "";
    saveBtn.disabled = false;
    return;
  }

  box.classList.remove("is-initially-hidden");
  box.innerHTML = errors
    .map((error) => `<div class="error-line">&bull; ${_escapeLibraryHtml(error)}</div>`)
    .join("");
  saveBtn.disabled = true;
}

// HOME-04B2B: cantidades de sesion explicitas, nunca inferidas del acumulado.
function readProgressSessionAmount(body) {
  const input = body?.querySelector('[name="sessionAmount"]');
  if (!input) return null;
  if (input.validity?.badInput) return NaN;
  const raw = String(input.value ?? "").trim();
  return raw === "" ? null : Number(raw);
}

function buildProgressSessionPayload(type, amount) {
  if (type === "book" && Number.isSafeInteger(amount) && amount > 0) {
    return { eventType: "pages_read", pages: amount };
  }
  if (type === "game" && Number.isFinite(amount) && amount > 0) {
    return { eventType: "played", durationHours: amount };
  }
  return null;
}

function validateProgress(item, values) {
  const errors = [];

  if (!item) return [t("library_progress_item_not_found")];

  if ((item.type === "book" || item.type === "game") &&
      values.sessionAmount != null &&
      !buildProgressSessionPayload(item.type, values.sessionAmount)) {
    errors.push(t(item.type === "book"
      ? "library_session_pages_invalid" : "library_session_hours_invalid"));
  }

  if (item.type === "book") {
    const pagesRead = Number(values.pagesRead);
    const totalPages = Number(values.totalPages);

    if (String(values.totalPages ?? "").trim() === "" ||
        !Number.isSafeInteger(totalPages) || totalPages <= 0) {
      errors.push(t("library_progress_total_pages_invalid"));
    }

    if (String(values.pagesRead ?? "").trim() === "" ||
        !Number.isSafeInteger(pagesRead) || pagesRead < 0) {
      errors.push(t("library_progress_pages_read_invalid"));
    }

    if (Number.isFinite(pagesRead) && Number.isFinite(totalPages) && pagesRead > totalPages) {
      errors.push(t("library_progress_pages_read_exceeds_total"));
    }
  }

  if (item.type === "serie") {
    const season = Number(values.season);
    const episode = Number(values.episode);

    if (!Number.isFinite(season) || season < 1) {
      errors.push(t("library_progress_season_invalid"));
    }

    if (!Number.isFinite(episode) || episode < 1) {
      errors.push(t("library_progress_episode_invalid"));
    }

    const rawPct = String(values.progress ?? "").trim();
    if (rawPct !== "") {
      const pct = Number(rawPct);
      if (!Number.isFinite(pct)) {
        errors.push(t("library_progress_invalid"));
      } else if (pct < 0) {
        errors.push(t("library_progress_negative"));
      }
    }
  }

  // Game: % obligatorio, pero >100 se permite porque se completará automáticamente
  if (item.type === "game") {
    const pct = Number(values.progress);
    const rawHours = String(values.hoursPlayed ?? "").trim();

    if (!Number.isFinite(pct)) {
      errors.push(t("library_progress_invalid"));
    } else if (pct < 0) {
      errors.push(t("library_progress_negative"));
    }

    if (rawHours !== "") {
      const hours = Number(rawHours);
      if (!Number.isFinite(hours)) {
        errors.push(t("library_progress_hours_invalid"));
      } else if (hours < 0) {
        errors.push(t("library_progress_hours_negative"));
      }
    }
  }

  // Película: validamos estado (no %)
  if (item.type === "pelicula") {
    const st = String(values.movieStatus || "");
    if (!["not_started", "completed"].includes(st)) {
      errors.push(t("library_progress_movie_status_invalid"));
    }
  }

  return errors;
}

function formatBookProgressPreview(pages, total, lang) {
  if (String(pages ?? "").trim() === "" ||
      String(total ?? "").trim() === "") return "—";

  const read = Number(pages);
  const maximum = Number(total);

  if (!Number.isSafeInteger(read) || read < 0 ||
      !Number.isSafeInteger(maximum) || maximum <= 0 ||
      read > maximum) return "—";

  const pct = (read / maximum) * 100;

  return new Intl.NumberFormat(
    lang === "en" ? "en-US" : "es-ES",
    { style: "percent", maximumFractionDigits: 1 }
  ).format((pct < 100 ? Math.min(pct, 99.9) : pct) / 100);
}

function wireLiveProgressValidation(item) {
  const body = document.getElementById("progressModalBody");
  if (!body) return;

  const onChange = () => {
    const values = {
      pagesRead: body?.querySelector('[name="pagesRead"]')?.value,
      totalPages: body?.querySelector('[name="totalPages"]')?.value,
      season: body?.querySelector('[name="season"]')?.value,
      episode: body?.querySelector('[name="episode"]')?.value,
      progress: body?.querySelector('[name="progress"]')?.value,
      hoursPlayed: body?.querySelector('[name="hoursPlayed"]')?.value,
      movieStatus: body?.querySelector('[name="movieStatus"]')?.value,
      sessionAmount: readProgressSessionAmount(body),
    };

    const errs = validateProgress(item, values);
    showProgressErrors(errs);

    if (item.type === "book") {
      const preview = body.querySelector("#pm_bookProgressPreview");
      const bar = body.querySelector("#pm_bookProgressBar");

      const label = formatBookProgressPreview(
        values.pagesRead,
        values.totalPages,
        window.I18n?.getLang?.()
      );

      if (preview) preview.textContent = label;

      if (bar) {
        bar.value = label === "—"
          ? 0
          : (Number(values.pagesRead) /
             Number(values.totalPages)) * 100;
      }
    }
  };

  body.querySelectorAll("input, select").forEach(el => {
    el.addEventListener("input", onChange);
    el.addEventListener("change", onChange);
  });

  onChange(); // validación inicial al abrir
}

function formatConsumptionHistoryDate(value) {
  const parsed = new Date(String(value || ""));

  if (Number.isNaN(parsed.getTime())) {
    return "";
  }

  try {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: "medium",
      timeStyle: "short"
    }).format(parsed);
  } catch (_) {
    return parsed.toLocaleString();
  }
}

function renderMovieConsumptionHistory(history = []) {
  const watched = (Array.isArray(history) ? history : [])
    .filter((event) => event?.eventType === "watched")
    .sort((a, b) => new Date(b?.occurredAt || 0) - new Date(a?.occurredAt || 0));

  const items = watched
    .map((event) => {
      const label = formatConsumptionHistoryDate(event?.occurredAt);

      if (!label) return "";

      return `
        <li class="consumption-history-item">
          <span>${_libraryHtmlT("library_progress_watched")}</span>
          <time datetime="${_escapeLibraryHtml(event.occurredAt || "")}">
            ${_escapeLibraryHtml(label)}
          </time>
        </li>
      `;
    })
    .filter(Boolean)
    .join("");

  return `
    <section class="consumption-history-panel">
      <div class="consumption-history-head">
        <strong>${_libraryHtmlT("library_history_title")}</strong>
        <span>
          ${_libraryHtmlT("library_history_movie_views", {
            count: watched.length
          })}
        </span>
      </div>

      ${
        items
          ? `<ul class="consumption-history-list">${items}</ul>`
          : `<p class="consumption-history-empty">${_libraryHtmlT("library_history_empty")}</p>`
      }
    </section>
  `;
}

function renderSeriesConsumptionHistory(summary = null) {
  const watchedEpisodes = Math.max(
    0,
    Number(summary?.watchedEpisodes || 0) || 0
  );

  const totalEpisodes = Math.max(
    0,
    Number(summary?.totalEpisodes || 0) || 0
  );

  const progress = Math.max(
    0,
    Math.min(100, Number(summary?.progress || 0) || 0)
  );

  const nextEpisode = summary?.nextEpisode || null;

  const episodeHistory = Array.isArray(summary?.episodeHistory)
    ? summary.episodeHistory
    : [];

  const items = episodeHistory
    .map((entry) => {
      const season = Math.max(
        0,
        Number(entry?.season ?? entry?.meta?.season ?? 0) || 0
      );

      const episode = Math.max(
        0,
        Number(entry?.episode ?? entry?.meta?.episode ?? 0) || 0
      );

      const occurredAt = entry?.occurredAt;
      const dateLabel = formatConsumptionHistoryDate(occurredAt);

      if (season <= 0 || episode <= 0) return "";

      return `
        <li class="consumption-history-item">
          <span>
            ${_libraryHtmlT("library_history_episode", {
              season,
              episode
            })}
          </span>
          ${
            dateLabel
              ? `<time datetime="${_escapeLibraryHtml(occurredAt || "")}">
                  ${_escapeLibraryHtml(dateLabel)}
                </time>`
              : ""
          }
        </li>
      `;
    })
    .filter(Boolean)
    .join("");

  const nextLabel = nextEpisode
    ? _libraryHtmlT("library_history_next_episode", {
        season: nextEpisode.season,
        episode: nextEpisode.episode
      })
    : "";

  return `
    <section class="consumption-history-panel">
      <div class="consumption-history-head">
        <strong>${_libraryHtmlT("library_history_title")}</strong>
        <span>
          ${_libraryHtmlT("library_history_series_progress", {
            watched: watchedEpisodes,
            total: totalEpisodes,
            progress
          })}
        </span>
      </div>

      ${
        nextLabel
          ? `<p class="consumption-history-next">${nextLabel}</p>`
          : ""
      }

      ${
        items
          ? `<ul class="consumption-history-list">${items}</ul>`
          : `<p class="consumption-history-empty">${_libraryHtmlT("library_history_empty")}</p>`
      }
    </section>
  `;
}


function renderBookConsumptionHistory(history = []) {
  const reads = (Array.isArray(history) ? history : [])
    .filter((event) => event?.eventType === "read_completed")
    .sort((a, b) => new Date(b?.occurredAt || 0) - new Date(a?.occurredAt || 0));

  // Mantener el contador de lecturas completas separado de las sesiones.
  const sessions = (Array.isArray(history) ? history : [])
    .filter((event) => event?.eventType === "pages_read" &&
      event.contentType === "book" &&
      Number.isSafeInteger(event.meta?.pages) && event.meta.pages > 0);
  const items = [...reads, ...sessions]
    .sort((a, b) => new Date(b?.occurredAt || 0) - new Date(a?.occurredAt || 0))
    .map((event) => {
      const label = formatConsumptionHistoryDate(event?.occurredAt);

      if (!label) return "";

      return `
        <li class="consumption-history-item">
          <span>${event.eventType === "pages_read"
            ? _libraryHtmlT("library_history_book_session_pages", { pages: event.meta.pages })
            : _libraryHtmlT("library_history_book_read")}</span>
          <time datetime="${_escapeLibraryHtml(event.occurredAt || "")}">
            ${_escapeLibraryHtml(label)}
          </time>
        </li>
      `;
    })
    .filter(Boolean)
    .join("");

  return `
    <section class="consumption-history-panel">
      <div class="consumption-history-head">
        <strong>${_libraryHtmlT("library_history_title")}</strong>
        <span>
          ${_libraryHtmlT("library_history_book_reads", {
            count: reads.length
          })}
        </span>
      </div>

      ${
        items
          ? `<ul class="consumption-history-list">${items}</ul>`
          : `<p class="consumption-history-empty">${_libraryHtmlT("library_history_empty")}</p>`
      }
    </section>
  `;
}

function renderGameConsumptionHistory(history = []) {
  const events = (Array.isArray(history) ? history : [])
    .filter((event) => (
      event?.eventType === "played" ||
      event?.eventType === "completed"
    ))
    .sort((a, b) => new Date(b?.occurredAt || 0) - new Date(a?.occurredAt || 0));

  const sessions = events.filter((event) => event?.eventType === "played");
  const completions = events.filter((event) => event?.eventType === "completed");

  const totalHours = sessions.reduce((sum, event) => {
    const durationHours = Number(event?.meta?.durationHours);

    return Number.isFinite(durationHours) && durationHours > 0
      ? sum + durationHours
      : sum;
  }, 0);

  const items = events
    .map((event) => {
      const occurredAt = event?.occurredAt;
      const dateLabel = formatConsumptionHistoryDate(occurredAt);

      if (!dateLabel) return "";

      if (event?.eventType === "played") {
        const durationHours = Number(event?.meta?.durationHours);
        const safeHours =
          Number.isFinite(durationHours) && durationHours > 0
            ? durationHours
            : 0;

        return `
          <li class="consumption-history-item">
            <span>
              ${_libraryHtmlT("library_history_game_session", {
                hours: safeHours
              })}
            </span>
            <time datetime="${_escapeLibraryHtml(occurredAt || "")}">
              ${_escapeLibraryHtml(dateLabel)}
            </time>
          </li>
        `;
      }

      return `
        <li class="consumption-history-item">
          <span>${_libraryHtmlT("library_history_game_completed")}</span>
          <time datetime="${_escapeLibraryHtml(occurredAt || "")}">
            ${_escapeLibraryHtml(dateLabel)}
          </time>
        </li>
      `;
    })
    .filter(Boolean)
    .join("");

  return `
    <section class="consumption-history-panel">
      <div class="consumption-history-head">
        <strong>${_libraryHtmlT("library_history_title")}</strong>
        <span>
          ${_libraryHtmlT("library_history_game_sessions", {
            count: sessions.length
          })}
        </span>
      </div>

      <p class="consumption-history-next">
        ${_libraryHtmlT("library_history_game_hours", {
          hours: totalHours
        })}
        ·
        ${_libraryHtmlT("library_history_game_completions", {
          count: completions.length
        })}
      </p>

      ${
        items
          ? `<ul class="consumption-history-list">${items}</ul>`
          : `<p class="consumption-history-empty">${_libraryHtmlT("library_history_empty")}</p>`
      }
    </section>
  `;
}

async function recordBookReread(itemId, occurredAt) {
  const normalizedItemId = _normalizeLibraryItemId(itemId);

  if (!normalizedItemId) {
    return { ok: false, reason: "missing_id" };
  }

  const item = await getLibraryItemById(normalizedItemId);

  if (!item || item.type !== "book") {
    return { ok: false, reason: "not_book" };
  }

  const isCompleted =
    item.status === "completed" ||
    Number(item.progress ?? 0) >= 100;

  if (!isCompleted) {
    return { ok: false, reason: "book_not_completed" };
  }

  const parsedOccurredAt = new Date(String(occurredAt || ""));

  if (Number.isNaN(parsedOccurredAt.getTime())) {
    return { ok: false, reason: "invalid_occurred_at" };
  }

  return ApiClient.addConsumptionHistoryEvent({
    itemId: normalizedItemId,
    eventType: "read_completed",
    occurredAt: parsedOccurredAt.toISOString(),
    meta: {}
  });
}

async function recordGameCompletion(itemId, occurredAt) {
  const normalizedItemId = _normalizeLibraryItemId(itemId);

  if (!normalizedItemId) {
    return { ok: false, reason: "missing_id" };
  }

  const item = await getLibraryItemById(normalizedItemId);

  if (!item || item.type !== "game") {
    return { ok: false, reason: "not_game" };
  }

  const isCompleted =
    item.status === "completed" ||
    Number(item.progress ?? 0) >= 100;

  if (!isCompleted) {
    return { ok: false, reason: "game_not_completed" };
  }

  const parsedOccurredAt = new Date(String(occurredAt || ""));

  if (Number.isNaN(parsedOccurredAt.getTime())) {
    return { ok: false, reason: "invalid_occurred_at" };
  }

  return ApiClient.addConsumptionHistoryEvent({
    itemId: normalizedItemId,
    eventType: "completed",
    occurredAt: parsedOccurredAt.toISOString(),
    meta: {}
  });
}

async function recordMovieRewatch(itemId, occurredAt) {
  const normalizedItemId = _normalizeLibraryItemId(itemId);

  if (!normalizedItemId) {
    return { ok: false, reason: "missing_id" };
  }

  const item = await getLibraryItemById(normalizedItemId);

  if (!item || item.type !== "pelicula") {
    return { ok: false, reason: "not_movie" };
  }

  const isCompleted =
    item.status === "completed" ||
    Number(item.progress ?? 0) >= 100;

  if (!isCompleted) {
    return { ok: false, reason: "movie_not_completed" };
  }

  const parsedOccurredAt = new Date(String(occurredAt || ""));

  if (Number.isNaN(parsedOccurredAt.getTime())) {
    return { ok: false, reason: "invalid_occurred_at" };
  }

  return ApiClient.addConsumptionHistoryEvent({
    itemId: normalizedItemId,
    eventType: "watched",
    occurredAt: parsedOccurredAt.toISOString(),
    meta: {}
  });
}

async function openProgressModal(itemId, {
  lastFocusEl = __progressModalLastFocus,
  canOpen = () => true
} = {}) {
  const modal = document.getElementById("progressModal");
  const body = document.getElementById("progressModalBody");
  const title = document.getElementById("progressModalTitle");

  if (!modal || !body || !title || !window.UIModal || !canOpen()) return false;

  const normalizedItemId = _normalizeLibraryItemId(itemId);
  const item = await getLibraryItemById(normalizedItemId);
  if (!canOpen()) return false;
  if (!item) {
    showProgressItemLoadError();
    return false;
  }

  item.meta = normalizeProgressModalMeta(item.meta);

  let consumptionHistory = [];

  try {
    consumptionHistory = await ApiClient.getConsumptionHistory({
      itemId: normalizedItemId
    });
  } catch (error) {
    console.error("[Library] consumption history load failed", error);
    consumptionHistory = [];
  }

  if (!canOpen()) return false;

  let seriesConsumptionSummary = null;

  if (item.type === "serie") {
    try {
      seriesConsumptionSummary =
        await ApiClient.getSeriesConsumptionSummary(normalizedItemId);
    } catch (error) {
      console.error("[Library] series consumption summary load failed", error);
      seriesConsumptionSummary = null;
    }
  }

  if (!canOpen()) return false;

  modal.dataset.itemId = normalizedItemId;
  modal.dataset.bookProgressUpdatedAt = item.type === "book"
    ? String(item.updatedAt || "")
    : "";
  title.textContent = `${t("library_edit_progress")} · ${item.title || ""}`;

  // Formularios por tipo
  if (item.type === "book") {
    const read = _safeNumberInputValue(item.meta.pagesRead, 0);
    const rawTotal = Number(item.meta.totalPages);
    const total = Number.isSafeInteger(rawTotal) && rawTotal > 0
      ? rawTotal
      : "";
    const isCompleted =
      item.status === "completed" ||
      Number(item.progress ?? 0) >= 100;

    const now = new Date();
    const localNow = new Date(
      now.getTime() - (now.getTimezoneOffset() * 60000)
    ).toISOString().slice(0, 16);

    body.innerHTML = `
      <div class="modal-field">
        <label for="pm_pagesRead">${_libraryHtmlT("library_progress_pages_read")}</label>
        <input id="pm_pagesRead" name="pagesRead" type="number" min="0" step="1" required value="${read}">
      </div>
      <div class="modal-field">
        <label for="pm_totalPages">${_libraryHtmlT("library_progress_total_pages")}</label>
        <input id="pm_totalPages" name="totalPages" type="number" min="1" step="1" required value="${total}">
      </div>
      <p class="progress-modal-hint">
        ${_libraryHtmlT("library_progress_auto_percent")}
      </p>

      <div class="modal-field">
        <label for="pm_bookProgressBar">${_libraryHtmlT("library_progress_percent_completed")}</label>
        <output id="pm_bookProgressPreview" for="pm_pagesRead pm_totalPages" aria-live="polite">—</output>
        <progress id="pm_bookProgressBar" max="100" value="0"></progress>
      </div>

      <details>
        <summary>${_libraryHtmlT("library_history_title")}</summary>

      ${isCompleted ? `
        <div class="modal-field">
          <label for="pm_rereadAt">${_libraryHtmlT("library_reread_datetime_label")}</label>
          <input
            id="pm_rereadAt"
            name="rereadAt"
            type="datetime-local"
            value="${localNow}"
          >
        </div>

        <button
          type="button"
          class="btn-secondary"
          data-action="record-reread"
        >
          ${_libraryHtmlT("library_reread_action")}
        </button>
      ` : ""}



      ${renderBookConsumptionHistory(consumptionHistory)}
      </details>
    `;
  } else if (item.type === "serie") {
    const s = _safeNumberInputValue(item.meta.season, 1);
    const e = _safeNumberInputValue(item.meta.episode, 1);
    const pct = _safeNumberInputValue(item.progress, 0);
    body.innerHTML = `
      <div class="modal-field">
        <label>${_libraryHtmlT("library_progress_season")}</label>
        <input id="pm_season" name="season" type="number" min="1" value="${s}">
      </div>
      <div class="modal-field">
        <label>${_libraryHtmlT("library_progress_episode")}</label>
        <input id="pm_episode" name="episode" type="number" min="1" value="${e}">
      </div>
      <div class="modal-field">
        <label>${_libraryHtmlT("library_progress_percent_optional")}</label>
        <input id="pm_percent" name="progress" type="number" min="0" max="100" value="${pct}">
      </div>
      <p class="progress-modal-hint">
        ${_libraryHtmlT("library_progress_series_position_hint")}
        ${
          item.source === "tmdb" &&
          String(item.externalId ?? "").trim()
            ? _libraryHtmlT("library_progress_series_unwatch_hint")
            : ""
        }
      </p>
      ${renderSeriesConsumptionHistory(seriesConsumptionSummary)}
    `;
  } else if (item.type === "game") {
    const pct = _safeNumberInputValue(item.progress, 0);
    const hours = _safeNumberInputValue(item.meta.hoursPlayed, 0);
    const isCompleted =
      item.status === "completed" ||
      Number(item.progress ?? 0) >= 100;

    const now = new Date();
    const localNow = new Date(
      now.getTime() - (now.getTimezoneOffset() * 60000)
    ).toISOString().slice(0, 16);

    body.innerHTML = `
      <div class="modal-field">
        <label>${_libraryHtmlT("library_progress_percent_completed")}</label>
        <input id="pm_percent" name="progress" type="number" min="0" max="100" value="${pct}">
      </div>
      <div class="modal-field">
        <label>${_libraryHtmlT("library_progress_hours_played_optional")}</label>
        <input id="pm_hours" name="hoursPlayed" type="number" min="0" value="${hours}">
      </div>

      ${isCompleted ? `
        <div class="modal-field">
          <label for="pm_gameCompletionAt">${_libraryHtmlT("library_game_completion_datetime_label")}</label>
          <input
            id="pm_gameCompletionAt"
            name="gameCompletionAt"
            type="datetime-local"
            value="${localNow}"
          >
        </div>

        <button
          type="button"
          class="btn-secondary"
          data-action="record-game-completion"
        >
          ${_libraryHtmlT("library_game_completion_action")}
        </button>
      ` : ""}

      <div class="modal-field">
        <label for="pm_sessionHours">${_libraryHtmlT("library_session_hours_label")}</label>
        <input id="pm_sessionHours" name="sessionAmount" type="number" min="0" step="any" aria-describedby="pm_sessionHoursHint">
        <p id="pm_sessionHoursHint" class="progress-modal-hint">${_libraryHtmlT("library_session_amount_hint")}</p>
      </div>

      ${renderGameConsumptionHistory(consumptionHistory)}
    `;
  } else if (item.type === "pelicula") {
    const isCompleted = item.status === "completed" || Number(item.progress ?? 0) >= 100;
    const now = new Date();
    const localNow = new Date(
      now.getTime() - (now.getTimezoneOffset() * 60000)
    ).toISOString().slice(0, 16);

    body.innerHTML = `
      <div class="modal-field">
        <label>${_libraryHtmlT("library_progress_status")}</label>
        <select id="pm_movieStatus" name="movieStatus">
          <option value="not_started" ${!isCompleted ? "selected" : ""}>${_libraryHtmlT("library_progress_not_started")}</option>
          <option value="completed" ${isCompleted ? "selected" : ""}>${_libraryHtmlT("library_progress_watched")}</option>
        </select>
      </div>

      ${isCompleted ? `
        <div class="modal-field">
          <label for="pm_rewatchAt">${_libraryHtmlT("library_rewatch_datetime_label")}</label>
          <input
            id="pm_rewatchAt"
            name="rewatchAt"
            type="datetime-local"
            value="${localNow}"
          >
        </div>

        <button
          type="button"
          class="btn-secondary"
          data-action="record-rewatch"
        >
          ${_libraryHtmlT("library_rewatch_action")}
        </button>
      ` : ""}
      ${renderMovieConsumptionHistory(consumptionHistory)}
    `;
  } else {
    const pct = _safeNumberInputValue(item.progress, 0);
    body.innerHTML = `
      <div class="modal-field">
        <label>${_libraryHtmlT("library_progress_percent_completed")}</label>
        <input id="pm_percent" name="progress" type="number" min="0" max="100" value="${pct}">
      </div>
    `;
  }

  showProgressErrors([]); 
  wireLiveProgressValidation(item);

  window.UIModal?.open(modal, {
    initialFocusSelector: "#saveProgressBtn",
    lastFocusEl
  });
  return true;
}

function closeProgressModal() {
  const modal = document.getElementById("progressModal");
  if (!modal) return;

  modal.dataset.itemId = "";

  showProgressErrors([]);

  const body = document.getElementById("progressModalBody");
  if (body) body.innerHTML = "";

  window.UIModal?.close(modal);
  __progressModalLastFocus = null;
}

async function saveProgressModal() {
  const modal = document.getElementById("progressModal");
  const itemId = _normalizeLibraryItemId(modal?.dataset.itemId);
  if (!itemId) return;

  const saveBtn = document.getElementById("saveProgressBtn");
  const cancelBtn = document.getElementById("cancelProgressBtn");
  const closeBtn = document.getElementById("closeProgressModal");

  if (saveBtn?.dataset.busy === "1") return;

  const prevSaveHtml = saveBtn?.innerHTML || t("common_save");
  const restoreControls = (enableSave = true) => {
    if (saveBtn && document.body.contains(saveBtn)) {
      saveBtn.dataset.busy = "0";
      saveBtn.disabled = !enableSave;
      saveBtn.innerHTML = prevSaveHtml;
    }

    if (cancelBtn && document.body.contains(cancelBtn)) cancelBtn.disabled = false;
    if (closeBtn && document.body.contains(closeBtn)) closeBtn.disabled = false;
  };

  if (saveBtn) {
    saveBtn.dataset.busy = "1";
    saveBtn.disabled = true;
    saveBtn.innerHTML = ` ${t("library_progress_saving")} `;
  }

  if (cancelBtn) cancelBtn.disabled = true;
  if (closeBtn) closeBtn.disabled = true;

  const item = await getLibraryItemById(itemId);
  if (!item) {
    showProgressItemLoadError();
    restoreControls(true);
    return;
  }

  const body = document.getElementById("progressModalBody");

  const values = {
    pagesRead: body?.querySelector('[name="pagesRead"]')?.value,
    totalPages: body?.querySelector('[name="totalPages"]')?.value,
    season: body?.querySelector('[name="season"]')?.value,
    episode: body?.querySelector('[name="episode"]')?.value,
    progress: body?.querySelector('[name="progress"]')?.value,
    hoursPlayed: body?.querySelector('[name="hoursPlayed"]')?.value,
    movieStatus: body?.querySelector('[name="movieStatus"]')?.value,
    sessionAmount: readProgressSessionAmount(body),
  };

  const errors = validateProgress(item, values);
  showProgressErrors(errors);
  
  if (errors.length) {
    restoreControls(false);
    return; // No guarda si hay errores
  }

  if (saveBtn) saveBtn.disabled = true;

  item.meta = normalizeProgressModalMeta(item.meta);

  if (item.type === "book") {
    const read = Number(document.getElementById("pm_pagesRead")?.value ?? 0);
    const total = Number(document.getElementById("pm_totalPages")?.value ?? 1);
    item.meta.pagesRead = Math.max(0, read);
    item.meta.totalPages = Math.max(1, total);
  } else if (item.type === "serie") {
    item.meta.season = Math.max(1, Number(document.getElementById("pm_season")?.value ?? 1));
    item.meta.episode = Math.max(1, Number(document.getElementById("pm_episode")?.value ?? 1));
    const pct = Number(document.getElementById("pm_percent")?.value ?? item.progress ?? 0);
    item.progress = Math.max(0, Math.min(100, pct));
  } else if (item.type === "game") {
    const pct = Number(document.getElementById("pm_percent")?.value ?? 0);
    const rawHours = String(document.getElementById("pm_hours")?.value ?? "").trim();
    const hours = rawHours === "" ? 0 : Number(rawHours);
    item.progress = Math.max(0, Math.min(100, pct));
    item.meta.hoursPlayed = Number.isFinite(hours) ? Math.max(0, hours) : 0;

    if (item.progress <= 0 && item.meta.hoursPlayed <= 0) {
      item.status = "not_started";
    }
  } else if (item.type === "pelicula") {
    item.status = document.getElementById("pm_movieStatus")?.value || "not_started";
  } else {
    const pct = Number(document.getElementById("pm_percent")?.value ?? 0);
    item.progress = Math.max(0, Math.min(100, pct));
  }

  computeProgressForItem(item);
  normalizeStatus(item);

  if (item.type === "book") {
    item.status = item.progress >= 100
      ? "completed"
      : item.progress <= 0
        ? "not_started"
        : "reading";
  }

  item.updatedAt = new Date().toISOString();
  if (!item.createdAt) item.createdAt = item.updatedAt;
  delete item.lastActivityAt;

  try {
    // Solo el comando de esta sesion; no persistirlo como propiedad de biblioteca.
    const sessionPayload = buildProgressSessionPayload(item.type, values.sessionAmount);
    delete item.consumptionPayload;
    delete item.bookProgressMode;

    if (item.type === "book") {
      item.bookProgressMode = "absolute";

      if (modal.dataset.bookProgressUpdatedAt) {
        item.expectedUpdatedAt = modal.dataset.bookProgressUpdatedAt;
      }
    } else if (sessionPayload) {
      item.consumptionPayload = sessionPayload;
    }
    await saveLibraryItem(item);
  } finally {
    restoreControls(true);
  }
}
