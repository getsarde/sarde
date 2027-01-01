---
title: Search
description: "Understand the offline, client-side search index and how to configure it"
sidebar:
  order: 11
---

Every Sarde site ships with full-text search that runs in the reader's browser. The build writes the index, and the [Lanterno](https://github.com/frostybee/lanterno) library queries it client-side, so search works on any host, including static file hosts with no server.

## How it works

During `sarde build`, the search plugin extracts text from every page and writes one JSON index file per language (`search-index.<lang>.json`). The browser loads the index when the reader first opens search.

Each page produces a primary document (title, description, content, tags, keywords, section) plus one document per `h2` to `h4` heading. Titles weigh 5x, tags and keywords 2.5x, and descriptions 2x against body content at 1x.

## Opening search

Press **Ctrl+K** (Windows and Linux) or **Cmd+K** (macOS), or click the search button in the header. A site can [change the shortcut](#changing-the-shortcut).

→ A modal appears with a search input, keyboard hints, and a results list.

<!-- SCREENSHOT: search-modal - search modal with results list and keyboard hints -->

Type a query to see results. Each page that matches appears once, with its best-matching sections listed beneath it. A page with more than three matching sections ends with a **Show N more sections** row that reveals the rest.

Pages are ordered by relevance:

- A page whose title is the query comes first. Searching `tabs` lists the page titled "Tabs" before a page titled "Tabbed Navigation". Common words such as "the" do not count: `the sidebar` and `sidebar` both match a page titled "Sidebar".
- A page whose title contains the query as typed comes next, before pages that only mention it.
- A page that contains every word of the query as a whole word comes before pages that match part of a longer word. Searching `cors` ranks pages about CORS above pages about `corner-shape`. Letter case and word form do not matter: `cors` counts on a page that writes "CORS", and `deploy` on a page that says "deploying".
- A page titled with the query comes before the pages filed under it. Searching `cors` ranks a guide at `/guides/cors/` above the pages at `/guides/cors/errors/`.
- A page with several matching sections ranks above a page with one.

A query of several words lists the pages that contain every word. Searching `separate type` lists the pages that have both words, not every page that says "type":

- Pages that have the words next to each other, as in "a separate type", come first. Up to two other words can stand between them.
- Pages that have the words within a stretch of 20 words come next.
- Then come the pages where one section contains every word, and last the pages that contain the words across their title and sections.
- Under a page where a section contains every word, only those sections are listed.
- When no page contains every word, the pages that contain some of them are listed, those with the most words first.

Words such as "the" and "is" do not count as words a page must contain, and neither does the order of the words or their form: `types separated` finds the same pages.

A page that has the query exactly as typed comes before the others, common words included. Searching `one is` lists the page that says "the last one is missing" first, then the other pages that say "one". A query made only of common words, such as `it is`, finds the pages that have those words together. Each word of the query is highlighted in the results. A snippet shows the place where the words are closest together. When they are too far apart for one snippet, it quotes each place, separated by `...`.

Quotation marks around words limit a search to the pages that have exactly those words in that order. Searching `"strict mode"` finds "Strict mode" and not "strict modes" or "the mode is strict". Letter case and accents do not count, common words do, and nothing is listed when no page has the phrase.

A misspelled word that is nowhere on the site is read as the common word that was most likely meant. Searching `positon` lists the pages about "position", with the note "Showing results for 'position'". Search corrects a letter that is wrong, missing or extra, two neighbouring letters swapped, and two words typed as one, in words of four or more letters.

The last word of a search can also be unfinished. From six letters, `frontmtt` is read as "frontmatt" and lists the pages about "frontmatter".

A misspelled word that a page does contain is searched as typed. When fewer than five pages have it, the pages with a far more common word one letter away are listed after them.

A name with punctuation inside it, such as `max_content_length`, `box-shadow` or `sarde.yaml`, is found whole or by one of its words. Searching the whole name lists only the pages that contain it.

On a site with sections, chips above the results limit the search to one section. Each chip shows how many pages the query finds there.

The first result is selected as soon as the results are listed, so Enter opens it. Use the arrow keys to move through the rows, Enter to open a page or section, and Escape or the shortcut to close the modal.

### Full-search mode

Press **Ctrl+Space** inside the search modal, on any system, to toggle full-search mode.

→ The modal expands into a split pane with one row per matching page on the left and a preview of the selected page on the right. The preview shows the page's matching sections as a tree, with the text around each match.

<!-- SCREENSHOT: search-full-mode - split-pane search with result list and content preview -->

## Search scope

Search results are scoped to where the reader is:

- **Versioned collections:** results are filtered to the current version. A reader on `/docs/v2/...` only sees v2 pages.
- **Multi-language sites:** each language has its own index, so a reader on `/fr/docs/...` only sees French pages.
- **Sections:** each result shows its collection and breadcrumb path, and the modal offers one filter chip per collection to narrow results.

### Language support

Search works in any language. Readers can type a query without its accents: `informacion` finds "Información", and `strasse` finds "Straße". A query typed with its accents finds the same pages, and lists a page that spells the word with those accents a little higher.

Sarde ships word-form rules (a stemmer and a list of common words to ignore) for 37 languages: Arabic, Armenian, Basque, Bulgarian, Catalan, Czech, Danish, Dutch, English, Esperanto, Estonian, Finnish, French, German, Greek, Hindi, Hungarian, Indonesian, Irish, Italian, Lithuanian, Nepali, Norwegian, Persian, Polish, Portuguese, Romanian, Russian, Sanskrit, Serbian, Sesotho, Spanish, Swedish, Tamil, Turkish, Ukrainian, and Yiddish. Persian and Yiddish have a stemmer and no list of words to ignore. In these languages a word matches its other forms: searching *manger* matches *mangeons*. Regional codes use their base language (`pt-BR` uses Portuguese), and Bokmål (`nb`) and Nynorsk (`nn`) use Norwegian. In other languages, words match as written, by their beginning, and with the misspellings described under [Opening search](#opening-search). The built output includes only the files for the languages the site uses.

Chinese, Japanese, Thai, Lao, Khmer, and Burmese are written without spaces between words. Search splits their text into words with the browser's `Intl.Segmenter`, so a query finds a word inside a sentence.

Two limits apply in every language:

- A query finds a word by its beginning, not by its middle. `leiste` does not find a page that only says "Seitenleiste" in its text. When fewer than five pages match, search also looks inside the words of page titles and headings, which does find it there.
- A query made only of punctuation, such as `??`, returns nothing.

## Per-heading indexing

Every `h2`, `h3`, and `h4` heading generates its own search document with an anchor link. A result for a heading opens the page at that section instead of at the top. The page title (`h1`) and `h5` and `h6` headings are not indexed as separate results.

For example, searching "photosynthesis" might return:

- **Photosynthesis** (page, `/biology/photosynthesis/`)
  - **Light Reactions** (section, `/biology/photosynthesis/#light-reactions`)
  - **Calvin Cycle** (section, `/biology/photosynthesis/#calvin-cycle`)

## Configuration

Search needs no configuration. These settings turn it off, change its shortcut, translate its labels, and control which pages reach the index.

### Enable or disable search

Search is enabled by default. Disable it in `sarde.yaml`:

```yaml title="sarde.yaml"
search:
  enabled: false
```

Disabling search removes the header button, the search modal, the runtime script, and the index files from the build. A `plugins.config.search` block is kept without a warning, so toggling search off and on leaves the rest of the config untouched.

To hide only the header button and keep the index and modal, use `header.search`. This suits a custom element with the `data-search-trigger` attribute that opens search instead:

```yaml title="sarde.yaml"
header:
  search: false
```

### Changing the shortcut

Search opens with **Ctrl+K**, or **Cmd+K** on macOS. To open it with other keys, set `search.shortcut` in `sarde.yaml`:

```yaml title="sarde.yaml"
search:
  shortcut: ["Mod+K", "/"]
```

→ **Ctrl+K** and **/** both open search, and close it again. The search button shows the first shortcut of the list.

A shortcut is one key, alone or after modifiers, joined by `+`:

| Part | Values |
|------|--------|
| Modifier | `Mod`, `Ctrl`, `Alt` or `Shift`. `Mod` is Cmd on macOS and Ctrl on other systems. |
| Key | A letter, a digit, `F1` to `F12`, or a punctuation character other than `+`. |

`search.shortcut` takes one of these values:

| Value | Result |
|-------|--------|
| `"Mod+K"` | One shortcut. This is the default. |
| `["Mod+K", "/"]` | Several shortcuts. Each one opens search. |
| `false` | No shortcut. The search button still opens search, and shows no keys. |

Write each shortcut in quotes, because YAML gives some punctuation characters a meaning of their own.

- **Plain keys:** a shortcut without `Mod` or `Ctrl`, such as `/`, does nothing while the reader types in a field.
- **Mistakes:** a value that is not a shortcut, such as `"Cmd+K"`, stops the build with an error that names `search.shortcut`.
- **Telescope:** the [Telescope](/plugins/telescope/) palette opens with Ctrl or Cmd and a key of its own, `/` by default. With both plugins on, a search shortcut with the same keys, such as `"Mod+/"`, opens Telescope and not search. The build warns about it.

### Removing the library's name

The footer of the search modal ends with the name of the search library, Lanterno, which links to its site in a new tab. To leave it out, set `search.credit` to `false`:

```yaml title="sarde.yaml"
search:
  credit: false
```

→ The footer has the keyboard hints and the button for full-search mode only.

### Translating the search UI

Every label in the search modal, including the runtime strings such as "Recent", "Type to start searching", the result count, and the full-search preview labels, resolves through the [UI strings](/guides/internationalization/#translation-strings) cascade under the `search.*` keys. Override any of them in your project `i18n/<lang>.yaml`:

```yaml
search:
  recent: "Récents"
  results_count_one: "{count} résultat pour '{term}'"
  results_count_other: "{count} résultats pour '{term}'"
```

Keys ending in `_one` and `_other` are plural forms picked from the page language's plural rules; a language that has more forms can add `_zero`, `_two`, `_few` or `_many` keys for the two count strings. Keep the `{count}`, `{term}`, `{min}`, and `{name}` placeholders in translations. The full key list is in the [search plugin reference](/plugins/search/#ui-strings).

### Index size and excluded URLs

Sarde indexes all the text of every page, code blocks included, and readers download the index the first time they open search. To reduce its size, limit the characters indexed per page, leave code blocks out, or keep URL patterns out of the index, in the search plugin config:

```yaml title="sarde.yaml"
plugins:
  config:
    search:
      max_content_length: 20000
      index_code: false
      exclude:
        - "/internal/*"
        - "/drafts/*"
```

`exclude` patterns match the page URL. A `*` matches within a single path segment, so `/internal/*` excludes `/internal/notes/` but not `/internal/notes/old/`. List each depth you need to exclude.

The [search plugin options](/plugins/search/#configuration) list each key with its type and default.

### Excluding individual pages

Exclude a single page from the search index with frontmatter:

```yaml
---
title: Internal Notes
pagefind: false
---
```

Set `pagefind: false` under `cascade` in a section's `_index.md` to exclude every page in the section.

### Ranking a page lower or higher

A page that repeats words from many other pages, such as a changelog or an archive, can come before the page a reader is looking for. Set `search_weight` in the page's frontmatter to a number below `1` to list it lower:

```yaml
---
title: Changelog
search_weight: 0.5
---
```

→ The changelog still appears for every query it matches, after pages that match as well as it does.

The page's score and the scores of its sections are multiplied by the weight. The default is `1`, and a number above `1` lists the page higher. Set `search_weight` under `cascade` in a section's `_index.md` to apply it to every page in the section. A value that is not a number above `0` is ignored with a build warning.

### Finding a page by words it does not contain

Readers search with their own words: `hosting` for a page titled "Deploy the site", or `k8s` for "Kubernetes". Keywords add such words to one page, and synonyms cover a term on every page.

List the words for one page under `keywords` in its frontmatter:

```yaml
---
title: Deploy the site
keywords: [hosting, go live]
---
```

→ Searching `hosting` or `go live` lists "Deploy the site", though its text has neither. The page shows no sign of its keywords.

A keyword counts as much as a tag, and half as much as a word of the title, so a page titled "Hosting" still comes first. Keywords match in other word forms and with a misspelling, as the text of a page does.

For a term that readers write another way across the site, add synonyms to the search plugin config:

```yaml title="sarde.yaml"
plugins:
  config:
    search:
      synonyms:
        - [k8s, kubernetes]
        - [regex, regexp, regular expression]
        - { word: db, also: [postgres] }
```

→ Searching `k8s` lists the page titled "Kubernetes" and marks the word in its results. Searching `regex` finds "regular expressions".

- **A list is a group:** each of its terms also finds the pages with the others.
- **`{ word, also }` works one way:** `db` also finds the pages with "postgres", and `postgres` does not find the pages with "db".

A synonym of several words is searched as a phrase, in any form of its words. A page found by a synonym scores a little lower than the same page found by the typed word. A search uses at most three other terms for a term, the first of its group.

On a site in several languages, give each language its own list under its code:

```yaml title="sarde.yaml"
plugins:
  config:
    search:
      synonyms:
        en:
          - [k8s, kubernetes]
        fr:
          - [bd, base de données]
```

→ French pages search with the French list. A language that is not named has no synonyms, and `pt-BR` uses the list of `pt` when it has none of its own.

An entry of another shape is left out, and the build warns about it.

### Preparing the index of a large site

By default, readers download the whole index the first time they open search. On a site with an index of several megabytes, prepare the index after the build, and a search fetches only the parts it needs.

This step needs [Node.js](https://nodejs.org/). Run it after every `sarde build`:

```bash
sarde build
npx lanterno@0.7.0 prepare ./dist
```

→ The command prints the number of pages and the files it wrote. Search lists the same results as before.

On a test site of 1,730 pages, the first search downloads about 205 KB instead of 1.9 MB, and its first results take 0.5 seconds instead of 2.3 on a 10 Mbit/s connection.

- **Use the version that Sarde ships:** the second line of `dist/assets/vendor/lanterno/lanterno.js` names it. With another version, search reads the whole index, and the browser console says so.
- **Deploy the whole output folder:** the command adds files named `search-index.<lang>.*` next to the index.
- **Small indexes stay as they are:** the command leaves an index under 2 MB alone. Set `--min-size=0` to prepare it too.
- **Languages to leave out:** do not prepare a site in Chinese, Japanese, Thai, Lao, Khmer, or Burmese. Browsers divide their text into words in different ways, so a search could miss pages.

The [guide to large sites](https://frostybee.github.io/lanterno/docs/guides/large-sites/) of Lanterno has the other options.

## Styling the search modal

The modal takes its colors from the [theme tokens](/reference/theme-tokens/), so a preset or a token override changes it with the rest of the site. The modal is a web component that draws in its own shadow root, and CSS rules for the elements inside it have no effect. To change the modal alone, set its variables on `.sarde-search-modal` in a [custom stylesheet](/guides/themes-and-styling/):

```css title="assets/css/custom.css"
.sarde-search-modal {
  --lanterno-radius: 0;
  --lanterno-width: 42rem;
  --lanterno-mark-bg: #ffe08a;
}
```

| Variable | Sets |
|----------|------|
| `--lanterno-font`, `--lanterno-font-size` | The typeface, and the size that every other size follows |
| `--lanterno-bg`, `--lanterno-text`, `--lanterno-text-muted`, `--lanterno-border` | The panel and its text |
| `--lanterno-surface` | A row or a button under the pointer, and the keys in the footer |
| `--lanterno-accent`, `--lanterno-accent-bg` | The highlighted words in titles, the selected row, the chosen section chip and the **Show N more sections** row |
| `--lanterno-mark-bg`, `--lanterno-mark-text` | The highlighted words in excerpts |
| `--lanterno-backdrop`, `--lanterno-panel-border`, `--lanterno-shadow`, `--lanterno-radius` | The layer over the page, and the edge of the panel |
| `--lanterno-width`, `--lanterno-width-full` | The width of the modal, and its width in full-search mode |
| `--lanterno-results-height` | The maximum height of the results list |
| `--lanterno-focus-ring` | The line under the search field, and the outline of other focused controls |

The colors have separate values in dark mode. To change one there, set it under `:root[data-theme="dark"] .sarde-search-modal`.

The search button in the header is not part of the modal. Style it with the `.sarde-search-trigger` class.

## Comparison with Pagefind

[Pagefind](https://pagefind.app/) is another search library for static sites. In a test on the same 1,730 pages of MDN Web Docs, the Lanterno build that Sarde ships put the expected page first more often and found more misspelled titles. By default, Pagefind downloaded far less and showed its first results sooner. With a [prepared index](#preparing-the-index-of-a-large-site), the two are close.

| Measure | Lanterno | Lanterno, prepared index | Pagefind 1.6.0 |
|---------|----------|--------------------------|----------------|
| Expected page listed first | 43 of 65 queries | The same | 31 of 65 queries |
| Expected page in the first five | 57 of 65 queries | The same | 51 of 65 queries |
| Title with a typo in one word, page in the first five | 99% | The same | 22% to 24% |
| Title typed correctly, page in the first five | 100% | The same | 98% |
| Downloaded for the first search | 1.9 MB | 205 KB | 159 KB |
| Time to the first results | 2.3 s | 0.5 s | 0.5 s |
| Downloaded for the second search | Nothing | 63 KB | 55 KB |

The difference in download size comes from the design. Lanterno loads the index of the whole site once and then searches without the network. Pagefind splits its index into small files and loads the ones a query needs. The gap grows with the number of pages, so on a large site, [prepare the index](#preparing-the-index-of-a-large-site) or [reduce its size](#index-size-and-excluded-urls).

The test ran in December 2026, under these conditions:

- **Settings:** both libraries ran in Chromium with their default settings, on the main content of each page.
- **Queries:** the expected pages were chosen by Lanterno's developers before the test. None of the 65 queries was used to tune Lanterno's ranking. With a set this small, a difference of a few queries can be chance.
- **Typos:** two sets of 300 page titles, each title with one typo made by a script. Pagefind's documentation describes no typo correction.
- **Download and time:** the median of five first visits on a simulated connection of 10 Mbit/s, with 40 ms of delay for each request. The files of the search window are not counted for either library.

The test covers one English site of technical reference pages. Results on other sites and in other languages can differ.

To run your own searches in both, open the [comparison page](https://getsarde.github.io/sarde-benchmark/compare/) of the [demo site](https://getsarde.github.io/sarde-benchmark/), which has the same MDN pages.

## Search highlighting

The `search_highlighter` plugin highlights the search terms on the target page after a reader clicks a result. It is off by default and must be added to `plugins.enabled`. When it is enabled, result links carry the query as a `?q=` parameter, placed before any `#heading` anchor. When it is not, result links stay clean.

See [Search Highlighter](/plugins/search-highlighter/) to enable it and for its options.
