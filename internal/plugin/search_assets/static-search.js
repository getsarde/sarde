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
  // The tokenizer of the loaded index. Results are highlighted with it.
  let activeTokenizer = null;
  // The highlighted parts of the texts shown for one query (see spansOf).
  let spanCache = new Map();
  let spanCacheTerm = "";
  const _base = ((window.__SARDE__ && window.__SARDE__.basePath) || "/").replace(/\/$/, "");
  let selectedIndex = -1;
  let debounceId = null;
  let lastTerm = "";
  const searchVersion = modal.getAttribute("data-search-version") || "";
  const searchLang = modal.getAttribute("data-search-lang") || "";
  // One group per page that matched, best page first (see groupHits), and
  // how many of them are in the list so far.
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

  function loadIndex() {
    if (dbPromise) return dbPromise;
    // A language without a stemmer module is not requested at all (a failed
    // import logs a 404 even when caught): words are matched as written.
    const langBase = stemmerModule(searchLang || "en", searchCfg.stemmers);
    dbPromise = Promise.all([
      import(_base + "/assets/vendor/orama/orama.esm.js"),
      fetch(_base + "/search-index." + (searchLang || "en") + ".json").then(function (r) { return r.json(); }),
      langBase
        ? import(_base + "/assets/vendor/orama/stemmers/" + langBase + ".js").catch(function () { return null; })
        : null
    ]).then(function (arr) {
      const orama = arr[0], docs = arr[1], langMod = arr[2];
      let stemmer = langMod && langMod.stemmer;
      if (stemmer && langBase === "en") stemmer = consistentStem(stemmer);
      const tokenizer = createTokenizer(searchLang || "en", { stemmer: stemmer, stopwords: langMod && langMod.stopwords });
      activeTokenizer = tokenizer;

      const sectionSet = {};
      const pages = {};
      const headings = [];
      docs.forEach(function (d) {
        if (d.section) sectionSet[d.section] = true;
        if (d.kind === "heading") headings.push(d);
        else pages[d.url] = d;
      });
      availableSections = Object.keys(sectionSet).sort();
      renderFilterChips();

      return createOramaEngine(orama, tokenizer, docs).then(function (engine) {
        return { engine: engine, tokenizer: tokenizer, index: { pages: pages, headings: headings } };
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

  // --- ranking: no DOM below, scored by sarde-benchmark ---
  // Everything from here to "end ranking" reads only its arguments and these
  // constants, so the benchmark runs this exact code outside a browser.

  // The fields of a document that are searched, and how many times more a
  // match in a field counts than a match in the text.
  const SEARCH_FIELDS = ["title", "content", "description", "tags"];
  const FIELD_BOOST = { title: 5, tags: 2.5, description: 2 };
  // A page that holds every query word as a whole word, not as the start of
  // a longer one, scores this many times higher.
  const EXACT_BOOST = 2;
  // A page whose title contains the query as typed scores this many times
  // higher.
  const TITLE_PHRASE_BOOST = 3;
  // Otherwise, a page whose title has words that begin with the query as
  // typed ("deploy" in "Deployment") scores this many times higher. It covers
  // a query still being typed and words the stemmer splits apart.
  const TITLE_PREFIX_BOOST = 1.5;
  // Otherwise, a page whose title contains every word of a query of two or
  // more words scores this many times higher.
  const TITLE_TERMS_BOOST = 2;
  // A page whose title has every query word, and whose URL is the beginning
  // of the URL of another page found, scores this many times higher: the
  // guide to a subject comes before the shorter pages filed under it. A
  // chapter index that only lists its pages is not titled with the query
  // and gets nothing.
  const PARENT_BOOST = 1.5;
  // Typo matches are looked for only when fewer pages than this match the
  // query as typed, and they are listed after those pages.
  const FUZZY_BELOW = 5;
  // A query of more words than this (stop words not counted) is not ranked
  // by the words each page holds: that takes one more search per word.
  const MAX_COVERAGE_TERMS = 5;
  // The words of a query are next to each other in a text when the shortest
  // stretch that holds them all is at most this many characters longer, for
  // each gap between two words, than the query as typed.
  const NEAR_SLACK = 16;
  // The words of a query are close together in a text when the shortest
  // stretch that holds them all is at most this many characters, the length
  // of a snippet: one snippet shows them all.
  const CLOSE_STRETCH = 120;
  // The most places of a text that one snippet quotes, when the words of the
  // query are too far apart to be shown in one.
  const SNIPPET_PARTS = 3;
  // The most documents whose text is read to see how close together the
  // words of a query are, taken from the best pages first.
  const NEAR_SCAN = 400;
  // The most documents whose text is read for the query as typed (see
  // phrasePattern), taken from the best pages first.
  const PHRASE_SCAN = 5000;

  // stemmerModule names the stemmer module of a site language: its base
  // subtag ("pt-BR" -> "pt"), with Bokmal and Nynorsk sharing the Norwegian
  // module, as searchLangBase does in the build. `available` is the build's
  // list of modules that exist (pluginConfig.search.stemmers); a language
  // outside it has none and gives "". A page without the list predates it,
  // and the name is given for the import to be attempted.
  function stemmerModule(lang, available) {
    let base = lang.toLowerCase().split(/[-_]/)[0];
    if (base === "nb" || base === "nn") base = "no";
    if (Array.isArray(available) && available.indexOf(base) === -1) return "";
    return base;
  }

  // consistentStem wraps the English stemmer so that a word and its "-ment"
  // form share a stem. The stemmer turns a final "y" into "i" ("deploy" and
  // "deploying" become "deploi") but not before "-ment" ("deployment" becomes
  // "deploy"), so a search for "deploy" missed every "deployment". Turning
  // the final "i" of a longer stem back into "y" makes the two agree. The
  // index and the queries must both use the wrapped stemmer.
  function consistentStem(stem) {
    return function (word) {
      const s = stem(word);
      return s.length >= 5 && s.charAt(s.length - 1) === "i" ? s.slice(0, -1) + "y" : s;
    };
  }

  // createOramaEngine indexes docs with Orama and resolves to the search
  // engine: the one object the ranking code searches through. Every call to
  // Orama is in this function, so another engine can take its place by
  // offering the same search.
  //
  //   engine.search(query, { words, whole, typos, filters })
  //
  // resolves to the hits of query, each { document, score }, best first.
  //   words    "any" (the default) for the documents that have one of the
  //            query words, "all" for those that have every one of them.
  //   whole    true for whole words only; otherwise a document word that
  //            begins with a query word matches too.
  //   typos    1 to also match a word one letter away; 0, the default, not.
  //   filters  the version and the collection the hits are limited to.
  // The query is tokenized as a query (see the tokenizer's tokenize).
  //
  // Whole words use Orama's "exact" option, which keeps the documents that
  // have each token of the query as a token of their own. Tokens are in lower
  // case, without accents and stemmed, so that is a whole word in any letter
  // case, any script and any of its forms: "cors" counts on a page that
  // writes "CORS", and "deploy" on one that says "deploying". The search term
  // is left empty for it, because given a term, Orama also tests the text of
  // each document against it with a regular expression, in the letter case
  // of the query and at ASCII word boundaries. Given none, it still asks the
  // tokenizer for the tokens of the term, and gets those of the query. Both
  // are how the vendored Orama 3.1.18 behaves; the runtime tests check them.
  function createOramaEngine(orama, tokenizer, docs) {
    // True while Orama tokenizes a query. Orama tokenizes it before its
    // search function returns.
    let forQuery = false;
    // The tokens of the query of a whole-word search.
    let forced = null;
    const db = orama.create({
      schema: { id: "string", title: "string", url: "string", content: "string", description: "string", section: "enum", tags: "string[]", version: "enum", breadcrumb: "string", kind: "enum", anchor: "string" },
      // Orama accepts only the names of the languages it knows; the name is
      // not used by tokenize.
      components: {
        tokenizer: {
          language: "english",
          normalizationCache: new Map(),
          tokenize: function (text) {
            if (forced && text === "") return forced;
            return tokenizer.tokenize(text, forQuery);
          }
        }
      }
    });

    // Every hit is asked for: the groups, their order and the count are only
    // right when all of a page's hits are in. The limit is the number of
    // documents and no more, because Orama prepares a list of that length
    // for each search: a limit of 100,000 took 5 ms a search on a site of
    // 127 documents, and a query runs several searches.
    const limit = Math.max(1, docs.length);

    function options(term, how) {
      const opts = {
        term: term,
        properties: SEARCH_FIELDS.slice(),
        boost: Object.assign({}, FIELD_BOOST),
        limit: limit,
        offset: 0,
        tolerance: how.typos ? 1 : 0
      };
      if (how.whole) opts.exact = true;
      if (how.words === "all") opts.threshold = 0;
      const where = {};
      if (how.filters && how.filters.version) where.version = { eq: how.filters.version };
      if (how.filters && how.filters.section) where.section = { eq: how.filters.section };
      if (Object.keys(where).length) opts.where = where;
      return opts;
    }

    const engine = {
      name: "orama",
      search: function (query, how) {
        how = how || {};
        let started = null;
        forQuery = true;
        try {
          if (!how.whole) {
            started = orama.search(db, options(query, how));
          } else {
            // A query with no token, as when it holds only stop words, has
            // no whole word to look for.
            const tokens = tokenizer.tokenize(query, true);
            if (tokens.length) {
              forced = tokens;
              started = orama.search(db, options("", how));
            }
          }
        } finally {
          forced = null;
          forQuery = false;
        }
        return Promise.resolve(started).then(function (res) { return res && res.hits ? res.hits : []; });
      }
    };
    return Promise.resolve(orama.insertMultiple(db, docs)).then(function () { return engine; });
  }

  // groupHits turns search hits into one group per page, best page first.
  // A group's score is its best hit, where the page's own document counts
  // double so that a page whose title or description matches leads, plus 0.3
  // of its other hits, so that a page with several matching sections outranks
  // a page with one. Sections are ordered by score. It reads only its
  // arguments, so the ranking can be checked outside a browser.
  function groupHits(hits, pages) {
    const byUrl = {};
    const groups = [];
    hits.forEach(function (h, i) {
      const d = h.document || h;
      const score = typeof h.score === "number" ? h.score : 0;
      const url = (d.url || "").split("#")[0];
      let g = byUrl[url];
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
        const first = g.sections[0].doc;
        const crumbs = (first.breadcrumb || "").split(" > ");
        const title = crumbs.pop();
        g.page = { url: g.url, title: title || g.url, breadcrumb: crumbs.join(" > "), section: first.section, kind: "page" };
      }
      g.sections.sort(function (a, b) { return (b.score - a.score) || (a.order - b.order); });
      g.score = Math.max(g.best, 2 * g.pageScore) + 0.3 * (g.sum - g.best);
    });
    groups.sort(function (a, b) { return (b.score - a.score) || (a.order - b.order); });
    return groups;
  }

  // Characters that end a word: everything but letters, digits and marks.
  const WORD_BREAK = /[^\p{L}\p{N}\p{M}]+/u;
  // What separates one written name from the next: everything but letters,
  // digits, marks and the three characters that join the parts of a name,
  // as in "var_dump", "box-shadow" and "astro.config.mjs".
  const NAME_BREAK = /[^\p{L}\p{N}\p{M}_.\-]+/u;
  const NAME_EDGES = /^[_.\-]+|[_.\-]+$/g;
  // The middle dot inside a word, as in the Catalan "instal(dot)lacio". It is
  // part of the spelling, not a break between two words.
  const MIDDLE_DOT = /(\p{L})\u00b7(?=\p{L})/gu;
  // A word of a text, for highlighting: a run of letters, digits and marks,
  // with the middle dot allowed inside it.
  const SPAN_WORD = /[\p{L}\p{N}\p{M}]+(?:\u00b7[\p{L}\p{N}\p{M}]+)*/gu;
  const LATIN = /\p{Script=Latin}/u;
  const MARKS = /\p{M}/gu;
  // Scripts written without spaces between words. Text in them is split by
  // Intl.Segmenter, and a query of two characters is a whole word.
  const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
  // Latin letters that Unicode does not decompose into a letter and an accent.
  const UNDECOMPOSED = {
    "\u0142": "l", "\u00f8": "o", "\u0111": "d", "\u00f0": "d", "\u0127": "h", "\u0131": "i",
    "\u0140": "l", "\u00df": "ss", "\u00e6": "ae", "\u0153": "oe", "\u00fe": "th"
  };
  const UNDECOMPOSED_PATTERN = /[\u0142\u00f8\u0111\u00f0\u0127\u0131\u0140\u00df\u00e6\u0153\u00fe]/g;
  // A query word shorter than this does not match with a typo or with two
  // letters swapped: one change in a short word gives another word.
  const MIN_FUZZY_LENGTH = 4;
  // The most swapped-letter spellings tried for one query.
  const MAX_SWAPS = 24;
  // The most pages the search inside titles adds.
  const MAX_INFIX = 50;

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
    const stemmer = language.stemmer;
    const stopwords = new Set(language.stopwords || []);
    const formsCache = new Map();
    const foldCache = new Map();
    let segmenter = null;
    try {
      segmenter = new Intl.Segmenter(lang || undefined, { granularity: "word" });
    } catch (e) {
      // No Intl.Segmenter, or a language tag it rejects: words are split on
      // spaces and punctuation alone.
    }


    // split returns the lower-case words of text, in order. names says what
    // a name made of several words, such as "var_dump", gives: "parts" its
    // words, "both" its words and then the name, "whole" the name alone.
    function split(text, names) {
      const lower = text.toLowerCase().replace(MIDDLE_DOT, "$1");
      let parts = [lower];
      if (segmenter && UNSPACED.test(lower)) {
        parts = [];
        const it = segmenter.segment(lower)[Symbol.iterator]();
        for (let step = it.next(); !step.done; step = it.next()) {
          if (step.value.isWordLike) parts.push(step.value.segment);
        }
      }
      const words = [];
      parts.forEach(function (part) {
        part.split(NAME_BREAK).forEach(function (name) {
          name = name.replace(NAME_EDGES, "");
          if (!name) return;
          const inName = name.split(WORD_BREAK).filter(Boolean);
          const isName = inName.length > 1;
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
      let f = formsCache.get(word);
      if (f) return f;
      const folded = foldAccents(word);
      if (WORD_BREAK.test(word)) {
        f = [folded];
        formsCache.set(word, f);
        return f;
      }
      f = [stemmer ? stemmer(folded) : folded];
      if (stemmer && folded !== word) {
        const other = foldAccents(stemmer(word));
        if (other && other !== f[0]) f.push(other);
      }
      if (!f[0]) f = f.slice(1);
      formsCache.set(word, f);
      return f;
    }

    // spans returns the words of text in order, each in lower case with its
    // place in text: start is the offset of its first character and end the
    // offset after its last. It splits a name into its words, as split does
    // with "parts".
    function spans(text) {
      const out = [];
      const re = new RegExp(SPAN_WORD.source, "gu");
      let m;
      while ((m = re.exec(text)) !== null) {
        const raw = m[0], at = m.index;
        if (segmenter && UNSPACED.test(raw)) {
          const it = segmenter.segment(raw)[Symbol.iterator]();
          for (let step = it.next(); !step.done; step = it.next()) {
            const seg = step.value;
            if (!seg.isWordLike) continue;
            out.push({ start: at + seg.index, end: at + seg.index + seg.segment.length, word: seg.segment.toLowerCase() });
          }
        } else {
          out.push({ start: at, end: at + raw.length, word: raw.toLowerCase().replace(MIDDLE_DOT, "$1") });
        }
      }
      return out;
    }

    // queryWords gives the words of a query that say what it is about, each
    // with its forms: a name stays whole, stop words are left out, and so is
    // a single letter next to longer words, which begins too many words to
    // tell pages apart. A word given twice counts once. With orStops, a
    // query made only of stop words gives those.
    function queryWords(query, orStops) {
      let words = split(query || "", "whole");
      const kept = words.filter(function (word) { return !stopwords.has(word); });
      if (kept.length || !orStops) words = kept;
      const longer = words.filter(function (word) {
        return Array.from(word).length > 1 || /\p{N}/u.test(word) || UNSPACED.test(word);
      });
      if (longer.length) words = longer;
      const out = [];
      const seen = new Set();
      words.forEach(function (word) {
        const f = forms(word);
        if (!f.length || seen.has(f[0])) return;
        seen.add(f[0]);
        out.push({ word: word, forms: f });
      });
      return out;
    }

    function tokenize(text, forQuery) {
      if (typeof text !== "string") return [text];
      const tokens = new Set();
      split(text, forQuery ? "whole" : "both").forEach(function (word) {
        if (stopwords.has(word)) return;
        forms(word).forEach(function (form) { tokens.add(form); });
      });
      return Array.from(tokens);
    }

    return {
      // tokenize gives the tokens a text is indexed by, or those a query is
      // searched by when forQuery is true: the forms of its words, each once,
      // without the stop words. A name in a text gives its words and itself;
      // in a query it stands for itself alone, so that "max_content_length"
      // does not bring every page that says "content".
      tokenize: tokenize,
      // words gives the first form of every word of text, in order, stop
      // words included: the words a title and a query are compared by.
      words: function (text) {
        const out = [];
        split(text || "", "parts").forEach(function (word) {
          const f = forms(word);
          if (f.length) out.push(f[0]);
        });
        return out;
      },
      // terms gives the words of a query that a page is expected to hold,
      // as typed in lower case (see queryWords and rankByCoverage).
      terms: function (query) {
        return queryWords(query, false).map(function (q) { return q.word; });
      },
      spans: spans,
      // matcher returns a function that takes a word of a text, in lower
      // case, and says which words of the query it matches, as one bit per
      // query word (0 for none). A word matches the way the search engine
      // matches it: one of its forms begins with a form of the query word,
      // so "separate" matches "separated" and a query without accents
      // matches the accented word. The query words are those of terms, or
      // its stop words when the query has nothing else. A name in the query,
      // such as "var_dump", is not matched word by word: the function's
      // names lists each with its bit, to be looked for as written. Its all
      // has the bits of every query word, and its stopsOnly says that the
      // query has only stop words.
      matcher: function (query) {
        const words = queryWords(query, true);
        const single = [];
        const names = [];
        words.forEach(function (q, i) {
          const bit = 1 << Math.min(i, 30);
          if (WORD_BREAK.test(q.word)) names.push({ name: q.word, bit: bit });
          else single.push({ forms: q.forms, bit: bit });
        });
        const known = new Map();
        // The index leaves stop words out, so a stop word of a text matches
        // only a query that has nothing but stop words.
        const stopsMatch = words.every(function (q) { return stopwords.has(q.word); });
        function matches(word) {
          let mask = known.get(word);
          if (mask !== undefined) return mask;
          const f = stopsMatch || !stopwords.has(word) ? forms(word) : [];
          mask = 0;
          single.forEach(function (q) {
            if (f.some(function (form) { return q.forms.some(function (w) { return form.indexOf(w) === 0; }); })) mask |= q.bit;
          });
          known.set(word, mask);
          return mask;
        }
        matches.names = names;
        matches.stopsOnly = stopsMatch;
        matches.all = words.length > 30 ? 0x7fffffff : (1 << words.length) - 1;
        return matches;
      },
      // fold gives text in lower case without accents, its words separated by
      // single spaces and not stemmed.
      fold: function (text) {
        let folded = foldCache.get(text);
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
  // dropped, which is what finds a page titled "x is not a function". A
  // page in exactUrls whose title has every query word, and whose URL begins
  // the URL of another page found, is the parent of that page and scores
  // higher (see PARENT_BOOST).
  function rankGroups(groups, exactUrls, query, tokenizer) {
    const words = tokenizer.words(query);
    const phrase = words.join(" ");
    const typed = tokenizer.fold(query);
    // In the sorted URLs, the pages under a page come right after it.
    const urls = groups.map(function (g) { return g.url; }).sort();
    const at = {};
    urls.forEach(function (url, i) { at[url] = i; });
    groups.forEach(function (g) {
      let factor = exactUrls[g.url] ? EXACT_BOOST : 1;
      const titleWords = tokenizer.words(g.page.title);
      const inTitle = {};
      titleWords.forEach(function (w) { inTitle[w] = true; });
      const titled = words.length > 0 && words.every(function (w) { return inTitle[w] === true; });
      if (phrase && (" " + titleWords.join(" ") + " ").indexOf(" " + phrase + " ") !== -1) {
        factor *= TITLE_PHRASE_BOOST;
      } else if (typed && (" " + tokenizer.fold(g.page.title)).indexOf(" " + typed) !== -1) {
        factor *= TITLE_PREFIX_BOOST;
      } else if (words.length > 1 && titled) {
        factor *= TITLE_TERMS_BOOST;
      }
      const next = urls[at[g.url] + 1];
      if (titled && exactUrls[g.url] && next !== undefined && next.indexOf(g.url) === 0) factor *= PARENT_BOOST;
      g.score *= factor;
    });
    groups.sort(function (a, b) { return (b.score - a.score) || (a.order - b.order); });
    return groups;
  }

  // countBits gives the number of query words in a set of them, held as one
  // bit per word.
  function countBits(mask) {
    let n = 0;
    for (; mask; mask >>>= 1) n += mask & 1;
    return n;
  }

  // wordCoverage records which words of a query each document and each page
  // holds. lists has the hits of one search per query word.
  function wordCoverage(lists) {
    const cover = { docs: {}, pages: {} };
    lists.forEach(function (hits, i) {
      const bit = 1 << i;
      hits.forEach(function (h) {
        const d = h.document || h;
        const id = d.id || h.id;
        const url = (d.url || "").split("#")[0];
        cover.docs[id] = (cover.docs[id] || 0) | bit;
        cover.pages[url] = (cover.pages[url] || 0) | bit;
      });
    });
    return cover;
  }

  // coverSections orders sections so that the first ones show, between
  // them, as many different query words as possible: each next section is
  // the one that adds the most words not shown yet, starting from the words
  // in have. The sections that add none follow, those with the most words
  // first. Each section has mask, the query words it holds.
  function coverSections(sections, have) {
    function byWords(a, b) { return (b.words - a.words) || (b.score - a.score) || (a.order - b.order); }
    const rest = sections.slice().sort(byWords);
    const first = [];
    for (;;) {
      let pick = -1, gain = 0;
      rest.forEach(function (s, i) {
        const more = countBits(s.mask & ~have);
        if (more > gain) { gain = more; pick = i; }
      });
      if (pick < 0) break;
      have |= rest[pick].mask;
      first.push(rest.splice(pick, 1)[0]);
    }
    return first.concat(rest);
  }

  // rankByCoverage orders the pages of a query of several words by the words
  // they hold. count is the number of query words and cover says which of
  // them each document and each page holds (see wordCoverage). closeness
  // takes a document and says how close together its text has the query
  // words (see wordsClose).
  //
  // When some pages hold every word, only those are returned, in this
  // order, each kind by score:
  //   1. a document of the page, its own text or a section, has the query
  //      as typed, or else the words next to each other;
  //   2. a document has them close together;
  //   3. a document holds every word;
  //   4. the page holds every word across its title and sections.
  // A page of the first three kinds lists only its sections that hold every
  // word, those with the words closest first. Without this, a page with
  // many sections that repeat one of the words outranks the one page that
  // has them all.
  //
  // When no page holds every word, all the pages are returned, those with
  // the most words first. The sections of a page that has no document with
  // every word are ordered so that the first ones show the most different
  // words (see coverSections).
  //
  // Each group gets words, the number of query words its page holds,
  // together, the most that one of its documents holds, and near, the
  // closeness of the document that has them closest.
  function rankByCoverage(groups, cover, count, closeness) {
    function byScore(a, b) { return (b.score - a.score) || (a.order - b.order); }
    groups.forEach(function (g) {
      g.words = countBits(cover.pages[g.url] || 0);
      g.mask = g.page && g.page.id ? cover.docs[g.page.id] || 0 : 0;
      g.together = countBits(g.mask);
      g.near = 0;
      g.sections.forEach(function (s) {
        s.mask = cover.docs[s.doc.id] || 0;
        s.words = countBits(s.mask);
        s.near = 0;
        if (s.words > g.together) g.together = s.words;
      });
    });
    const complete = groups.filter(function (g) { return g.words === count; });
    const ranked = complete.length ? complete : groups;
    ranked.sort(function (a, b) { return (b.words - a.words) || (b.together - a.together) || byScore(a, b); });

    let scanned = 0;
    ranked.forEach(function (g) {
      if (g.together !== count) {
        g.sections = coverSections(g.sections, g.mask);
        return;
      }
      if (countBits(g.mask) === count && scanned++ < NEAR_SCAN) g.near = closeness(g.page);
      g.sections = g.sections.filter(function (s) { return s.words === count; });
      g.sections.forEach(function (s) {
        if (scanned++ < NEAR_SCAN) s.near = closeness(s.doc);
        if (s.near > g.near) g.near = s.near;
      });
      g.sections.sort(function (a, b) { return (b.near - a.near) || byScore(a, b); });
    });
    ranked.sort(function (a, b) {
      return (b.words - a.words) || (b.near - a.near) || (b.together - a.together) || byScore(a, b);
    });
    return ranked;
  }

  // phrasePattern makes the pattern that finds a query of several words as
  // typed in a text: its words in the same order with only spaces or
  // punctuation between them, starting at the beginning of a word, in any
  // letter case. "one is" is in "the last one is missing" and in "one, is";
  // the last word may go on, as in "one isolated", since it may still be
  // being typed. It is the one test that sees the stop words of a query,
  // which the search engine drops. The first group of a match is the
  // character before the phrase and the second the phrase. A query of one
  // word has no pattern.
  function phrasePattern(query) {
    const parts = query.trim().split(/\s+/).filter(Boolean);
    if (parts.length < 2) return null;
    const escaped = parts.map(function (part) { return part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); });
    return new RegExp("(^|[^\\p{L}\\p{N}])(" + escaped.join("[^\\p{L}\\p{N}]+") + "[\\p{L}\\p{N}\\p{M}]*)", "giu");
  }

  // hasPhrase reports whether a document has the query as typed, in its
  // title, its text or its description.
  function hasPhrase(doc, phrase) {
    return [doc.title, doc.content, doc.description].some(function (text) {
      if (!text) return false;
      phrase.lastIndex = 0;
      return phrase.test(text);
    });
  }

  // rankByPhrase moves the pages that have the query as typed before the
  // others, and in each page the sections that have it before the others,
  // keeping the order by score otherwise. It is for a query that
  // rankByCoverage does not order, such as "one is": the engine searches it
  // as "one" alone, and without this the one page that says "one is" is
  // listed among all those that say "one".
  function rankByPhrase(groups, phrase) {
    let scanned = 0;
    function has(doc) { return scanned++ < PHRASE_SCAN && hasPhrase(doc, phrase) ? 3 : 0; }
    groups.forEach(function (g) {
      g.near = g.pageMatched ? has(g.page) : 0;
      g.sections.forEach(function (s) {
        s.near = has(s.doc);
        if (s.near > g.near) g.near = s.near;
      });
      g.sections.sort(function (a, b) { return (b.near - a.near) || (b.score - a.score) || (a.order - b.order); });
    });
    groups.sort(function (a, b) { return (b.near - a.near) || (b.score - a.score) || (a.order - b.order); });
    return groups;
  }

  // phraseMatches returns a group for each page that has the query as typed
  // in its text or in the text of a section, leaving out the pages in seen.
  // It finds a query made of stop words, such as "it is", which the search
  // engine cannot look for.
  function phraseMatches(phrase, index, filters, seen) {
    if (!phrase) return [];
    const byUrl = {};
    const found = [];
    let scanned = 0;
    function groupFor(url) {
      if (seen[url] || !index.pages[url]) return null;
      if (!byUrl[url]) {
        byUrl[url] = emptyGroup(url, index.pages[url], found.length);
        byUrl[url].near = 3;
        found.push(byUrl[url]);
      }
      return byUrl[url];
    }
    Object.keys(index.pages).forEach(function (url) {
      const d = index.pages[url];
      if (!passesFilters(d, filters) || scanned++ >= PHRASE_SCAN || !hasPhrase(d, phrase)) return;
      const g = groupFor(url);
      if (g) g.pageMatched = true;
    });
    index.headings.forEach(function (d, i) {
      if (!passesFilters(d, filters) || scanned++ >= PHRASE_SCAN || !hasPhrase(d, phrase)) return;
      const g = groupFor((d.url || "").split("#")[0]);
      if (g) g.sections.push({ doc: d, score: 0, order: i, near: 3 });
    });
    return found.slice(0, MAX_INFIX);
  }

  // matchSpans gives the parts of text to highlight for a query, in order
  // and without overlaps, each as { start, end, mask }, where mask has one
  // bit for each query word the part shows (see the tokenizer's matcher). A
  // part is a word of the text that matches a query word, a name of the
  // query as written, or the query as typed: a query of several words where
  // phrasePattern finds it, which sets the part's phrase, and a query of one
  // word wherever it is, also inside a longer word. The query as typed shows
  // every query word. Parts that touch, or that only
  // the punctuation of a name separates, as in "strict_types", are one part.
  // The result's all property has the bits of every query word.
  function matchSpans(text, query, tokenizer) {
    const found = [];
    found.all = 1;
    if (!text || !query) return found;
    function literal(typed, mask) {
      const re = new RegExp(typed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
      let m;
      while ((m = re.exec(text)) !== null) {
        if (!m[0]) { re.lastIndex++; continue; }
        found.push({ start: m.index, end: m.index + m[0].length, mask: mask });
      }
    }
    const typed = query.trim();
    const phrase = phrasePattern(typed);
    let all = 1;
    if (tokenizer) {
      const matches = tokenizer.matcher(query);
      all = matches.all || 1;
      // Several stop words, such as "it is", are highlighted where they are
      // together, not each "it" and each "is" of the text.
      if (!(phrase && matches.stopsOnly)) {
        tokenizer.spans(text).forEach(function (s) {
          const mask = matches(s.word);
          if (mask) found.push({ start: s.start, end: s.end, mask: mask });
        });
        matches.names.forEach(function (n) { literal(n.name, n.bit); });
      }
    }
    if (phrase) {
      let m;
      while ((m = phrase.exec(text)) !== null) {
        const start = m.index + m[1].length;
        found.push({ start: start, end: start + m[2].length, mask: all, phrase: true });
      }
    } else if (typed) {
      literal(typed, all);
    }
    found.sort(function (a, b) { return (a.start - b.start) || (b.end - a.end); });
    const merged = [];
    merged.all = all;
    found.forEach(function (s) {
      const last = merged[merged.length - 1];
      if (last && (s.start <= last.end || /^[_.\-]+$/.test(text.slice(last.end, s.start)))) {
        if (s.end > last.end) last.end = s.end;
        last.mask |= s.mask;
        if (s.phrase) last.phrase = true;
      } else {
        merged.push(s);
      }
    });
    return merged;
  }

  // spanWords looks at the spans from index i that end within length
  // characters of the start of span i. It returns the query words they show
  // that are not in have, as mask, the end of the span that shows the last
  // of them, and a score: how many those words are, and far more when one
  // of the spans is the query as typed and have is empty, so that the place
  // that says "one is" is quoted and not the first place that says "one".
  function spanWords(spans, i, length, have) {
    const limit = spans[i].start + length;
    let mask = 0, end = spans[i].end, phrase = false;
    for (let j = i; j < spans.length && spans[j].end <= limit; j++) {
      const more = mask | (spans[j].mask & ~have);
      const typed = !have && !phrase && spans[j].phrase === true;
      if (more !== mask || typed) {
        mask = more;
        end = spans[j].end;
        if (typed) phrase = true;
      }
    }
    return { score: countBits(mask) + (phrase ? 100 : 0), mask: mask, end: end };
  }

  // bestWindow picks the stretch of a text to quote in a snippet of maxLen
  // characters: the one that shows the most different query words, not
  // counting those in have, which another stretch shows already. Of several
  // that show two words or more, it takes the shortest, where the words are
  // closest; otherwise the first. It returns the start of its first span,
  // the end of its last and the words it shows as mask, or null when no
  // stretch shows a word that is not in have.
  function bestWindow(spans, maxLen, have) {
    have = have || 0;
    let best = null;
    for (let i = 0; i < spans.length; i++) {
      const w = spanWords(spans, i, maxLen, have);
      if (!w.score) continue;
      const size = w.end - spans[i].start;
      if (!best || w.score > best.score || (w.score === best.score && w.score > 1 && size < best.end - best.start)) {
        best = { start: spans[i].start, end: w.end, score: w.score, mask: w.mask };
      }
    }
    return best && { start: best.start, end: best.end, mask: best.mask };
  }

  // snippetWindows chooses what a snippet of maxLen characters quotes from a
  // text of the given length: one stretch when it can show every query word
  // the text has, otherwise up to SNIPPET_PARTS shorter ones, each around
  // words the others do not show, so that a result shows every word it was
  // found by. It returns the stretches in the order of the text, as
  // { start, end }, and none when the text has no query word.
  function snippetWindows(spans, length, maxLen) {
    let all = 0;
    spans.forEach(function (s) { all |= s.mask; });
    let picked = [], size = maxLen;
    for (let parts = 1; parts <= SNIPPET_PARTS; parts++) {
      size = Math.floor(maxLen / parts);
      picked = [];
      let have = 0;
      for (let n = 0; n < parts; n++) {
        const win = bestWindow(spans, size, have);
        if (!win) break;
        picked.push(win);
        have |= win.mask;
      }
      if (have === all) break;
    }
    const windows = picked.map(function (win) {
      const start = Math.max(0, win.start - Math.floor(Math.max(0, size - (win.end - win.start)) / 2));
      return { start: start, end: Math.min(length, Math.max(start + size, win.end)) };
    });
    windows.sort(function (a, b) { return a.start - b.start; });
    const merged = [];
    windows.forEach(function (w) {
      const last = merged[merged.length - 1];
      if (last && w.start <= last.end) last.end = Math.max(last.end, w.end);
      else merged.push(w);
    });
    return merged;
  }

  // shortestStretch gives the length in characters of the shortest stretch
  // of a text that shows every query word, from its spans, or Infinity when
  // the text does not show them all.
  function shortestStretch(spans) {
    const all = spans.all;
    const counts = [];
    let have = 0, left = 0, best = Infinity;
    function change(mask, by) {
      for (let bit = 0; mask; bit++, mask >>>= 1) {
        if (!(mask & 1)) continue;
        counts[bit] = (counts[bit] || 0) + by;
        if (counts[bit] > 0) have |= 1 << bit;
        else have &= ~(1 << bit);
      }
    }
    spans.forEach(function (s) {
      change(s.mask, 1);
      while ((have & all) === all && left < spans.length) {
        best = Math.min(best, s.end - spans[left].start);
        change(spans[left].mask, -1);
        left++;
      }
    });
    return best;
  }

  // wordsClose says how close together a document has the words of the
  // query, in its title, its text or its description: 3 when it has the
  // query as typed (phrase is its pattern, see phrasePattern), 2 when the
  // words are next to each other, 1 when they are close enough for one
  // snippet to show them, 0 otherwise. "separate type" is next to each other in "a separate
  // type" and in "separate value types", close in "separated by a comma:
  // the type name", and neither in a section that says "type" in one
  // paragraph and "separated" in another.
  function wordsClose(doc, query, tokenizer, phrase) {
    if (phrase && hasPhrase(doc, phrase)) return 3;
    const typed = query.trim();
    let close = 0;
    [doc.title, doc.content, doc.description].forEach(function (text) {
      if (!text || close === 2) return;
      const spans = matchSpans(text, typed, tokenizer);
      const stretch = shortestStretch(spans);
      const gaps = Math.max(1, countBits(spans.all) - 1);
      if (stretch <= typed.length + NEAR_SLACK * gaps) close = 2;
      else if (stretch <= CLOSE_STRETCH) close = Math.max(close, 1);
    });
    return close;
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
    const phrase = tokenizer.words(query).join(" ");
    if (!phrase) return [];
    const found = [];
    Object.keys(pages).forEach(function (url) {
      const d = pages[url];
      if (seen[url] || !passesFilters(d, filters)) return;
      const title = tokenizer.words(d.title).join(" ");
      if ((" " + title + " ").indexOf(" " + phrase + " ") === -1) return;
      const g = emptyGroup(url, d, title.length);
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
    const needle = tokenizer.fold(query);
    const minLength = UNSPACED.test(needle) ? 2 : MIN_FUZZY_LENGTH;
    if (Array.from(needle).length < minLength) return [];
    const byUrl = {};
    const found = [];
    function groupFor(url) {
      if (seen[url] || !index.pages[url]) return null;
      if (!byUrl[url]) {
        byUrl[url] = emptyGroup(url, index.pages[url], 1e9);
        found.push(byUrl[url]);
      }
      return byUrl[url];
    }
    Object.keys(index.pages).forEach(function (url) {
      const d = index.pages[url];
      if (!passesFilters(d, filters)) return;
      const title = tokenizer.fold(d.title);
      if (title.indexOf(needle) === -1) return;
      const g = groupFor(url);
      if (g) { g.pageMatched = true; g.order = title.length; }
    });
    index.headings.forEach(function (d, i) {
      if (!passesFilters(d, filters)) return;
      if (tokenizer.fold(d.title).indexOf(needle) === -1) return;
      const g = groupFor((d.url || "").split("#")[0]);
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
    const words = term.trim().split(/\s+/);
    const variants = [];
    words.forEach(function (word, at) {
      const letters = Array.from(word);
      if (letters.length < MIN_FUZZY_LENGTH) return;
      for (let i = 0; i < letters.length - 1 && variants.length < MAX_SWAPS; i++) {
        if (letters[i] === letters[i + 1]) continue;
        const swapped = letters.slice();
        swapped[i] = letters[i + 1];
        swapped[i + 1] = letters[i];
        const copy = words.slice();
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
  // scores, and a strict one (whole words, every query word in one
  // document), which says which pages rankGroups boosts. engine is what
  // they run on (see createOramaEngine).
  //
  // A query of several words also runs one search per word, to learn which
  // words each page holds. When some pages hold every word, they are the
  // result, those with the words closest together first (see
  // rankByCoverage).
  //
  // A query of several words that is not ordered that way, because all but
  // one are stop words or because it is long, has its pages with the query
  // as typed first (see rankByPhrase).
  //
  // Otherwise, when few pages are found, more sources are added after them,
  // in this order: pages whose title contains the query as typed, pages
  // whose text does, pages with the query inside a word of a title or a
  // heading, pages that spell a name of the query as separate words, then,
  // marked fuzzy, the pages of a query that allows one typo and of the query
  // with two neighbouring letters swapped.
  function searchPages(engine, term, index, tokenizer, filters) {
    function hits(text, how) {
      return engine.search(text, { words: how.words, whole: how.whole, typos: how.typos, filters: filters });
    }
    function run(text, how) {
      return hits(text, how).then(function (list) { return groupHits(list, index.pages); });
    }
    let terms = tokenizer.terms(term);
    if (terms.length < 2 || terms.length > MAX_COVERAGE_TERMS) terms = [];
    const phrase = phrasePattern(term);
    return Promise.all([
      run(term, {}),
      run(term, { whole: true, words: "all" }),
      Promise.all(terms.map(function (word) { return hits(word, {}); }))
    ]).then(function (found) {
      const exactUrls = {};
      found[1].forEach(function (g) { exactUrls[g.url] = true; });
      let groups = rankGroups(found[0], exactUrls, term, tokenizer);
      if (terms.length) {
        groups = rankByCoverage(groups, wordCoverage(found[2]), terms.length, function (doc) {
          return wordsClose(doc, term, tokenizer, phrase);
        });
        // Pages that hold every word: they are the result.
        if (groups.length && groups[0].words === terms.length) return groups;
      } else if (phrase) {
        groups = rankByPhrase(groups, phrase);
      }
      if (groups.length >= FUZZY_BELOW) return groups;

      const seen = {};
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
      add(phraseMatches(phrase, index, filters, seen), false);
      add(infixMatches(term, index, filters, seen, tokenizer), false);
      // A name written apart: "client-side" also finds "client side".
      const apart = term.replace(/[_.\-]+/g, " ");
      const more = apart === term ? Promise.resolve([]) : run(apart, { words: "all" });

      return more.then(function (spelledApart) {
        add(spelledApart, false);
        if (!longWords(term)) return groups;
        return run(term, { typos: 1 });
      }).then(function (fuzzy) {
        if (fuzzy === groups) return groups;
        add(fuzzy, true);
        if (groups.length >= FUZZY_BELOW) return groups;
        return Promise.all(swapVariants(term).map(function (variant) { return run(variant, { words: "all" }); })).then(function (lists) {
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
    loadIndex().then(function (ctx) {
      const filters = { version: searchVersion, section: activeSection };
      return searchPages(ctx.engine, term, ctx.index, ctx.tokenizer, filters);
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

  // spansOf gives the parts of text to highlight for term (see matchSpans).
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
      spans = matchSpans(text, term, activeTokenizer);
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
    const windows = snippetWindows(spans, content.length, maxLen);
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
      merged.forEach(function (w) { w.score = spanWords(spans, w.first, w.end - spans[w.first].start, 0).score; });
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
        results.appendChild(buildResultItem(s.doc, term, g, true));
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
        const hd = s.doc;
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
