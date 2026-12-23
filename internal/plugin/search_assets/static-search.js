(function () {
  if (/Mac/.test(navigator.platform) || /Mac/.test(navigator.userAgent)) {
    document.documentElement.classList.add("is-mac");
  }

  var modal = document.getElementById("sarde-search-modal");
  var input = document.getElementById("sarde-search-input");
  var results = document.getElementById("sarde-search-results");
  var empty = document.getElementById("sarde-search-empty");
  var emptyTips = document.getElementById("sarde-search-empty-tips");
  var initial = document.getElementById("sarde-search-initial");
  var filtersEl = document.getElementById("sarde-search-filters");
  var triggers = document.querySelectorAll("[data-search-trigger]");
  if (!modal || !input || !results) return;

  var dbPromise = null;
  var _base = ((window.__SARDE__ && window.__SARDE__.basePath) || "/").replace(/\/$/, "");
  var selectedIndex = -1;
  // One group per page that matched, best page first (see groupHits), and
  // how many of them are in the list so far.
  var currentGroups = [];
  var renderedGroups = 0;
  // The group and document behind each result row.
  var rowData = new WeakMap();
  var activeSection = "";
  var availableSections = [];
  var filtersRendered = false;
  var GROUPS_PER_BATCH = 20;
  var SECTIONS_SHOWN = 3;
  var RECENT_KEY = "sarde-recent-searches:" + ((window.__SARDE__ && window.__SARDE__.siteId) || "default");
  var MAX_RECENTS = 5;
  var isFullMode = false;
  var panel = modal ? modal.querySelector(".sarde-search-modal-panel") : null;
  var previewEl = document.getElementById("sarde-search-preview");
  var modeToggleBtn = document.getElementById("sarde-search-mode-toggle");
  var MIN_TERM_LENGTH = 2;
  // This script is deferred, so every inline plugin config script has run.
  var pluginConfig = (window.__SARDE__ && window.__SARDE__.pluginConfig) || {};
  var searchCfg = pluginConfig.search || {};

  // --- i18n ---
  // The search plugin injects pluginConfig.search.strings per page language,
  // resolved through the site's i18n layers. Missing or unresolved keys (a
  // raw "search.*" key) fall back to English.
  var FALLBACK = {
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
    var v = searchCfg.strings && searchCfg.strings[key];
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
    var form = count === 1 ? "one" : "other";
    try {
      if (window.Intl && Intl.PluralRules) {
        form = new Intl.PluralRules(document.documentElement.lang || undefined).select(count);
      }
    } catch (e) {}
    var key = base + "_" + form;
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
    var q = (term || "").trim();
    if (!q) return url;
    var hashAt = url.indexOf("#");
    var base = hashAt >= 0 ? url.slice(0, hashAt) : url;
    var hash = hashAt >= 0 ? url.slice(hashAt) : "";
    if (/[?&]q=/.test(base)) return url;
    return base + (base.indexOf("?") >= 0 ? "&" : "?") + "q=" + encodeURIComponent(q) + hash;
  }

  var SEARCH_ICON = '<svg viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21l-4.3-4.3"/></g></svg>';
  var HISTORY_ICON = '<svg viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><path d="M3 12a9 9 0 1 0 9-9a9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5m4-1v5l4 2"/></g></svg>';
  var PAGE_ICON = '<svg viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"/><path d="M14 2v5a1 1 0 0 0 1 1h5"/></g></svg>';
  var HASH_ICON = '<svg viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 9h16M4 15h16M10 3L8 21m8-18l-2 18"/></svg>';
  var ARROW_ICON = '<svg viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="m9 18l6-6l-6-6"/></svg>';
  var CHEVRON_SEP = '<svg class="sarde-breadcrumb-sep" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="m9 18l6-6l-6-6"/></svg>';
  var COLUMNS_ICON = '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="18" rx="1" fill="none" stroke="currentColor" stroke-width="2"/><rect x="14" y="3" width="7" height="18" rx="1" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
  var LIST_ICON = '<svg viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>';

  // --- Recent searches (localStorage) ---

  function getRecentSearches() {
    try {
      var data = JSON.parse(localStorage.getItem(RECENT_KEY));
      return Array.isArray(data) ? data.slice(0, MAX_RECENTS) : [];
    } catch (e) { return []; }
  }

  function saveRecentSearch(term) {
    try {
      var recents = getRecentSearches().filter(function (r) { return r !== term; });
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
    var recents = getRecentSearches();
    if (recents.length) {
      var header = document.createElement("div");
      header.className = "sarde-search-recent-header";
      var label = document.createElement("span");
      label.textContent = str("recent");
      header.appendChild(label);
      var clearBtn = document.createElement("button");
      clearBtn.type = "button";
      clearBtn.className = "sarde-search-recent-clear";
      clearBtn.textContent = str("clear");
      clearBtn.addEventListener("click", function () { clearRecentSearches(); });
      header.appendChild(clearBtn);
      initial.appendChild(header);

      recents.forEach(function (term) {
        var btn = document.createElement("button");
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
      var fallback = document.createElement("div");
      fallback.className = "sarde-search-initial-fallback";
      fallback.innerHTML = SEARCH_ICON + "<p>" + escapeHTML(str("type_to_search")) + "</p>";
      initial.appendChild(fallback);
    }
  }

  // --- Index loading ---

  function loadIndex() {
    if (dbPromise) return dbPromise;
    // Base language subtag ("pt-BR" -> "pt") names the stemmer module the
    // build emitted for this lane; a missing module (a language without a
    // stemmer) resolves to null and words are matched as written.
    var langBase = (searchLang || "en").toLowerCase().split(/[-_]/)[0];
    // Bokmal and Nynorsk share the Norwegian module.
    if (langBase === "nb" || langBase === "nn") langBase = "no";
    dbPromise = Promise.all([
      import(_base + "/assets/vendor/orama/orama.esm.js"),
      fetch(_base + "/search-index." + (searchLang || "en") + ".json").then(function (r) { return r.json(); }),
      import(_base + "/assets/vendor/orama/stemmers/" + langBase + ".js").catch(function () { return null; })
    ]).then(function (arr) {
      var orama = arr[0], docs = arr[1], langMod = arr[2];
      var stemmer = langMod && langMod.stemmer;
      if (stemmer && langBase === "en") stemmer = consistentStem(stemmer);
      var tokenizer = createTokenizer(searchLang || "en", { stemmer: stemmer, stopwords: langMod && langMod.stopwords });
      var schema = { id: "string", title: "string", url: "string", content: "string", description: "string", section: "enum", tags: "string[]", version: "enum", breadcrumb: "string", kind: "enum", anchor: "string" };
      var db = orama.create({ schema: schema, components: { tokenizer: tokenizer.orama } });
      orama.insertMultiple(db, docs);

      var sectionSet = {};
      var pages = {};
      var headings = [];
      docs.forEach(function (d) {
        if (d.section) sectionSet[d.section] = true;
        if (d.kind === "heading") headings.push(d);
        else pages[d.url] = d;
      });
      availableSections = Object.keys(sectionSet).sort();
      renderFilterChips();

      return { orama: orama, db: db, tokenizer: tokenizer, index: { pages: pages, headings: headings } };
    });
    return dbPromise;
  }

  // --- Section filter chips ---

  function renderFilterChips() {
    if (!filtersEl || filtersRendered || !availableSections.length) return;
    filtersRendered = true;
    clearChildren(filtersEl);

    var allChip = document.createElement("button");
    allChip.type = "button";
    allChip.className = "sarde-search-filter-chip is-active";
    allChip.setAttribute("data-section", "");
    allChip.textContent = str("filter_all");
    allChip.addEventListener("click", function () { setActiveSection(""); });
    filtersEl.appendChild(allChip);

    availableSections.forEach(function (sec) {
      var chip = document.createElement("button");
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
    var term = input.value.trim();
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
    var scrollBottom = results.scrollHeight - results.scrollTop - results.clientHeight;
    if (scrollBottom < 200) {
      appendGroups(lastTerm);
    }
  });

  var debounceId = null;
  var lastTerm = "";
  input.addEventListener("input", function () {
    clearTimeout(debounceId);
    var term = input.value.trim();
    lastTerm = term;
    debounceId = setTimeout(function () { runSearch(term); }, 120);
  });

  input.addEventListener("keydown", function (e) {
    var rows = results.querySelectorAll(".sarde-search-result");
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
      var row = rows[selectedIndex];
      if (!row) return;
      if (row.tagName === "A") {
        var href = row.href;
        close();
        window.location.href = href;
      } else {
        // The "Show N more sections" row expands in place.
        row.click();
      }
    }
  });

  var searchVersion = modal.getAttribute("data-search-version") || "";
  var searchLang = modal.getAttribute("data-search-lang") || "";

  // --- Search ---

  // --- ranking: no DOM below, scored by sarde-benchmark ---
  // Everything from here to "end ranking" reads only its arguments and these
  // constants, so the benchmark runs this exact code outside a browser.

  // High enough to return every hit: the groups, their order and the count
  // are only right when all of a page's hits are in. Scoring is the cost of a
  // query, not the number of hits returned (10,000 hits add a few ms).
  var HIT_LIMIT = 100000;
  // A page that holds every query word as a whole word, not as the start of
  // a longer one, scores this many times higher.
  var EXACT_BOOST = 2;
  // A page whose title contains the query as typed scores this many times
  // higher.
  var TITLE_PHRASE_BOOST = 3;
  // Otherwise, a page whose title has words that begin with the query as
  // typed ("deploy" in "Deployment") scores this many times higher. It covers
  // a query still being typed and words the stemmer splits apart.
  var TITLE_PREFIX_BOOST = 1.5;
  // Otherwise, a page whose title contains every word of a query of two or
  // more words scores this many times higher.
  var TITLE_TERMS_BOOST = 2;
  // Typo matches are looked for only when fewer pages than this match the
  // query as typed, and they are listed after those pages.
  var FUZZY_BELOW = 5;

  // consistentStem wraps the English stemmer so that a word and its "-ment"
  // form share a stem. The stemmer turns a final "y" into "i" ("deploy" and
  // "deploying" become "deploi") but not before "-ment" ("deployment" becomes
  // "deploy"), so a search for "deploy" missed every "deployment". Turning
  // the final "i" of a longer stem back into "y" makes the two agree. The
  // index and the queries must both use the wrapped stemmer.
  function consistentStem(stem) {
    return function (word) {
      var s = stem(word);
      return s.length >= 5 && s.charAt(s.length - 1) === "i" ? s.slice(0, -1) + "y" : s;
    };
  }

  // buildSearchOpts gives the options of one query. filters holds the version
  // and collection the results are limited to; extra sets how words match.
  function buildSearchOpts(term, filters, extra) {
    var opts = {
      term: term,
      properties: ["title", "content", "description", "tags"],
      boost: { title: 5, tags: 2.5, description: 2 },
      limit: HIT_LIMIT,
      offset: 0
    };
    Object.keys(extra || {}).forEach(function (k) { opts[k] = extra[k]; });
    var where = {};
    if (filters && filters.version) where.version = { eq: filters.version };
    if (filters && filters.section) where.section = { eq: filters.section };
    if (Object.keys(where).length) opts.where = where;
    return opts;
  }

  // groupHits turns search hits into one group per page, best page first.
  // A group's score is its best hit, where the page's own document counts
  // double so that a page whose title or description matches leads, plus 0.3
  // of its other hits, so that a page with several matching sections outranks
  // a page with one. Sections are ordered by score. It reads only its
  // arguments, so the ranking can be checked outside a browser.
  function groupHits(hits, pages) {
    var byUrl = {};
    var groups = [];
    hits.forEach(function (h, i) {
      var d = h.document || h;
      var score = typeof h.score === "number" ? h.score : 0;
      var url = (d.url || "").split("#")[0];
      var g = byUrl[url];
      if (!g) {
        g = byUrl[url] = { url: url, page: null, pageMatched: false, sections: [], score: 0, best: 0, pageScore: 0, sum: 0, order: i };
        groups.push(g);
      }
      g.sum += score;
      if (score > g.best) g.best = score;
      if (d.kind === "heading") {
        g.sections.push({ doc: d, score: score, order: i });
      } else {
        g.page = d;
        g.pageMatched = true;
        g.pageScore = score;
      }
    });
    groups.forEach(function (g) {
      if (!g.page) g.page = pages[g.url];
      if (!g.page) {
        // No page document in the index: name the page from a section's
        // breadcrumb, whose last entry is the page title.
        var first = g.sections[0].doc;
        var crumbs = (first.breadcrumb || "").split(" > ");
        var title = crumbs.pop();
        g.page = { url: g.url, title: title || g.url, breadcrumb: crumbs.join(" > "), section: first.section, kind: "page" };
      }
      g.sections.sort(function (a, b) { return (b.score - a.score) || (a.order - b.order); });
      g.score = Math.max(g.best, 2 * g.pageScore) + 0.3 * (g.sum - g.best);
    });
    groups.sort(function (a, b) { return (b.score - a.score) || (a.order - b.order); });
    return groups;
  }

  // Characters that end a word: everything but letters, digits and marks.
  var WORD_BREAK = /[^\p{L}\p{N}\p{M}]+/u;
  // What separates one written name from the next: everything but letters,
  // digits, marks and the three characters that join the parts of a name,
  // as in "var_dump", "box-shadow" and "astro.config.mjs".
  var NAME_BREAK = /[^\p{L}\p{N}\p{M}_.\-]+/u;
  var NAME_EDGES = /^[_.\-]+|[_.\-]+$/g;
  // The middle dot inside a word, as in the Catalan "instal(dot)lacio". It is
  // part of the spelling, not a break between two words.
  var MIDDLE_DOT = /(\p{L})\u00b7(?=\p{L})/gu;
  var LATIN = /\p{Script=Latin}/u;
  var MARKS = /\p{M}/gu;
  // Scripts written without spaces between words. Text in them is split by
  // Intl.Segmenter, and a query of two characters is a whole word.
  var UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
  // Latin letters that Unicode does not decompose into a letter and an accent.
  var UNDECOMPOSED = {
    "\u0142": "l", "\u00f8": "o", "\u0111": "d", "\u00f0": "d", "\u0127": "h", "\u0131": "i",
    "\u0140": "l", "\u00df": "ss", "\u00e6": "ae", "\u0153": "oe", "\u00fe": "th"
  };
  var UNDECOMPOSED_PATTERN = /[\u0142\u00f8\u0111\u00f0\u0127\u0131\u0140\u00df\u00e6\u0153\u00fe]/g;
  // A query word shorter than this does not match with a typo or with two
  // letters swapped: one change in a short word gives another word.
  var MIN_FUZZY_LENGTH = 4;
  // The most swapped-letter spellings tried for one query.
  var MAX_SWAPS = 24;
  // The most pages the search inside titles adds.
  var MAX_INFIX = 50;

  // foldAccents removes the accents of a lower-case word in Latin script, so
  // that "cafe" finds a page that spells it with an accent. Words in other scripts
  // are returned unchanged: there a combining mark makes a different letter.
  function foldAccents(word) {
    if (!LATIN.test(word)) return word;
    return word.normalize("NFD").replace(MARKS, "")
      .replace(UNDECOMPOSED_PATTERN, function (letter) { return UNDECOMPOSED[letter]; })
      .normalize("NFC");
  }

  // createTokenizer makes the tokenizer that pages and queries both go
  // through, for any language. language holds the stemmer and the stop words
  // of the language when Sarde ships them.
  //
  // A name such as "var_dump" or "box-shadow" is indexed as its words and
  // also whole. A query for "dump" finds it, and a query for the name finds
  // the pages that hold the name, not every page that says "var".
  //
  // A word is indexed in up to two forms: stemmed after its accents are
  // removed, and stemmed as written with the accents removed afterwards. A
  // stemmer knows an ending such as the Spanish "-cion" only with its accent,
  // so the second form keeps "informacion" (with the accent) next to
  // "informar", and the first lets a query typed without the accent find it.
  function createTokenizer(lang, language) {
    language = language || {};
    var stemmer = language.stemmer;
    var stopwords = new Set(language.stopwords || []);
    var formsCache = new Map();
    var foldCache = new Map();
    var segmenter = null;
    try {
      segmenter = new Intl.Segmenter(lang || undefined, { granularity: "word" });
    } catch (e) {
      // No Intl.Segmenter, or a language tag it rejects: words are split on
      // spaces and punctuation alone.
    }

    // True while a query is being tokenized (see asQuery).
    var forQuery = false;

    // split returns the lower-case words of text, in order. names says what
    // a name made of several words, such as "var_dump", gives: "parts" its
    // words, "both" its words and then the name, "whole" the name alone.
    function split(text, names) {
      var lower = text.toLowerCase().replace(MIDDLE_DOT, "$1");
      var parts = [lower];
      if (segmenter && UNSPACED.test(lower)) {
        parts = [];
        var it = segmenter.segment(lower)[Symbol.iterator]();
        for (var step = it.next(); !step.done; step = it.next()) {
          if (step.value.isWordLike) parts.push(step.value.segment);
        }
      }
      var words = [];
      parts.forEach(function (part) {
        part.split(NAME_BREAK).forEach(function (name) {
          name = name.replace(NAME_EDGES, "");
          if (!name) return;
          var inName = name.split(WORD_BREAK).filter(Boolean);
          var isName = inName.length > 1;
          if (!isName || names !== "whole") inName.forEach(function (word) { words.push(word); });
          if (isName && names !== "parts") words.push(name);
        });
      });
      return words;
    }

    // forms returns the one or two forms a word is indexed in. The first is
    // the one title comparisons use. A name of several words has one form,
    // as written: its words are stemmed on their own.
    function forms(word) {
      var f = formsCache.get(word);
      if (f) return f;
      var folded = foldAccents(word);
      if (WORD_BREAK.test(word)) {
        f = [folded];
        formsCache.set(word, f);
        return f;
      }
      f = [stemmer ? stemmer(folded) : folded];
      if (stemmer && folded !== word) {
        var other = foldAccents(stemmer(word));
        if (other && other !== f[0]) f.push(other);
      }
      if (!f[0]) f = f.slice(1);
      formsCache.set(word, f);
      return f;
    }

    function tokenize(text) {
      if (typeof text !== "string") return [text];
      var tokens = new Set();
      split(text, forQuery ? "whole" : "both").forEach(function (word) {
        if (stopwords.has(word)) return;
        forms(word).forEach(function (form) { tokens.add(form); });
      });
      return Array.from(tokens);
    }

    return {
      // What Orama takes as its tokenizer. It accepts only the names of the
      // languages it knows; the name is not used by tokenize.
      orama: { language: "english", normalizationCache: new Map(), tokenize: tokenize },
      // asQuery runs search, a function that starts an Orama search, with
      // the query tokenized as a query: a name in it stands for itself and
      // not also for its words, so "max_content_length" does not bring every
      // page that says "content". Orama tokenizes the query before search
      // returns.
      asQuery: function (search) {
        forQuery = true;
        try {
          return search();
        } finally {
          forQuery = false;
        }
      },
      // words gives the first form of every word of text, in order, stop
      // words included: the words a title and a query are compared by.
      words: function (text) {
        var out = [];
        split(text || "", "parts").forEach(function (word) {
          var f = forms(word);
          if (f.length) out.push(f[0]);
        });
        return out;
      },
      // fold gives text in lower case without accents, its words separated by
      // single spaces and not stemmed.
      fold: function (text) {
        var folded = foldCache.get(text);
        if (folded === undefined) {
          folded = split(text || "", "parts").map(foldAccents).join(" ");
          foldCache.set(text, folded);
        }
        return folded;
      }
    };
  }

  // rankGroups re-scores page groups by how closely they match the query as
  // typed, then orders them. exactUrls holds the pages with every query word
  // as a whole word. The title tests use the query before stop words are
  // dropped, which is what finds a page titled "x is not a function".
  function rankGroups(groups, exactUrls, query, tokenizer) {
    var words = tokenizer.words(query);
    var phrase = words.join(" ");
    var typed = tokenizer.fold(query);
    groups.forEach(function (g) {
      var factor = exactUrls[g.url] ? EXACT_BOOST : 1;
      var titleWords = tokenizer.words(g.page.title);
      if (phrase && (" " + titleWords.join(" ") + " ").indexOf(" " + phrase + " ") !== -1) {
        factor *= TITLE_PHRASE_BOOST;
      } else if (typed && (" " + tokenizer.fold(g.page.title)).indexOf(" " + typed) !== -1) {
        factor *= TITLE_PREFIX_BOOST;
      } else if (words.length > 1) {
        var inTitle = {};
        titleWords.forEach(function (w) { inTitle[w] = true; });
        if (words.every(function (w) { return inTitle[w] === true; })) factor *= TITLE_TERMS_BOOST;
      }
      g.score *= factor;
    });
    groups.sort(function (a, b) { return (b.score - a.score) || (a.order - b.order); });
    return groups;
  }

  function passesFilters(doc, filters) {
    if (filters && filters.version && doc.version !== filters.version) return false;
    if (filters && filters.section && doc.section !== filters.section) return false;
    return true;
  }

  function emptyGroup(url, page, order) {
    return { url: url, page: page, pageMatched: false, sections: [], score: 0, best: 0, pageScore: 0, sum: 0, order: order };
  }

  // titleMatches returns a group for each page whose title contains the query
  // as typed, shortest title first, leaving out the pages in seen. The search
  // engine drops stop words, so a query made only of them, such as "for of",
  // finds nothing there; the titles are the one place left to look.
  function titleMatches(query, pages, filters, seen, tokenizer) {
    var phrase = tokenizer.words(query).join(" ");
    if (!phrase) return [];
    var found = [];
    Object.keys(pages).forEach(function (url) {
      var d = pages[url];
      if (seen[url] || !passesFilters(d, filters)) return;
      var title = tokenizer.words(d.title).join(" ");
      if ((" " + title + " ").indexOf(" " + phrase + " ") === -1) return;
      var g = emptyGroup(url, d, title.length);
      g.pageMatched = true;
      found.push(g);
    });
    found.sort(function (a, b) { return (a.order - b.order) || (a.url < b.url ? -1 : 1); });
    return found;
  }

  // infixMatches returns a group for each page that has the query inside a
  // word of its title or of one of its headings, such as "leiste" in the
  // German "Seitenleiste", leaving out the pages in seen. The search engine
  // matches whole words and their beginnings only. Pages matched by their own
  // title come first, shortest title first.
  function infixMatches(query, index, filters, seen, tokenizer) {
    var needle = tokenizer.fold(query);
    var minLength = UNSPACED.test(needle) ? 2 : MIN_FUZZY_LENGTH;
    if (Array.from(needle).length < minLength) return [];
    var byUrl = {};
    var found = [];
    function groupFor(url) {
      if (seen[url] || !index.pages[url]) return null;
      if (!byUrl[url]) {
        byUrl[url] = emptyGroup(url, index.pages[url], 1e9);
        found.push(byUrl[url]);
      }
      return byUrl[url];
    }
    Object.keys(index.pages).forEach(function (url) {
      var d = index.pages[url];
      if (!passesFilters(d, filters)) return;
      var title = tokenizer.fold(d.title);
      if (title.indexOf(needle) === -1) return;
      var g = groupFor(url);
      if (g) { g.pageMatched = true; g.order = title.length; }
    });
    index.headings.forEach(function (d, i) {
      if (!passesFilters(d, filters)) return;
      if (tokenizer.fold(d.title).indexOf(needle) === -1) return;
      var g = groupFor((d.url || "").split("#")[0]);
      if (g) g.sections.push({ doc: d, score: 0, order: i });
    });
    found.sort(function (a, b) { return (a.order - b.order) || (a.url < b.url ? -1 : 1); });
    return found.slice(0, MAX_INFIX);
  }

  // longWords reports whether the query has a word long enough to be matched
  // with a typo.
  function longWords(term) {
    return term.trim().split(/\s+/).some(function (word) { return Array.from(word).length >= MIN_FUZZY_LENGTH; });
  }

  // swapVariants returns the query with two neighbouring letters of one word
  // swapped, once for each pair, for the words long enough to be mistyped
  // that way: "sidebra" gives "isdebra", "sdiebra" ... "sidebar".
  function swapVariants(term) {
    var words = term.trim().split(/\s+/);
    var variants = [];
    words.forEach(function (word, at) {
      var letters = Array.from(word);
      if (letters.length < MIN_FUZZY_LENGTH) return;
      for (var i = 0; i < letters.length - 1 && variants.length < MAX_SWAPS; i++) {
        if (letters[i] === letters[i + 1]) continue;
        var swapped = letters.slice();
        swapped[i] = letters[i + 1];
        swapped[i + 1] = letters[i];
        var copy = words.slice();
        copy[at] = swapped.join("");
        variants.push(copy.join(" "));
      }
    });
    return variants;
  }

  // searchPages runs a search and resolves to its page groups, best first.
  // index holds the page documents by URL (pages) and the heading documents
  // (headings). Two queries always run: a broad one (whole words and word
  // beginnings, any query word), which gives the pages and their base
  // scores, and a strict one (whole words, every query word), which says
  // which pages rankGroups boosts. Orama's "exact" option also requires the
  // page text to hold the query words in the letter case of the query, at
  // ASCII word boundaries: "cors" does not count on a page that only writes
  // "CORS", and a word that starts or ends with an accented letter never
  // counts. Those pages are still found; they miss this one boost. When the broad one finds few pages, more
  // sources are added after them, in this order: pages whose title contains
  // the query as typed, pages with the query inside a word of a title or a
  // heading, pages that spell a name of the query as separate words, then,
  // marked fuzzy, the pages of a query that allows one typo
  // and of the query with two neighbouring letters swapped.
  function searchPages(orama, db, term, index, tokenizer, filters) {
    function run(text, extra) {
      var started = tokenizer.asQuery(function () { return orama.search(db, buildSearchOpts(text, filters, extra)); });
      return Promise.resolve(started).then(function (res) {
        return groupHits(res && res.hits ? res.hits : [], index.pages);
      });
    }
    return Promise.all([
      run(term, { tolerance: 0 }),
      run(term, { exact: true, tolerance: 0, threshold: 0 })
    ]).then(function (found) {
      var exactUrls = {};
      found[1].forEach(function (g) { exactUrls[g.url] = true; });
      var groups = rankGroups(found[0], exactUrls, term, tokenizer);
      if (groups.length >= FUZZY_BELOW) return groups;

      var seen = {};
      groups.forEach(function (g) { seen[g.url] = true; });
      function add(more, fuzzy) {
        more.forEach(function (g) {
          if (seen[g.url]) return;
          seen[g.url] = true;
          if (fuzzy) g.fuzzy = true;
          groups.push(g);
        });
      }
      add(titleMatches(term, index.pages, filters, seen, tokenizer), false);
      add(infixMatches(term, index, filters, seen, tokenizer), false);
      // A name written apart: "client-side" also finds "client side".
      var apart = term.replace(/[_.\-]+/g, " ");
      var more = apart === term ? Promise.resolve([]) : run(apart, { tolerance: 0, threshold: 0 });

      return more.then(function (spelledApart) {
        add(spelledApart, false);
        if (!longWords(term)) return groups;
        return run(term, { tolerance: 1 });
      }).then(function (fuzzy) {
        if (fuzzy === groups) return groups;
        add(fuzzy, true);
        if (groups.length >= FUZZY_BELOW) return groups;
        var allWords = { tolerance: 0, threshold: 0 };
        return Promise.all(swapVariants(term).map(function (variant) { return run(variant, allWords); })).then(function (lists) {
          lists.forEach(function (list) { add(list, true); });
          return groups;
        });
      });
    });
  }
  // --- end ranking ---

  function showMinLengthMessage() {
    if (!initial) return;
    clearChildren(initial);
    var msg = document.createElement("div");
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
    loadIndex().then(function (ctx) {
      var filters = { version: searchVersion, section: activeSection };
      return searchPages(ctx.orama, ctx.db, term, ctx.index, ctx.tokenizer, filters);
    }).then(function (groups) {
      // A slower, older query must not replace the results of a newer one.
      if (term !== lastTerm) return;
      resetResults();
      currentGroups = groups;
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
    var existing = empty.querySelector(".sarde-search-empty-action");
    if (existing) existing.remove();
  }

  function showEmpty() {
    if (!empty) return;
    results.hidden = true;
    cleanupEmptyAction();
    if (activeSection && emptyTips) {
      var action = document.createElement("button");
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
    var div = document.createElement("div");
    div.textContent = s;
    return div.innerHTML;
  }

  function highlight(text, term) {
    if (!term) return escapeHTML(text);
    var escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    var re = new RegExp("(" + escaped + ")", "gi");
    return escapeHTML(text).replace(re, "<mark>$1</mark>");
  }

  function snippet(content, term, maxLen) {
    if (!content) return "";
    maxLen = maxLen || 120;
    var lower = content.toLowerCase();
    var tLower = term.toLowerCase();
    var idx = lower.indexOf(tLower);
    var text;
    if (idx === -1) {
      text = content.length > maxLen ? content.slice(0, maxLen) + "..." : content;
    } else {
      var start = Math.max(0, idx - Math.floor(maxLen / 2));
      var end = Math.min(content.length, start + maxLen);
      text = (start > 0 ? "..." : "") + content.slice(start, end) + (end < content.length ? "..." : "");
    }
    return highlight(text, term);
  }

  function countMatches(content, term) {
    if (!content || !term) return 0;
    var escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    var m = content.match(new RegExp(escaped, "gi"));
    return m ? m.length : 0;
  }

  function extractSnippets(content, term, windowLen, maxSnippets) {
    if (!content || !term) return [];
    windowLen = windowLen || 100;
    maxSnippets = maxSnippets || 5;
    var escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    var re = new RegExp(escaped, "gi");
    var match;
    var windows = [];
    while ((match = re.exec(content)) !== null) {
      var s = Math.max(0, match.index - Math.floor(windowLen / 2));
      var e = Math.min(content.length, s + windowLen);
      windows.push([s, e]);
    }
    if (!windows.length) return [];
    var merged = [windows[0]];
    for (var i = 1; i < windows.length; i++) {
      var last = merged[merged.length - 1];
      if (windows[i][0] <= last[1]) {
        last[1] = Math.max(last[1], windows[i][1]);
      } else {
        merged.push(windows[i]);
      }
    }
    if (merged.length > maxSnippets) merged = merged.slice(0, maxSnippets);
    return merged.map(function (w) {
      var text = (w[0] > 0 ? "..." : "") + content.slice(w[0], w[1]) + (w[1] < content.length ? "..." : "");
      return { text: text, startIdx: w[0] };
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

    var count = currentGroups.length;
    var header = document.createElement("li");
    header.className = "sarde-search-results-header";
    header.textContent = plural("results_count", count, { count: count, term: term });
    results.appendChild(header);

    appendGroups(term);
  }

  // appendGroups adds the next batch of page groups to the list.
  function appendGroups(term) {
    var end = Math.min(renderedGroups + GROUPS_PER_BATCH, currentGroups.length);
    for (var i = renderedGroups; i < end; i++) {
      var g = currentGroups[i];
      if (isFullMode) {
        results.appendChild(buildCompactResultItem(g, term));
        continue;
      }
      results.appendChild(buildResultItem(g.page, term, g, false));
      g.sections.slice(0, SECTIONS_SHOWN).forEach(function (s) {
        results.appendChild(buildResultItem(s.doc, term, g, true));
      });
      if (g.sections.length > SECTIONS_SHOWN) {
        results.appendChild(buildMoreItem(g, term));
      }
    }
    renderedGroups = end;
  }

  function containsTerm(text, term) {
    return !!text && !!term && text.toLowerCase().indexOf(term.toLowerCase()) !== -1;
  }

  // buildResultItem builds the row of a page (isSection false) or of one of
  // its matching sections.
  function buildResultItem(d, term, group, isSection) {
    var li = document.createElement("li");
    var a = document.createElement("a");
    a.className = "sarde-search-result" + (isSection ? " is-section" : "");
    a.href = withQuery(d.url, term) || "#";
    rowData.set(a, { group: group, doc: d });

    var icon = document.createElement("span");
    icon.className = "sarde-search-result-icon";
    icon.innerHTML = isSection ? HASH_ICON : PAGE_ICON;
    a.appendChild(icon);

    var contentDiv = document.createElement("div");
    contentDiv.className = "sarde-search-result-content";

    var title = document.createElement("div");
    title.className = "sarde-search-result-title";
    title.innerHTML = highlight(d.title || d.url || "", term);
    contentDiv.appendChild(title);

    var bc = isSection ? "" : (d.breadcrumb || d.section || "");
    if (bc) {
      var breadcrumb = document.createElement("div");
      breadcrumb.className = "sarde-search-result-breadcrumb";
      var parts = bc.split(" > ");
      var bcHTML = parts.map(function (p) { return highlight(p, term); }).join(CHEVRON_SEP);
      breadcrumb.innerHTML = bcHTML;
      contentDiv.appendChild(breadcrumb);
    }

    // A page row above its sections shows an excerpt only when the page's
    // own text holds the term: the section rows carry the other snippets.
    var excerptHTML = "";
    if (isSection || !group.sections.length) {
      if (d.content) excerptHTML = snippet(d.content, term);
      else if (d.description) excerptHTML = highlight(d.description, term);
    } else if (containsTerm(d.content, term)) {
      excerptHTML = snippet(d.content, term);
    } else if (containsTerm(d.description, term)) {
      excerptHTML = highlight(d.description, term);
    }
    if (excerptHTML) {
      var exc = document.createElement("div");
      exc.className = "sarde-search-result-excerpt";
      exc.innerHTML = excerptHTML;
      contentDiv.appendChild(exc);
    }

    a.appendChild(contentDiv);

    var arrow = document.createElement("span");
    arrow.className = "sarde-search-result-arrow";
    arrow.innerHTML = ARROW_ICON;
    a.appendChild(arrow);

    li.appendChild(a);
    return li;
  }

  // buildMoreItem builds the row that stands for a page's sections past the
  // first SECTIONS_SHOWN. Activating it puts those sections in its place.
  function buildMoreItem(group, term) {
    var rest = group.sections.slice(SECTIONS_SHOWN);
    var li = document.createElement("li");
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "sarde-search-result is-more";
    btn.textContent = plural("more_sections", rest.length, { count: rest.length });
    btn.addEventListener("click", function () {
      var wasSelected = btn.classList.contains("is-selected");
      rest.forEach(function (s) {
        results.insertBefore(buildResultItem(s.doc, term, group, true), li);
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
    var links = results.querySelectorAll(".sarde-search-result");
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
    var li = document.createElement("li");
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
    var iconEl = modeToggleBtn.querySelector("svg");
    var labelEl = modeToggleBtn.querySelector(".sarde-search-mode-label");
    if (iconEl) iconEl.outerHTML = COLUMNS_ICON;
    if (labelEl) labelEl.textContent = str("full_search");
    modeToggleBtn.setAttribute("aria-label", str("switch_full_search"));
  }

  function setFullMode(enabled) {
    isFullMode = enabled;
    if (panel) panel.classList.toggle("is-full-mode", enabled);

    if (modeToggleBtn) {
      var iconEl = modeToggleBtn.querySelector("svg");
      var labelEl = modeToggleBtn.querySelector(".sarde-search-mode-label");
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

  // groupMatchCount counts the exact matches of term in a page's own text
  // and in its matching sections.
  function groupMatchCount(group, term) {
    var n = countMatches(group.page.content || "", term);
    group.sections.forEach(function (s) { n += countMatches(s.doc.content || "", term); });
    return n;
  }

  function groupHasContent(group) {
    if (group.page.content) return true;
    return group.sections.some(function (s) { return !!s.doc.content; });
  }

  // buildCompactResultItem builds a page's row for the full mode list. Its
  // sections are shown in the preview pane.
  function buildCompactResultItem(group, term) {
    var d = group.page;
    var li = document.createElement("li");
    var a = document.createElement("a");
    a.className = "sarde-search-result is-compact";
    a.href = withQuery(d.url, term) || "#";
    rowData.set(a, { group: group, doc: d });
    a.addEventListener("click", function (e) {
      if (isFullMode) {
        e.preventDefault();
        var allItems = results.querySelectorAll(".sarde-search-result");
        for (var i = 0; i < allItems.length; i++) {
          if (allItems[i] === a) { selectedIndex = i; break; }
        }
        updateSelection();
      }
    });

    var contentDiv = document.createElement("div");
    contentDiv.className = "sarde-search-result-content";

    var titleRow = document.createElement("div");
    titleRow.className = "sarde-search-compact-title-row";
    var titleEl = document.createElement("span");
    titleEl.className = "sarde-search-result-title";
    titleEl.innerHTML = highlight(d.title || d.url || "", term);
    titleRow.appendChild(titleEl);
    var mc = groupMatchCount(group, term);
    if (mc > 0) {
      var badge = document.createElement("span");
      badge.className = "sarde-search-compact-badge";
      badge.textContent = mc;
      titleRow.appendChild(badge);
    } else if (groupHasContent(group)) {
      var fuzzBadge = document.createElement("span");
      fuzzBadge.className = "sarde-search-compact-badge sarde-search-compact-badge--fuzzy";
      fuzzBadge.textContent = "~";
      fuzzBadge.title = str("fuzzy_match");
      titleRow.appendChild(fuzzBadge);
    }
    contentDiv.appendChild(titleRow);

    var metaRow = document.createElement("div");
    metaRow.className = "sarde-search-compact-meta";
    var pathEl = document.createElement("span");
    pathEl.className = "sarde-search-result-compact-path";
    pathEl.textContent = d.url || "";
    metaRow.appendChild(pathEl);
    if (d.section) {
      var secEl = document.createElement("span");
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
    var snippets = extractSnippets(content || "", term, 100, max);
    snippets.forEach(function (s, i) {
      if (i > 0) {
        var sep = document.createElement("div");
        sep.className = "sarde-search-preview-snippet-sep";
        sep.textContent = "...";
        parent.appendChild(sep);
      }
      var snipEl = document.createElement("div");
      snipEl.className = "sarde-search-preview-snippet";
      snipEl.innerHTML = highlight(s.text, term);
      parent.appendChild(snipEl);
    });
    return snippets.length > 0;
  }

  // updatePreview fills the full mode preview pane for the selected page:
  // the page's own matches, then each matching section with its snippets.
  function updatePreview(index) {
    if (!previewEl || !isFullMode) return;
    var row = results.querySelectorAll(".sarde-search-result")[index];
    var data = row && rowData.get(row);
    if (!data) { clearPreview(); return; }
    var group = data.group;
    var doc = group.page;
    previewEl.removeAttribute("hidden");
    clearChildren(previewEl);

    var headerEl = document.createElement("div");
    headerEl.className = "sarde-search-preview-header";
    var headerLabel = document.createElement("span");
    headerLabel.textContent = str("preview");
    headerEl.appendChild(headerLabel);
    if (doc.url) {
      var openHref = withQuery(doc.url, lastTerm);
      var openLink = document.createElement("a");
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

    var pathEl = document.createElement("div");
    pathEl.className = "sarde-search-preview-path";
    pathEl.textContent = doc.url || "";
    previewEl.appendChild(pathEl);

    var bc = doc.breadcrumb || doc.section || "";
    if (bc) {
      var bcEl = document.createElement("div");
      bcEl.className = "sarde-search-preview-breadcrumb";
      var parts = bc.split(" > ");
      bcEl.innerHTML = parts.map(function (p) { return highlight(p, lastTerm); }).join(CHEVRON_SEP);
      previewEl.appendChild(bcEl);
    }

    var titleEl = document.createElement("div");
    titleEl.className = "sarde-search-preview-title";
    titleEl.innerHTML = highlight(doc.title || doc.url || "", lastTerm);
    previewEl.appendChild(titleEl);

    var tags = doc.tags;
    if (tags && tags.length) {
      var tagsEl = document.createElement("div");
      tagsEl.className = "sarde-search-preview-tags";
      tags.forEach(function (tag) {
        var pill = document.createElement("span");
        pill.className = "sarde-search-preview-tag";
        pill.innerHTML = highlight(tag, lastTerm);
        tagsEl.appendChild(pill);
      });
      previewEl.appendChild(tagsEl);
    }

    var mc = groupMatchCount(group, lastTerm);
    if (mc > 0) {
      var mcEl = document.createElement("div");
      mcEl.className = "sarde-search-preview-match-count";
      mcEl.textContent = plural("matches_in_page", mc, { count: mc });
      previewEl.appendChild(mcEl);
    }

    var pageSnippets = document.createElement("div");
    pageSnippets.className = "sarde-search-preview-snippets";
    var hasPageSnippets = appendSnippets(pageSnippets, doc.content, lastTerm, 5);
    if (hasPageSnippets) previewEl.appendChild(pageSnippets);

    if (group.sections.length) {
      var hdSection = document.createElement("div");
      hdSection.className = "sarde-search-preview-headings";
      var hdLabel = document.createElement("div");
      hdLabel.className = "sarde-search-preview-headings-label";
      hdLabel.textContent = str("matching_sections");
      hdSection.appendChild(hdLabel);
      group.sections.forEach(function (s) {
        var hd = s.doc;
        var hdHref = withQuery(hd.url, lastTerm);
        var link = document.createElement("a");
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
    var content = doc.content || "";
    if (content) {
      var fallbackEl = document.createElement("div");
      fallbackEl.className = "sarde-search-preview-excerpt";
      fallbackEl.textContent = content.length > 300 ? content.slice(0, 300) + "..." : content;
      previewEl.appendChild(fallbackEl);
    } else if (doc.description) {
      var descEl = document.createElement("div");
      descEl.className = "sarde-search-preview-excerpt";
      descEl.innerHTML = highlight(doc.description, lastTerm);
      previewEl.appendChild(descEl);
    } else {
      var emptyEl = document.createElement("div");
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
