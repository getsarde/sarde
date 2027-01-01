---
title: Search
description: "Build a JSON search index at build time for offline, client-side search"
sidebar:
  order: 39
---

Builds a JSON search index at build time and ships the Lanterno client-side search library. Every page gets the search script injected, and the search UI is available via ::kbd[Ctrl+K] (or ::kbd[Cmd+K] on macOS), or the keys that [`search.shortcut`](/guides/search/#changing-the-shortcut) sets. Enabled by default.

## How it works

During the build, the plugin extracts searchable content from every non-draft page and writes a JSON index file per language. At runtime, the [Lanterno](https://github.com/frostybee/lanterno) library loads the index and handles queries entirely client-side, with no server required.

## Search index structure

Each page produces one page document plus one document per heading. The page's text is divided between them at the headings, so a result links to the section that contains the match. The search modal groups the documents of one page: it lists the page once, with its matching sections beneath it, and orders pages by the combined score of their documents. A page scores higher when it contains every query word as a whole word, in any letter case or word form, and higher again when its title contains the query, most of all when the title is the query. A page whose title has every query word also scores higher when its URL is the parent of another result's URL. For a query of two or more words, the modal lists only the pages that contain every word when there are any: first the pages where one document has the query as typed or the words next to each other, then those where one document has them close together, then those where one document contains them all, then those that contain them across several documents. See [Search](/guides/search/#opening-search). Pages that match only with a one-letter misspelling are added last, and only when fewer than five pages match the query as typed.

### Page document fields

| Field | Source |
|-------|--------|
| `title` | Page title |
| `url` | Page URL |
| `description` | Page description |
| `content` | Text of the page before its first heading. On a page without headings, all of the page's text |
| `section` | Collection name |
| `tags` | Page tags |
| `keywords` | `keywords` from the page's frontmatter. Left out when unset |
| `version` | Page version ID (if versioned) |
| `breadcrumb` | Collection > Section > Subsection path, matching the page's own breadcrumbs (transparent sections are left out) |
| `weight` | `search_weight` from the page's frontmatter. Left out when unset or `1` |

### Heading documents

Each heading on the page generates an additional document with the heading text as `title` and the anchor URL (`page-url#heading-id`) as `url`. Its `content` is the text of that section, from the heading up to the next heading. Heading documents include the breadcrumb extended with the page title (e.g., "Docs > Guides > Writing Content"). On a section's `_index.md` page the breadcrumb already ends with the page title, so the title is not repeated.

## Output files

| File | Description |
|------|-------------|
| `search-index.en.json` | Search index for English (or the default language) |
| `search-index.fr.json` | Search index for French (one file per language) |
| `assets/vendor/lanterno/lanterno.js` | Lanterno search library (ES module) |
| `assets/vendor/lanterno/stemmers/<lang>.js` | Word-form rules, one file for each language of the site that has them |
| `assets/vendor/lanterno/lanterno-ui.js` | Search modal, a web component |
| `assets/vendor/lanterno/lanterno-ui-loader.js` | Binds the search button and the shortcut, and loads the modal on first use |
| `assets/js/static-search.js` | Gives the modal the settings of the site |

A page loads the last two files, about 2 KB together when compressed. The browser requests the modal, the library, the index and the word-form rules when the reader first reaches for search.

## Configuration

`sarde.yaml`
```yaml
plugins:
  config:
    search:
      max_content_length: 0
      index_code: true
      exclude:
        - /admin/*
        - /drafts/*
      synonyms:
        - [k8s, kubernetes]
```

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `max_content_length` | int | `0` | Maximum characters of text stored in the index for one page, counted after the HTML is stripped and shared by the page's sections in order. `0` means no limit: all of the page's text is indexed. With a limit, text past it is not searchable, and the build warns about each page that is cut. |
| `index_code` | bool | `true` | Index the text of code blocks. Set to `false` to leave code blocks out and reduce index size. Inline code in a sentence is always indexed. |
| `exclude` | string[] | `[]` | URL glob patterns for pages to exclude from the index. |
| `synonyms` | list or map | `[]` | Terms that mean the same on the site. An entry is a group, a list of two terms or more that find each other, or `{ word, also }`, which works one way. A map from a language code to such a list gives each language its own. The table is sent to the search modal in `window.__SARDE__.pluginConfig.search.synonyms`, not written to the index. See [Search](/guides/search/#finding-a-page-by-words-it-does-not-contain). |

Individual pages can opt out with `pagefind: false` in their frontmatter, and a section can opt out all of its descendants via `cascade: { pagefind: false }` in its `_index.md`. See [Search](/guides/search/#excluding-individual-pages) and the [frontmatter reference](/reference/frontmatter/).

A page is listed lower or higher in the results with `search_weight` in its frontmatter, which a section can also set for its descendants via `cascade`. See [Search](/guides/search/#ranking-a-page-lower-or-higher).

A page is found by words that its text does not have with `keywords` in its frontmatter. See [Search](/guides/search/#finding-a-page-by-words-it-does-not-contain).

The global `search` config section controls whether search is enabled site-wide:

```yaml
search:
  enabled: true
  provider: "lanterno"
```

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `search.enabled` | Boolean | `true` | Enable or disable search site-wide. `false` unregisters the plugin: no index, no runtime script, no header button, no modal. |
| `search.provider` | String | `"lanterno"` | Search provider. Only `"lanterno"` is accepted; any other value fails validation. `"orama"`, the value before Sarde moved to Lanterno, is deprecated: the site builds on Lanterno with a warning. |

To hide the header button only, set `header.search: false`. The index, the runtime and the modal are still built, so a custom `[data-search-trigger]` element can open search.

## UI strings

The modal's labels resolve through the `search.*` i18n keys, except its name and placeholder, which use `nav.search`. They are sent per page language in `window.__SARDE__.pluginConfig.search.strings`. The modal has its own English text for a key with no translation in any layer.

| Key | Default | Notes |
|-----|---------|-------|
| `search.results` | Search results | Accessible label of the results list |
| `search.no_results` | No results found. | Empty state |
| `search.tip_typos` | Check for typos in your search term | Empty state tip |
| `search.tip_keywords` | Try using different or more general keywords | Empty state tip |
| `search.close` | Close | Accessible label of the close button |
| `search.kbd_navigate` | to navigate | Key hint for the arrow keys |
| `search.kbd_select` | to select | Key hint for Enter |
| `search.kbd_close` | to close | Key hint for Escape |
| `search.filters` | Sections | Accessible label of the section filter chips |
| `search.index_unavailable` | The search index is not available. | Shown when the index cannot be loaded |
| `search.recent` | Recent | Recent searches header |
| `search.clear` | Clear | Clears recent searches |
| `search.type_to_search` | Type to start searching | Empty initial state |
| `search.min_length` | Type at least {min} characters | `{min}` is the minimum query length |
| `search.filter_all` | All | First section filter chip |
| `search.try_all_sections` | Try searching in all sections | Empty state action when a section filter is active |
| `search.results_count_one` | {count} result for '{term}' | Results header, singular |
| `search.results_count_other` | {count} results for '{term}' | Results header, plural |
| `search.full_search` | Full Search | Mode toggle label |
| `search.switch_full_search` | Switch to Full Search | Mode toggle tooltip |
| `search.simple_search` | Simple Search | Mode toggle label in full mode |
| `search.switch_simple_search` | Switch to Simple Search | Mode toggle tooltip in full mode |
| `search.search_by` | Search by {name} | Link to Lanterno in the footer. `{name}` is the name of the library. Without full-search mode, only the name shows |
| `search.fuzzy_match` | Fuzzy match | Tooltip on the `~` badge |
| `search.corrected_to` | Showing results for '{term}' | Under the results header, when a misspelled query was corrected |
| `search.preview` | Preview | Preview pane header |
| `search.open_page` | Open page | Preview pane link label |
| `search.matches_in_page_one` | {count} match in this page | Preview match count, singular |
| `search.matches_in_page_other` | {count} matches in this page | Preview match count, plural |
| `search.matching_sections` | Matching sections | Preview heading list label |
| `search.no_preview` | No preview available | Preview empty state |
| `search.more_sections_one` | Show {count} more section | Row that reveals a page's remaining matching sections, singular |
| `search.more_sections_other` | Show {count} more sections | Row that reveals a page's remaining matching sections, plural |
| `search.loading` | Loading results | Accessible label on the loading spinner |

Plural keys are selected with the page language's plural rules. Besides `_one` and `_other`, `search.results_count`, `search.matches_in_page` and `search.more_sections` accept the `_zero`, `_two`, `_few` and `_many` forms for languages that use them, for example `search.results_count_few` in `i18n/ar.yaml`. A form is used only on pages in the language that defines it; a category with no string falls back to `_other`. The server-rendered keys (`search.results`, `search.no_results`, `search.close`, `search.tip_typos`, `search.tip_keywords`, `search.kbd_navigate`, `search.kbd_select`, `search.kbd_close`) are listed with the other UI strings in the [internationalization guide](/guides/internationalization/).

## Multi-language support

On multi-language sites, the plugin groups pages by their `Lang` field and writes a separate index file for each language (`search-index.en.json`, `search-index.fr.json`, etc.). Pages without a language tag fall into the `en` index by default. The search UI loads the index matching the current page's language.

## Version-scoped search

When a collection uses versioning, each page carries a `version` field in its search document. The search UI filters results to the currently viewed version, so readers searching within `v2` documentation do not see results from `v1`.

## Content extraction

Page content is extracted by parsing the rendered HTML and collecting its visible text with whitespace collapsed. The text inside extensions such as asides, tabs, details, steps and cards is indexed with the rest of the page. Regions that render as UI rather than content are skipped: `script`, `style`, `svg` and `button` elements, Mermaid diagram sources, raw math (KaTeX) sources, and the language label and line numbers of code blocks. The code itself and a code block's title stay searchable unless `index_code` is `false`. HTML entities are decoded, so searching for `R&D` matches pages containing `R&amp;D` markup.

A query made only of punctuation, such as `??` or `=>`, returns no results, because the search engine splits text into words and drops punctuation. Search for a word instead, such as `isset`.

The text is extracted from the whole page and divided at the headings. When `max_content_length` is set, the text is then truncated to that length in page order. Truncation is rune-safe (it never splits a multi-byte UTF-8 character).

## Incremental rebuild caching

The plugin caches extracted search documents per page across incremental rebuilds. When a page's content digest has not changed, its cached documents are reused without re-extraction. On a full build, the cache is repopulated from scratch (because breadcrumb inputs from `_index.md` section titles may have changed even if page content did not).

## Disabling search

Remove `search` from the enabled list, or set the global config:

```yaml
search:
  enabled: false
```

Both forms have the same effect: the plugin is not registered, so nothing search-related is emitted. The global switch additionally hides the header button and the modal markup, and does not warn about an unused `plugins.config.search` block.

## Search highlighting

When the [`search_highlighter`](/plugins/search-highlighter/) client plugin is enabled, the search runtime appends `?q=<query>` to every result link, before any `#anchor`, so the target page can highlight the matching terms. Without the plugin, links stay unchanged.

## Edge cases

- Draft pages are excluded from the index.
- Pages with `render: false` are excluded: they are never written, so a result would lead nowhere.
- An untranslated page's fallback copy is left out of the translated language's index; the page is found in the default language's index. The `telescope` plugin skips fallback copies too.
- Taxonomy pages are excluded from the index: the tag index (`/tags/`), each tag's page (`/tags/python/`), and its numbered pages (`/tags/python/page/2/`) only list other pages.
- Duplicate URLs (permalink collisions) are deduplicated: only the first page encountered keeps its entry.
- Heading documents within a page are also deduplicated by their anchor URL.
- The Lanterno library, the stemmer files and the search modal script are only copied on full builds. Incremental rebuilds skip the asset copy since the files are identical.
- Pages excluded via `exclude` patterns are matched against their permalink using glob semantics.
