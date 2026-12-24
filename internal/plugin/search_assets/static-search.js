(function () {
  if (/Mac/.test(navigator.platform) || /Mac/.test(navigator.userAgent)) {
    document.documentElement.classList.add("is-mac");
  }

  const modal = document.getElementById("sarde-search-modal");
  const input = document.getElementById("sarde-search-input");
  const results = document.getElementById("sarde-search-results");
  const empty = document.getElementById("sarde-search-empty");
  const emptyTips = document.getElementById("sarde-search-empty-tips");
  const initial = document.getElementById("sarde-search-initial");
  const filtersEl = document.getElementById("sarde-search-filters");
  const triggers = document.querySelectorAll("[data-search-trigger]");
  if (!modal || !input || !results) return;

  let dbPromise = null;
  // The search library (lantern-search.js) and the search it made of this
  // site's documents, once loaded. Results are highlighted with them.
  let lantern = null;
  let activeSearch = null;
  // The highlighted parts of the texts shown for one query (see spansOf).
  let spanCache = new Map();
  let spanCacheTerm = "";
  const _base = ((window.__SARDE__ && window.__SARDE__.basePath) || "/").replace(/\/$/, "");
  let selectedIndex = -1;
  let debounceId = null;
  let lastTerm = "";
  const searchVersion = modal.getAttribute("data-search-version") || "";
  const searchLang = modal.getAttribute("data-search-lang") || "";
  // One group per page that matched, best page first, as the library gives
  // them: { url, page, sections: [{ document }], fuzzy }. And how many of
  // them are in the list so far.
  let currentGroups = [];
  let renderedGroups = 0;
  // The group and document behind each result row.
  const rowData = new WeakMap();
  let activeSection = "";
  let availableSections = [];
  let filtersRendered = false;
  const GROUPS_PER_BATCH = 20;
  const SECTIONS_SHOWN = 3;
  const RECENT_KEY = "sarde-recent-searches:" + ((window.__SARDE__ && window.__SARDE__.siteId) || "default");
  const MAX_RECENTS = 5;
  let isFullMode = false;
  const panel = modal ? modal.querySelector(".sarde-search-modal-panel") : null;
  const previewEl = document.getElementById("sarde-search-preview");
  const modeToggleBtn = document.getElementById("sarde-search-mode-toggle");
  const MIN_TERM_LENGTH = 2;
  // This script is deferred, so every inline plugin config script has run.
  const pluginConfig = (window.__SARDE__ && window.__SARDE__.pluginConfig) || {};
  const searchCfg = pluginConfig.search || {};

  // --- i18n ---
  // The search plugin injects pluginConfig.search.strings per page language,
  // resolved through the site's i18n layers. Missing or unresolved keys (a
  // raw "search.*" key) fall back to English.
  const FALLBACK = {
    recent: "Recent",
    clear: "Clear",
    type_to_search: "Type to start searching",
    min_length: "Type at least {min} characters",
    filter_all: "All",
    try_all_sections: "Try searching in all sections",
    results_count_one: "{count} result for '{term}'",
    results_count_other: "{count} results for '{term}'",
    full_search: "Full Search",
    switch_full_search: "Switch to Full Search",
    simple_search: "Simple Search",
    switch_simple_search: "Switch to Simple Search",
    fuzzy_match: "Fuzzy match",
    preview: "Preview",
    open_page: "Open page",
    matches_in_page_one: "{count} match in this page",
    matches_in_page_other: "{count} matches in this page",
    matching_sections: "Matching sections",
    no_preview: "No preview available",
    more_sections_one: "Show {count} more section",
    more_sections_other: "Show {count} more sections",
    loading: "Loading results"
  };

  function hasString(key) {
    const v = searchCfg.strings && searchCfg.strings[key];
    return typeof v === "string" && v !== "" && v.indexOf("search.") !== 0;
  }

  function str(key) {
    if (hasString(key)) return searchCfg.strings[key];
    return FALLBACK[key] || key;
  }

  function fmt(key, vars) {
    return str(key).replace(/\{(\w+)\}/g, function (m, name) {
      return Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : m;
    });
  }

  // plural picks "<base>_<form>" from the page language's plural rules
  // (one, other, and zero, two, few or many where the language defines that
  // string); a form with no string falls back to "_other".
  function plural(base, count, vars) {
    let form = count === 1 ? "one" : "other";
    try {
      if (window.Intl && Intl.PluralRules) {
        form = new Intl.PluralRules(document.documentElement.lang || undefined).select(count);
      }
    } catch (e) {}
    let key = base + "_" + form;
    if (!hasString(key) && !FALLBACK[key]) key = base + "_other";
    return fmt(key, vars);
  }

  // --- Result links ---
  // When the search_highlighter client plugin is active on this page (its
  // slug is present in pluginConfig), result links carry the query as ?q=
  // so the target page highlights the matches. The query is inserted before
  // any #fragment so it lands in location.search rather than the hash.
  function highlighterOn() {
    return !!pluginConfig.search_highlighter;
  }

  function withQuery(url, term) {
    if (!url || !highlighterOn()) return url;
    const q = (term || "").trim();
    if (!q) return url;
    const hashAt = url.indexOf("#");
    const base = hashAt >= 0 ? url.slice(0, hashAt) : url;
    const hash = hashAt >= 0 ? url.slice(hashAt) : "";
    if (/[?&]q=/.test(base)) return url;
    return base + (base.indexOf("?") >= 0 ? "&" : "?") + "q=" + encodeURIComponent(q) + hash;
  }

  const SEARCH_ICON = '<svg viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21l-4.3-4.3"/></g></svg>';
  const HISTORY_ICON = '<svg viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><path d="M3 12a9 9 0 1 0 9-9a9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5m4-1v5l4 2"/></g></svg>';
  const PAGE_ICON = '<svg viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"/><path d="M14 2v5a1 1 0 0 0 1 1h5"/></g></svg>';
  const HASH_ICON = '<svg viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 9h16M4 15h16M10 3L8 21m8-18l-2 18"/></svg>';
  const ARROW_ICON = '<svg viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="m9 18l6-6l-6-6"/></svg>';
  const CHEVRON_DOWN_ICON = '<svg viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="m6 9l6 6l6-6"/></svg>';
  const CHEVRON_SEP = '<svg class="sarde-breadcrumb-sep" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="m9 18l6-6l-6-6"/></svg>';
  const COLUMNS_ICON = '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="18" rx="1" fill="none" stroke="currentColor" stroke-width="2"/><rect x="14" y="3" width="7" height="18" rx="1" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
  const LIST_ICON = '<svg viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>';

  // --- Recent searches (localStorage) ---

  function getRecentSearches() {
    try {
      const data = JSON.parse(localStorage.getItem(RECENT_KEY));
      return Array.isArray(data) ? data.slice(0, MAX_RECENTS) : [];
    } catch (e) { return []; }
  }

  function saveRecentSearch(term) {
    try {
      const recents = getRecentSearches().filter(function (r) { return r !== term; });
      recents.unshift(term);
      localStorage.setItem(RECENT_KEY, JSON.stringify(recents.slice(0, MAX_RECENTS)));
    } catch (e) {}
  }

  function clearRecentSearches() {
    try { localStorage.removeItem(RECENT_KEY); } catch (e) {}
    renderInitialState();
  }

  function renderInitialState() {
    if (!initial) return;
    clearChildren(initial);
    const recents = getRecentSearches();
    if (recents.length) {
      const header = document.createElement("div");
      header.className = "sarde-search-recent-header";
      const label = document.createElement("span");
      label.textContent = str("recent");
      header.appendChild(label);
      const clearBtn = document.createElement("button");
      clearBtn.type = "button";
      clearBtn.className = "sarde-search-recent-clear";
      clearBtn.textContent = str("clear");
      clearBtn.addEventListener("click", function () { clearRecentSearches(); });
      header.appendChild(clearBtn);
      initial.appendChild(header);

      recents.forEach(function (term) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "sarde-search-recent-item";
        btn.innerHTML = HISTORY_ICON + "<span>" + escapeHTML(term) + "</span>";
        btn.addEventListener("click", function () {
          input.value = term;
          lastTerm = term;
          runSearch(term);
        });
        initial.appendChild(btn);
      });
    } else {
      const fallback = document.createElement("div");
      fallback.className = "sarde-search-initial-fallback";
      fallback.innerHTML = SEARCH_ICON + "<p>" + escapeHTML(str("type_to_search")) + "</p>";
      initial.appendChild(fallback);
    }
  }

  // --- Index loading ---

  // loadIndex loads the search library, the documents of this page's
  // language and that language's stemmer module, and resolves to the search
  // the library makes of them. The library builds its index here, in the
  // browser.
  function loadIndex() {
    if (dbPromise) return dbPromise;
    const lang = searchLang || "en";
    const vendor = _base + "/assets/vendor/lantern/";
    const libLoaded = import(vendor + "lantern-search.js");
    // The library names the stemmer module of the language, so the module is
    // asked for once the library is in, while the documents still download.
    // A language without a module is not requested at all (a failed import
    // logs a 404 even when caught): its words are matched as written.
    // searchCfg.stemmers is the build's list of the modules that exist.
    const stemmerLoaded = libLoaded.then(function (lib) {
      const langBase = lib.stemmerModule(lang, searchCfg.stemmers);
      if (!langBase) return null;
      return import(vendor + "stemmers/" + langBase + ".js").catch(function () { return null; });
    });
    dbPromise = Promise.all([
      libLoaded,
      fetch(_base + "/search-index." + lang + ".json").then(function (r) { return r.json(); }),
      stemmerLoaded
    ]).then(function (arr) {
      const lib = arr[0], docs = arr[1], langMod = arr[2];
      const sectionSet = {};
      docs.forEach(function (d) {
        if (d.section) sectionSet[d.section] = true;
      });
      availableSections = Object.keys(sectionSet).sort();
      renderFilterChips();

      return lib.createSearch({
        language: lang,
        stemmer: (langMod && langMod.stemmer) || undefined,
        stopwords: (langMod && langMod.stopwords) || undefined,
        documents: docs
      }).then(function (search) {
        lantern = lib;
        activeSearch = search;
        return search;
      });
    });
    return dbPromise;
  }

  // --- Section filter chips ---

  function renderFilterChips() {
    if (!filtersEl || filtersRendered || !availableSections.length) return;
    filtersRendered = true;
    clearChildren(filtersEl);

    const allChip = document.createElement("button");
    allChip.type = "button";
    allChip.className = "sarde-search-filter-chip is-active";
    allChip.setAttribute("data-section", "");
    allChip.textContent = str("filter_all");
    allChip.addEventListener("click", function () { setActiveSection(""); });
    filtersEl.appendChild(allChip);

    availableSections.forEach(function (sec) {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "sarde-search-filter-chip";
      chip.setAttribute("data-section", sec);
      chip.textContent = sec.charAt(0).toUpperCase() + sec.slice(1);
      chip.addEventListener("click", function () { setActiveSection(sec); });
      filtersEl.appendChild(chip);
    });

    filtersEl.hidden = false;
  }

  function setActiveSection(section) {
    activeSection = section;
    if (filtersEl) {
      filtersEl.querySelectorAll(".sarde-search-filter-chip").forEach(function (chip) {
        chip.classList.toggle("is-active", chip.getAttribute("data-section") === section);
      });
    }
    const term = input.value.trim();
    if (term) {
      lastTerm = term;
      runSearch(term);
    }
  }

  // --- Open / Close ---

  function open() {
    if (modal.open) return;
    modal.showModal();
    input.focus();
    renderInitialState();
    if (initial) initial.hidden = false;
    results.hidden = true;
    hideEmpty();
    clearPreview();
    loadIndex();
  }

  function close() {
    if (modal.open) modal.close();
    input.value = "";
    clearChildren(results);
    results.hidden = true;
    hideEmpty();
    if (initial) initial.hidden = false;
    selectedIndex = -1;
    currentGroups = [];
    renderedGroups = 0;
    activeSection = "";
    isFullMode = false;
    if (panel) panel.classList.remove("is-full-mode");
    clearPreview();
    resetToggleButton();
    if (filtersEl) {
      filtersEl.querySelectorAll(".sarde-search-filter-chip").forEach(function (chip) {
        chip.classList.toggle("is-active", chip.getAttribute("data-section") === "");
      });
    }
  }

  // --- Event listeners ---

  triggers.forEach(function (t) {
    t.addEventListener("click", function (e) { e.preventDefault(); open(); });
  });

  modal.querySelector("[data-search-close]").addEventListener("click", function (e) {
    e.preventDefault(); close();
  });

  modal.addEventListener("cancel", function (e) {
    e.preventDefault();
    close();
  });

  modal.addEventListener("click", function (e) {
    if (e.target === modal) close();
  });

  document.addEventListener("keydown", function (e) {
    if ((e.ctrlKey || e.metaKey) && e.key === "k") {
      e.preventDefault();
      open();
    } else if ((e.ctrlKey || e.metaKey) && e.key === " " && modal.open) {
      e.preventDefault();
      setFullMode(!isFullMode);
    }
  });

  results.addEventListener("scroll", function () {
    if (renderedGroups >= currentGroups.length) return;
    const scrollBottom = results.scrollHeight - results.scrollTop - results.clientHeight;
    if (scrollBottom < 200) {
      appendGroups(lastTerm);
    }
  });

  input.addEventListener("input", function () {
    clearTimeout(debounceId);
    const term = input.value.trim();
    lastTerm = term;
    debounceId = setTimeout(function () { runSearch(term); }, 120);
  });

  input.addEventListener("keydown", function (e) {
    const rows = results.querySelectorAll(".sarde-search-result");
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (rows.length) {
        selectedIndex = Math.min(selectedIndex + 1, rows.length - 1);
        updateSelection();
        if (selectedIndex >= rows.length - 3 && renderedGroups < currentGroups.length) {
          appendGroups(lastTerm);
        }
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (rows.length) {
        selectedIndex = Math.max(selectedIndex - 1, 0);
        updateSelection();
      }
    } else if (e.key === "Enter") {
      e.preventDefault();
      const row = rows[selectedIndex];
      if (!row) return;
      if (row.tagName === "A") {
        const href = row.href;
        close();
        window.location.href = href;
      } else {
        // The "Show N more sections" row expands in place.
        row.click();
      }
    }
  });

  // --- Search ---

  function showMinLengthMessage() {
    if (!initial) return;
    clearChildren(initial);
    const msg = document.createElement("div");
    msg.className = "sarde-search-initial-fallback";
    msg.innerHTML = SEARCH_ICON + "<p>" + escapeHTML(fmt("min_length", { min: MIN_TERM_LENGTH })) + "</p>";
    initial.appendChild(msg);
    initial.hidden = false;
  }

  function resetResults() {
    selectedIndex = -1;
    currentGroups = [];
    renderedGroups = 0;
  }

  function runSearch(term) {
    if (!term) {
      clearChildren(results);
      results.hidden = true;
      hideEmpty();
      renderInitialState();
      if (initial) initial.hidden = false;
      resetResults();
      return;
    }
    if (term.length < MIN_TERM_LENGTH) {
      clearChildren(results);
      results.hidden = true;
      hideEmpty();
      showMinLengthMessage();
      resetResults();
      return;
    }
    if (initial) initial.hidden = true;
    clearChildren(results);
    results.hidden = false;
    showSpinner(results);
    loadIndex().then(function (search) {
      // An empty value does not limit the search.
      return search.query(term, { filters: { version: searchVersion, section: activeSection } });
    }).then(function (found) {
      // A slower, older query must not replace the results of a newer one.
      if (term !== lastTerm) return;
      resetResults();
      currentGroups = found.pages;
      if (currentGroups.length) saveRecentSearch(term);
      render(term);
      if (isFullMode && currentGroups.length) {
        selectedIndex = 0;
        updateSelection();
      }
    }).catch(function () {
      clearChildren(results);
      resetResults();
      showEmpty();
    });
  }

  // --- Empty state ---

  function cleanupEmptyAction() {
    if (!empty) return;
    const existing = empty.querySelector(".sarde-search-empty-action");
    if (existing) existing.remove();
  }

  function showEmpty() {
    if (!empty) return;
    results.hidden = true;
    cleanupEmptyAction();
    if (activeSection && emptyTips) {
      const action = document.createElement("button");
      action.type = "button";
      action.className = "sarde-search-empty-action";
      action.textContent = str("try_all_sections");
      action.addEventListener("click", function () { setActiveSection(""); });
      emptyTips.parentNode.insertBefore(action, emptyTips.nextSibling);
    }
    empty.hidden = false;
  }

  function hideEmpty() {
    if (!empty) return;
    cleanupEmptyAction();
    empty.hidden = true;
  }

  // --- Rendering ---

  function escapeHTML(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" : "&quot;";
    });
  }

  // spansOf gives the parts of text to highlight for term, as the library's
  // highlight does: offsets, each with one bit in mask for each word of the
  // query the part shows, and all, the bits of every word.
  // The texts of one query are scanned once: the full mode counts and quotes
  // the same page texts for its list and again for its preview.
  function spansOf(text, term) {
    if (!text || !term) return [];
    if (term !== spanCacheTerm) {
      spanCache = new Map();
      spanCacheTerm = term;
    }
    let spans = spanCache.get(text);
    if (!spans) {
      spans = activeSearch.highlight(text, term);
      spanCache.set(text, spans);
    }
    return spans;
  }

  // markup returns text from offset from to offset to as HTML, with the
  // parts in spans marked.
  function markup(text, spans, from, to) {
    let html = "";
    let at = from;
    spans.forEach(function (s) {
      const start = Math.max(s.start, at), end = Math.min(s.end, to);
      if (start >= end) return;
      html += escapeHTML(text.slice(at, start)) + "<mark>" + escapeHTML(text.slice(start, end)) + "</mark>";
      at = end;
    });
    return html + escapeHTML(text.slice(at, to));
  }

  // highlight returns text as HTML with every word of the query marked.
  function highlight(text, term) {
    if (!text) return "";
    return markup(text, spansOf(text, term), 0, text.length);
  }

  // snippet returns about maxLen characters of content as HTML: the place
  // that shows the most words of the query, more than one place when the
  // words are far apart (see snippetWindows), or the beginning of content
  // when no word of the query is in it.
  function snippet(content, term, maxLen) {
    if (!content) return "";
    maxLen = maxLen || 120;
    const spans = spansOf(content, term);
    const windows = lantern.snippetWindows(spans, content.length, maxLen);
    if (!windows.length) return escapeHTML(content.length > maxLen ? content.slice(0, maxLen) + "..." : content);
    const html = windows.map(function (w) { return markup(content, spans, w.start, w.end); }).join(" ... ");
    return (windows[0].start > 0 ? "..." : "") + html + (windows[windows.length - 1].end < content.length ? "..." : "");
  }

  // showsQuery reports whether text has every word of the query that the
  // query can be highlighted by: the word, for a query of one word.
  function showsQuery(text, term) {
    const spans = spansOf(text, term);
    let have = 0;
    spans.forEach(function (s) { have |= s.mask; });
    return spans.length > 0 && (have & spans.all) === spans.all;
  }

  function countMatches(content, term) {
    return spansOf(content, term).length;
  }

  // extractSnippets returns up to maxSnippets quotes of content, each of
  // about windowLen characters around words of the query, in the order of
  // the text. When there are more places than that, those that show the most
  // different words of the query are kept.
  function extractSnippets(content, term, windowLen, maxSnippets) {
    if (!content || !term) return [];
    windowLen = windowLen || 100;
    maxSnippets = maxSnippets || 5;
    const spans = spansOf(content, term);
    if (!spans.length) return [];
    let merged = [];
    spans.forEach(function (span, i) {
      const s = Math.max(0, span.start - Math.floor(windowLen / 2));
      const e = Math.min(content.length, Math.max(s + windowLen, span.end));
      const last = merged[merged.length - 1];
      if (last && s <= last.end) {
        if (e > last.end) last.end = e;
      } else {
        merged.push({ start: s, end: e, first: i, order: merged.length });
      }
    });
    if (merged.length > maxSnippets) {
      merged.forEach(function (w) { w.score = lantern.spanWords(spans, w.first, w.end - spans[w.first].start, 0).score; });
      merged.sort(function (a, b) { return (b.score - a.score) || (a.order - b.order); });
      merged = merged.slice(0, maxSnippets);
      merged.sort(function (a, b) { return a.order - b.order; });
    }
    return merged.map(function (w) {
      const before = w.start > 0 ? "..." : "", after = w.end < content.length ? "..." : "";
      return {
        text: before + content.slice(w.start, w.end) + after,
        html: before + markup(content, spans, w.start, w.end) + after,
        startIdx: w.start
      };
    });
  }

  // render shows the current groups from the start: one compact row per page
  // in full mode, otherwise a row per page followed by its matching sections.
  function render(term) {
    clearChildren(results);
    renderedGroups = 0;
    if (!currentGroups.length) {
      results.hidden = true;
      showEmpty();
      return;
    }
    hideEmpty();
    results.hidden = false;

    const count = currentGroups.length;
    const header = document.createElement("li");
    header.className = "sarde-search-results-header";
    header.textContent = plural("results_count", count, { count: count, term: term });
    results.appendChild(header);

    appendGroups(term);
  }

  // appendGroups adds the next batch of page groups to the list.
  function appendGroups(term) {
    const end = Math.min(renderedGroups + GROUPS_PER_BATCH, currentGroups.length);
    for (let i = renderedGroups; i < end; i++) {
      const g = currentGroups[i];
      if (isFullMode) {
        results.appendChild(buildCompactResultItem(g, term));
        continue;
      }
      results.appendChild(buildResultItem(g.page, term, g, false));
      g.sections.slice(0, SECTIONS_SHOWN).forEach(function (s) {
        results.appendChild(buildResultItem(s.document, term, g, true));
      });
      if (g.sections.length > SECTIONS_SHOWN) {
        results.appendChild(buildMoreItem(g, term));
      }
    }
    renderedGroups = end;
  }


  // buildResultItem builds the row of a page (isSection false) or of one of
  // its matching sections.
  function buildResultItem(d, term, group, isSection) {
    const li = document.createElement("li");
    const a = document.createElement("a");
    a.className = "sarde-search-result" + (isSection ? " is-section" : "");
    a.href = withQuery(d.url, term) || "#";
    rowData.set(a, { group: group, doc: d });

    const icon = document.createElement("span");
    icon.className = "sarde-search-result-icon";
    icon.innerHTML = isSection ? HASH_ICON : PAGE_ICON;
    a.appendChild(icon);

    const contentDiv = document.createElement("div");
    contentDiv.className = "sarde-search-result-content";

    const title = document.createElement("div");
    title.className = "sarde-search-result-title";
    title.innerHTML = highlight(d.title || d.url || "", term);
    contentDiv.appendChild(title);

    const bc = isSection ? "" : (d.breadcrumb || d.section || "");
    if (bc) {
      const breadcrumb = document.createElement("div");
      breadcrumb.className = "sarde-search-result-breadcrumb";
      const parts = bc.split(" > ");
      const bcHTML = parts.map(function (p) { return highlight(p, term); }).join(CHEVRON_SEP);
      breadcrumb.innerHTML = bcHTML;
      contentDiv.appendChild(breadcrumb);
    }

    // A page row above its sections shows an excerpt only when the page's
    // own text holds every word of the query: the section rows carry the
    // other snippets.
    let excerptHTML = "";
    if (isSection || !group.sections.length) {
      if (d.content) excerptHTML = snippet(d.content, term);
      else if (d.description) excerptHTML = highlight(d.description, term);
    } else if (showsQuery(d.content, term)) {
      excerptHTML = snippet(d.content, term);
    } else if (showsQuery(d.description, term)) {
      excerptHTML = highlight(d.description, term);
    }
    if (excerptHTML) {
      const exc = document.createElement("div");
      exc.className = "sarde-search-result-excerpt";
      exc.innerHTML = excerptHTML;
      contentDiv.appendChild(exc);
    }

    a.appendChild(contentDiv);

    const arrow = document.createElement("span");
    arrow.className = "sarde-search-result-arrow";
    arrow.innerHTML = ARROW_ICON;
    a.appendChild(arrow);

    li.appendChild(a);
    return li;
  }

  // buildMoreItem builds the row that stands for a page's sections past the
  // first SECTIONS_SHOWN. Activating it puts those sections in its place.
  function buildMoreItem(group, term) {
    const rest = group.sections.slice(SECTIONS_SHOWN);
    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "sarde-search-result is-more";
    const icon = document.createElement("span");
    icon.className = "sarde-search-result-icon";
    icon.innerHTML = CHEVRON_DOWN_ICON;
    btn.appendChild(icon);
    const label = document.createElement("span");
    label.className = "sarde-search-more-label";
    label.textContent = plural("more_sections", rest.length, { count: rest.length });
    btn.appendChild(label);
    btn.addEventListener("click", function () {
      const wasSelected = btn.classList.contains("is-selected");
      rest.forEach(function (s) {
        results.insertBefore(buildResultItem(s.document, term, group, true), li);
      });
      li.remove();
      // The first revealed section takes the row's place in the list, and
      // with it the selection.
      if (wasSelected) updateSelection();
      input.focus();
    });
    li.appendChild(btn);
    return li;
  }

  // --- Utilities ---

  function updateSelection() {
    const links = results.querySelectorAll(".sarde-search-result");
    links.forEach(function (el, i) {
      if (i === selectedIndex) {
        el.classList.add("is-selected");
        el.scrollIntoView({ block: "nearest" });
      } else {
        el.classList.remove("is-selected");
      }
    });
    if (isFullMode && selectedIndex >= 0) {
      updatePreview(selectedIndex);
    }
  }

  function showSpinner(container) {
    const li = document.createElement("li");
    li.className = "sarde-search-loading";
    li.setAttribute("role", "status");
    li.setAttribute("aria-label", str("loading"));
    li.innerHTML = '<div class="sarde-search-spinner"></div>';
    container.appendChild(li);
    return li;
  }

  function clearChildren(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  // --- Full search mode ---

  function resetToggleButton() {
    if (!modeToggleBtn) return;
    const iconEl = modeToggleBtn.querySelector("svg");
    const labelEl = modeToggleBtn.querySelector(".sarde-search-mode-label");
    if (iconEl) iconEl.outerHTML = COLUMNS_ICON;
    if (labelEl) labelEl.textContent = str("full_search");
    modeToggleBtn.setAttribute("aria-label", str("switch_full_search"));
  }

  function setFullMode(enabled) {
    isFullMode = enabled;
    if (panel) panel.classList.toggle("is-full-mode", enabled);

    if (modeToggleBtn) {
      const iconEl = modeToggleBtn.querySelector("svg");
      const labelEl = modeToggleBtn.querySelector(".sarde-search-mode-label");
      if (enabled) {
        if (iconEl) iconEl.outerHTML = LIST_ICON;
        if (labelEl) labelEl.textContent = str("simple_search");
        modeToggleBtn.setAttribute("aria-label", str("switch_simple_search"));
      } else {
        resetToggleButton();
      }
    }

    // The two modes list different rows, so the selection starts over.
    clearPreview();
    selectedIndex = -1;
    if (currentGroups.length) {
      render(lastTerm);
      if (enabled) {
        selectedIndex = 0;
        updateSelection();
      }
    }
  }

  if (modeToggleBtn) {
    modeToggleBtn.addEventListener("click", function () {
      setFullMode(!isFullMode);
    });
  }

  // groupMatchCount counts the words of the query in a page's own text and
  // in its matching sections.
  function groupMatchCount(group, term) {
    let n = countMatches(group.page.content || "", term);
    group.sections.forEach(function (s) { n += countMatches(s.document.content || "", term); });
    return n;
  }

  function groupHasContent(group) {
    if (group.page.content) return true;
    return group.sections.some(function (s) { return !!s.document.content; });
  }

  // buildCompactResultItem builds a page's row for the full mode list. Its
  // sections are shown in the preview pane.
  function buildCompactResultItem(group, term) {
    const d = group.page;
    const li = document.createElement("li");
    const a = document.createElement("a");
    a.className = "sarde-search-result is-compact";
    a.href = withQuery(d.url, term) || "#";
    rowData.set(a, { group: group, doc: d });
    a.addEventListener("click", function (e) {
      if (isFullMode) {
        e.preventDefault();
        const allItems = results.querySelectorAll(".sarde-search-result");
        for (let i = 0; i < allItems.length; i++) {
          if (allItems[i] === a) { selectedIndex = i; break; }
        }
        updateSelection();
      }
    });

    const contentDiv = document.createElement("div");
    contentDiv.className = "sarde-search-result-content";

    const titleRow = document.createElement("div");
    titleRow.className = "sarde-search-compact-title-row";
    const titleEl = document.createElement("span");
    titleEl.className = "sarde-search-result-title";
    titleEl.innerHTML = highlight(d.title || d.url || "", term);
    titleRow.appendChild(titleEl);
    const mc = groupMatchCount(group, term);
    if (mc > 0) {
      const badge = document.createElement("span");
      badge.className = "sarde-search-compact-badge";
      badge.textContent = mc;
      titleRow.appendChild(badge);
    } else if (groupHasContent(group)) {
      const fuzzBadge = document.createElement("span");
      fuzzBadge.className = "sarde-search-compact-badge sarde-search-compact-badge--fuzzy";
      fuzzBadge.textContent = "~";
      fuzzBadge.title = str("fuzzy_match");
      titleRow.appendChild(fuzzBadge);
    }
    contentDiv.appendChild(titleRow);

    const metaRow = document.createElement("div");
    metaRow.className = "sarde-search-compact-meta";
    const pathEl = document.createElement("span");
    pathEl.className = "sarde-search-result-compact-path";
    pathEl.textContent = d.url || "";
    metaRow.appendChild(pathEl);
    if (d.section) {
      const secEl = document.createElement("span");
      secEl.className = "sarde-search-compact-section";
      secEl.textContent = d.section.charAt(0).toUpperCase() + d.section.slice(1);
      metaRow.appendChild(secEl);
    }
    contentDiv.appendChild(metaRow);

    a.appendChild(contentDiv);
    li.appendChild(a);
    return li;
  }

  // appendSnippets adds up to max snippets of content around term to parent
  // and reports whether it added any.
  function appendSnippets(parent, content, term, max) {
    const snippets = extractSnippets(content || "", term, 100, max);
    snippets.forEach(function (s, i) {
      if (i > 0) {
        const sep = document.createElement("div");
        sep.className = "sarde-search-preview-snippet-sep";
        sep.textContent = "...";
        parent.appendChild(sep);
      }
      const snipEl = document.createElement("div");
      snipEl.className = "sarde-search-preview-snippet";
      snipEl.innerHTML = s.html;
      parent.appendChild(snipEl);
    });
    return snippets.length > 0;
  }

  // updatePreview fills the full mode preview pane for the selected page:
  // the page's own matches, then each matching section with its snippets.
  function updatePreview(index) {
    if (!previewEl || !isFullMode) return;
    const row = results.querySelectorAll(".sarde-search-result")[index];
    const data = row && rowData.get(row);
    if (!data) { clearPreview(); return; }
    const group = data.group;
    const doc = group.page;
    previewEl.removeAttribute("hidden");
    clearChildren(previewEl);

    const headerEl = document.createElement("div");
    headerEl.className = "sarde-search-preview-header";
    const headerLabel = document.createElement("span");
    headerLabel.textContent = str("preview");
    headerEl.appendChild(headerLabel);
    if (doc.url) {
      const openHref = withQuery(doc.url, lastTerm);
      const openLink = document.createElement("a");
      openLink.className = "sarde-search-preview-open";
      openLink.href = openHref;
      openLink.innerHTML = ARROW_ICON;
      openLink.setAttribute("aria-label", str("open_page"));
      openLink.title = str("open_page");
      openLink.addEventListener("click", function (e) {
        e.preventDefault();
        close();
        window.location.href = openHref;
      });
      headerEl.appendChild(openLink);
    }
    previewEl.appendChild(headerEl);

    const pathEl = document.createElement("div");
    pathEl.className = "sarde-search-preview-path";
    pathEl.textContent = doc.url || "";
    previewEl.appendChild(pathEl);

    const bc = doc.breadcrumb || doc.section || "";
    if (bc) {
      const bcEl = document.createElement("div");
      bcEl.className = "sarde-search-preview-breadcrumb";
      const parts = bc.split(" > ");
      bcEl.innerHTML = parts.map(function (p) { return highlight(p, lastTerm); }).join(CHEVRON_SEP);
      previewEl.appendChild(bcEl);
    }

    const titleEl = document.createElement("div");
    titleEl.className = "sarde-search-preview-title";
    titleEl.innerHTML = highlight(doc.title || doc.url || "", lastTerm);
    previewEl.appendChild(titleEl);

    const tags = doc.tags;
    if (tags && tags.length) {
      const tagsEl = document.createElement("div");
      tagsEl.className = "sarde-search-preview-tags";
      tags.forEach(function (tag) {
        const pill = document.createElement("span");
        pill.className = "sarde-search-preview-tag";
        pill.innerHTML = highlight(tag, lastTerm);
        tagsEl.appendChild(pill);
      });
      previewEl.appendChild(tagsEl);
    }

    const mc = groupMatchCount(group, lastTerm);
    if (mc > 0) {
      const mcEl = document.createElement("div");
      mcEl.className = "sarde-search-preview-match-count";
      mcEl.textContent = plural("matches_in_page", mc, { count: mc });
      previewEl.appendChild(mcEl);
    }

    const pageSnippets = document.createElement("div");
    pageSnippets.className = "sarde-search-preview-snippets";
    const hasPageSnippets = appendSnippets(pageSnippets, doc.content, lastTerm, 5);
    if (hasPageSnippets) previewEl.appendChild(pageSnippets);

    if (group.sections.length) {
      const hdSection = document.createElement("div");
      hdSection.className = "sarde-search-preview-headings";
      const hdLabel = document.createElement("div");
      hdLabel.className = "sarde-search-preview-headings-label";
      hdLabel.textContent = str("matching_sections");
      hdSection.appendChild(hdLabel);
      group.sections.forEach(function (s) {
        const hd = s.document;
        const hdHref = withQuery(hd.url, lastTerm);
        const link = document.createElement("a");
        link.className = "sarde-search-preview-heading";
        link.href = hdHref;
        link.innerHTML = HASH_ICON + "<span>" + highlight(hd.title || "", lastTerm) + "</span>";
        link.addEventListener("click", function (e) {
          e.preventDefault();
          close();
          window.location.href = hdHref;
        });
        hdSection.appendChild(link);
        appendSnippets(hdSection, hd.content, lastTerm, 2);
      });
      previewEl.appendChild(hdSection);
    }

    if (hasPageSnippets || group.sections.length) return;

    // Nothing to quote: a fuzzy or title-only match on a page without
    // matching sections.
    const content = doc.content || "";
    if (content) {
      const fallbackEl = document.createElement("div");
      fallbackEl.className = "sarde-search-preview-excerpt";
      fallbackEl.textContent = content.length > 300 ? content.slice(0, 300) + "..." : content;
      previewEl.appendChild(fallbackEl);
    } else if (doc.description) {
      const descEl = document.createElement("div");
      descEl.className = "sarde-search-preview-excerpt";
      descEl.innerHTML = highlight(doc.description, lastTerm);
      previewEl.appendChild(descEl);
    } else {
      const emptyEl = document.createElement("div");
      emptyEl.className = "sarde-search-preview-empty";
      emptyEl.textContent = str("no_preview");
      previewEl.appendChild(emptyEl);
    }
  }

  function clearPreview() {
    if (!previewEl) return;
    previewEl.setAttribute("hidden", "");
    clearChildren(previewEl);
  }
})();
