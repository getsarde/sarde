// Connects the search modal, the <lantern-modal> element of Search.html, to
// this site. The modal and the search are the Lantern library's, vendored in
// assets/vendor/lantern/. This script gives the element its settings and
// loads the loader, which binds the search buttons and Ctrl+K or Cmd+K. The
// loader fetches the modal, the library, the index and the stemmer when a
// reader first reaches for search.
(function () {
  if (/Mac/.test(navigator.platform) || /Mac/.test(navigator.userAgent)) {
    document.documentElement.classList.add("is-mac");
  }

  const modal = document.getElementById("sarde-search-modal");
  if (!modal) return;

  const site = window.__SARDE__ || {};
  // This script is deferred, so every inline plugin config script has run.
  const pluginConfig = site.pluginConfig || {};
  // From the search plugin, for the language of the page: the strings, by the
  // names the modal knows them by, the name of the stemmer module, and the
  // synonyms of the site.
  const config = pluginConfig.search || {};
  const base = (site.basePath || "/").replace(/\/$/, "");
  const vendor = base + "/assets/vendor/lantern/";
  const lang = modal.getAttribute("lang") || "en";
  const version = modal.getAttribute("data-version");

  // The element is not defined until the modal is loaded, so its settings are
  // attributes, which it reads then.
  const settings = {
    lang: lang,
    src: base + "/search-index." + lang + ".json",
    // Without a module for the language, words are matched as written.
    stemmer: config.stemmer && vendor + "stemmers/" + config.stemmer + ".js",
    filters: version && JSON.stringify({ version: version }),
    strings: config.strings && JSON.stringify(config.strings),
    // The search options of the modal. The synonyms are the only one set.
    options: config.synonyms && JSON.stringify({ synonyms: config.synonyms }),
    "storage-key": "sarde-recent-searches:" + (site.siteId || "default"),
    // With the search_highlighter plugin on the page, result links carry the
    // query, for the page they open to highlight.
    "query-param": pluginConfig.search_highlighter && "q"
  };
  for (const name in settings) {
    if (settings[name]) modal.setAttribute(name, settings[name]);
  }

  import(vendor + "lantern-ui-loader.js").then(function (loader) {
    loader.bindSearch({
      load: function () { return import(vendor + "lantern-ui.js"); },
      modal: modal,
      triggers: "[data-search-trigger]"
    });
  });
})();
