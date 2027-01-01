// Connects the search modal, the <lanterno-modal> element of Search.html, to
// this site. The modal and the search are the Lanterno library's, vendored in
// assets/vendor/lanterno/. This script gives the element its settings, and
// binds the search buttons and the shortcut of the site (search.shortcut).
//
// It is a module that imports the loader of the modal, so the browser has
// both before a page counts as loaded, and the buttons and the shortcut work
// from then on. The loader fetches the modal, the library, the index and the
// stemmer when a reader first reaches for search.
import { bindSearch, isMac } from "../vendor/lanterno/lanterno-ui-loader.js";

// search.css shows the keys of a Mac on the search button with this class.
if (isMac()) document.documentElement.classList.add("is-mac");

const modal = document.getElementById("sarde-search-modal");
if (modal) {
  const site = window.__SARDE__ || {};
  // A module runs after the page is read, so every inline plugin config
  // script has run.
  const pluginConfig = site.pluginConfig || {};
  // From the search plugin, for the language of the page: the strings, by the
  // names the modal knows them by, the name of the stemmer module, the
  // synonyms of the site, and the shortcut.
  const config = pluginConfig.search || {};
  const base = (site.basePath || "/").replace(/\/$/, "");
  const vendor = base + "/assets/vendor/lanterno/";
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
    "query-param": pluginConfig.search_highlighter && "q",
    // Leaves the name of the library out of the footer (search.credit).
    "no-credit": config.credit === false && "true"
  };
  for (const name in settings) {
    if (settings[name]) modal.setAttribute(name, settings[name]);
  }

  const binding = {
    load: function () { return import(vendor + "lanterno-ui.js"); },
    modal: modal,
    triggers: "[data-search-trigger]"
  };
  // One shortcut, a list, or false for none. Without it, the loader binds
  // Ctrl+K, or Command+K on a Mac.
  if ("shortcut" in config) binding.shortcut = config.shortcut;
  bindSearch(binding);
}
