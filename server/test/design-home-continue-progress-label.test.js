import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const root = new URL("../../", import.meta.url);

const read = file =>
  fs.readFileSync(new URL(file, root), "utf8");

const api = read("assets/js/data/api-client.js");
const logic = read("assets/js/app/home-lists-ui.js");

const producerStart = api.indexOf(
  "function progressLabelFor(item)",
  api.indexOf("async function getContinueWatchingItems()")
);

assert.ok(producerStart >= 0);

const producerEnd = api.indexOf(
  "\n    }",
  producerStart
);

assert.ok(producerEnd > producerStart);

const producerSource = api.slice(
  producerStart,
  producerEnd + "\n    }".length
);

const renderStart = logic.indexOf(
  "continueGrid.innerHTML = visibleItems"
);

assert.ok(renderStart >= 0);

const renderEnd = logic.indexOf(
  '.join("");',
  renderStart
);

assert.ok(renderEnd > renderStart);

const renderSource = logic.slice(
  renderStart,
  renderEnd + '.join("");'.length
);

const translations = {
  es: {
    library_progress_completed_suffix: "completado",
    home_pages: "páginas"
  },
  en: {
    library_progress_completed_suffix: "completed",
    home_pages: "pages"
  }
};

function translator(lang, overrides = {}) {
  const values = {
    ...translations[lang],
    ...overrides
  };

  return (key, params, fallback) =>
    values[key] ?? fallback ?? key;
}

function produceLabel(item, lang, overrides = {}) {
  return vm.runInNewContext(
    `${producerSource}\nprogressLabelFor(item);`,
    {
      item,
      _t: translator(lang, overrides),
      _completedLabelForType: type => `completed_${type}`
    },
    { timeout: 1000 }
  );
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function normalizeText(text) {
  return text.replace(/\s+/g, " ").trim();
}

function render(
  type,
  pct,
  meta,
  lang,
  options = {}
) {
  const sourceItem = Object.freeze({
    type,
    progress: pct,
    meta: Object.freeze({ ...meta })
  });

  const originalLabel = options.label ??
    produceLabel(
      sourceItem,
      lang,
      options.translations
    );

  const item = Object.freeze({
    id: "qa-progress-label",
    type,
    title: "Contenido sintetico",
    platform: "",
    cover: "",
    progressPercent: pct,
    progressLabel: originalLabel
  });

  const continueGrid = {
    innerHTML: ""
  };

  const t = translator(
    lang,
    options.translations
  );

  vm.runInNewContext(
    renderSource,
    {
      continueGrid,
      visibleItems: [item],
      window: {
        I18n: {
          getLang: () => lang,
          t: options.missingSuffix
            ? key => key
            : t
        },
        LibraryUI: {
          renderLibraryTypeIcon: () => "<svg></svg>"
        }
      },
      _normalizeHomeItemId: id => id,
      _normalizeHomeCoverUrl: value => value || "",
      _escapeHomeAttribute: escapeHtml,
      getTypeIconSvg: () => "<svg></svg>",
      typeLabel: type => type,
      formatMetaLine: () => "",
      getHomeCardProgressLabel: type => `register_${type}`
    },
    { timeout: 1000 }
  );

  const markup = continueGrid.innerHTML;

  const match = markup.match(
    /<div class="cw-progress-label cw-progress-summary">\s*<span>([\s\S]*?)<\/span>\s*<span class="cw-progress-percent">([\s\S]*?)<\/span>\s*<\/div>/
  );

  assert.ok(match, "Etiquetas de progreso no localizadas");

  assert.equal(item.progressLabel, originalLabel);
  assert.equal(item.progressPercent, pct);
  assert.equal(sourceItem.progress, pct);

  return {
    detail: normalizeText(match[1]),
    percent: normalizeText(match[2]),
    originalLabel,
    markup
  };
}

function expectedPercent(pct, lang) {
  return normalizeText(
    new Intl.NumberFormat(
      lang === "en" ? "en-US" : "es-ES",
      {
        style: "percent",
        maximumFractionDigits: 1
      }
    ).format(
      (pct < 100 ? Math.min(pct, 99.9) : pct) / 100
    )
  );
}

test(
  "HOME-PROGRESS RED 01: etiquetas reales de videojuegos",
  () => {
    for (const lang of ["es", "en"]) {
      for (const pct of [35, 12.5, 99.96]) {
        const result = render(
          "game",
          pct,
          { hoursPlayed: 3 },
          lang
        );

        assert.equal(
          result.originalLabel,
          `${pct}% ${translations[lang].library_progress_completed_suffix}`
        );

        assert.equal(
          result.detail,
          "",
          "El porcentaje duplicado del juego debe desaparecer"
        );

        assert.equal(
          result.percent,
          expectedPercent(pct, lang)
        );
      }
    }
  }
);

test(
  "HOME-PROGRESS RED 02: peliculas y etiquetas genericas",
  () => {
    for (const lang of ["es", "en"]) {
      for (const type of ["pelicula", "book"]) {
        const result = render(
          type,
          60,
          {},
          lang
        );

        assert.equal(
          result.detail,
          "",
          "La etiqueta porcentual generica debe desaparecer"
        );

        assert.equal(
          result.percent,
          expectedPercent(60, lang)
        );
      }
    }

    const translated = render(
      "pelicula",
      60,
      {},
      "en",
      {
        translations: {
          library_progress_completed_suffix: "complete"
        }
      }
    );

    assert.equal(translated.detail, "");
    assert.equal(translated.percent, "60%");

    const fallback = render(
      "pelicula",
      60,
      {},
      "es",
      {
        missingSuffix: true
      }
    );

    assert.equal(fallback.detail, "");
  }
);

test(
  "HOME-PROGRESS CONTROL 01: episodios paginas y horas",
  () => {
    for (const lang of ["es", "en"]) {
      const series = render(
        "serie",
        20,
        { season: 1, episode: 3 },
        lang
      );

      assert.equal(series.detail, "T1 · E3");
      assert.equal(
        series.percent,
        expectedPercent(20, lang)
      );

      const book = render(
        "book",
        21,
        { pagesRead: 42, totalPages: 200 },
        lang
      );

      assert.equal(
        book.detail,
        `42/200 ${translations[lang].home_pages}`
      );

      assert.equal(
        book.percent,
        expectedPercent(21, lang)
      );

      const hours = render(
        "game",
        12.5,
        {},
        lang,
        {
          label: lang === "es"
            ? "3 h · 12,5 %"
            : "3 h · 12.5%"
        }
      );

      assert.equal(hours.detail, "3 h");
    }
  }
);

test(
  "HOME-PROGRESS CONTROL 02: precision y texto independiente",
  () => {
    const result = render(
      "serie",
      99.96,
      { season: 1, episode: 9 },
      "en"
    );

    assert.equal(result.detail, "T1 · E9");
    assert.equal(result.percent, "99.9%");

    assert.match(
      result.markup,
      /<progress\s+class="cw-progress-fill"\s+value="99\.96"\s+max="100"\s+aria-label="99\.9%"/
    );

    assert.doesNotMatch(
      result.markup,
      /cw-card--completed/
    );

    const independent = render(
      "game",
      20,
      {},
      "en",
      {
        label: "20% bonus unlocked"
      }
    );

    assert.equal(
      independent.detail,
      "20% bonus unlocked"
    );
  }
);
