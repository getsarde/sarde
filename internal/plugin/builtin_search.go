package plugin

import (
	"embed"
	"encoding/json"
	"fmt"
	"html/template"
	"io/fs"
	"math"
	"sort"
	"strings"
	"sync"

	"github.com/getsarde/sarde/internal/config"
	"github.com/getsarde/sarde/internal/engine"
	"github.com/getsarde/sarde/internal/plugin/cfgutil"
)

//go:embed all:search_assets
var searchAssetsFS embed.FS

// searchRuntimeScripts are module scripts: static-search.js imports the loader
// of the search modal, so the browser has both before a page counts as
// loaded, and the search button and the shortcut work from then on.
var searchRuntimeScripts = []string{
	"/assets/js/static-search.js",
}

// searchVendorPrefix is where a built site gets the search library
// (lanterno.js), its search modal (lanterno-ui.js, and the loader a page
// loads first, lanterno-ui-loader.js) and the stemmer modules
// (stemmers/<base>.js). static-search.js imports from there. These files of
// search_assets are copies of a lanterno build: its `pnpm vendor`
// script writes them.
const searchVendorPrefix = "assets/vendor/lanterno/"

// searchStringKeys lists the i18n keys (minus the "search." prefix) resolved
// into pluginConfig.search.strings for the search modal, which names them in
// camel case (see searchModalKey). The modal shows its own English text for a
// key that is not sent.
var searchStringKeys = []string{
	"results", "no_results", "close", "tip_typos", "tip_keywords",
	"kbd_navigate", "kbd_select", "kbd_close", "filters", "index_unavailable",
	"recent", "clear", "type_to_search", "min_length", "filter_all",
	"try_all_sections", "results_count_one", "results_count_other",
	"full_search", "switch_full_search", "simple_search", "switch_simple_search",
	"search_by",
	"fuzzy_match", "corrected_to", "preview", "open_page", "matches_in_page_one",
	"matches_in_page_other", "matching_sections", "no_preview",
	"more_sections_one", "more_sections_other", "loading",
}

// searchPluralKeys are the plural strings (minus "search." and the form).
// Their `_one`/`_other` forms are in searchStringKeys; the other plural
// categories (searchExtraPluralForms) are sent only where the page's own
// language defines them, since only some languages use them. The runtime
// picks the form with Intl.PluralRules and falls back to `_other`.
var (
	searchPluralKeys       = []string{"results_count", "matches_in_page", "more_sections"}
	searchExtraPluralForms = []string{"zero", "two", "few", "many"}
)

// searchModalKey gives the name the search modal knows a string by: camel
// case, with the plural form kept after an underscore ("results_count_one"
// is "resultsCount_one").
func searchModalKey(key string) string {
	form := ""
	for _, base := range searchPluralKeys {
		if rest, ok := strings.CutPrefix(key, base+"_"); ok {
			key, form = base, "_"+rest
			break
		}
	}
	words := strings.Split(key, "_")
	for i, w := range words[1:] {
		words[i+1] = strings.ToUpper(w[:1]) + w[1:]
	}
	return strings.Join(words, "") + form
}

func newSearchPlugin(cfg map[string]any) *Plugin {
	cache := &searchDocCache{}
	synonyms := readSearchSynonyms(cfg["synonyms"])

	// The strings script is identical for every page of a language, so it is
	// serialized once per language. BeforeRender runs from parallel render
	// workers, hence the mutex.
	var mu sync.Mutex
	scriptByLang := make(map[string]template.JS)

	stringsScript := func(ctx *BeforeRenderContext, lang string) template.JS {
		mu.Lock()
		defer mu.Unlock()
		if s, ok := scriptByLang[lang]; ok {
			return s
		}
		strs := make(map[string]string, len(searchStringKeys)+1)
		send := func(name, key string) {
			// A key with no string anywhere resolves to itself.
			if v := ctx.T(lang, key); v != key {
				strs[name] = v
			}
		}
		send("search", "nav.search")
		for _, key := range searchStringKeys {
			send(searchModalKey(key), "search."+key)
		}
		for _, base := range searchPluralKeys {
			for _, form := range searchExtraPluralForms {
				key := base + "_" + form
				if v, ok := ctx.TOwn(lang, "search."+key); ok {
					strs[searchModalKey(key)] = v
				}
			}
		}
		// "stemmer" names the stemmer module of the page's language. It is
		// left out for a language without one, so that none is requested.
		search := map[string]any{"strings": strs}
		if stemmer := searchStemmerModule(lang); stemmer != "" {
			search["stemmer"] = stemmer
		}
		// "synonyms" has the table of the page's language, for the search
		// library, which applies it to what a reader types.
		if table := synonyms.forLang(lang); len(table) > 0 {
			search["synonyms"] = table
		}
		// "shortcut" has the keys that open search, for the loader of the
		// modal: false, one shortcut or a list (search.shortcut).
		if ctx.Site != nil {
			if site, ok := ctx.Site.Config.(*config.SiteConfig); ok && site != nil {
				search["shortcut"] = site.Search.Shortcut.Browser()
				// "credit" is sent only to turn the name in the footer off
				// (search.credit): the modal shows it by default.
				if !config.BoolVal(site.Search.Credit, true) {
					search["credit"] = false
				}
			}
		}
		jsonBytes, _ := json.Marshal(search)
		// Merge form: other plugins (clientplugins, telescope) share
		// window.__SARDE__.pluginConfig and must not be clobbered.
		s := template.JS(
			`window.__SARDE__=window.__SARDE__||{};` +
				`window.__SARDE__.pluginConfig=window.__SARDE__.pluginConfig||{};` +
				`window.__SARDE__.pluginConfig.search=` + string(jsonBytes) + `;`,
		)
		scriptByLang[lang] = s
		return s
	}

	return &Plugin{
		Name: "search",
		Hooks: PluginHooks{
			BeforeRender: func(ctx *BeforeRenderContext) error {
				for _, s := range searchRuntimeScripts {
					ctx.RouteData.ModuleScripts = appendUniqueScript(ctx.RouteData.ModuleScripts, s)
				}
				lang := ""
				if ctx.Page != nil {
					lang = ctx.Page.Lang
				}
				ctx.RouteData.InlineScripts = append(ctx.RouteData.InlineScripts, stringsScript(ctx, lang))
				return nil
			},
			BuildDone: func(ctx *BuildDoneContext) error {
				for _, problem := range synonyms.problems {
					ctx.AddWarning(engine.ValidationWarning{
						File:    "sarde.yaml",
						Field:   "plugins.config.search.synonyms",
						Message: problem,
					})
				}
				return searchBuildDone(ctx, cfg, cache)
			},
		},
	}
}

// searchCacheEntry pairs a page's extracted search documents with the
// content digest they were derived from.
type searchCacheEntry struct {
	digest string
	docs   []searchDocument
	cut    int // bytes of text max_content_length dropped; see buildSearchDocs
}

// searchDocCache caches per-page search documents across rebuilds, keyed by
// page URL and validated against page.ContentDigest, so incremental rebuilds
// only re-extract text for pages that actually changed. Entries are only
// reused on incremental rebuilds: a full build can change breadcrumb inputs
// (collection and section titles from _index.md) without touching a page's
// own digest, so full builds recompute everything and repopulate the cache.
// If two distinct pages share a URL (permalink collision), only the
// first-seen page's entry is kept, consistent with the dedup below.
type searchDocCache struct {
	mu      sync.Mutex
	entries map[string]searchCacheEntry
}

type searchDocument struct {
	ID          string   `json:"id"`
	Title       string   `json:"title"`
	URL         string   `json:"url"`
	Description string   `json:"description,omitempty"`
	Content     string   `json:"content,omitempty"`
	Section     string   `json:"section,omitempty"`
	Tags        []string `json:"tags,omitempty"`
	Version     string   `json:"version,omitempty"`
	Breadcrumb  string   `json:"breadcrumb,omitempty"`
	Kind        string   `json:"kind,omitempty"`
	Anchor      string   `json:"anchor,omitempty"`
	// Keywords is set on a page document only, from keywords in the page's
	// frontmatter: words the page is found by that its text does not have.
	// The search library searches them and never shows them.
	Keywords []string `json:"keywords,omitempty"`
	// Weight is set on a page document only, from search_weight in the
	// page's frontmatter. The search library multiplies the score of the page
	// and of its sections by it, and reads an absent weight as 1.
	Weight float64 `json:"weight,omitempty"`
	Lang   string  `json:"-"`
}

func searchBuildDone(ctx *BuildDoneContext, cfg map[string]any, cache *searchDocCache) error {
	// 0, the default, indexes all of a page's text.
	maxLen := cfgutil.Int(cfg, "max_content_length", 0)
	textOpts := SearchTextOptions{IndexCode: cfgutil.Bool(cfg, "index_code", true)}
	excludePatterns := cfgutil.StringSlice(cfg, "exclude")

	cache.mu.Lock()
	prev := cache.entries
	cache.mu.Unlock()
	next := make(map[string]searchCacheEntry, len(ctx.Pages))

	var docs []searchDocument
	seen := make(map[string]bool)
	for _, page := range ctx.Pages {
		if page.Draft {
			continue
		}
		// A render: false page has no URL to send a reader to. A fallback
		// copy repeats a default-language page, which that language's index
		// already holds; hreflang leaves fallbacks out for the same reason.
		if !page.Renders() || page.IsFallback {
			continue
		}
		// Frontmatter opt-out: pagefind: false (cascadable via section
		// _index.md). The typed field lives on FrontmatterMeta; Params is
		// where the page builder and cascade surface it.
		if v, ok := page.Params["pagefind"].(bool); ok && !v {
			continue
		}
		// Taxonomy index and term pages (including their /page/N/ pages)
		// only list other pages.
		if page.Kind == engine.KindTaxonomy || page.Kind == engine.KindTerm {
			continue
		}
		// A tabbed collection root without a body only redirects.
		if engine.TabbedRootRedirect(page) != "" {
			continue
		}
		if ShouldExcludePath(page.Permalink, excludePatterns) {
			continue
		}
		url := page.URL()
		if seen[url] {
			continue
		}
		seen[url] = true

		var pageDocs []searchDocument
		cut := 0
		if ctx.Incremental && page.ContentDigest != "" {
			if e, ok := prev[url]; ok && e.digest == page.ContentDigest {
				pageDocs, cut = e.docs, e.cut
			}
		}
		if pageDocs == nil {
			pageDocs, cut = buildSearchDocs(page, url, maxLen, textOpts)
		}
		if page.ContentDigest != "" {
			next[url] = searchCacheEntry{digest: page.ContentDigest, docs: pageDocs, cut: cut}
		}
		// A limit that drops text makes part of the page unsearchable with
		// no other sign, so every build names the page.
		if cut > 0 {
			ctx.AddWarning(engine.ValidationWarning{
				File:    page.FilePath,
				Field:   "search",
				Message: fmt.Sprintf("search index holds the first %d characters of this page's text; the last %d are not searchable (plugins.config.search.max_content_length)", maxLen, cut),
			})
		}

		// The weight is not part of the cached documents: a section's
		// cascade can change it without changing the page's own digest.
		pageDoc := pageDocs[0]
		weight, err := searchWeight(page)
		if err != nil {
			ctx.AddWarning(engine.ValidationWarning{
				File:    page.FilePath,
				Field:   "search_weight",
				Message: err.Error(),
			})
		}
		pageDoc.Weight = weight
		// Nor are the keywords: they are frontmatter, like the weight.
		pageDoc.Keywords = searchKeywords(page)
		docs = append(docs, pageDoc)
		for _, d := range pageDocs[1:] {
			if seen[d.ID] {
				continue
			}
			seen[d.ID] = true
			docs = append(docs, d)
		}
	}

	// Swapping in a freshly built map evicts entries for pages that no
	// longer exist (deletions always route through a full build today).
	cache.mu.Lock()
	cache.entries = next
	cache.mu.Unlock()

	byLang := make(map[string][]searchDocument)
	for _, d := range docs {
		lang := d.Lang
		if lang == "" {
			lang = "en"
		}
		byLang[lang] = append(byLang[lang], d)
	}

	total := 0
	for lang, langDocs := range byLang {
		data, err := json.Marshal(langDocs)
		if err != nil {
			return err
		}
		if err := ctx.WriteFile(fmt.Sprintf("search-index.%s.json", lang), data); err != nil {
			return err
		}
		total += len(langDocs)
	}

	// The embedded runtime assets never change between rebuilds of one
	// builder; the first build of a session is always a full Build() and
	// incremental rebuilds never prune output, so skipping the copy on
	// incremental rebuilds is safe.
	if !ctx.Incremental {
		if err := writeSearchAssets(ctx, byLang); err != nil {
			return err
		}
	}
	ctx.Log(fmt.Sprintf("Built search index (%d documents, %d languages)", total, len(byLang)))
	return nil
}

// buildSearchDocs extracts the searchable documents for one page: the page
// document itself followed by one document per heading. The page's text is
// split at its headings: the page document holds the text before the first
// heading and each heading document holds its own section, so a match links
// to the section it is in. Heading documents are deduplicated within the
// page; cross-page dedup happens at the call site against the global seen
// set.
//
// maxLen, when positive, caps the text of the whole page, spent in document
// order: sections past it keep their title and lose their content, and cut is
// the number of bytes dropped. Zero or less means no cap. The cap applies to
// the extracted text, never to the HTML: a code block is tens of kilobytes of
// markup for little text, so cutting the HTML first drops what follows it.
func buildSearchDocs(page *engine.Page, url string, maxLen int, opts SearchTextOptions) (docs []searchDocument, cut int) {
	headingIDs := make(map[string]bool, len(page.Headings))
	for _, h := range page.Headings {
		headingIDs[h.ID] = true
	}
	intro, sections := ExtractSearchSections(string(page.Content), headingIDs, opts)

	budget := maxLen
	take := func(text string) string {
		if maxLen <= 0 {
			return text
		}
		kept := TruncateRuneSafe(text, budget)
		budget -= len(kept)
		cut += len(text) - len(kept)
		return kept
	}
	content := take(intro)

	section := ""
	if page.Collection != nil {
		section = page.Collection.Name
	}

	breadcrumb := buildBreadcrumb(page)
	headingCrumb := headingBreadcrumb(breadcrumb, page.Title)

	docs = []searchDocument{{
		ID:          url,
		Title:       page.Title,
		URL:         url,
		Description: page.Description,
		Content:     content,
		Section:     section,
		Tags:        page.Tags,
		Version:     page.Version,
		Breadcrumb:  breadcrumb,
		Kind:        "page",
		Lang:        page.Lang,
	}}

	seenHeadings := make(map[string]bool, len(page.Headings)+1)
	seenHeadings[url] = true
	for _, h := range page.Headings {
		hURL := url + "#" + h.ID
		if seenHeadings[hURL] {
			continue
		}
		seenHeadings[hURL] = true
		docs = append(docs, searchDocument{
			ID:         hURL,
			Title:      h.Text,
			URL:        hURL,
			Content:    take(sections[h.ID]),
			Section:    section,
			Breadcrumb: headingCrumb,
			Kind:       "heading",
			Anchor:     h.ID,
			Version:    page.Version,
			Lang:       page.Lang,
		})
	}
	return docs, cut
}

// searchKeywords reads a page's keywords (frontmatter): the words the search
// finds the page by that its text does not have. Empty ones are left out.
func searchKeywords(page *engine.Page) []string {
	var raw []string
	switch v := page.Params["keywords"].(type) {
	case []string:
		raw = v
	case []any:
		for _, item := range v {
			if s, ok := item.(string); ok {
				raw = append(raw, s)
			}
		}
	case string:
		raw = []string{v}
	}
	var keywords []string
	for _, k := range raw {
		if k = strings.TrimSpace(k); k != "" {
			keywords = append(keywords, k)
		}
	}
	return keywords
}

// searchWeight reads a page's search_weight (frontmatter, or a section's
// cascade): how much the page counts in search results next to the others.
// Below 1 lists it lower, as for a changelog or an archive; above 1 higher.
// It returns 0, which writes no weight, when the key is unset or is 1, and
// an error naming the value when it is not a number above 0.
func searchWeight(page *engine.Page) (float64, error) {
	raw, ok := page.Params["search_weight"]
	if !ok || raw == nil {
		return 0, nil
	}
	var w float64
	switch v := raw.(type) {
	case float64:
		w = v
	case float32:
		w = float64(v)
	case int:
		w = float64(v)
	case int64:
		w = float64(v)
	case uint64:
		w = float64(v)
	default:
		return 0, fmt.Errorf("search_weight must be a number above 0, got %v; the page keeps the default weight of 1", raw)
	}
	if !(w > 0) || math.IsInf(w, 0) {
		return 0, fmt.Errorf("search_weight must be a number above 0, got %v; the page keeps the default weight of 1", raw)
	}
	if w == 1 {
		return 0, nil
	}
	return w, nil
}

// buildBreadcrumb returns the trail shown under a page's search result: the
// collection title, then each section down to the page's own, the way the
// page's breadcrumbs (navigation.BuildBreadcrumbs) show it. The collection's
// root section is skipped because the collection title already stands for
// it, and transparent sections are skipped as on the page.
func buildBreadcrumb(page *engine.Page) string {
	var parts []string
	if page.Collection != nil {
		parts = append(parts, page.Collection.TitleFor(page.Lang))
	}
	var sectionParts []string
	// Depth cap guards against a (mis-assembled) circular section tree.
	for s, depth := page.Section, 0; s != nil && depth < 100; s, depth = s.Parent, depth+1 {
		if s.Parent == nil || s.Transparent {
			continue
		}
		title := s.Title
		if title == "" && s.IndexPage != nil {
			title = s.IndexPage.Title
		}
		if title != "" {
			sectionParts = append(sectionParts, title)
		}
	}
	for i := len(sectionParts) - 1; i >= 0; i-- {
		parts = append(parts, sectionParts[i])
	}
	return strings.Join(parts, " > ")
}

// headingBreadcrumb extends a page's trail with the page title for its
// heading results. A section index page's trail already ends with its own
// title, so the title is not repeated; a page outside any collection has
// no trail, so the title stands alone.
func headingBreadcrumb(trail, title string) string {
	switch {
	case trail == "":
		return title
	case trail == title || strings.HasSuffix(trail, " > "+title):
		return trail
	}
	return trail + " > " + title
}

func writeSearchAssets(ctx *BuildDoneContext, byLang map[string][]searchDocument) error {
	err := fs.WalkDir(searchAssetsFS, "search_assets", func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() {
			// Stemmer modules are copied selectively below, per index lane.
			if path == "search_assets/stemmers" {
				return fs.SkipDir
			}
			return nil
		}
		data, err := fs.ReadFile(searchAssetsFS, path)
		if err != nil {
			return err
		}
		rel := strings.TrimPrefix(path, "search_assets/")
		var dest string
		if strings.HasPrefix(rel, "lanterno") {
			dest = searchVendorPrefix + rel
		} else {
			dest = "assets/js/" + rel
		}
		return ctx.WriteFile(dest, data)
	})
	if err != nil {
		return err
	}

	// Copy only the stemmer modules matching the emitted index lanes. A
	// language without a module gets none, and its words are matched as
	// written.
	copied := make(map[string]bool, len(byLang))
	for lang := range byLang {
		base := searchStemmerModule(lang)
		if base == "" || copied[base] {
			continue
		}
		data, err := fs.ReadFile(searchAssetsFS, "search_assets/stemmers/"+base+".js")
		if err != nil {
			return err
		}
		copied[base] = true
		if err := ctx.WriteFile(searchVendorPrefix+"stemmers/"+base+".js", data); err != nil {
			return err
		}
	}
	return nil
}

var (
	searchStemmerOnce sync.Once
	searchStemmerList []string
)

// searchStemmerLangs lists the languages that have a vendored stemmer module
// (search_assets/stemmers/<base>.js), sorted. The embedded directory is the
// only source: adding a module file is enough to announce it to the runtime.
func searchStemmerLangs() []string {
	searchStemmerOnce.Do(func() {
		entries, err := fs.ReadDir(searchAssetsFS, "search_assets/stemmers")
		if err != nil {
			return
		}
		for _, e := range entries {
			if name := e.Name(); !e.IsDir() && strings.HasSuffix(name, ".js") {
				searchStemmerList = append(searchStemmerList, strings.TrimSuffix(name, ".js"))
			}
		}
		sort.Strings(searchStemmerList)
	})
	return searchStemmerList
}

// searchLangBase gives the name of the stemmer module of a site language:
// its base subtag ("pt-BR" and "pt_br" both map to "pt"), with Bokmal ("nb")
// and Nynorsk ("nn") mapped to the Norwegian module.
func searchLangBase(lang string) string {
	lang = strings.ToLower(lang)
	if i := strings.IndexAny(lang, "-_"); i >= 0 {
		lang = lang[:i]
	}
	if lang == "nb" || lang == "nn" {
		return "no"
	}
	return lang
}

// searchStemmerModule names the stemmer module of a site language, or ""
// when it has none. A page without a language is in the "en" index.
func searchStemmerModule(lang string) string {
	if lang == "" {
		lang = "en"
	}
	base := searchLangBase(lang)
	for _, available := range searchStemmerLangs() {
		if available == base {
			return base
		}
	}
	return ""
}

func appendUniqueScript(list []string, item string) []string {
	for _, existing := range list {
		if existing == item {
			return list
		}
	}
	return append(list, item)
}
