# Changelog

All notable changes to Sarde are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.13.0] - 2026-12-31

### Added

- **Slide decks work without installing a plugin:** SlideViewer, which shows pages with the `presentation` layout as slide decks, is built into Sarde and enabled by default. It was an external plugin before. A site that sets `plugins.enabled` must add `slideviewer` to the list, and the build warns when a site has decks and the plugin is missing. Delete a `plugins/slideviewer/` folder left from the external plugin: it is no longer used. See [SlideViewer](/plugins/slideviewer/).
- **Slide decks follow right-to-left pages:** on a page in a right-to-left language, the deck's layout is mirrored and the left arrow key moves forward. `Space` and `Enter` also go to the next slide, and `Backspace` to the previous one.
- **The search index of a large site can be prepared after the build:** `npx lanterno@0.7.0 prepare ./dist` splits the index into small files, and a search fetches only the ones it needs. On a test site of 1,730 pages, the first search downloads about 205 KB instead of 1.9 MB. The command needs Node.js. See [Search](/guides/search/#preparing-the-index-of-a-large-site).

### Changed

- **The search library has a new name:** Lantern is now Lanterno, and the names a site can use change with it. CSS variables of the search modal begin with `--lanterno-` instead of `--lantern-`. `search.provider: "lantern"` still works, with a build warning: change it to `"lanterno"` or remove the line.
- **Matching sections are drawn as a tree:** in the list of results and in the preview of full-search mode, lines connect a page with its matching sections.
- **The footer of the search modal names Lanterno:** the name links to the library's site, in a new tab. The link does not send the address of the reader's page. Set `search.credit: false` in `sarde.yaml` to remove it.
- **The search modal has a new look:** the words searched for have the accent color in titles and a paler background in excerpts, the selected row has a tint of the accent color, and the rows are closer together, so more results fit. The number of results is on the section chips. A site that sets `--lanterno-accent-bg` now changes the selected row with it, and `--lanterno-mark-bg` no longer applies to titles.
- **Enter opens the first search result:** the modal selects the first result by itself. Before, nothing was selected until the first press of the down arrow.
- **The first search on a large site does not freeze the page:** the search index is built in short steps, so a reader can type and scroll meanwhile. It is also ready sooner: on a test site of 1,730 pages, in about 0.75 seconds instead of 1. Results are unchanged.
- **Code blocks have a quieter look, with Kazari v1.4.0:** a block without a title has no title bar, and only the copy button is always visible. The other buttons appear on hover or keyboard focus, and always on touch devices. Title bars are shorter, unfocused lines are dimmed less, and the button of a collapsed block says how many lines are hidden. To restore the previous title bars and buttons, set `titleBar: always` and `toolbarButtons: always` in `kazari.config.yaml`. See [Code Blocks](/guides/code-blocks/#configuration).
- **`frame=none` on a code block hides only the frame:** the language badge, the title and the buttons stay. Use `frame=none copyOnly` to keep only the copy button.
- **Line numbers of a code block use Kazari's own colors:** they are now readable with every bundled theme, so Sarde no longer sets `--kz-ln-fg`. Check custom CSS for code blocks: several `--kz-*` variables, such as `--kz-terminal-bg` and `--kz-label-fg`, no longer have a default value.
- **New sites turn file icons off in code blocks:** `sarde new site` wrote `fileIcons: true`, which left an empty gap before each title. In an existing site without a stylesheet for `.kz-file-icon`, set `fileIcons: false` in `kazari.config.yaml`.

### Fixed

- **Search excerpts begin and end with whole words:** a result could show "...xplains what a search finds".
- **The results list keeps its place while you scroll:** in full-search mode it could jump back to the selected row when more pages were added.
- **Long code lines can be scrolled with the keyboard:** a code block wider than the page can be reached with Tab and scrolled with the arrow keys.
- **Line numbers in code blocks that start with a file name comment:** `{4}`, `focus=` and `collapse=` count the lines as written, including a comment such as `// main.go` that becomes the title. They were off by one. If you adjusted numbers to work around it, change them back.
- **Code copied from files with Windows line endings:** it no longer has a blank line after every line.

## [1.12.0] - 2026-12-28

### Added

- **A setting for the search shortcut:** `search.shortcut` in `sarde.yaml` sets the keys that open search: one shortcut such as `"Mod+K"` or `"/"`, a list of shortcuts, or `false` for none. `Mod` is Cmd on macOS and Ctrl on other systems. The search button shows the first shortcut. A shortcut that is also the one of the Telescope palette gets a build warning. See [Search](/guides/search/#changing-the-shortcut).

### Changed

- **Search ranks a close form of the typed word first:** searching `attribute` lists a page titled "Import attributes" before one titled "Attribution reporting". Both titles have a word with the same stem, and they counted the same before. A close form begins with the typed word, or the typed word begins with it. A title with the word exactly as typed still comes first.
- **Search finds a word that is still being typed, with a typo in it:** `attrbut` found nothing, though `attrbute` found the pages about "attribute". It is now read as "attribut", the beginning of a word, and the search modal says so. This applies to the last word of a search, from six letters, when nothing else is found for it. A word that the site does not have is also read as the beginning of another one slightly more often.
- **The default search shortcut is read more strictly:** search still opens with **Ctrl+K**, or **Cmd+K** on macOS. On macOS, Control+K no longer opens it: that key deletes to the end of a line in a text field there. Ctrl+Shift+K and Ctrl+Alt+K no longer open it either. On a keyboard that types no Latin letters, such as a Russian one, the key in the place of K opens it.

### Fixed

- **Search is ready when the page has loaded:** the search script fetched the code for the shortcut and the search button in a second step, after the page had finished loading. A press of the shortcut or a click on the button in that moment did nothing, as could happen on a slow connection. The browser now loads both with the page.

## [1.11.0] - 2026-12-26

### Added

- **Keywords for search:** list words under `keywords` in a page's frontmatter, and search finds the page by them though its text does not have them. `keywords: [hosting]` makes `hosting` find a page titled "Deploy the site". The words are not shown on the page. See [Search](/guides/search/#finding-a-page-by-words-it-does-not-contain).
- **Synonyms for search:** `plugins.config.search.synonyms` lists terms that mean the same on the site. With `[k8s, kubernetes]`, a search for `k8s` also lists the pages about "Kubernetes". An entry such as `{ word: db, also: [postgres] }` works one way, and a site in several languages gives each language its own list. See [Search](/guides/search/#finding-a-page-by-words-it-does-not-contain).

## [1.10.0] - 2026-12-25

### Added

- **Word forms in 23 more languages:** search matches the forms of a word (plural, conjugated) in 37 languages, up from 14. New are Armenian, Basque, Bulgarian, Catalan, Czech, Esperanto, Estonian, Greek, Hindi, Hungarian, Indonesian, Irish, Lithuanian, Nepali, Persian, Polish, Romanian, Sanskrit, Serbian, Sesotho, Tamil, Ukrainian and Yiddish. Bokmål (`nb`) and Nynorsk (`nn`) sites use the Norwegian rules. See [Search](/guides/search/#language-support).
- **Search in Chinese, Japanese, Thai and other languages written without spaces:** a query found nothing in these languages, because search split text at spaces. It now splits it into words with the browser's `Intl.Segmenter`. See [Search](/guides/search/#language-support).
- **Exact phrases in search:** quotation marks around words find only the pages that have those words in that order. `"strict mode"` finds "Strict mode" and not "strict modes" or "the mode is strict". The `search_highlighter` plugin highlights the phrase as one match on the page it opens. See [Search](/guides/search/#opening-search).
- **A weight for a page in search results:** set `search_weight` in a page's frontmatter to a number below `1` to list the page lower in search results, or above `1` to list it higher. It suits a changelog or an archive, which repeat the words of many other pages. A section sets it for all of its pages under `cascade`. See [Search](/guides/search/#ranking-a-page-lower-or-higher).

### Changed

- **Search runs on Lantern:** the search library and the search modal are now [Lantern](https://github.com/frostybee/lantern), by the Sarde maintainer, in place of Orama and Sarde's own script. A built site loads its files from `assets/vendor/lantern/`. The files under `assets/vendor/orama/` are no longer written, so a page or a server rule that names them needs the new paths. A page loads about 2 KB of search script when compressed, down from 8 KB, and the rest when the reader first reaches for search. A query is faster too: on a test site of 1,730 pages, it took about 21 ms and now takes less than 10 ms.
- **The search modal is styled with CSS variables:** the modal keeps its look and its keyboard shortcuts, and draws in a shadow root. A site that restyles it with CSS rules on classes such as `.sarde-search-result` needs to set the modal's `--lantern-` variables instead. The search button is unchanged. The chips above the results now show how many pages the query finds in each section, **Ctrl+K** also closes the modal, and on a small screen the modal fills the screen. See [Styling the search modal](/guides/search/#styling-the-search-modal).
- **Strings of the search modal:** a site that translates the modal needs five more: `search.filters`, `search.index_unavailable`, `search.more_sections_one`, `search.more_sections_other` and `search.corrected_to`. They are shown in English until then. `search.group_other` is no longer used. See [Search](/plugins/search/#ui-strings).
- **Search results are grouped by page and link to the section that matches:** a match in the body of a page opened the top of the page. Search now lists each matching page once, with up to three matching sections and a row that shows the others. A section opens at its heading. The results count is the number of pages. See [Search](/guides/search/#opening-search).
- **Search lists the page about the query first:** every query also matched words one letter away and words that only begin with the query, and ranked them with the exact matches, so `404` listed the 403 page first on a large site. Pages with every word of the query as a whole word now come first. A page titled with the query comes before one that has it in a longer title, and before the pages filed under it: `cors` lists the guide at `/guides/cors/` above `/guides/cors/errors/`. A query typed with accents prefers pages with the same spelling. See [Search](/guides/search/#opening-search).
- **A search of several words lists the pages that contain every word:** a query such as `separate type` listed every page with either word. When some pages contain every word, only those are listed, the ones with the words next to each other first. When no page does, the pages with the most words come first. See [Search](/guides/search/#opening-search).
- **Search corrects misspelled words:** a word that is nowhere on the site is read as the common word that was most likely meant, and the search modal says "Showing results for 'position'". Two words typed as one, such as `boxshadow`, are corrected too. A query of two or three letters no longer matches words that differ by a letter.
- **Search indexes all of a page's text:** the index kept the first 5,000 characters of a page, and left out code blocks and the text of asides, tabs, details, steps, cards and other blocks. All of it is now searchable. `max_content_length` defaults to `0`, which means no limit, and a site that sets a limit gets a build warning for each page the limit cuts. The index file is larger: the one of the Sarde documentation grew from 0.9 MB to 1.2 MB, about 300 KB compressed. To reduce it, set `max_content_length`, or the new option `index_code: false`. See [Search](/guides/search/#index-size-and-excluded-urls).
- **Word-form rules come from Snowball:** the rules of most languages are generated from [Snowball](https://snowballstem.org/) 3.2.1. The form a word is reduced to can differ from before, so the order of results can change. In English, `redirect` now finds a page titled "Redirections", and `deploy` finds "deployment".
- **Kazari updated to v1.2.2 and Nuri to v1.2.0:** code blocks are highlighted with newer grammars and themes, and token colors match VS Code more closely. Colors change in some blocks written in C++, C#, CSS, PHP, Ruby, Rust, SQL, Svelte, Swift and Vue, and in the Catppuccin, Kanagawa, Monokai, One Dark Pro, Red, Rosé Pine and Solarized themes. Highlighting is also faster: a first build of the Sarde documentation, with nothing cached, takes about half the time.

### Deprecated

- **`search.provider: "orama"`:** the value is now `"lantern"`, which is also the default. A site that sets `"orama"`, in `sarde.yaml` or through `SARDE_SEARCH_PROVIDER`, builds on Lantern and gets a build warning. Change the value to `"lantern"` or remove the key.

### Removed

- **Unused Alpine.js files:** every built site got `assets/vendor/alpine.min.js` and `assets/vendor/alpine-collapse.min.js` (46 KB), which no Sarde page loaded. They are no longer written. A site whose own templates load either file needs its own copy: put it under `public/` and update the path.

### Fixed

- **Search finds a phrase that includes common words:** search drops words such as "is" and "the", so `one is` was searched as `one` alone. A page that has the query as typed now comes first. A query made only of such words, such as `it is`, found nothing outside page titles, and now finds the pages that have the words together.
- **Search finds accented words typed without accents:** in French, Spanish and Portuguese, `securite`, `informacion` and `configuracao` found nothing, although `resume` found "Résumé". Letters that have no plain form in Unicode also match now: `lodz` finds "Łódź".
- **Search finds a word inside a name or a longer word:** a name such as `max_content_length`, `box-shadow` or `astro.config.mjs` was found only from its beginning, and `content` or `shadow` now finds it too. When few pages match, `leiste` finds "Seitenleiste".
- **Search results highlight each word of the query:** with a query of several words, results were highlighted only where the page had the query exactly as typed. Each word is now highlighted, in the forms search matches, and a snippet shows the place where the words are closest together.
- **No 404 in the browser console on a page in a language without word-form rules:** on a Japanese or Slovak page, for example, opening search requested a stemmer file that does not exist. Search worked, but the browser logged the failed request. The file is now requested only for a language that has one.
- **Inferred descriptions and summaries no longer show Markdown markers:** a page without a `description` gets one from its first paragraph, which kept the Markdown as written. A paragraph starting `**Cross-Origin Resource Sharing** (CORS)` showed the asterisks in the `<meta name="description">` tag, search results, feeds and list cards. The paragraph is now reduced to plain text: emphasis and code span markers are removed and a link keeps its text. The 160-character limit counts the text that remains. A `description` set in frontmatter is not changed. See [Frontmatter](/reference/frontmatter/).
- **`THIRD-PARTY-NOTICE` lists KaTeX, Mermaid, Fuse.js and the bundled fonts:** the notice did not cover these assets, which Sarde copies into built sites. It now gives the licence and copyright of each, with the SIL Open Font License text for Inter and JetBrains Mono. Release archives include the file.

## [1.9.0] - 2026-11-26

### Added

- **`pageRelURL` template function:** `pageRelURL .Page .Page.Image` resolves a path a page names from any template that shows the page, such as a list card. A relative path is read from the page's own folder and gets the base path; a file of the page's bundle also gets the page's language and version prefixes. See [Template Functions](/reference/template-functions/#urls).
- **`Permalink` on page resources:** each entry of `.Page.Resources` has a `Permalink`, the URL of the file beside the page, with the base path and the page's language and version prefixes. `RelPermalink` stays the path without prefixes. See [Route Data](/reference/route-data/#resource).
- **Per-language lists in templates:** a list page's route data has `.ListPages` and `.FeaturedPages`, the collection's pages and featured pages in the page's language, and a collection has `PagesFor`, `ListPages`, `FeaturedFor`, `IndexFor`, `TitleFor`, `TabsFor` and `LabNavTree`, which take a language code. `.Collection.Pages`, `.Featured` and `.Title` still hold every language together, so a custom list template that reads them mixes languages; switch it to the new fields. `.Collection.Tabs` holds the default language's tabs, and each tab's `NavTree`, `Pages` and `IndexPage` belong to its language. See [Route Data](/reference/route-data/#collection).
- **Per-image options in Markdown:** an attribute list right after a page bundle image, such as `![Ridge](ridge.jpg){width=800 height=400 op=fill}`, sets that image's width, height, resize operation, quality and format. It was documented for the image renderer but rendered as text. See [Images and Assets](/guides/images-and-assets/#per-image-options).
- **`site.author` names the feed and article author:** each Atom feed now carries a feed-level `<author>`, which covers entries without one, as Atom requires, and an article whose page sets no `params.author` names `site.author` in its JSON-LD. See [Site and Branding](/reference/configuration/site-and-branding/#site).
- **`size` attribute on icons:** `:icon[rocket size=24]` and `{{ icon "rocket" "" "size" "24" }}` set width and height together; a `width` or `height` next to it wins. See [Icons](/guides/icons/).
- **`sarde dev --debug-client`:** loads a script into every page that reports link clicks (and whether a script cancelled them), back-forward cache restores, errors, long tasks, `inert` elements and open dialogs, and live reload messages, to the browser console and to the terminal. Use it to find out why a page stops responding. See [Dev Server](/advanced/dev-server/#diagnose-a-page-that-stops-responding).

### Changed

- **Taxonomy `paginate_by: 0` turns term pagination off:** it meant 10 per page, as an unset key does. A term page now lists every post, without page links, as a collection's `paginate: 0` does since 1.8.0. See [Blog and Taxonomies](/guides/blog-and-taxonomies/#taxonomy-options).
- **A link to a page path nothing answers is a broken target:** an extension-less link such as `/docs/nope` that matched no page only warned `unverified internal`, and the page kept a dead link. The link check now compares it with every URL the build writes, including tag and term pages, numbered list pages, the redirect pages of the `redirects:` config, and folders under `public/` with an `index.html`: a link to one of those passes, and a link to nothing is a `broken target`, which fails the build under the default `on_broken: error`. Links to tag pages such as `/tags/go/` no longer warn. In an older docs version, an extension-less link to a page that exists only in the latest version is a broken target too. To link to a part of the deployment Sarde does not build, use a `site:` link. `on_unverified_internal` now covers only frontmatter file links. See [Internal Links](/guides/internal-links/#links-that-do-not-resolve).
- **`highlight` highlights code:** the template function wrapped the code in a plain `<pre><code>`. It now renders a code block with the site's code block engine and settings, the same way a fenced code block in Markdown renders. See [Template Functions](/reference/template-functions/#strings).
- **Docs versions do not share a cascade:** a page inherited the `cascade` of whichever version's `_index.md` held the folder's slot, so an older version's pages could take the latest version's values, and the reverse. Each version now inherits only from its own `_index.md` files. An older version with no `_index.md` in a folder no longer takes the latest version's cascade there; copy the `_index.md` files whose cascade its pages need into the version folder. See [Frontmatter](/reference/frontmatter/#cascade).
- **`:::` closes a link button opened with more colons:** a button opened with `::::link-button` needed a closing fence of at least four colons, unlike every other extension, and `sarde check-syntax` disagreed with the renderer about where it ended. Any closing fence now closes it; extra colons on the opener are a readability convention only. See [Link Buttons](/extensions/link-buttons/).
- **No git warning on a local build outside a repository:** a site that is not a git repository yet, or has no commits, warned `git strategy unavailable` on every build, including the first build of a freshly scaffolded site. Page dates fall back to the file modification time as before, but the warning now appears only when the `CI` environment variable is set, where every file has the checkout time. The warning names the cause without the raw `exit status` from git. See [Build and Output](/reference/configuration/build-and-output/#last-updated-strategy).
- **Plainer link check summary:** the line read `checked 12 links across 2 lanes`, where a lane was one collection in one language and version. It now reads `checked 12 links: no issues`, and a site with several languages or versions adds the number of combinations checked, as in `across 3 language/version combinations`. `sarde check-links` prints its summary the same way. See [Link Validation and Linting](/guides/link-validation-and-linting/#link-checker-overview).

### Deprecated

- **Config keys that never had an effect:** `markdown.katex`, `mermaid`, `cdn`, `unsafe`, `typographer`, `github_alerts`, `triple_colon_callouts` and `codeblocks.style`; `link_validation.level`, `check_anchors`, `check_images`, `fail_build` and `ignore`; `prefetch.strategy` and `delay`; `site.custom_404`; `i18n.languages.<code>.title`; and `collections.<name>.url_prefix`, `sidebar.collapsible` and `sidebar.search`. Sarde read them without acting on them; a site that sets one now gets a build warning naming the setting to use instead, such as `plugins.enabled` for KaTeX and Mermaid, `on_broken_anchor` for anchor checks, or `exclude` for skipped links. They still parse, so no config breaks. `markdown.unsafe: false` never stopped raw HTML. See [Plugins and Checks](/reference/configuration/plugins-and-checks/).

### Fixed

- **`sarde dev` refuses requests for an unknown host:** the dev server answered any `Host`, so a web page whose domain was made to resolve to your machine (DNS rebinding) could read the preview, drafts included. It now answers only `localhost` and `*.localhost`, IP addresses (so `--host 0.0.0.0` still works from another device by IP) and the host given to `--host`; anything else gets a 403 and one warning in the terminal. See [Dev Server](/advanced/dev-server/#host-check).
- **The root of a versioned collection with tabs redirects or shows the catalog:** in a collection with both `tabs` and versioning, the root page rendered as a plain page, whatever its `_index.md` held. It now behaves like any other tabbed root, once per version: `/docs/` and `/docs/v1/` each redirect to the first tab of their own version, or, when their `_index.md` has a body, list that version's tabs as cards. A root that redirects is left out of the sitemap and the search index. See [Tabbed Navigation](/guides/tabbed-navigation/#tabs-with-versioning-and-i18n).
- **Limits on slow and oversized requests:** the dev server and the Studio API server waited without limit for a client to send its request, and the API read a request body of any size. Both now drop a connection that takes more than 10 seconds to send its headers or stays idle for 2 minutes, and the API refuses a body over 10 MB. `sarde render` and the stdin mode of `sarde check-syntax` stop with an error on input over 10 MB. See [CLI Commands](/reference/cli-commands/#check-syntax).
- **Relative frontmatter images show on list cards and covers:** a page bundle's `image: cover.jpg` was written as is on the blog grid card and the slide deck card, so the browser looked for it beside the list page, and a lab card pointed it at the site root. These cards and covers now read the image from the page's own folder and add the base path. See [Images and Assets](/guides/images-and-assets/#the-public-directory).
- **`og:image` for a relative image is a valid URL:** a relative page `image` was joined straight to the site URL, as in `https://example.comcover.jpg`. It now resolves against the page's folder with the base path, and a relative `default_image` resolves against the site root. The JSON-LD Article `image` is the same absolute URL instead of the raw value. See [SEO](/plugins/seo/#open-graph-tags).
- **JSON-LD breadcrumbs point at the right pages:** the `BreadcrumbList` items had no base path, language prefix or version segment, so on a site served from a subfolder they pointed outside it, and on a translated page at the default-language pages. They now match the visible breadcrumbs. See [SEO](/plugins/seo/#json-ld-structured-data).
- **Undated pages no longer claim a publish date:** when a page set no `date`, `datePublished` and `article:published_time` came from the file's modification time, so an edited page could claim a publish date after its `dateModified`, and a fresh checkout reset every one. They are now set only for a date from frontmatter or a `YYYY-MM-DD-` filename prefix. See [SEO](/plugins/seo/#open-graph-tags).
- **A fallback page's `og:locale` names its language:** an untranslated page's fallback copy under `/fr/` declared `fr_FR`, although its text is in the default language. It now declares the default language's locale. See [SEO](/plugins/seo/#open-graph-tags).
- **Self-hosted videos honor `build.base_path`:** a `:::video` with a site-absolute `src`, such as `/media/lecture.mp4`, kept that path on a site served from a subfolder, so the video did not load. It now gets the base path, like images. See [Video](/extensions/video/#self-hosted-video).
- **Titles and descriptions on list cards keep the base path:** `markdownify` left a site-absolute link or image, such as `[Guide](/docs/guide/)` in a description, without the base path, so it broke on list cards and in custom templates. It now adds the base path. See [Template Functions](/reference/template-functions/#strings).
- **`image` and `resize_image` honor `build.base_path`:** the template functions wrote the bundle file's URL and every processed variant without the base path. See [Template Functions](/reference/template-functions/#assets).
- **Inferred descriptions skip images:** a page that opened with an image got that image as its inferred description and summary, so its list card showed the image and its meta description the raw Markdown. Lines that hold only images are now skipped, and an image inside the first paragraph is dropped. See [Frontmatter](/reference/frontmatter/#meta-fields).
- **Links to untranslated pages work under `i18n.fallback: omit`:** an extension-less collection-root link on a French page to a page with no French translation pointed at a `/fr/` URL that `omit` never builds, and the link check reported it as fine. It now points at the default-language page. See [Internal Links](/guides/internal-links/#language).
- **Blog lists show one language:** on a multi-language site, `/blog/` listed the French posts too and `/fr/blog/` linked to the English originals; numbered pages were built for one language only, so `/blog/` could link to a `/blog/page/2/` that did not exist, and `sarde dev` wrote French content there after an edit. Each language's list now shows its own posts and the fallback copies of untranslated ones (none under `i18n.fallback: omit`), with its own numbered pages under its language prefix. The featured posts, `recentEntries` and the homepage collection cards follow the page's language too. See [Internationalization](/guides/internationalization/#fallback-pages).
- **A translated labs index shows its cards:** `content/fr/labs/_index.md` rendered without the lab cards `/labs/` shows, because the French and English pages of a folder shared one section and the French one lost it. Lab sidebars, step counts and Previous and Next links also mixed both languages' steps, so the English "Step x of N" counted the French steps. Each language now gets its own labs tree, and slide deck and default lists get the same fix. See [Internationalization](/guides/internationalization/#fallback-pages).
- **Collections are named in the page's language:** the header, breadcrumbs, search results, feeds and social cards used one collection title for every language, taken from whichever language's `_index.md` sorted first, so English pages could show the French title. They now use the title of the collection's `_index.md` in the page's language. See [Internationalization](/guides/internationalization/#fallback-pages).
- **Numbered list pages keep their styles in `sarde dev`:** after an edit, `/blog/page/2/` was re-rendered without the site's custom CSS, theme script and icon sprite.
- **`nav.yaml` problems are reported:** a tab's `nav.yaml` that failed to parse fell back to the auto-generated sidebar without a word, and a `page` that matched no page dropped its entry and nested items silently. The build now warns with the file, and the line for an unknown `page`. A reference that resolves in any language or version does not warn. See [Navigation and Sidebar](/guides/navigation-and-sidebar/#manual-tab-sidebar-with-nav-yaml).
- **`nav.yaml` finds pages by their source filename:** a `page` ref such as `guide/01-introduction` never resolved, because URLs drop the numeric prefix, so its entry vanished. Both `guide/01-introduction` and `guide/introduction` now resolve. See [Navigation and Sidebar](/guides/navigation-and-sidebar/#manual-tab-sidebar-with-nav-yaml).
- **`tabs: false` in a collection's `_index.md` works:** the top-level key was ignored and warned `unknown frontmatter key "tabs"`, so the collection stayed tabbed. It now turns the tab bar off, as `collections.<name>.tabs: false` does. See [Frontmatter](/reference/frontmatter/#page-level-fields).
- **`featured`, `robots` and `layout: labs` no longer warn:** `featured: true` and `robots` worked, or were documented, but warned as unknown frontmatter keys, and a top-level `robots` never reached the page's robots meta tag. `layout: labs` warned as an unknown layout. All three are recognized now, and `robots` sets the tag. See [Frontmatter](/reference/frontmatter/#meta-fields).
- **A custom `PageBanner.html` builds without a nil check:** an override that read `.PageBanner` without `{{ if .PageBanner }}` failed the build on the first page without a banner, because the layouts called the component on every page. They now call it only on pages with a banner. See [Page Banners](/guides/page-banners/#customize-the-template).
- **Builds are reproducible:** two builds of one site could differ: the ids of `:::tabs`, annotations, galleries and image comparisons came from one counter shared by every page, so they followed the render order; taxonomy pages listed the other languages in random order; tag pages came in random order in `sitemap.xml` and `llms.txt`; the order of transparent sections' pages could vary; and when two files resolved to one URL, either could be written. These now come out the same on every build, and the first of two colliding files is kept, the one the collision warning names.
- **An unknown collection `sort` field warns:** `sort: "weight asc"` silently sorted by title, since the field is `order`, and a misspelled direction sorted ascending. Both now warn at build time. See [Content and Collections](/reference/configuration/content/#collections).
- **`images.dimensions` and `prefetch.enabled` work:** `images.dimensions: false` kept the `width` and `height` attributes, and `prefetch.enabled: false` kept the prefetch script. Both settings now take effect. See [Build and Output](/reference/configuration/build-and-output/#images).
- **`images.max_width` caps every variant:** the full-size variant of a wider image ignored `max_width`, so a 3000px photo still shipped at 3000px, and with `op=fill` that variant was not cropped, mixing aspect ratios in one `srcset`. It is now scaled down to `max_width` and goes through the same resize. The `sizes` attribute, a fixed string before, now follows `images.widths` or a per-image `width`. See [Images and Assets](/guides/images-and-assets/#responsive-image-generation).
- **Image settings take effect without a clean build:** changing an `images.*` setting kept serving pages from the page cache with the old image markup.
- **Incremental link checks follow the link policies:** in `sarde dev`, the link check after an edit read `check_anchors`, `check_images` and `fail_build` instead of `on_broken_anchor` and `on_broken`, so it could disagree with `sarde build`. It now uses the same policies and reports without failing the rebuild.
- **The link report names the same language and version on every build:** a link reported in several languages or versions, shown once with a count, could name a different language or version from one build to the next.
- **Icon sets from `sarde icons add` load without `icons.sets_dir`:** the command saved sets into `icon-sets/`, but the build read that folder only when `icons.sets_dir` named it, so the new icons showed the placeholder. `icon-sets/` is now read by default, and loading a set re-renders cached pages that showed its icons as placeholders. See [Icons](/guides/icons/#add-icon-sets).
- **Unknown icons warn:** a misspelled icon name silently rendered the placeholder icon. The build now warns once per unknown name. See [Icons](/guides/icons/#icon-resolution).
- **Term icons render as icons:** the taxonomy list and term pages printed a term's `icon` from `data/<taxonomy>.yml` as its name, such as `leaf`. They now draw the icon, as tag chips do. See [Blog and Taxonomies](/guides/blog-and-taxonomies/#term-metadata).
- **`sarde new` checks for a site:** `sarde new <collection>`, `sarde new course` and `sarde new directive` run outside a site created `content/` or `directives/` in the current folder. They now stop with the same "not a Sarde site" message as `sarde build`.
- **The starter theme honors `theme.dark: false`:** its base layouts kept the dark mode script, so a visitor's system setting still turned pages dark. They now render light-only, like the default theme.
- **The starter theme shows its amber accent:** `themes/starter/theme.yaml` set the accent under the unknown token name `primary`, so the starter used the default accent. The token is now `accent`, and a theme's `theme.yaml` that sets an unknown token warns at build time with the closest name. See [Creating a Theme](/customization/creating-a-theme/#set-the-design-tokens).
- **Search leaves out fallback copies and unwritten pages:** the search index listed pages with `render: false`, which are never written, and the fallback copies of untranslated pages, which repeat the default-language pages. Both are now left out, as `telescope` already left out `render: false` pages; the sitemap leaves out `render: false` pages too. See [Search](/plugins/search/#edge-cases).
- **Chrome DevTools no longer floods the `sarde dev` log:** DevTools requests `/.well-known/appspecific/com.chrome.devtools.json` on every page, and each request printed a `[WARN] [404]` line and counted as a warning. The dev server now answers it quietly.
- **Cascade follows the page's language:** the `_index.md` files of two languages in one folder shared one slot, so French pages could inherit the English `cascade`, or English pages the French one. Each language now inherits from its own `_index.md` files, and a folder with no `_index.md` in a language passes on the default language's cascade. See [Frontmatter](/reference/frontmatter/#cascade).
- **Collections without an `_index.md` get a list page in every language:** the generated list page took the language of the collection's first page, which on a blog is the newest post, so when that post was French, `/blog/` did not exist. The page had no language switcher either, and only one collection's generated page got fallback copies. Each language with pages in the collection now gets its own generated list page, and the pages link to each other. See [Internationalization](/guides/internationalization/#fallback-pages).
- **Translated page bundles keep their own files:** a file with the same name in two languages' copies of a page bundle was written to one path, so one language's file replaced the other's, and an older docs version's bundle files collided with the latest version's in the same way. Each copy of a page now has its bundle files beside it, under its language and version prefix, such as `/fr/blog/trip/cover.jpg`, and a fallback page gets a copy of the default-language files. Relative links to bundle files, such as `[Slides](slides.pdf)`, now resolve on translated and fallback pages. See [Images and Assets](/guides/images-and-assets/#the-public-directory).
- **Content lint skips generated pages:** `frontmatter_required` flagged tag and term pages, generated list pages, and the fallback copies of untranslated pages, none of which has a file to fix. See [Content Lint](/plugins/content-lint/#edge-cases).
- **`sarde dev` keeps inherited values after a save:** a saved page lost what it inherited through `cascade`, such as a banner, slide decks lost the presentation layout, and lab steps lost the labs layout and progress bar, until the next full build. Reordering the steps of a lab linked prev and next across labs.
- **`sarde dev` honors `versioning.fallback` and `permalinks` after a save:** on a multi-language site, a save added the fallback pages that a collection's `versioning.fallback: omit` leaves out, and the fallback copies of the saved page lost their prev and next links. With a site-level [`permalinks`](/reference/configuration/content/#permalinks) pattern, a saved page was written at the collection's default URL instead of the pattern's.
- **Tag pages keep the language switcher and styles in `sarde dev`:** tag and term pages written after a save had no language switcher or hreflang links, none of the site's stylesheets or theme script, and no plugin output such as SEO tags.
- **Tab labels follow the page's language:** on a multi-language site with tabbed docs, every language showed the tab titles, icons, descriptions and order of whichever language's `_index.md` held the folder's slot, so French pages could show English tab names, and a collection root without a body could redirect to a tab out of the reader's order. Each language now builds its own tabs from its own `_index.md` files, and a tab with no translation uses the default language's. See [Tabbed Navigation](/guides/tabbed-navigation/#tabs-with-versioning-and-i18n).
- **`.Collection.NavTree` is the default language's tree:** on a multi-language site it held the tree of the first language by weight, or by page order in `sarde validate`, so a default language with a higher weight lost its place. A single-language versioned collection had no `NavTree`, so `navFor` returned nothing. See [Route Data](/reference/route-data/#collection).
- **The latest docs version gets a landing page:** when only an older version had a root `_index.md`, such as `docs/v1/_index.md` with none in `docs/`, `/docs/` was not built, the collection took the older version's title, and that version's `tabs: false` turned tabs off for every version. The latest version now gets a generated landing page titled from the directory name; add `docs/_index.md` to set its title and content. See [Versioning](/guides/versioning/#content-directory-layout).
- **`sarde dev` updates pages of transparent sections:** after an edit to a page in a section with `transparent: true`, the parent section's list and the sidebar kept the page's old title and description until the next full build. The `siblings` template function now returns the parent section's pages for such a page, where it returned nothing. See [Content and Collections](/guides/content-and-collections/#transparent-sections).
- **One-line directives render as text and no longer swallow the page:** `:::badge(type="note") Changed :::` never rendered as a badge, and inside a container such as `:::note` it made the container run to the end of the page. `:::note Text :::` opened an aside that did the same. A block opened and closed on one line now renders as text everywhere, the container around it closes where written, and `sarde check-syntax` reports a one-line fence instead of an unclosed block. Put the closing `:::` on its own line. See [Using Extensions](/extensions/using-extensions/#nesting).
- **Badge, link card, link button and video closers ignore case:** `:::/BADGE` or `:::/Link-Card` printed as text inside the block and left it open, while `sarde check-syntax` treated it as a closer. These closing fences now fold case and accept the same aliases as every other extension. See [Using Extensions](/extensions/using-extensions/#nesting).
- **Image cache entries are written in one step:** an entry in `.cache/images` was written in place, so in a parallel build one worker could read an entry another was still writing and process the image again. Entries are now written to a temporary file and renamed into place.

## [1.8.0] - 2026-11-01

### Added

- **Search counts use every plural form a language has:** the search modal sent only the `_one` and `_other` forms of `search.results_count` and `search.matches_in_page`, so a language with more plural forms, such as Arabic or Polish, always showed its `_other` text. The modal now also receives the `_zero`, `_two`, `_few` and `_many` forms the page's language defines, and picks one with the language's plural rules; a form the language does not define still falls back to `_other`. See [Search](/plugins/search/#ui-strings).
- **`sarde dev` marks blocks with their source line:** each paragraph, heading, blockquote, list, list item and table on a page served by `sarde dev` carries a `data-sd-line` attribute with the line of the Markdown file it starts on, frontmatter included, so an editor can scroll its source and the preview together. `sarde build` output is unchanged. See [Dev Server](/advanced/dev-server/#source-lines).

### Fixed

- **Editing `kazari.config.yaml` takes effect without a restart:** `sarde dev` ignored changes to the file, and changing an option that affects only the code block HTML, such as `lineNumbers`, left cached pages in place in `sarde dev` and `sarde build`. A change now rebuilds the site with the new options. See [Dev Server](/advanced/dev-server/#change-classification).
- **Images honor `build.base_path`:** an image with a site-absolute path, such as `![Logo](/images/logo.svg)`, kept that path on a site served from a subfolder, so it broke. This covered Markdown images, `:::figure`, `:::gallery`, `:::image-compare`, a blog post's cover and grid card image, slide deck cards, and `og:image`. Lab card and homepage hero images also got the page's language prefix, so they broke on translated pages. These paths now get the base path and never a language prefix; full URLs and relative paths are unchanged. See [Images and Assets](/guides/images-and-assets/).
- **Search leaves out tag pages:** the search index included the taxonomy pages, `/tags/`, each tag's page such as `/tags/python/`, and its numbered pages, so searching for a tag name returned a page that only lists other pages. Taxonomy pages are no longer indexed. See [Search](/plugins/search/#edge-cases).
- **Search breadcrumbs name each level once:** the breadcrumb under a result repeated the collection, as in `Docs > Docs > Guides`, and included transparent sections. Heading results on a section's `_index.md` page repeated the section title, and heading results on a page outside any collection started with a stray `>`. Breadcrumbs now match the page's own breadcrumbs, as in `Docs > Guides`, and a heading result on a page outside any collection shows the page title alone. See [Search](/plugins/search/#heading-documents).
- **`paginate: 0` turns pagination off:** a blog collection ignored `paginate: 0` and kept 10 posts per page, because `0` counted as unset. It now lists every post on one page, without page links. A list using a `blog/` template without pagination also showed the collection's own `_index.md` as a post; it now shows posts only. See [Blog and Taxonomies](/guides/blog-and-taxonomies/#pagination).
- **`og:locale` tags name real locales:** a bare language code was repeated as its region, so English pages declared `en_EN` and Japanese pages `ja_JA`; `og:locale:alternate` listed the page's own locale among its translations; and a single-language site always declared `en_US`, whatever its `site.language`. A bare code now gets its most likely region (`en_US`, `ja_JP`), the alternates list only the page's other languages, and a single-language site uses `site.language`. See [SEO](/plugins/seo/#locale-normalization).
- **The scaffold's example color override works:** uncommenting the `overrides` example in a new site's `sarde.yaml` failed the build with `unknown token "primary"`. The example now sets `accent`. See [Themes and Styling](/guides/themes-and-styling/#overriding-tokens).

## [1.7.0] - 2026-10-28

### Added

- **`sarde deploy --build --format json` reports the build:** the build's result, log lines and phases were discarded, so tooling saw nothing of the build until the deploy started, and a failed build left only a `build_failed` envelope. The event stream now opens with `build_start`, carries each log line as `build_log` and each finished phase as `build_phase`, and ends the build with `build_result`, the object `sarde build --format json` prints, warnings included. Without `--build` the stream is unchanged. See [`deploy`](/reference/cli-commands/#json-output).

### Changed

- **`image_alt_required` checks HTML images:** the rule flagged only Markdown images with empty alt text (`![](...)`), so an `<img>` tag with no `alt` attribute passed. It is now flagged too. An empty `alt=""` marks a decorative image and still passes. Sarde Studio's editor applies the same rule. See [Content Lint](/plugins/content-lint/).
- **Code block themes are set in `kazari.config.yaml`:** on a site created with `sarde new site`, `light_theme` and `dark_theme` under `markdown.codeblocks` in `sarde.yaml` did nothing and nothing said so, because the scaffolded `kazari.config.yaml` sets `themes`, which wins. The two keys are now deprecated and warn at build time; they still apply when `kazari.config.yaml` sets no `themes`. `markdown.codeblocks.theme`, `theme.code_light` and `theme.code_dark`, which never had an effect, are deprecated and warn too. Set `themes.light` and `themes.dark` in `kazari.config.yaml` instead. See [Code Blocks](/guides/code-blocks/#configuration).

### Fixed

- **No code in auto descriptions:** a page with no prose took its description from the rendered HTML, code blocks and Mermaid source included, and the page header showed that text under the title. The rendered fallback now skips code blocks, diagrams and math, and a description it writes is marked inferred, so the header never shows it. RSS, Atom and social cards use the same text.
- **`~~~` code blocks in auto descriptions:** the first-paragraph extractor treated only backtick fences as code, so the content of a tilde fence could become the page description or summary. Both fence kinds now count, and a closing fence must be at least as long as the opening one.
- **Config errors list the allowed values once:** a config with several unknown plugins in `plugins.enabled` printed the full list of plugin names after each one. Later errors with the same list now point back to it. JSON output is unchanged.
- **Renaming `public/` while `sarde dev` runs on Windows:** the dev server held a watch on every folder inside `public/`, and Windows refuses to rename a folder while a folder inside it is open, so the rename failed with "Access is denied". On Windows the dev server now watches `public/` through one handle on the folder itself, which does not block it, and on every platform a renamed or removed folder drops its watches. A new folder in the project root that is not one of the watched folders is no longer watched.
- **A `sarde.yaml` with no settings is valid:** an empty or comments-only `sarde.yaml` stopped every command with `Error: resolving config: sarde.yaml: EOF`, and Sarde Studio could not open the project, because the strict config loader treated a file without a YAML document as an error. Such a file now loads as a config that sets nothing, so the site builds with the defaults, and saving the site settings in Studio writes them into it. See [Core Concepts](/start-here/core-concepts/#configuration).
- **Pages without a frontmatter `title` build cleanly:** a page that took its title from its first heading or its file name printed `ERROR [title] is required` in `sarde build` and `sarde validate`, which also failed `sarde validate --strict`, because the check read the frontmatter instead of the inferred title. The check now reads the title after inference, and `sarde schema` and `sarde catalog` no longer mark `title` as required, so Sarde Studio stops flagging an empty title field. See [Writing Content](/guides/writing-content/#frontmatter-basics).
- **Links to other sites stay intact:** a full URL in a `nav.yaml` `url`, in a frontmatter `prev` or `next` `link`, or passed to the `relURL` template function went through the site path resolver, so `https://example.com` became `/https:/example.com`, and a `mailto:` or `tel:` link in the header or footer became a site path unless it was marked `external`. In `nav.yaml`, `external: true` did nothing, because the default theme's sidebar never rendered it. A URL with a scheme, such as `https:`, `mailto:` or `tel:`, or one starting with `//` now passes through unchanged, a site path such as `/blog/` still gets the base path and language prefix, and `external: true` opens a `nav.yaml` link in a new tab with `rel="noopener noreferrer"`. See [Navigation and Sidebar](/guides/navigation-and-sidebar/#manual-tab-sidebar-with-nav-yaml).
- **hreflang tags name each language once, with its own URL:** every translated page listed its own language twice, and a page in a non-default language pointed the default language's tag and `x-default` at its own URL, such as `/fr/docs/guide/` instead of `/docs/guide/`, because the theme added the page on top of a list that already held it and gave every link the page's language prefix. A page now gets one tag per language it exists in, its own included, each with that language's absolute URL, and `x-default` points at the default-language version. Translation links in route data gain an `AbsURL` field for themes that write their own tags. See [SEO and Feeds](/guides/seo-and-feeds/#hreflang-alternates).
- **`theme.dark: false` and `header.theme_toggle: false` take effect:** nothing read either key, so the light/system/dark toggle always showed and pages switched to dark with the visitor's choice or system setting. `header.theme_toggle: false` now hides the toggle, and dark mode keeps following the system setting. `theme.dark: false` makes the site light-only: no toggle, and pages stay light whatever the system setting. See [Themes and Styling](/guides/themes-and-styling/#dark-mode).

## [1.6.0] - 2026-10-18

### Added

- **`sarde i18n strings`:** lists the translation strings of every layer (built-in, theme, and project) as JSON, with the layer each value comes from and any file that fails to parse. See [`i18n strings`](/reference/cli-commands/#i18n-strings-project-dir).
- **`sarde deploy --build`:** builds the site, then deploys it, in one run and under one output-directory lock. With `--format json`, stdout keeps only the deploy events, and a failed build ends with a `build_failed` envelope. The build sees a `--provider` override, so the redirect files match the host. See [`deploy`](/reference/cli-commands/#deploy).
- **The link check covers frontmatter links:** `image`, `prev.link` and `next.link`, and `prev` or `next` given as a slug, are checked with the body's links in `sarde build`, `sarde check-links` and `sarde dev`. An image must exist under `public/` or beside a page bundle's `index.md`, and a link must name a page, a heading or a static file. Findings show the field instead of a line, and the JSON report adds `field`. See [Frontmatter links](/guides/link-validation-and-linting/#frontmatter-links).
- **`requires` in an external `plugin.yaml`:** lists the ids of plugins the plugin needs enabled, like the built-in plugins' `requires`. It is informational: `sarde plugins --format json` and `sarde plugin info` show it, and an id that matches no plugin is a build warning. See [External plugin authoring](/advanced/external-plugin-authoring/#the-plugin-yaml-manifest).

### Changed

- **`sarde validate --format json` prints its result:** only a fatal error used to be JSON; a successful run printed the human summary, so tooling had to parse text. Stdout now carries one object with `ok`, the page and collection counts, the duration, and every warning with its file, field, message, level and line. `--strict` with warnings sets `ok` to `false` and exits 1. See [`validate`](/reference/cli-commands/#validate).
- **Date-prefixed file names lose the date from their URL:** `2026-03-15-hello-world.md` was served at `/blog/03-15-hello-world/`, because `2026` was read as a sidebar order, while its slug was `hello-world`. The URL is now `/blog/hello-world/`, matching the slug, and the page takes its date from the name (the file's modification time used to win). The old URL redirects to the new one, so published links keep working; a page or a redirect of your own at that path takes priority. The link check warns about links in your pages to the old URL (`unverified internal`), so update them. In a collection with a `permalink` pattern, `:year`, `:month` and `:day` also come from the name now, and the old URL gets no redirect. Two posts in one folder that differ only by the date now share a URL; the build warns and keeps the first. See [Writing Content](/guides/writing-content/#date-filename-prefixes).
- **The `academic` preset sets serif headings only:** it set the Merriweather stack as `font-sans`, which also styles the sidebar, navigation and forms, so the whole interface turned serif. The stack now goes to `font-heading`: headings stay in Merriweather, while text and the interface use the default sans stack (Inter). `theme.web_fonts` still loads Merriweather. To keep the old look, set `theme.font_family: "'Merriweather', 'Georgia', serif"`. See [Themes and Styling](/guides/themes-and-styling/#preset-typography).

### Fixed

- **Bundle images honor `build.base_path`:** the responsive variants and the fallback `<img>` of a page-bundle image were written as root-absolute URLs, so a site served under a base path requested them from the wrong place. Both now carry the base path, in production builds and in `sarde dev`. See [Images and Assets](/guides/images-and-assets/#page-bundles).
- **Labs landing pages show their title:** the labs collection root and, in a course > lab > step layout, each course page now render the page title, description, and body above the card grid, so the page has a heading like the course catalog. Each card shows a tile with the index page's `sidebar.icon` or the initials of its title, and its `sidebar.badge`. Counts are pluralized ("1 lab", not "1 labs") and come from the new `labs.lab_count` and `labs.step_count` translation strings. A lab's step count includes the Overview, so it matches the progress bar inside the lab, and a single-page lab shows "1 step" instead of no count. Lab cards also honor `build.base_path`. See [Labs](/teaching/labs/#layouts).
- **Netlify answers redirects with a 301:** Netlify serves a file that exists at a path instead of a plain `_redirects` rule for it, and the build writes an HTML redirect page at every old path, so the 301 never fired. When the site targets Netlify (`deploy.provider: netlify` or `deploy.redirect_format: netlify`), each rule is now forced with `301!`. Other hosts keep the plain `301`. See [Redirects](/plugins/redirects/#netlify-cloudflare-redirects).
- **`sarde deploy` takes the output lock:** a deploy could upload `dist/` while `sarde dev` or a build was rewriting it, and `sarde dev` writes drafts into it. The deploy now holds the same lock as `sarde build` until the upload ends, and fails while another process holds it. See [`deploy`](/reference/cli-commands/#deploy).
- **Config errors suggest the closest valid value:** an invalid choice, such as a misspelled plugin name in `plugins.enabled`, listed the valid values in a different order on every run, sometimes twice when a project plugin shared a built-in's name. The list is now sorted without duplicates, and a value within two edits of a valid one adds `did you mean "search"?`. JSON error details carry it as `suggestion`. See [JSON error envelope](/reference/cli-commands/#json-error-envelope).
- **Non-Latin file names get a slug:** a page named only in characters outside the Latin alphabet, such as `日本語.md`, had an empty slug, so a `/blog/:year/:slug/` pattern gave every such post of a year the same URL. Its slug is now the same 8-character hash its default URL already used, and `:title` falls back the same way. See [Writing Content](/guides/writing-content/#date-filename-prefixes).
- **Tag links find every term:** a non-Latin tag such as `日本語` linked to `/tags//`, and a tag with a custom `permalink` in `data/tags.yml` linked to a page that was never generated and lost its label, color and icon. `termURL` and `lookupTerm` now find both. `sarde dev` also refreshes the term page when such a tag is removed from a post. See [Term metadata](/guides/blog-and-taxonomies/#term-metadata).
- **`sarde dev` stops serving deleted output:** the dev server never pruned its output directory, so a deleted page's pagination, a file removed from `public/`, or a scheduled page from an earlier `--future` run stayed served until a `sarde build`. Every full build in the dev server now removes what it no longer writes, and keeps the social cards a production build left. See [Dev Server](/advanced/dev-server/#change-classification).
- **`sarde dev` reloads translation strings:** an edit under the project's `i18n/` folder did nothing until a restart, because the folder was not watched. It now rebuilds like a template change. The announcements and Telescope plugins also kept the first build's strings on a reused builder; they now use the latest. See [Dev Server](/advanced/dev-server/#file-watching).
- **`sarde dev` watches `public/`:** every `public/` path was ignored, so the documented CSS hot-swap never fired and a new or changed static file needed a restart. CSS files under `public/` now hot-swap, other files rebuild, and a deleted CSS file leaves the output. See [Dev Server](/advanced/dev-server/#css-hot-swap).
- **`sarde plugins` lists the feeds' `collections` option:** the RSS and Atom plugins read `collections`, but their catalog entries declared only `limit`, so tools that render plugin settings from `sarde plugins --format json` could not offer it. See [Feeds](/plugins/feeds/).
- **`sarde plugins` and `sarde schema` are documented:** the CLI reference had no section for either command. See [`plugins`](/reference/cli-commands/#plugins) and [`schema`](/reference/cli-commands/#schema).
- **`sarde i18n status` and `i18n scaffold` read content as the build does:** on a site whose default language sits at `content/`, the other language folders counted as collections, so `sarde i18n scaffold . de` wrote `content/de/fr/_index.md`. Status counted files without pairing them, so a French page with no English source counted as translated, and `content.dir` was ignored. Both commands now skip language folders, honor `content.dir`, and status pairs each translation with its source by path. A `content/<default>/` folder, which the build reads as a collection, now gets a warning instead of being treated as the default language's root. See [`i18n status`](/reference/cli-commands/#i18n-status-project-dir).
- **Aliases on multilingual sites point at the page:** on a site with more than one language, an untranslated page's `aliases` redirected to its fallback copy in another language (for example `/fr/blog/hello/`), because the copies inherit the aliases and the last one written won. Both the HTML redirect pages and the `_redirects` and `vercel.json` rules now point at the page itself. See [Redirects](/plugins/redirects/#page-aliases).

## [1.5.1] - 2026-10-07

### Added

- **`rootURL` template function:** resolves a path against the site's base path without the page's language prefix, for files that exist once at the site root, such as `/sitemap.xml` or theme fonts. See [Template Functions](/reference/template-functions/#urls).

### Fixed

- **Translated pages linked a missing sitemap and font:** a page in a non-default language linked `/<lang>/sitemap.xml` and preloaded `/<lang>/assets/fonts/InterVariable.woff2`. Neither file exists, so the browser fetched two 404s on every translated page. Both links now point at the site root.
- **`Inter Tight` no longer preloads Inter:** the theme preloaded the bundled Inter font whenever a font stack contained the text "Inter", so a stack such as `'Inter Tight', sans-serif` or `Interstate` downloaded a font the page never used. Font names now match in full.
- **The sitemap switches agree:** with `sitemap` in `plugins.disabled`, the build summary still counted a sitemap and every page still linked `sitemap.xml`. `build.sitemap: false` had no effect, although the docs say it turns the sitemap off. Either switch now removes the file, the `<link rel="sitemap">` tag, the robots.txt `Sitemap:` line, and the count.
- **Link check failures name the cause once:** a build stopped by link errors reported `build failed: build failed: link validation errors found`. The prefix now appears once.

## [1.5.0] - 2026-10-07

### Added

- **Catalog page for tabbed collections:** when the root `_index.md` of a tabbed collection has a body, the collection root (for example `/courses/`) renders as a full-width catalog: the root's title, description, and body, then one card per tab with its tile, description, and sidebar badge. A root `_index.md` with only frontmatter still redirects to the first tab. Override the markup with `layouts/<collection>/catalog.html`. See [Tabbed Navigation](/guides/tabbed-navigation/#the-collection-root).
- **Course site template:** `sarde new site my-college --template course` (or `-t course`) creates a course site with two sample courses (lessons, assignments, and per-course announcements and schedule pages), hands-on labs grouped by course, and a site-wide announcements page. The site includes a GitHub Actions workflow that publishes it to GitHub Pages. Scroll to top, reading progress, and focus mode are enabled for long lessons and labs. Templates are downloaded from the [getsarde/sarde-templates](https://github.com/getsarde/sarde-templates) repository, pinned to the release's `vX.Y` tag with a fallback to `main`, and cached under `~/.sarde/templates` so later runs work offline. `--template owner/repo[/path][#ref]` or a `github.com` URL starts from a folder of any public repository. An unknown template name or a failed download fails before anything is written. See [CLI Commands](/reference/cli-commands/#template-sources).
- **`initials` template function:** returns up to two uppercase letters from a string, for monogram tiles. `initials "Go Essentials"` gives `GE`. See [Template Functions](/reference/template-functions/).
- **Netlify, Cloudflare Pages and Vercel deploys:** `sarde deploy` now publishes to all three through their APIs, with no provider CLI needed. Tokens come from `NETLIFY_AUTH_TOKEN`, `CLOUDFLARE_API_TOKEN` and `VERCEL_TOKEN`, never from `sarde.yaml`. Only files the provider does not already have are uploaded, uploads retry on rate limits, and the command prints the live URL. New `deploy.account_id` (Cloudflare) and `deploy.team_id` (Vercel) settings; `CLOUDFLARE_ACCOUNT_ID` and `VERCEL_ORG_ID` override them. See [Deploying](/start-here/deploying/).
- **`sarde deploy --check`** verifies the token and access to the configured site or project without uploading anything.
- **`sarde deploy --format json`** streams newline-delimited progress events (steps, upload progress, the result with the live URL and deploy ID) for tools such as Sarde Studio. Failures end with the shared error envelope, which now carries an optional `code` (`auth`, `not_found`, `rate_limited`, `limit`, `network`, `canceled`, `config`, `provider`).
- **GitHub Pages custom domain:** `deploy.cname` writes the `CNAME` file on every deploy, so a force-push no longer drops a custom domain.
- **Heading font:** `theme.font_heading` (or the new `font-heading` token) sets the font for `h1` to `h6`. Headings follow `theme.font_family` until it is set. See [Theme Tokens](/reference/theme-tokens/#fonts).
- **Font size scale:** `theme.font_scale` (or the new `text-scale` token) multiplies the whole `text-xs` to `text-5xl` scale, so body text and headings grow or shrink together. Accepts `0.5` to `2`; a value outside that range is a config error.
- **Web fonts:** `theme.web_fonts: google` or `bunny` loads the theme's fonts that Sarde does not bundle from Google Fonts or Bunny Fonts, so the `clean` and `academic` presets, and any Google Fonts family set in `font_family`, `font_heading`, or `font_mono`, look the same for every visitor. Sarde requests only families in the Google Fonts library, in one stylesheet after a preconnect. Off by default; the service receives each visitor's IP address. See [Web fonts](/guides/themes-and-styling/#web-fonts).
- **Plugin requirements in the catalog:** `sarde plugins --format json` gives each plugin a `requires` list of plugin ids it needs enabled. `social_cards` requires `seo` and `search_highlighter` requires `search`. The field is omitted when empty, and the catalog version is unchanged.
- **`sarde schema <collection>`** prints a collection's resolved frontmatter schema: every catalog field that applies to its layout and inferred type, merged with the collection's custom `frontmatter_schema`, each labeled `catalog` or `custom`. `--format json` prints the same data for tools such as Sarde Studio.
- **Icon lists in timelines and details:** a list inside a timeline entry or a details panel whose items each open with an `:icon[...]` uses the icons as markers instead of bullets. See [Timeline](/extensions/timeline/#icon-lists).
- **Plugin translation capability**: `BeforeRenderContext.T(lang, key)` resolves UI strings through the site's i18n layers for any plugin's per-page hook.

### Changed

- **Named closing fences close nested blocks:** `:::/name` is the documented way to close a block that contains other blocks. It closes the nearest open block with that name, closes any inner block left open, and matches case-insensitively. `:::/aside` closes an aside of any type and `:::/filetree` is accepted for `:::file-tree`. Bare `:::` and longer fences (`::::`) work as before. Fence lines inside fenced code blocks no longer count toward nesting. See [Nesting](/extensions/using-extensions/#nesting).
- **`sarde check-syntax` follows the renderer:** a `:::/name` fence that skips an unclosed inner block reports that block as closed implicitly, a closer that matches no open block no longer removes the block from the stack, `:::/ name` and `:::/name extra` are reported as malformed, code fences are matched by character and length, and the `:::/aside` and `:::/filetree` aliases are understood.
- **Build output:** `sarde build` prints its header first, shows the phase in progress on one line in an interactive terminal, and ends with a line that counts every warning, such as `Built 143 pages in 1501 ms, 3 warnings (1 in the log above)`. Warnings are listed before that line, sorted by file, each with a `path:line:col` location relative to the current directory, and identical warnings appear once with a count. Plugin messages such as `Generated sitemap.xml` print only with `--verbose`, which also prints each phase's duration as it finishes and the five slowest pages. The link check summary counts findings by policy (`1 error, 2 warnings`, or `no issues`) and prints one line per finding with its location. See [Build output](/reference/cli-commands/#build-output).
- **Build JSON additions:** `sarde build --format json` adds `Links` (link check counts), `SlowestPages`, and `Line` and `Col` on each warning. Link check warnings carry `Field: "link"`, warnings are sorted by file and line, and `PhaseTimings` gains `Initializing`, `Checking links`, and `Bundling assets`, so `Discovering content` and `Template setup` no longer include that work. Existing fields keep their names and types.
- **Announcement banners appear above the site header:** banners from the announcements plugin now render in a full-width, one-line strip above the navigation bar on every layout (two lines on phones), instead of inside the page content, and stay with the header while scrolling until dismissed. The strip shows one banner at a time, so `stack` mode behaves like `first`, and the new `banner-height` theme token (`3rem`) sets its height. Banners that are dismissed, outside their date window, or targeted at other pages no longer flash on load. A base layout ejected from an earlier version keeps the banner where it calls `{{ announcementBanner }}`; wrap that call and the Header component in `<div class="sarde-masthead">` to get the new placement. See [Announcements](/plugins/announcements/#placement).
- **Tabbed sidebars lead with an Overview entry:** the sidebar inside a docs tab no longer wraps every page in a group named after the tab, which the tab switcher already shows. The tab's pages start at the top level, and its `_index.md` becomes an **Overview** entry at the top. Rename it with `sidebar.label` or hide it with `sidebar.hidden` in the tab's `_index.md`. Tabs with their own `nav.yaml` are unchanged. See [Tabbed Navigation](/guides/tabbed-navigation/#the-sidebar-inside-a-tab).
- **Docs tab switcher redesign:** the tab dropdown at the top of the sidebar is now a tinted card with a tile showing the tab's icon (or its initials), the collection title as a small label, and up/down chevrons. Menu entries use the same tiles, and the sidebar collapse button sits further out so it no longer covers the switcher. Sites that override `DocsTabSwitcher` keep their own markup.
- **Deploy dependency:** `github.com/zeebo/blake3` (and its dependency `github.com/klauspost/cpuid/v2`) for the Cloudflare Pages asset hash.
- **Inferred descriptions no longer appear under the page title:** a page without a `description` in frontmatter used to show its first paragraph under the title and again as the start of the body. The header now shows only descriptions you write; the inferred one is still used for meta tags, search, social cards, and listings. To show text under the title, set `description` in frontmatter. Templates can check the new `.Page.DescriptionInferred` field.
- **Lab progress bar moved to the top:** the "Step X of Y" bar on lab pages now sits between the lab badge and the page title instead of below the content, and is no longer repeated at the bottom.
- **Single font names get quotes and a fallback:** a font field that holds one family name, such as `font_family: Plus Jakarta Sans`, is now written as `'Plus Jakarta Sans', system-ui, sans-serif`. A name with a digit word, such as `Source Sans 3`, was invalid CSS unquoted, and with no fallback a missing font fell back to the browser default. The fallback follows the family's Google Fonts category. Values that are already stacks are unchanged. See [Shortcut fields](/guides/themes-and-styling/#shortcut-fields).

### Fixed

- **Annotation tooltips are no longer cut off inside details and accordion blocks:** both containers clipped everything that extended past their edge, so a tooltip on a term near the edge of a panel was partly hidden. The containers keep their rounded corners and let popovers show in full.
- **`:::/aside` did not close `:::note`:** the docs said it did; the parser compared the closer against the type name only.
- **A named closer over an unclosed inner block was swallowed:** `:::/tabs` after an unclosed `:::note` inside the tabs left the tabs block open to the end of the page. It now closes the tabs block and the note.
- **A nested block on the first line after an opener was invisible to its parent:** the parent's fence tracking never saw that line, so a bare `:::` later in the block could close the wrong fence. Every nested fence is now tracked.
- **Directive fences inside code blocks broke the enclosing block:** a Markdown example showing `:::note` inside a tabs panel or details block shifted which `:::` closed the container.
- **`:::Terminal` could not be closed with `:::/Terminal`:** the opener was case-insensitive and the closer was not.
- **Docs:** the details page claimed nested details require `::::`; they never did.
- **Readable build logs in CI:** the Markdown progress counter wrote carriage returns and terminal control codes into CI logs, redirected output, and Sarde Studio's log panel, where every update piled onto one line. The progress line now appears only in an interactive terminal.
- **`sarde build --quiet` prints only warnings and errors:** the flag hid the summary and the warnings list but not the link check line, the progress counter, or other log lines.
- **Link warnings print once:** a link finding with the `warn` policy appeared in the link check report and again in the warnings list. It now appears only in the report, with its line and column.
- **Social card problems count as warnings:** an unreadable font, an SVG or unreadable logo or background image, or a `bg_gradient` with more than two colors was reported as a plugin log line. Each is now a build warning on `plugins.config.social_cards`.
- **Ambiguous links count as errors in the link summary:** the pretty summary counted an ambiguous link as a warning even under the default `error` policy. The summary now counts findings by their policy.
- **Telescope finds section pages:** the index now includes `_index.md` pages such as course overviews, lab introductions, and single-page labs, which it skipped before. Sections with `render: false` and a tabbed collection root that only redirects stay out.
- **Redirect-only tabbed roots stay out of the sitemap and search:** a tabbed collection root that only redirects to its first tab is no longer listed in `sitemap.xml` or the search index.
- **Tabbed collection roots behave the same in every language:** the root of a tabbed collection redirected only in the default language; translated roots rendered as a list page with the first tab's sidebar. Every language now follows the same rule.
- **List items ending in an icon or key stay aligned:** in a list that holds paragraphs or other blocks, a list item whose last element was inline, such as an `:icon[...]`, a `::kbd[...]` key, or a highlight, got the spacing meant for blocks. That pushed the element above its line of text, as in the course template's schedule items. Only block elements now get that spacing.
- **Site-wide `head.tags` are rendered:** tags listed under `head.tags` in `sarde.yaml` were parsed and never written to any page, and `head` tags set through a section's `cascade` were dropped the same way. Both now render on every page they apply to, site tags before a page's own. A `Head` component ejected from an earlier version needs `{{ siteHeadTags . }}` before its `renderHeadTags` line. See [Head tags](/reference/configuration/site-and-branding/#head-tags).
- **Head tag scripts and styles keep their quotes:** the content of a `script`, `style`, or `noscript` head tag was HTML-escaped, so quotes and `&&` became entities and broke the CSS or JavaScript. That content is now written as given, with any closing tag inside it neutralized.
- **Clear error outside a site:** `sarde build`, `dev`, `check-links`, and `validate` run in a folder with no `sarde.yaml` and no `content/` folder now stop with `not a Sarde site` and the commands to fix it, including `cd` into a subfolder that holds a site. Previously `sarde dev` printed a `discovering content` error and kept serving 404 pages. See [Troubleshooting](/resources/troubleshooting#not-a-sarde-site).
- **`sarde new site` says to `cd` first:** creating a site in a subfolder now ends with `Run 'cd <path>' then 'sarde dev'` instead of only `Run 'sarde dev'`, which failed from the parent folder.
- **Links in timelines and cards are underlined:** plain Markdown links inside a timeline entry or a card were told apart from the text by color alone, because both extensions opt out of prose styles. They now get the same subtle underline as links in body text, tabs, and steps.
- **Lab pages show their tags:** tags set in a lab page's frontmatter now appear under the title and link to their tag pages, as they already did on docs pages. The labs layout never rendered them, so they only appeared on the tag pages themselves.
- **Code blocks follow dark mode:** sites created with `sarde new site` set `darkMode.selector` to `.dark` in `kazari.config.yaml`, a class Sarde never sets, so code blocks stayed light after switching to dark mode. Dark mode for code blocks now always comes from `markdown.codeblocks.dark_mode_selector` in `sarde.yaml`, which matches the theme toggle by default, so existing sites are fixed on their next build. A `darkMode` entry in `kazari.config.yaml` is ignored and the build warns about it; delete it. New sites no longer write one.
- **Section badges show in the sidebar:** a `sidebar.badge` set in a section's `_index.md` never appeared on the section's group row, because only page entries copied the badge. Groups now show it, and a `sidebar.yaml` badge override still takes precedence. Sidebar badges also use a compact, normal-case style and wrap under a long label instead of overlapping it; badges in page content are unchanged.
- **The labs Overview entry is translatable:** the first sidebar entry of a lab was hardcoded English. It now uses the `labs.overview` UI string. Templates can read the new `NavNode.LabelKey` field for generated entries like this one.
- **Deploys no longer publish `.sarde.lock`:** the GitHub Pages deployer copied the build's lock file into the published branch. Every deployer now skips it.
- **Custom deploy commands on Windows run as typed:** a command that quoted a path, such as `echo done > "C:\My Site\log.txt"`, failed with "The filename, directory name, or volume label syntax is incorrect", because the quotes were escaped for a program other than `cmd.exe`. The command now reaches `cmd.exe` unchanged, and a site path in Windows' `\\?\` form no longer makes the command run in `C:\Windows`.
- **GitHub Pages deploys read the remote from the site root:** the deployer looked up the `origin` remote in the process working directory, so `sarde deploy path/to/site` run from elsewhere pushed to the wrong repository or failed. Git and custom-command output no longer write straight to stdout.
- **GitHub Pages deploys keep files that start with an underscore:** the branch GitHub Pages serves had no `.nojekyll` file, so Jekyll ran over the published site and dropped any file or directory whose name starts with `_`. The `github` deployer now adds an empty `.nojekyll` file on every deploy.
- **`robots.txt` no longer points at a missing sitemap:** the robots plugin wrote a `Sitemap:` line even when the sitemap plugin was off. The line now appears only when the sitemap plugin runs.
- **`search.enabled: false` now disables search:** the documented switch was never read: the index was still built, the runtime script still injected, and the header button still rendered. It now unregisters the search plugin and hides the button and modal, without warning about an unused `plugins.config.search` block. The undocumented `search.provider: "disabled"` value the template used to honor is gone; `provider` accepts only `orama`. `header.search: false`, also previously inert, now hides the header button while keeping the index and modal.
- **Search results reach the highlighter:** result links never carried the `?q=` parameter that the `search_highlighter` plugin reads, so highlighting never triggered from search. Links now append `?q=<query>` before any `#anchor` whenever the highlighter plugin is enabled, and stay clean otherwise.
- **Search modal strings are translatable:** twenty-one runtime labels ("Recent", "Type to start searching", the result count, the full-search preview labels, and others) were hard-coded English and two of them overwrote labels the template had already translated. They now resolve through new `search.*` i18n keys with `_one`/`_other` plural forms and `{count}`, `{term}`, `{min}` placeholders, injected per page language, with English fallbacks in the script. The loading spinner gained an accessible label.
- **Client plugin config no longer clobbers other plugins:** the inline `window.__SARDE__.pluginConfig` script assigned the object wholesale; it now merges, and every injected plugin gets an entry even with an empty config, so `pluginConfig[slug]` reliably signals that a plugin is active on the page.
- **Mobile sidebar drawer recovers from the back/forward cache:** a docs or lab page cached with the drawer open came back with the header and content still inert. The drawer now resets to a closed, interactive state on restore, and backdrop cleanup no longer leaves a stray `transitionend` listener after each close.

### Docs

- Added a Course Template page under Teaching: creating a course site from the template, what it contains, courses, schedules, announcements, labs, replacing the sample content, and publishing on GitHub Pages.
- Added a Template API page that maps what a template receives, the base shell contract, and where components, partials, and functions are documented, and a Route Data reference listing every field available as the dot context with the conditions under which each is populated. A test in `internal/engine` fails when a struct field is added without a docs entry.

## [1.4.0] - 2026-08-28

### Added

- **`sarde plugins` command** prints the plugin catalog: every plugin accepted in `plugins.enabled`, covering built-in server and client plugins plus external plugins found under the project's `plugins/` directory, with descriptions, default state, and configurable fields. `--format json` emits the catalog for tooling. Metadata only: `plugins.disabled` and premium license checks are not applied, since builds enforce both.
- **Selective `sarde theme eject`** accepts paths to copy only those files or directories (`sarde theme eject layouts/_blog/single.html css/blog.css`); everything else keeps falling back to the embedded theme, including fixes in later releases. `--name <slug>` writes into `themes/<slug>/` and sets the theme's `slug`, and `--list` prints every ejectable path. `theme.yaml` is copied whenever the destination has none.
- **JSON error envelope** for `build`, `dev`, and `validate` with `--format json`: a fatal error is emitted to stdout as a single JSON document carrying a `kind`, a `message`, and per-field `details` for configuration validation failures, including the allowed values for enumeration checks. Human-readable error text still goes to stderr in both formats.
- **Ambiguous link detection** reports a bare `name.md` link, which never resolves by design, as an `ambiguous_link` finding with fix advice instead of a generic broken target.
- **Link source positions** are now included in link validation findings: the 1-based line and column of the link in its source file, in both the pretty and JSON reports.
- **Typed plugin field blueprints** publish plugin configuration fields with their type, label, hint, default, numeric range, and select options, so catalogs and settings interfaces can render them without re-parsing the YAML.

### Changed

- **Theme stylesheets fall back per file** instead of all-or-nothing. Each of the 24 stylesheets Sarde looks for is read from the theme's `css/` directory when present and from the embedded theme otherwise. A partial `css/` directory no longer drops the stylesheets it omits, so a theme can ship only the ones it changes.
- Server plugin defaults moved to per-plugin blueprint files, so `sarde plugins` and the build resolve the same field list.
- Page cache schema version bumped to carry link positions. The first build after upgrading re-renders every page.

### Fixed

- **`sarde theme eject` now places every template directory under `layouts/`**: the `_taxonomy`, `_labs`, `_presentation`, `_slides`, and `shortcodes` directories were written at the theme root, where the template and shortcode lookups never read them, so the ejected copies had no effect. Eject also no longer leaves empty `_default/`, `_docs/`, `_blog/`, `components/`, and `partials/` directories at the theme root.
- **Install script authenticates GitHub API calls**, so installs no longer fail against the unauthenticated rate limit.

### Docs

- Added a Customization section covering layouts and templates, using themes, creating a preset, and creating a theme, including the blog-layout template lookup chain and template naming conventions.
- Completed the theme token reference: the text-safe hue variants, the aside code mix ratios, inline code text, and the `accent-text` derivation were previously undocumented.

## [1.3.0] - 2026-08-06

### Added

- **Theme CSS hot-swap in dev mode:** editing a theme stylesheet (under `themes/<name>/css/` or the `--theme-dev` source tree) now reassembles the CSS bundle in place instead of running a full site rebuild. Typical refresh time is 2-7ms instead of ~1.3s. The browser restyles via the existing CSS swap mechanism without a page reload.
- **Draft banner:** pages with `draft: true` now display a visual banner in dev mode so draft status is immediately visible in the browser.
- **Prose link underline in extensions:** links inside tabs, details/accordion, steps, and columns now receive the same underline and hover styling as regular prose links. Previously the `not-content` wrapper on these extensions excluded them.
- **Aside link underline:** links inside galaxy-style asides now show a visible underline at rest and shift to `--sd-text-high` on hover, matching Starlight's aside link treatment.
- **Hero CTA hover effects:** the primary call-to-action button gains an accent glow, a brightness shift that works in both light and dark themes, and a press state on click.

### Changed

- **Kazari updated to v1.2.0.**
- Active TOC link border thickened from 1px to 2px for better visibility.
- Active TOC link text in dark mode is now brighter (mixed 70% accent with white) so it stands out from the muted neighbors.

### Fixed

- **`color-scheme: light` override** added so `light-dark()` CSS functions resolve correctly when the OS prefers dark mode.
- **Hardcoded dark-mode OKLCH values** in banners and TOC links replaced with theme tokens so custom accent palettes apply everywhere.
- **Telescope collection badge** moved after the description for better scannability.

### Docs

- Added a dedicated "Updating Sarde" page covering `sarde update`, signed releases, package manager detection, and passive update notices.
- Rewrote the "Getting Started" opening, dev server, build, and scaffold sections with warmer lead-ins for the educator audience.
- Documented the theme CSS fast path in the dev server reference page.

## [1.2.0] - 2026-08-04

### Breaking

- **`scroll_to_top` threshold is now pixels instead of a percentage:** the default changed from `30` (meaning 30% of total scroll) to `300` (meaning 300 pixels from the top). Sites with a custom `threshold` value will see different behavior. A new `position` option (`left`, `center`, `right`) controls button placement, defaulting to center.
- **Plugin slugs and config keys standardized to snake_case:** all 11 client plugin slugs changed from kebab-case to snake_case (e.g. `scroll-to-top` to `scroll_to_top`). Legacy kebab-case spellings in `plugins.enabled`, `plugins.disabled`, and `plugins.config` are accepted as deprecated aliases with a build-time warning. The `scroll_to_top` plugin's config field keys also moved from camelCase to snake_case (e.g. `showTooltip` to `show_tooltip`); old spellings are similarly aliased. Update your `sarde.yaml` to the new names to silence the warnings.

### Added

- **Telescope command-palette plugin** for fuzzy page navigation. Opens with a keyboard shortcut and lets readers search and jump to any page instantly. Enable it with `telescope` in `plugins.enabled`.
- **Custom `:::` directives:** sites and themes can define new Markdown `:::` block directives with a YAML schema, an HTML template, and an optional CSS sidecar placed in a `directives/` directory. `sarde new directive <name>` scaffolds the starter files. `sarde directives --check` validates definitions. The dev server live-reloads directive changes.
- **Plugin-shipped directives:** external plugins can now include `:::` directives by placing definitions in `plugins/<slug>/directives/`.
- **Social card redesign:** cards now use a bottom-anchored editorial layout with a background gradient, corner logo mark, and optional watermark. New config options: `logo`, `watermark`, `watermark_opacity`, `accent_color_2`, `bg_image`, `bg_gradient`, `logo_size`, and custom `fonts`. Per-page `og_card` frontmatter overrides colors and toggles. A disk cache under `.cache/social_cards/` makes repeat builds near-instant.
- **Site logo in the header:** `site.logo` now renders an image before the site title, with separate light and dark variants. `replaces_title: true` hides the text and shows only the logo. Raster logos get `width`/`height` attributes to prevent layout shift.
- **Signed releases:** release archives are now signed with ed25519. `sarde update` verifies the signature chain before applying an update.
- **Passive update notices:** `sarde build` and `sarde dev` print a one-line notice when a newer release is available. Suppressed in CI, with `--quiet`, and when stderr is not a terminal. Set `SARDE_NO_UPDATE_CHECK=1` to disable.
- **`sarde update` improvements:** the update command now detects package-manager installs (Homebrew, Scoop, Chocolatey, winget) and prints the matching upgrade command instead of self-replacing. Release notes are shown before the confirmation prompt. A `--yes` flag supports non-interactive use. Permission errors print actionable advice.
- **Benchmark harness:** new `sarde-bench` tool measures build performance with median wall time, pages/sec, and per-phase breakdowns. `sarde build --format json` emits machine-readable build results.
- **Hero CTA icons:** hero call-to-action buttons accept an optional `icon` field that renders a Lucide icon after the label.
- **Keyboard navigation enhancements:** side navigation arrows are now mdBook-sized with reserved page margin so they never overlap content. A styled tooltip shows the target page title and keyboard shortcut on hover and focus. Below 1280px, the arrows restyle as compact floating buttons. Buttons auto-hide after inactivity and reappear on scroll. New options: `side_nav_size`, `show_tooltip`, `show_compact_nav`, `auto_hide`, `hide_delay`, `scroll_threshold`.
- **Galaxy aside style:** set `markdown.asides.style: galaxy` for a rounded-card look with accent ring, gradient glow, and softer hover. The `caution` and `important` aside variants now render with proper accent colors (amber and purple) instead of being unstyled.
- **Inline code chips:** inline code now renders with an accent-tinted text color and a subtle border. Inside asides, the chip tints to match the aside accent.
- **`fontUsed` template function:** conditionally preloads a font file only when the current page layout actually uses it.
- **Blog list card restyle:** blog list pages use updated card styling with a wider layout for sidebar pages.
- **Sidebar hover accent:** sidebar links change to the accent text color on hover.
- **Docs preset accent:** the docs theme preset now uses Starlight's default accent palette, with a dark-mode variant.

### Changed

- Sidebar groups now use an accessible button with `aria-expanded` instead of a `details/summary` element.
- Prose links in body text are now underlined so they are not identified by color alone.
- The docs sidebar drawer uses `inert` instead of `aria-hidden` when closed.

### Fixed

- **SEO:** JSON-LD is now rendered as raw script content instead of being double-encoded. Added a description fallback for pages without one, self-referencing hreflang links, and pagination indexing hints.
- **Accessibility:** the image lightbox and text highlighter are now operable by keyboard. ARIA roles are corrected and expanded state stays in sync across interactive components. Missing focus indicators are restored. Copy confirmations are announced to screen readers. The reading-position toast is pausable. `prefers-reduced-motion` is respected in JavaScript-driven scrolling.
- **Theme contrast:** all accent-colored text, subtle text, aside titles, and code block line numbers now meet WCAG AA contrast ratios. The `<meta charset>` tag is emitted as the first element in `<head>`. Accent-fill foregrounds stay white in dark mode instead of flipping to black. Inline icons flow with text and honor explicit sizes. Long ToC headings stay inside the column on narrow desktop widths. List card titles are promoted to `h2` to avoid skipped heading levels. Missing labs tokens are defined so progress and badge styles render. Logical properties are used for lightbox, image-compare, and theme-toggle positioning. Mobile and icon-only controls meet the minimum touch target size.
- **Search:** the `pagefind: false` frontmatter opt-out is now honored. Documented field boosts (title 5x, tags 2.5x, description 2x) are applied. Per-language stemming and stopwords are active for 14 languages. Mermaid diagrams, KaTeX math, and code-block line numbers are excluded from the search index.
- **Summaries:** raw `:::` directive syntax no longer leaks into auto-generated descriptions, social card text, SEO meta tags, or RSS/Atom feeds. Pages built entirely from directives fall back to rendered-text extraction.
- **Font tokens:** removed a self-referencing `var()` cycle in font token fallbacks that caused the browser to ignore the declaration.
- **Sidebar collapse toggle** enlarged and its hover state made visible in both light and dark themes.
- **Search trigger** uses the accent hover color and applies correctly in dark mode.

### Improved

- Body font is preloaded with a metrics-matched fallback to reduce layout shift.
- The first image on each page is loaded eagerly; subsequent images honor the lazy-loading setting.
- The `scroll_to_top` plugin uses `requestAnimationFrame`-coalesced scroll updates and hides automatically near the page footer.

## [1.1.0] - 2026-07-29

### Breaking

- **The `last-updated` client plugin has been removed:** if your `sarde.yaml` lists `last-updated` under `plugins.enabled`, delete that line or the build will fail. The date is now rendered by the theme itself on docs, labs, blog, and default layouts, with no plugin and no JavaScript required. The plugin's `date_format` option lives on as `theme.date_format`. Relative time ("3 days ago") is no longer available; the date is always absolute.

### Added

- Docs, labs, blog, and default layouts now render a "Last updated" date server-side, so it works without JavaScript and causes no layout shift.
- New `theme.date_format` setting controls how that date is displayed. Accepts `short`, `long`, `iso`, or any Go layout string.

### Changed

- `build.last_updated` now defaults to `git` instead of `mtime`. Page timestamps come from each file's last commit rather than its filesystem modification time, which in CI is the checkout time and made every page report the same moment on every deploy. Outside a git repository the behavior is unchanged, since `git` falls back to `mtime` automatically. Set `build.last_updated: mtime` to keep the old behavior.
- `show_updated: false` now hides only the "last updated" badge. The timestamp is still resolved, so sitemap `lastmod`, SEO `dateModified`, and feed timestamps for that page remain correct. Previously it suppressed the date entirely, stripping that metadata as a side effect.

### Fixed

- "Edit this page" links now render on docs pages. `site.edit_url` was previously honored only by blog and default layouts.
- `show_updated: false` was ignored on pages that set `updated:` explicitly in frontmatter.
- Sarde now warns once when `build.last_updated: git` cannot be used (git missing, not a repository, or a shallow clone) instead of silently falling back to file modification times.
- The "Made with Sarde" footer credit linked to a domain that does not resolve. It now points to the documentation site.

## [1.0.1] - 2026-07-25

### Fixed

- Added `linux/arm64` binaries, which were missing from the 1.0.0 release. ARM Linux servers and CI runners can now install with the standard script.

## [1.0.0] - 2026-07-24

The first stable release. Everything below has accumulated since the 0.1.x previews.

### Breaking

- The `static/` project directory is renamed to `public/`. Files placed in `public/` are copied as-is to the output directory, exactly as `static/` worked before. Rename your project's `static/` directory to `public/` before your next build.

### Added

- External plugin system: install declarative `plugin.yaml` packages into `plugins/<slug>/` with `sarde plugin install`, supporting conditional CSS/JS injection, template contributions (partials, components, shortcodes), and asset copying to the build output. No plugin code executes at build time.
- New `plugins.disabled` config list that turns off any plugin (built-in, client-side, or external) without replacing the `plugins.enabled` list.
- Offline license verification for premium external plugins, managed with `sarde license install` and `sarde license list`. A missing or invalid license deactivates the plugin with a warning; the build never fails.
- Announcement banners plugin with three display modes (stack, first, rotate), date scheduling, page targeting via glob patterns, and i18n message resolution.
- Social card auto-generation (1200x630 PNG/JPEG) with theme-aware colors, Inter font embedding, and title auto-sizing.
- `llms.txt` generation for LLM discoverability, with optional blog content exclusion.
- RTL CSS layout support.
- Language switcher and fallback notice components for multi-language sites.
- Tab state persistence across page navigation via `localStorage`.
- Collapsible sidebar groups with `collapsed_by_default` configuration.
- Mobile sidebar drawer.
- 11 client-side plugins: scroll to top, copy section link, external links, image lightbox, focus mode, keyboard nav, reading progress, reading preferences, reading position memory, search highlighter, and text highlighter.
- 25 Markdown extensions: aside, accordion, badges, cards, columns, details, figure, file tree, gallery, image compare, link buttons, link card, math, mermaid, steps, tabs, terminal, timeline, video, annotation, copy text, highlight, icon, kbd, and spoiler.

### Fixed

- Frontmatter date fields (`date`, `updated`, `publish_date`, `expiry_date`) may now be left empty. An empty value means "not set" instead of aborting the build.
- Frontmatter parse errors now name the file they came from.
- Page cache now re-validates link targets on every build, even for cached pages.
- Custom heading IDs (`## Heading {#custom-id}`) are now preserved instead of being overwritten with auto-generated slugs.
- The `site.heading_links` config option is now functional. Heading IDs are always assigned (required by the TOC, search, and link validation), but the visible anchor element is toggled by this setting.
- Content lint rules no longer trigger false positives inside fenced code blocks or inline code spans.
- Content lint line numbers now match the source file on disk instead of being offset by the frontmatter block's height.
- The `same_site_policy` link validation option works correctly on incremental rebuilds.

### Improved

- Multi-language sites reuse taxonomy structures on body-only incremental rebuilds, skipping redundant taxonomy and data file processing per language.
- WebSocket hub uses ping/pong keepalive (30-second interval) to detect stale connections.
- Unchanged headings are reused during incremental rebuilds, and link validation is scoped to changed pages only.

[Unreleased]: https://github.com/getsarde/sarde/compare/v1.13.0...HEAD
[1.13.0]: https://github.com/getsarde/sarde/compare/v1.12.0...v1.13.0
[1.12.0]: https://github.com/getsarde/sarde/compare/v1.11.0...v1.12.0
[1.11.0]: https://github.com/getsarde/sarde/compare/v1.10.0...v1.11.0
[1.10.0]: https://github.com/getsarde/sarde/compare/v1.9.0...v1.10.0
[1.9.0]: https://github.com/getsarde/sarde/compare/v1.8.0...v1.9.0
[1.8.0]: https://github.com/getsarde/sarde/compare/v1.7.0...v1.8.0
[1.7.0]: https://github.com/getsarde/sarde/compare/v1.6.0...v1.7.0
[1.6.0]: https://github.com/getsarde/sarde/compare/v1.5.1...v1.6.0
[1.5.1]: https://github.com/getsarde/sarde/compare/v1.5.0...v1.5.1
[1.5.0]: https://github.com/getsarde/sarde/compare/v1.4.0...v1.5.0
[1.4.0]: https://github.com/frostybee/sarde/compare/v1.3.0...v1.4.0
[1.3.0]: https://github.com/frostybee/sarde/compare/v1.2.0...v1.3.0
[1.2.0]: https://github.com/frostybee/sarde/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/frostybee/sarde/compare/v1.0.1...v1.1.0
[1.0.1]: https://github.com/frostybee/sarde/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/frostybee/sarde/releases/tag/v1.0.0
