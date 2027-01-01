package plugin

import (
	"encoding/json"
	"html/template"
	"io/fs"
	"sort"
	"strings"
	"testing"
	"testing/fstest"
	"unicode/utf8"

	"github.com/getsarde/sarde/embedded"
	"github.com/getsarde/sarde/internal/config"
	"github.com/getsarde/sarde/internal/engine"
	"github.com/getsarde/sarde/internal/i18n"
)

func TestExtractSearchText(t *testing.T) {
	tests := []struct {
		name  string
		input string
		want  string
	}{
		{
			"plain prose",
			"<h1>Title</h1><p>Some <strong>bold</strong> text.</p>",
			"Title Some bold text.",
		},
		{
			"mermaid source excluded",
			`<div class="sarde-mermaid not-content" role="img" aria-label="Mermaid diagram">graph TD; A--&gt;B;</div><p>Real prose.</p>`,
			"Real prose.",
		},
		{
			"inline and block math excluded",
			`<p>Complexity is <span class="sarde-math sarde-math-inline">$O(1)$</span> here.</p><div class="sarde-math sarde-math-block">$$x^2$$</div><p>After.</p>`,
			"Complexity is here. After.",
		},
		{
			"script and style excluded",
			`<p>Before</p><script>var x = "</p>";</script><style>.a{color:red}</style><p>After</p>`,
			"Before After",
		},
		{
			"kazari gutter dropped, code kept",
			`<pre data-language="go"><div class="kz-code"><div class="kz-line"><span class="kz-gutter"><span class="kz-ln">1</span></span><span>fmt.Println("hi")</span></div></div></pre>`,
			`fmt.Println("hi")`,
		},
		{
			"kz-line not confused with kz-ln",
			`<div class="kz-line">searchable code</div>`,
			"searchable code",
		},
		{
			"entities decoded once",
			"<p>R&amp;D &lt;tags&gt;</p>",
			"R&D <tags>",
		},
		{
			"aside text kept, though not-content",
			`<aside class="sarde-aside sarde-aside-note not-content"><p class="sarde-aside-title">Note</p><p>Null is a type.</p></aside>`,
			"Note Null is a type.",
		},
		{
			"details text kept",
			`<details class="sarde-details not-content"><summary>Answer</summary><p>It prints 0.</p></details>`,
			"Answer It prints 0.",
		},
		{
			"tabs and cards kept",
			`<div class="sarde-tabs not-content"><div role="tablist"><button>Linux</button></div><div role="tabpanel"><p>Use apt.</p></div></div><div class="sarde-card not-content"><p>Card prose.</p></div>`,
			"Use apt. Card prose.",
		},
		{
			"inline elements add no space",
			`<p>The <strong>null coalescing operator</strong>, written <code>??</code>.</p><p>Next<br>line</p>`,
			"The null coalescing operator, written ??. Next line",
		},
		{
			"kazari block: controls and language label dropped, filename and code kept",
			kazariBlockFixture,
			`fallback.php $label = $rating ?? 'none'; echo "$label\n";`,
		},
	}
	for _, tt := range tests {
		if got := ExtractSearchText(tt.input); got != tt.want {
			t.Errorf("%s: ExtractSearchText(%q) = %q, want %q", tt.name, tt.input, got, tt.want)
		}
	}
}

// kazariBlockFixture is a code block as Kazari renders it: wrapper, frame,
// toolbar with language label, filename and buttons, then one div per line
// with one span per token.
const kazariBlockFixture = `<div class="kazari-block not-content" data-lines="2">` +
	`<figure class="frame has-title" data-lang="php"><div class="kz-toolbar"><div class="kz-toolbar-left">` +
	`<span class="kz-lang">PHP</span><span class="kz-file-icon" data-ext="php"></span><span class="kz-title">fallback.php</span></div>` +
	`<div class="kz-toolbar-right"><button class="kz-copy-btn" aria-label="Copy"><svg><title>Copy</title></svg>Copy</button>` +
	`<span class="kz-sr-announce" aria-live="polite"></span></div></div>` +
	`<pre data-language="php"><code>` +
	`<div class="kz-line"><span class="kz-gutter"><span class="kz-ln">1</span></span><div class="kz-code"><span>$</span><span>label</span><span> </span><span>=</span><span> </span><span>$</span><span>rating</span><span> </span><span>??</span><span> </span><span>&#39;</span><span>none</span><span>&#39;</span><span>;</span></div></div>` +
	`<div class="kz-line"><span class="kz-gutter"><span class="kz-ln">2</span></span><div class="kz-code"><span>echo</span><span> </span><span>&#34;</span><span>$</span><span>label</span><span>\n</span><span>&#34;</span><span>;</span></div></div>` +
	`</code></pre></figure></div>`

func TestExtractSearchSections(t *testing.T) {
	body := `<p>Intro text.</p>` +
		`<h2 id="first">First <code>??</code></h2><p>First body.</p>` +
		`<h3>No ID</h3><p>Still first.</p>` +
		`<h3 id="unknown">Unknown</h3><p>Also first.</p>` +
		`<h2 id="second">Second</h2>` + kazariBlockFixture + `<p>Run <code>isset</code> here.</p>` +
		`<h2 id="first">Again</h2><p>Stays in second.</p>`
	ids := map[string]bool{"first": true, "second": true, "absent": true}

	intro, sections := ExtractSearchSections(body, ids, SearchTextOptions{IndexCode: true})
	if intro != "Intro text." {
		t.Errorf("intro = %q", intro)
	}
	if got, want := sections["first"], "First body. No ID Still first. Unknown Also first."; got != want {
		t.Errorf("first = %q, want %q", got, want)
	}
	if got, want := sections["second"], `fallback.php $label = $rating ?? 'none'; echo "$label\n"; Run isset here. Again Stays in second.`; got != want {
		t.Errorf("second = %q, want %q", got, want)
	}
	if _, ok := sections["absent"]; ok || len(sections) != 2 {
		t.Errorf("sections = %v, want first and second only", sections)
	}

	// index_code off drops the block and keeps inline code.
	_, sections = ExtractSearchSections(body, ids, SearchTextOptions{})
	if got, want := sections["second"], "Run isset here. Again Stays in second."; got != want {
		t.Errorf("second without code = %q, want %q", got, want)
	}

	// No heading IDs: everything is intro.
	intro, sections = ExtractSearchSections(`<p>A</p><h2 id="x">X</h2><p>B</p>`, nil, SearchTextOptions{IndexCode: true})
	if intro != "A X B" || sections != nil {
		t.Errorf("no IDs: intro = %q, sections = %v", intro, sections)
	}
}

func TestBuildSearchDocs_SplitsContentByHeading(t *testing.T) {
	page := &engine.Page{
		PageIdentity: engine.PageIdentity{Title: "Null"},
		PageContent: engine.PageContent{
			Content: template.HTML(`<p>Intro.</p><h2 id="a">A</h2><p>Alpha text.</p><h2 id="b">B</h2><p>Beta text.</p><h2 id="c">C</h2><p>Gamma.</p>`),
			Headings: []engine.Heading{
				{Level: 2, ID: "a", Text: "A"},
				{Level: 2, ID: "b", Text: "B"},
				{Level: 2, ID: "c", Text: "C"},
			},
		},
	}

	// No limit: all of the page's text is indexed.
	docs, cut := buildSearchDocs(page, "/null/", 0, SearchTextOptions{IndexCode: true})
	if cut != 0 {
		t.Errorf("cut = %d without a limit", cut)
	}
	want := []string{"Intro.", "Alpha text.", "Beta text.", "Gamma."}
	if len(docs) != len(want) {
		t.Fatalf("got %d docs, want %d", len(docs), len(want))
	}
	for i, w := range want {
		if docs[i].Content != w {
			t.Errorf("docs[%d] (%s) content = %q, want %q", i, docs[i].URL, docs[i].Content, w)
		}
	}
	if docs[2].URL != "/null/#b" || docs[2].Title != "B" || docs[2].Kind != "heading" {
		t.Errorf("docs[2] = %+v", docs[2])
	}

	// The limit is one budget for the page, spent in document order.
	docs, cut = buildSearchDocs(page, "/null/", 20, SearchTextOptions{IndexCode: true})
	if cut != len("a text.")+len("Gamma.") {
		t.Errorf("cut = %d, want %d", cut, len("a text.")+len("Gamma."))
	}
	want = []string{"Intro.", "Alpha text.", "Bet", ""}
	for i, w := range want {
		if docs[i].Content != w {
			t.Errorf("budget: docs[%d] content = %q, want %q", i, docs[i].Content, w)
		}
	}

	// A page without headings keeps all its text in the page document.
	plain := &engine.Page{PageContent: engine.PageContent{Content: template.HTML(`<p>One.</p><h2>Two</h2><p>Three.</p>`)}}
	docs, _ = buildSearchDocs(plain, "/plain/", 0, SearchTextOptions{IndexCode: true})
	if len(docs) != 1 || docs[0].Content != "One. Two Three." {
		t.Errorf("plain page docs = %+v", docs)
	}
}

func TestExtractProseText(t *testing.T) {
	tests := []struct {
		name  string
		input string
		want  string
	}{
		{
			"code block dropped, inline code kept",
			`<pre><code>npm install</code></pre><p>Run <code>sarde build</code> now.</p>`,
			"Run sarde build now.",
		},
		{
			"kazari frame dropped",
			`<figure class="frame" data-lang="go"><figcaption>main.go</figcaption><pre data-language="go"><div class="kz-code"><div class="kz-line">x := 1</div></div></pre></figure><p>After.</p>`,
			"After.",
		},
		{
			"mermaid and math dropped",
			`<div class="sarde-mermaid not-content">graph TD; A--&gt;B;</div><p>Area is <span class="sarde-math">$x^2$</span> here.</p>`,
			"Area is here.",
		},
		{
			"cards stay, though not-content",
			`<div class="card not-content"><p>Card prose.</p></div>`,
			"Card prose.",
		},
		{
			"entities decoded once",
			"<p>R&amp;D</p>",
			"R&D",
		},
	}
	for _, tt := range tests {
		if got := ExtractProseText(tt.input); got != tt.want {
			t.Errorf("%s: ExtractProseText(%q) = %q, want %q", tt.name, tt.input, got, tt.want)
		}
	}
}

func TestSearch_PagefindFrontmatterExcludes(t *testing.T) {
	outDir := t.TempDir()
	var warnings []engine.ValidationWarning

	ctx := &BuildDoneContext{
		Config:    config.Defaults(),
		OutputDir: outDir,
		Site:      &engine.SiteContext{BaseURL: "https://example.com"},
		Pages: []*engine.Page{
			{
				PageIdentity: engine.PageIdentity{Title: "Public", RelPermalink: "/public/", Permalink: "/public/"},
				PageContent:  engine.PageContent{Content: template.HTML("<p>indexed</p>")},
			},
			{
				PageIdentity: engine.PageIdentity{Title: "Opted In", RelPermalink: "/opted-in/", Permalink: "/opted-in/"},
				PageContent:  engine.PageContent{Content: template.HTML("<p>indexed too</p>")},
				Params:       map[string]any{"pagefind": true},
			},
			{
				PageIdentity: engine.PageIdentity{Title: "Internal Notes", RelPermalink: "/internal/", Permalink: "/internal/"},
				PageContent:  engine.PageContent{Content: template.HTML("<p>secret</p>")},
				Params:       map[string]any{"pagefind": false},
			},
		},
	}
	ctx.SetWarnings(&warnings)

	if err := searchBuildDone(ctx, nil, &searchDocCache{}); err != nil {
		t.Fatalf("searchBuildDone failed: %v", err)
	}

	data, err := readTestFile(outDir, "search-index.en.json")
	if err != nil {
		t.Fatalf("reading search-index.en.json: %v", err)
	}
	var docs []searchDocument
	if err := json.Unmarshal(data, &docs); err != nil {
		t.Fatalf("unmarshaling search index: %v", err)
	}

	if len(docs) != 2 {
		t.Fatalf("expected 2 documents (pagefind: false excluded), got %d", len(docs))
	}
	for _, d := range docs {
		if d.Title == "Internal Notes" {
			t.Error("page with pagefind: false must not be indexed")
		}
	}
}

// search_weight (frontmatter, or a section's cascade, both in Params) is
// written as the weight of the page document only: the search library applies
// a page's weight to its sections. Unset and 1 write nothing. A value that is
// not a number above 0 warns and writes nothing.
func TestSearch_SearchWeight(t *testing.T) {
	outDir := t.TempDir()
	var warnings []engine.ValidationWarning

	page := func(title string, weight any) *engine.Page {
		p := &engine.Page{
			PageIdentity: engine.PageIdentity{Title: title, RelPermalink: "/" + title + "/", Permalink: "/" + title + "/", FilePath: title + ".md"},
			PageContent: engine.PageContent{
				Content:  template.HTML(`<p>intro</p><h2 id="first">First</h2><p>text</p>`),
				Headings: []engine.Heading{{ID: "first", Text: "First", Level: 2}},
			},
		}
		if weight != nil {
			p.Params = map[string]any{"search_weight": weight}
		}
		return p
	}
	ctx := &BuildDoneContext{
		Config:    config.Defaults(),
		OutputDir: outDir,
		Site:      &engine.SiteContext{BaseURL: "https://example.com"},
		Pages: []*engine.Page{
			page("plain", nil),
			page("half", 0.5),
			page("double", 2), // a whole number in YAML arrives as an int through a cascade
			page("one", 1.0),
			page("zero", 0),
			page("negative", -1.5),
			page("word", "low"),
		},
	}
	ctx.SetWarnings(&warnings)

	if err := searchBuildDone(ctx, nil, &searchDocCache{}); err != nil {
		t.Fatalf("searchBuildDone failed: %v", err)
	}
	data, err := readTestFile(outDir, "search-index.en.json")
	if err != nil {
		t.Fatalf("reading search-index.en.json: %v", err)
	}
	var docs []searchDocument
	if err := json.Unmarshal(data, &docs); err != nil {
		t.Fatalf("unmarshaling search index: %v", err)
	}

	want := map[string]float64{"/half/": 0.5, "/double/": 2}
	if len(docs) != 14 {
		t.Fatalf("expected 14 documents (7 pages, each with a heading), got %d", len(docs))
	}
	for _, d := range docs {
		if d.Weight != want[d.URL] {
			t.Errorf("%s: weight = %v, want %v", d.URL, d.Weight, want[d.URL])
		}
	}
	// A document without a weight has no such key: the library reads that as 1.
	if got := strings.Count(string(data), `"weight":`); got != 2 {
		t.Errorf(`index has %d "weight" keys, want 2: %s`, got, data)
	}

	var warned []string
	for _, w := range warnings {
		if w.Field != "search_weight" {
			t.Errorf("unexpected warning: %+v", w)
			continue
		}
		if !strings.Contains(w.Message, "search_weight must be a number above 0") {
			t.Errorf("warning for %s = %q", w.File, w.Message)
		}
		warned = append(warned, w.File)
	}
	sort.Strings(warned)
	if got := strings.Join(warned, ","); got != "negative.md,word.md,zero.md" {
		t.Errorf("warned files = %q, want negative.md,word.md,zero.md", got)
	}
}

// A render: false page is never written, and a fallback copy repeats a
// default-language page, so neither is indexed.
func TestSearch_SkipsUnrenderedAndFallbackPages(t *testing.T) {
	outDir := t.TempDir()
	var warnings []engine.ValidationWarning
	ctx := &BuildDoneContext{
		Config:    config.Defaults(),
		OutputDir: outDir,
		Site:      &engine.SiteContext{BaseURL: "https://example.com"},
		Pages: []*engine.Page{
			{
				PageIdentity: engine.PageIdentity{Title: "Lesson", RelPermalink: "/lesson/", Permalink: "/lesson/"},
				PageContent:  engine.PageContent{Content: template.HTML("<p>indexed</p>")},
			},
			{
				PageIdentity: engine.PageIdentity{Title: "Hidden Section", RelPermalink: "/hidden/", Permalink: "/hidden/"},
				PageContent:  engine.PageContent{Content: template.HTML("<p>not written</p>")},
				Params:       map[string]any{"render": false},
			},
			{
				PageIdentity: engine.PageIdentity{Title: "Copy", RelPermalink: "/copy/", Permalink: "/copy/"},
				PageContent:  engine.PageContent{Content: template.HTML("<p>fallback</p>")},
				PageI18n:     engine.PageI18n{IsFallback: true},
			},
		},
	}
	ctx.SetWarnings(&warnings)
	if err := searchBuildDone(ctx, nil, &searchDocCache{}); err != nil {
		t.Fatalf("searchBuildDone failed: %v", err)
	}
	data, err := readTestFile(outDir, "search-index.en.json")
	if err != nil {
		t.Fatal(err)
	}
	var docs []searchDocument
	if err := json.Unmarshal(data, &docs); err != nil {
		t.Fatal(err)
	}
	for _, d := range docs {
		if d.Title == "Hidden Section" || d.Title == "Copy" {
			t.Errorf("%q must not be indexed", d.Title)
		}
	}
	if len(docs) != 1 {
		t.Errorf("got %d documents, want only the lesson", len(docs))
	}
}

func TestSearch_GeneratesIndex(t *testing.T) {
	outDir := t.TempDir()
	var warnings []engine.ValidationWarning

	ctx := &BuildDoneContext{
		Config:    config.Defaults(),
		OutputDir: outDir,
		Site:      &engine.SiteContext{BaseURL: "https://example.com"},
		Pages: []*engine.Page{
			{
				PageIdentity:      engine.PageIdentity{Title: "Getting Started", RelPermalink: "/docs/getting-started/", Permalink: "/docs/getting-started/"},
				PageContent:       engine.PageContent{Content: template.HTML("<p>This is the getting started guide.</p>")},
				PageRelationships: engine.PageRelationships{Collection: &engine.Collection{Name: "docs"}},
				PageTaxonomy:      engine.PageTaxonomy{Tags: []string{"tutorial", "beginner"}},
			},
			{
				PageIdentity: engine.PageIdentity{Title: "Draft", RelPermalink: "/docs/draft/"},
				PageMeta:     engine.PageMeta{Draft: true},
			},
		},
	}
	ctx.SetWarnings(&warnings)

	err := searchBuildDone(ctx, nil, &searchDocCache{})
	if err != nil {
		t.Fatalf("searchBuildDone failed: %v", err)
	}

	data, err := readTestFile(outDir, "search-index.en.json")
	if err != nil {
		t.Fatalf("reading search-index.en.json: %v", err)
	}

	var docs []searchDocument
	if err := json.Unmarshal(data, &docs); err != nil {
		t.Fatalf("unmarshaling search index: %v", err)
	}

	if len(docs) != 1 {
		t.Fatalf("expected 1 document (draft excluded), got %d", len(docs))
	}

	doc := docs[0]
	if doc.Title != "Getting Started" {
		t.Errorf("Title = %q", doc.Title)
	}
	if doc.URL != "/docs/getting-started/" {
		t.Errorf("URL = %q", doc.URL)
	}
	if doc.ID != "/docs/getting-started/" {
		t.Errorf("ID = %q, want RelPermalink", doc.ID)
	}
	if doc.Section != "docs" {
		t.Errorf("Section = %q", doc.Section)
	}
	if len(doc.Tags) != 2 {
		t.Errorf("Tags count = %d, want 2", len(doc.Tags))
	}
	// Content should have HTML stripped.
	if doc.Content != "This is the getting started guide." {
		t.Errorf("Content = %q (should be stripped)", doc.Content)
	}
}

func TestSearch_BuildDoneWritesVendorAssets(t *testing.T) {
	outDir := t.TempDir()
	var warnings []engine.ValidationWarning
	ctx := &BuildDoneContext{
		Config:    config.Defaults(),
		OutputDir: outDir,
		Pages:     []*engine.Page{{PageIdentity: engine.PageIdentity{Title: "T", RelPermalink: "/t/"}}},
	}
	ctx.SetWarnings(&warnings)

	if err := searchBuildDone(ctx, nil, &searchDocCache{}); err != nil {
		t.Fatalf("searchBuildDone: %v", err)
	}

	for _, rel := range []string{
		"assets/vendor/lanterno/lanterno.js",
		"assets/vendor/lanterno/lanterno-ui.js",
		"assets/vendor/lanterno/lanterno-ui-loader.js",
		"assets/vendor/lanterno/stemmers/en.js",
		"assets/js/static-search.js",
		"search-index.en.json",
	} {
		if _, err := readTestFile(outDir, rel); err != nil {
			t.Errorf("missing %s: %v", rel, err)
		}
	}
}

func TestSearch_StemmersCopiedPerLanguageLane(t *testing.T) {
	outDir := t.TempDir()
	var warnings []engine.ValidationWarning
	ctx := &BuildDoneContext{
		Config:    config.Defaults(),
		OutputDir: outDir,
		Pages: []*engine.Page{
			{
				PageIdentity: engine.PageIdentity{Title: "English", RelPermalink: "/en-page/", Permalink: "/en-page/"},
				PageContent:  engine.PageContent{Content: template.HTML("<p>hello</p>")},
			},
			{
				PageIdentity: engine.PageIdentity{Title: "Bresil", RelPermalink: "/pt-br/pagina/", Permalink: "/pt-br/pagina/"},
				PageContent:  engine.PageContent{Content: template.HTML("<p>ola</p>")},
				PageI18n:     engine.PageI18n{Lang: "pt-BR"},
			},
			{
				PageIdentity: engine.PageIdentity{Title: "Bokmal", RelPermalink: "/nb/side/", Permalink: "/nb/side/"},
				PageContent:  engine.PageContent{Content: template.HTML("<p>hei</p>")},
				PageI18n:     engine.PageI18n{Lang: "nb"},
			},
			{
				PageIdentity: engine.PageIdentity{Title: "Catalan", RelPermalink: "/ca/pagina/", Permalink: "/ca/pagina/"},
				PageContent:  engine.PageContent{Content: template.HTML("<p>hola</p>")},
				PageI18n:     engine.PageI18n{Lang: "ca"},
			},
			{
				PageIdentity: engine.PageIdentity{Title: "Ukrainian", RelPermalink: "/uk/page/", Permalink: "/uk/page/"},
				PageContent:  engine.PageContent{Content: template.HTML("<p>pryvit</p>")},
				PageI18n:     engine.PageI18n{Lang: "uk"},
			},
			{
				PageIdentity: engine.PageIdentity{Title: "Klingon", RelPermalink: "/tlh/page/", Permalink: "/tlh/page/"},
				PageContent:  engine.PageContent{Content: template.HTML("<p>qapla</p>")},
				PageI18n:     engine.PageI18n{Lang: "tlh"},
			},
		},
	}
	ctx.SetWarnings(&warnings)

	if err := searchBuildDone(ctx, nil, &searchDocCache{}); err != nil {
		t.Fatalf("searchBuildDone: %v", err)
	}

	// Lanes en, pt-BR, nb, uk and ca have vendored stemmers (en.js, pt.js via
	// base subtag, no.js for Bokmal, uk.js, ca.js); tlh has none and must not fail
	// the build.
	for _, rel := range []string{"assets/vendor/lanterno/stemmers/en.js", "assets/vendor/lanterno/stemmers/pt.js", "assets/vendor/lanterno/stemmers/no.js", "assets/vendor/lanterno/stemmers/uk.js", "assets/vendor/lanterno/stemmers/ca.js"} {
		if _, err := readTestFile(outDir, rel); err != nil {
			t.Errorf("missing %s: %v", rel, err)
		}
	}
	for _, rel := range []string{"assets/vendor/lanterno/stemmers/fr.js", "assets/vendor/lanterno/stemmers/tlh.js", "assets/vendor/lanterno/stemmers/nb.js"} {
		if _, err := readTestFile(outDir, rel); err == nil {
			t.Errorf("%s must not be copied (language not in any lane)", rel)
		}
	}
	// The generic walk must not dump stemmer modules under assets/js/.
	if _, err := readTestFile(outDir, "assets/js/stemmers/en.js"); err == nil {
		t.Error("stemmers must not be copied by the generic asset walk")
	}
}

func TestSearch_IncrementalReusesCachedDocs(t *testing.T) {
	outDir := t.TempDir()
	var warnings []engine.ValidationWarning
	cache := &searchDocCache{}

	page := &engine.Page{
		PageIdentity: engine.PageIdentity{Title: "Cached", RelPermalink: "/cached/", Permalink: "/cached/"},
		PageContent:  engine.PageContent{Content: template.HTML("<p>first version</p>"), ContentDigest: "digest-a"},
	}
	newCtx := func(incremental bool) *BuildDoneContext {
		ctx := &BuildDoneContext{
			Config:      config.Defaults(),
			OutputDir:   outDir,
			Pages:       []*engine.Page{page},
			Incremental: incremental,
		}
		ctx.SetWarnings(&warnings)
		return ctx
	}
	readIndex := func() string {
		t.Helper()
		data, err := readTestFile(outDir, "search-index.en.json")
		if err != nil {
			t.Fatalf("reading search index: %v", err)
		}
		return string(data)
	}

	// Full build populates the cache.
	if err := searchBuildDone(newCtx(false), nil, cache); err != nil {
		t.Fatal(err)
	}
	if got := readIndex(); !strings.Contains(got, "first version") {
		t.Fatalf("full build index missing content: %s", got)
	}

	// Mutate the content without changing the digest: an incremental rebuild
	// must serve the cached docs rather than re-extract.
	page.Content = template.HTML("<p>second version</p>")
	if err := searchBuildDone(newCtx(true), nil, cache); err != nil {
		t.Fatal(err)
	}
	if got := readIndex(); !strings.Contains(got, "first version") {
		t.Errorf("incremental rebuild re-extracted despite unchanged digest: %s", got)
	}

	// A changed digest invalidates the entry.
	page.ContentDigest = "digest-b"
	if err := searchBuildDone(newCtx(true), nil, cache); err != nil {
		t.Fatal(err)
	}
	if got := readIndex(); !strings.Contains(got, "second version") {
		t.Errorf("incremental rebuild served stale docs after digest change: %s", got)
	}

	// A full build always re-extracts, even with a matching digest.
	page.Content = template.HTML("<p>third version</p>")
	if err := searchBuildDone(newCtx(false), nil, cache); err != nil {
		t.Fatal(err)
	}
	if got := readIndex(); !strings.Contains(got, "third version") {
		t.Errorf("full build must not reuse cached docs: %s", got)
	}
}

func TestSearch_CacheEvictsRemovedPages(t *testing.T) {
	outDir := t.TempDir()
	var warnings []engine.ValidationWarning
	cache := &searchDocCache{}

	pageA := &engine.Page{
		PageIdentity: engine.PageIdentity{Title: "A", RelPermalink: "/a/"},
		PageContent:  engine.PageContent{ContentDigest: "digest-a"},
	}
	pageB := &engine.Page{
		PageIdentity: engine.PageIdentity{Title: "B", RelPermalink: "/b/"},
		PageContent:  engine.PageContent{ContentDigest: "digest-b"},
	}

	ctx := &BuildDoneContext{Config: config.Defaults(), OutputDir: outDir, Pages: []*engine.Page{pageA, pageB}}
	ctx.SetWarnings(&warnings)
	if err := searchBuildDone(ctx, nil, cache); err != nil {
		t.Fatal(err)
	}
	if len(cache.entries) != 2 {
		t.Fatalf("cache size = %d, want 2", len(cache.entries))
	}

	ctx = &BuildDoneContext{Config: config.Defaults(), OutputDir: outDir, Pages: []*engine.Page{pageA}}
	ctx.SetWarnings(&warnings)
	if err := searchBuildDone(ctx, nil, cache); err != nil {
		t.Fatal(err)
	}
	if len(cache.entries) != 1 {
		t.Fatalf("cache size after removal = %d, want 1", len(cache.entries))
	}
	if _, ok := cache.entries["/a/"]; !ok {
		t.Error("cache lost the surviving page's entry")
	}
}

func TestSearch_SkipsVendorAssetsOnIncremental(t *testing.T) {
	outDir := t.TempDir()
	var warnings []engine.ValidationWarning
	ctx := &BuildDoneContext{
		Config:      config.Defaults(),
		OutputDir:   outDir,
		Pages:       []*engine.Page{{PageIdentity: engine.PageIdentity{Title: "T", RelPermalink: "/t/"}}},
		Incremental: true,
	}
	ctx.SetWarnings(&warnings)

	if err := searchBuildDone(ctx, nil, &searchDocCache{}); err != nil {
		t.Fatal(err)
	}
	if _, err := readTestFile(outDir, "search-index.en.json"); err != nil {
		t.Errorf("index must still be written on incremental: %v", err)
	}
	if _, err := readTestFile(outDir, "assets/vendor/lanterno/lanterno.js"); err == nil {
		t.Error("vendor assets must not be rewritten on incremental rebuilds")
	}
}

func TestSearch_BeforeRenderAppendsScripts(t *testing.T) {
	p := newSearchPlugin(nil)
	if p.Hooks.BeforeRender == nil {
		t.Fatal("search plugin should register BeforeRender hook")
	}
	rd := &engine.RouteData{}
	err := p.Hooks.BeforeRender(&BeforeRenderContext{
		Page:      &engine.Page{PageIdentity: engine.PageIdentity{Title: "X"}},
		RouteData: rd,
	})
	if err != nil {
		t.Fatalf("BeforeRender: %v", err)
	}
	// A module script: static-search.js imports the loader of the modal.
	if len(rd.ModuleScripts) != 1 || len(rd.Scripts) != 0 {
		t.Fatalf("expected 1 module script and no plain one, got %v and %v", rd.ModuleScripts, rd.Scripts)
	}
	if len(rd.InlineScripts) != 1 {
		t.Fatalf("expected 1 inline strings script, got %d", len(rd.InlineScripts))
	}
	script := string(rd.InlineScripts[0])
	// Merge form: must not clobber pluginConfig entries from other plugins.
	if !strings.Contains(script, "window.__SARDE__.pluginConfig=window.__SARDE__.pluginConfig||{}") {
		t.Errorf("strings script should merge into pluginConfig, got: %s", script)
	}
	if !strings.Contains(script, "window.__SARDE__.pluginConfig.search=") {
		t.Errorf("strings script should assign pluginConfig.search, got: %s", script)
	}
	// Without a string table every key resolves to itself. None is sent, and
	// the modal shows its own English text.
	if strings.Contains(script, "search.recent") || !strings.Contains(script, `"strings":{}`) {
		t.Errorf("an unresolved key should not be sent, got: %s", script)
	}
}

// The page names the stemmer module of its language only when that module
// exists, so that the modal requests no missing file.
func TestSearch_BeforeRenderNamesTheStemmerModule(t *testing.T) {
	p := newSearchPlugin(nil)
	for lang, want := range map[string]string{
		"": "en", "en": "en", "pt-BR": "pt", "pt_br": "pt", "nb": "no", "nn": "no", "ja": "", "sk": "",
	} {
		rd := &engine.RouteData{}
		err := p.Hooks.BeforeRender(&BeforeRenderContext{
			Page:      &engine.Page{PageIdentity: engine.PageIdentity{Title: "X"}, PageI18n: engine.PageI18n{Lang: lang}},
			RouteData: rd,
		})
		if err != nil {
			t.Fatalf("BeforeRender(%q): %v", lang, err)
		}
		script := string(rd.InlineScripts[0])
		raw := strings.TrimSuffix(script[strings.Index(script, "pluginConfig.search=")+len("pluginConfig.search="):], ";")
		var cfg struct {
			Stemmer string `json:"stemmer"`
		}
		if err := json.Unmarshal([]byte(raw), &cfg); err != nil {
			t.Fatalf("lang %q: config is not JSON: %v\n%s", lang, err, raw)
		}
		if cfg.Stemmer != want {
			t.Errorf("lang %q: stemmer = %q, want %q", lang, cfg.Stemmer, want)
		}
		if want != "" {
			if _, err := fs.Stat(searchAssetsFS, "search_assets/stemmers/"+want+".js"); err != nil {
				t.Errorf("lang %q: %v", lang, err)
			}
		}
	}
}

func TestSearchModalKey(t *testing.T) {
	for key, want := range map[string]string{
		"recent":              "recent",
		"no_results":          "noResults",
		"switch_full_search":  "switchFullSearch",
		"results_count_one":   "resultsCount_one",
		"matches_in_page_few": "matchesInPage_few",
	} {
		if got := searchModalKey(key); got != want {
			t.Errorf("searchModalKey(%q) = %q, want %q", key, got, want)
		}
	}
}

func TestSearch_BeforeRenderResolvesStringsPerLanguage(t *testing.T) {
	fsys := fstest.MapFS{
		"en.yaml": &fstest.MapFile{Data: []byte("search:\n  recent: \"Recent\"\n  clear: \"Clear\"\n")},
		"fr.yaml": &fstest.MapFile{Data: []byte("search:\n  recent: \"Récents\"\n")},
	}
	st, err := i18n.LoadStrings(fsys, t.TempDir(), "", "en")
	if err != nil {
		t.Fatalf("LoadStrings: %v", err)
	}
	mgr := NewManager()
	mgr.SetStringTable(st)
	mgr.Register(newSearchPlugin(nil))
	cfg := config.Defaults()

	render := func(lang string) string {
		rd := &engine.RouteData{}
		page := &engine.Page{PageIdentity: engine.PageIdentity{Title: "X"}, PageI18n: engine.PageI18n{Lang: lang}}
		if err := mgr.RunBeforeRender(cfg, page, rd, nil, nil); err != nil {
			t.Fatalf("RunBeforeRender(%s): %v", lang, err)
		}
		if len(rd.InlineScripts) != 1 {
			t.Fatalf("expected 1 inline script for %s, got %d", lang, len(rd.InlineScripts))
		}
		return string(rd.InlineScripts[0])
	}

	en := render("en")
	if !strings.Contains(en, `"recent":"Recent"`) || !strings.Contains(en, `"clear":"Clear"`) {
		t.Errorf("en script missing resolved strings: %s", en)
	}
	fr := render("fr")
	if !strings.Contains(fr, `"recent":"Récents"`) {
		t.Errorf("fr script should use the fr translation: %s", fr)
	}
	// Missing fr key falls back to the default language.
	if !strings.Contains(fr, `"clear":"Clear"`) {
		t.Errorf("fr script should fall back to en for clear: %s", fr)
	}
	// Per-language memoization: a second render reuses the same script.
	if again := render("fr"); again != fr {
		t.Error("expected memoized script for repeated language")
	}
}

func TestSearch_BeforeRenderSendsTheLanguagesOwnPluralForms(t *testing.T) {
	fsys := fstest.MapFS{
		"en.yaml": &fstest.MapFile{Data: []byte(
			"search:\n  results_count_one: \"1 result\"\n  results_count_other: \"{count} results\"\n")},
		"ar.yaml": &fstest.MapFile{Data: []byte(
			"search:\n  results_count_few: \"{count} نتائج\"\n  matches_in_page_many: \"{count} تطابقًا\"\n")},
	}
	st, err := i18n.LoadStrings(fsys, t.TempDir(), "", "en")
	if err != nil {
		t.Fatalf("LoadStrings: %v", err)
	}
	st.SetStrict(true)
	mgr := NewManager()
	mgr.SetStringTable(st)
	mgr.Register(newSearchPlugin(nil))
	cfg := config.Defaults()

	render := func(lang string) string {
		rd := &engine.RouteData{}
		page := &engine.Page{PageIdentity: engine.PageIdentity{Title: "X"}, PageI18n: engine.PageI18n{Lang: lang}}
		if err := mgr.RunBeforeRender(cfg, page, rd, nil, nil); err != nil {
			t.Fatalf("RunBeforeRender(%s): %v", lang, err)
		}
		return string(rd.InlineScripts[0])
	}

	ar := render("ar")
	if !strings.Contains(ar, `"resultsCount_few":"{count} نتائج"`) {
		t.Errorf("ar script should carry its few form: %s", ar)
	}
	if !strings.Contains(ar, `"matchesInPage_many":"{count} تطابقًا"`) {
		t.Errorf("ar script should carry its many form: %s", ar)
	}
	// A form the language does not define is left out (the runtime uses _other).
	if strings.Contains(ar, "resultsCount_zero") || strings.Contains(ar, "resultsCount_two") {
		t.Errorf("ar script should leave out undefined forms: %s", ar)
	}
	// Another language's forms do not leak in.
	if en := render("en"); strings.Contains(en, "_few") || strings.Contains(en, "_many") {
		t.Errorf("en script should have no few/many forms: %s", en)
	}
	// Probing the optional forms records no strict-mode miss.
	for lang, keys := range st.Misses() {
		for _, k := range keys {
			if strings.HasSuffix(k, "_few") || strings.HasSuffix(k, "_many") ||
				strings.HasSuffix(k, "_zero") || strings.HasSuffix(k, "_two") {
				t.Errorf("optional plural form recorded as a miss: %s %s", lang, k)
			}
		}
	}
}

// TestSearch_StringKeysExistInEmbeddedI18n is the drift guard: every key the
// runtime expects must have an English value in embedded/i18n/en.yaml.
func TestSearch_StringKeysExistInEmbeddedI18n(t *testing.T) {
	st, err := i18n.LoadStrings(embedded.I18nFS(), "", "", "en")
	if err != nil {
		t.Fatalf("LoadStrings: %v", err)
	}
	for _, key := range searchStringKeys {
		full := "search." + key
		if got := st.Resolve("en", full); got == full || got == "" {
			t.Errorf("embedded/i18n/en.yaml is missing %q (shown by the search modal)", full)
		}
	}
	// Placeholder contract: the client substitutes these names verbatim.
	for key, want := range map[string]string{
		"min_length":            "{min}",
		"results_count_one":     "{count}",
		"results_count_other":   "{term}",
		"matches_in_page_other": "{count}",
	} {
		if got := st.Resolve("en", "search."+key); !strings.Contains(got, want) {
			t.Errorf("search.%s should contain %s placeholder, got %q", key, want, got)
		}
	}
}

func TestSearch_IncludesDescription(t *testing.T) {
	outDir := t.TempDir()
	var warnings []engine.ValidationWarning
	ctx := &BuildDoneContext{
		Config:    config.Defaults(),
		OutputDir: outDir,
		Pages: []*engine.Page{
			{PageIdentity: engine.PageIdentity{Title: "T", RelPermalink: "/t/"}, PageMeta: engine.PageMeta{Description: "short summary"}},
		},
	}
	ctx.SetWarnings(&warnings)

	if err := searchBuildDone(ctx, nil, &searchDocCache{}); err != nil {
		t.Fatal(err)
	}
	data, err := readTestFile(outDir, "search-index.en.json")
	if err != nil {
		t.Fatal(err)
	}
	var docs []searchDocument
	if err := json.Unmarshal(data, &docs); err != nil {
		t.Fatal(err)
	}
	if len(docs) != 1 || docs[0].Description != "short summary" {
		t.Errorf("docs[0].Description = %q, want %q", docs[0].Description, "short summary")
	}
}

func TestSearch_ContentTruncation(t *testing.T) {
	outDir := t.TempDir()
	var warnings []engine.ValidationWarning

	longContent := "<p>" + strings.Repeat("word ", 2000) + "</p>"

	ctx := &BuildDoneContext{
		Config:    config.Defaults(),
		OutputDir: outDir,
		Pages: []*engine.Page{
			{PageIdentity: engine.PageIdentity{Title: "Long", RelPermalink: "/long/"}, PageContent: engine.PageContent{Content: template.HTML(longContent)}},
		},
	}
	ctx.SetWarnings(&warnings)

	cfg := map[string]any{"max_content_length": 100}
	searchBuildDone(ctx, cfg, &searchDocCache{})

	data, err := readTestFile(outDir, "search-index.en.json")
	if err != nil {
		t.Fatalf("reading search-index.en.json: %v", err)
	}
	var docs []searchDocument
	if err := json.Unmarshal(data, &docs); err != nil {
		t.Fatalf("unmarshaling search index: %v", err)
	}
	if len(docs) == 0 {
		t.Fatal("expected at least 1 document in search index")
	}
	if len(docs[0].Content) > 100 {
		t.Errorf("content length = %d, should be truncated to 100", len(docs[0].Content))
	}
	// A page the limit cuts is named in a build warning.
	if len(warnings) != 1 || warnings[0].Field != "search" || !strings.Contains(warnings[0].Message, "max_content_length") {
		t.Errorf("warnings = %+v, want one search warning", warnings)
	}
}

func TestSearch_NoLimitByDefault(t *testing.T) {
	outDir := t.TempDir()
	var warnings []engine.ValidationWarning

	body := "<p>" + strings.Repeat("word ", 30000) + "tail</p>"
	ctx := &BuildDoneContext{
		Config:    config.Defaults(),
		OutputDir: outDir,
		Pages: []*engine.Page{
			{PageIdentity: engine.PageIdentity{Title: "Long", RelPermalink: "/long/"}, PageContent: engine.PageContent{Content: template.HTML(body)}},
		},
	}
	ctx.SetWarnings(&warnings)
	searchBuildDone(ctx, nil, &searchDocCache{})

	data, err := readTestFile(outDir, "search-index.en.json")
	if err != nil {
		t.Fatalf("reading search-index.en.json: %v", err)
	}
	var docs []searchDocument
	if err := json.Unmarshal(data, &docs); err != nil {
		t.Fatalf("unmarshaling search index: %v", err)
	}
	if len(docs) != 1 || !strings.HasSuffix(docs[0].Content, "tail") {
		t.Fatalf("page text was cut: %d docs", len(docs))
	}
	if len(warnings) != 0 {
		t.Errorf("warnings = %+v, want none", warnings)
	}
}

// TestSearch_IndexesTextAfterHeavyMarkup guards against cutting the rendered
// HTML before extracting text: a code block is far more markup than text, so
// prose after it must still reach the index.
func TestSearch_IndexesTextAfterHeavyMarkup(t *testing.T) {
	outDir := t.TempDir()
	var warnings []engine.ValidationWarning

	// Well over max_content_length*3 bytes of skipped markup before the prose
	// (index_code is off, so the block adds no text).
	block := `<div class="kazari-block not-content"><figure class="frame">` +
		strings.Repeat(`<div class="kz-line"><span style="color:#24292e">$x</span></div>`, 200) +
		`</figure></div>`
	body := "<p>Intro.</p>" + block + "<p>The null coalescing operator.</p>"

	ctx := &BuildDoneContext{
		Config:    config.Defaults(),
		OutputDir: outDir,
		Pages: []*engine.Page{
			{PageIdentity: engine.PageIdentity{Title: "Code", RelPermalink: "/code/"}, PageContent: engine.PageContent{Content: template.HTML(body)}},
		},
	}
	ctx.SetWarnings(&warnings)

	cfg := map[string]any{"max_content_length": 100, "index_code": false}
	if len(body) <= 100*3 {
		t.Fatalf("fixture too small: %d bytes", len(body))
	}
	searchBuildDone(ctx, cfg, &searchDocCache{})

	data, err := readTestFile(outDir, "search-index.en.json")
	if err != nil {
		t.Fatalf("reading search-index.en.json: %v", err)
	}
	var docs []searchDocument
	if err := json.Unmarshal(data, &docs); err != nil {
		t.Fatalf("unmarshaling search index: %v", err)
	}
	if len(docs) == 0 {
		t.Fatal("expected at least 1 document in search index")
	}
	if want := "Intro. The null coalescing operator."; docs[0].Content != want {
		t.Errorf("content = %q, want %q", docs[0].Content, want)
	}
}

func TestTruncateRuneSafe(t *testing.T) {
	tests := []struct {
		name string
		s    string
		max  int
		want string
	}{
		{"ascii under max", "hello", 10, "hello"},
		{"ascii exact", "hello", 5, "hello"},
		{"ascii cut", "hello", 3, "hel"},
		{"mid 2-byte rune", "ééé", 3, "é"},  // é = 2 bytes; cut at 3 lands mid-rune
		{"mid 4-byte rune", "😀😀", 6, "😀"},   // 😀 = 4 bytes; cut at 6 lands mid-rune
		{"boundary 2-byte", "ééé", 4, "éé"}, // cut on a rune boundary keeps both
		{"max zero", "héllo", 0, ""},
		{"max negative", "héllo", -5, ""},
		{"empty", "", 5, ""},
	}
	for _, tt := range tests {
		got := TruncateRuneSafe(tt.s, tt.max)
		if got != tt.want {
			t.Errorf("%s: TruncateRuneSafe(%q, %d) = %q, want %q", tt.name, tt.s, tt.max, got, tt.want)
		}
		if !utf8.ValidString(got) {
			t.Errorf("%s: result %q is not valid UTF-8", tt.name, got)
		}
	}
}

func TestSearch_TruncationRuneSafe(t *testing.T) {
	outDir := t.TempDir()
	var warnings []engine.ValidationWarning

	// 200 two-byte runes → 400 bytes stripped; max_content_length 101 lands
	// mid-rune and must back off to a rune boundary.
	content := "<p>" + strings.Repeat("é", 200) + "</p>"

	ctx := &BuildDoneContext{
		Config:    config.Defaults(),
		OutputDir: outDir,
		Pages: []*engine.Page{
			{PageIdentity: engine.PageIdentity{Title: "Accents", RelPermalink: "/accents/"}, PageContent: engine.PageContent{Content: template.HTML(content)}},
		},
	}
	ctx.SetWarnings(&warnings)

	cfg := map[string]any{"max_content_length": 101}
	if err := searchBuildDone(ctx, cfg, &searchDocCache{}); err != nil {
		t.Fatalf("searchBuildDone: %v", err)
	}

	data, err := readTestFile(outDir, "search-index.en.json")
	if err != nil {
		t.Fatalf("reading search-index.en.json: %v", err)
	}
	if !utf8.Valid(data) {
		t.Error("search index file is not valid UTF-8")
	}
	var docs []searchDocument
	if err := json.Unmarshal(data, &docs); err != nil {
		t.Fatalf("unmarshaling search index: %v", err)
	}
	if len(docs) != 1 {
		t.Fatalf("expected 1 document, got %d", len(docs))
	}
	got := docs[0].Content
	if len(got) > 101 {
		t.Errorf("content length = %d, want <= 101", len(got))
	}
	if !utf8.ValidString(got) {
		t.Errorf("truncated content is not valid UTF-8: %q", got)
	}
	if strings.ContainsRune(got, utf8.RuneError) {
		t.Errorf("truncated content contains replacement char: %q", got)
	}
}

func TestBuildBreadcrumb_CycleSafe(t *testing.T) {
	a := &engine.Section{Title: "A"}
	b := &engine.Section{Title: "B"}
	a.Parent = b
	b.Parent = a // deliberate cycle

	page := &engine.Page{
		PageIdentity:      engine.PageIdentity{Title: "P"},
		PageRelationships: engine.PageRelationships{Section: a},
	}
	// The assertion is that this returns at all (depth-capped walk).
	got := buildBreadcrumb(page)
	if got == "" {
		t.Error("expected non-empty breadcrumb")
	}
}

func TestSearch_SkipsTaxonomyPages(t *testing.T) {
	outDir := t.TempDir()
	var warnings []engine.ValidationWarning

	stub := func(kind engine.NodeKind, title, url string) *engine.Page {
		return &engine.Page{PageIdentity: engine.PageIdentity{Title: title, Kind: kind, RelPermalink: url, Permalink: url}}
	}
	ctx := &BuildDoneContext{
		Config:    config.Defaults(),
		OutputDir: outDir,
		Pages: []*engine.Page{
			{
				PageIdentity: engine.PageIdentity{Title: "Python Basics", Kind: engine.KindPage, RelPermalink: "/blog/python-basics/", Permalink: "/blog/python-basics/"},
				PageContent:  engine.PageContent{Content: template.HTML("<p>Learn python.</p>")},
			},
			stub(engine.KindTaxonomy, "tags", "/tags/"),
			stub(engine.KindTerm, "python", "/tags/python/"),
			stub(engine.KindTerm, "python", "/tags/python/page/2/"),
		},
	}
	ctx.SetWarnings(&warnings)

	if err := searchBuildDone(ctx, nil, &searchDocCache{}); err != nil {
		t.Fatalf("searchBuildDone: %v", err)
	}
	data, err := readTestFile(outDir, "search-index.en.json")
	if err != nil {
		t.Fatalf("reading search-index.en.json: %v", err)
	}
	var docs []searchDocument
	if err := json.Unmarshal(data, &docs); err != nil {
		t.Fatalf("unmarshaling search index: %v", err)
	}
	if len(docs) != 1 || docs[0].URL != "/blog/python-basics/" {
		t.Fatalf("expected only the post to be indexed, got %+v", docs)
	}
}

// breadcrumbFixture wires a docs collection by hand: the root section
// (titled like the collection, as collectionTitle makes it), a "Guides"
// section, and a transparent "Group" section holding a "Setup" section.
func breadcrumbFixture() (col *engine.Collection, root, guides, setup *engine.Section) {
	col = &engine.Collection{Name: "docs", Title: "Docs"}
	root = &engine.Section{Title: "Docs"}
	guides = &engine.Section{Title: "Guides", Parent: root}
	group := &engine.Section{Title: "Group", Parent: root, Transparent: true}
	setup = &engine.Section{Title: "Setup", Parent: group}
	return col, root, guides, setup
}

func TestBuildBreadcrumb(t *testing.T) {
	col, root, guides, setup := breadcrumbFixture()
	untitled := &engine.Section{
		Parent:    root,
		IndexPage: &engine.Page{PageIdentity: engine.PageIdentity{Title: "From Index"}},
	}

	tests := []struct {
		name    string
		col     *engine.Collection
		section *engine.Section
		want    string
	}{
		{"nested section", col, guides, "Docs > Guides"},
		{"root section only", col, root, "Docs"},
		{"transparent section skipped", col, setup, "Docs > Setup"},
		{"untitled section uses index page title", col, untitled, "Docs > From Index"},
		{"outside any collection", nil, nil, ""},
	}
	for _, tt := range tests {
		page := &engine.Page{
			PageIdentity:      engine.PageIdentity{Title: "Page"},
			PageRelationships: engine.PageRelationships{Collection: tt.col, Section: tt.section},
		}
		if got := buildBreadcrumb(page); got != tt.want {
			t.Errorf("%s: buildBreadcrumb = %q, want %q", tt.name, got, tt.want)
		}
	}
}

// Each language's search index names the collection in that language: the
// title of its own _index.md, not the one title the languages share.
func TestBuildBreadcrumb_TranslatedCollectionTitle(t *testing.T) {
	col, _, guides, _ := breadcrumbFixture()
	col.LangIndex = map[string]*engine.Page{
		"en": {PageIdentity: engine.PageIdentity{Title: "Docs"}},
		"fr": {PageIdentity: engine.PageIdentity{Title: "Documentation"}},
	}
	page := &engine.Page{
		PageIdentity:      engine.PageIdentity{Title: "Page"},
		PageI18n:          engine.PageI18n{Lang: "fr"},
		PageRelationships: engine.PageRelationships{Collection: col, Section: guides},
	}
	if got := buildBreadcrumb(page); got != "Documentation > Guides" {
		t.Errorf("buildBreadcrumb on a French page = %q, want %q", got, "Documentation > Guides")
	}
}

func TestBuildSearchDocs_HeadingBreadcrumbs(t *testing.T) {
	col, root, guides, _ := breadcrumbFixture()

	tests := []struct {
		name    string
		kind    engine.NodeKind
		title   string
		col     *engine.Collection
		section *engine.Section
		want    string
	}{
		{"regular page", engine.KindPage, "Install", col, guides, "Docs > Guides > Install"},
		{"section index page", engine.KindSection, "Guides", col, guides, "Docs > Guides"},
		{"collection root index", engine.KindSection, "Docs", col, root, "Docs"},
		{"page outside any collection", engine.KindStandalone, "About", nil, nil, "About"},
	}
	for _, tt := range tests {
		page := &engine.Page{
			PageIdentity:      engine.PageIdentity{Title: tt.title, Kind: tt.kind},
			PageContent:       engine.PageContent{Headings: []engine.Heading{{Level: 2, ID: "overview", Text: "Overview"}}},
			PageRelationships: engine.PageRelationships{Collection: tt.col, Section: tt.section},
		}
		docs, _ := buildSearchDocs(page, "/page/", 5000, SearchTextOptions{IndexCode: true})
		if len(docs) != 2 {
			t.Fatalf("%s: expected page + heading docs, got %d", tt.name, len(docs))
		}
		if got := docs[1].Breadcrumb; got != tt.want {
			t.Errorf("%s: heading breadcrumb = %q, want %q", tt.name, got, tt.want)
		}
	}
}

func TestStripHTML(t *testing.T) {
	tests := []struct {
		input string
		want  string
	}{
		{"<p>Hello</p>", "Hello"},
		{"<h1>Title</h1><p>Body</p>", "Title Body"},
		{"plain text", "plain text"},
		{"<a href=\"/\">link</a>", "link"},
	}

	for _, tt := range tests {
		got := StripHTML(tt.input)
		if got != tt.want {
			t.Errorf("StripHTML(%q) = %q, want %q", tt.input, got, tt.want)
		}
	}
}

// Keywords come from frontmatter and go on the page document only. They are
// not part of the cached documents, so a change shows on an incremental
// rebuild of a page whose text has not changed.
func TestSearch_Keywords(t *testing.T) {
	outDir := t.TempDir()
	page := func(title string, keywords any) *engine.Page {
		p := &engine.Page{
			PageIdentity: engine.PageIdentity{Title: title, RelPermalink: "/" + title + "/", Permalink: "/" + title + "/", FilePath: title + ".md"},
			PageContent: engine.PageContent{
				Content:       template.HTML(`<p>intro</p><h2 id="first">First</h2><p>text</p>`),
				Headings:      []engine.Heading{{ID: "first", Text: "First", Level: 2}},
				ContentDigest: "same",
			},
		}
		if keywords != nil {
			p.Params = map[string]any{"keywords": keywords}
		}
		return p
	}
	build := func(incremental bool, cache *searchDocCache, pages ...*engine.Page) map[string]searchDocument {
		t.Helper()
		ctx := &BuildDoneContext{
			Config:      config.Defaults(),
			OutputDir:   outDir,
			Site:        &engine.SiteContext{BaseURL: "https://example.com"},
			Pages:       pages,
			Incremental: incremental,
		}
		if err := searchBuildDone(ctx, nil, cache); err != nil {
			t.Fatalf("searchBuildDone failed: %v", err)
		}
		data, err := readTestFile(outDir, "search-index.en.json")
		if err != nil {
			t.Fatalf("reading search-index.en.json: %v", err)
		}
		var docs []searchDocument
		if err := json.Unmarshal(data, &docs); err != nil {
			t.Fatalf("unmarshaling search index: %v", err)
		}
		byURL := make(map[string]searchDocument, len(docs))
		for _, d := range docs {
			byURL[d.URL] = d
		}
		// A document without keywords has no such key.
		if strings.Contains(string(data), `"keywords":null`) || strings.Contains(string(data), `"keywords":[]`) {
			t.Errorf("index has an empty keywords key: %s", data)
		}
		return byURL
	}

	cache := &searchDocCache{}
	docs := build(false, cache,
		page("plain", nil),
		page("typed", []string{"hosting", "go live"}),        // from the frontmatter struct
		page("params", []any{"i18n", " ", 7, "translation"}), // from params: or a cascade
		page("one", "deploy"),
	)
	for url, want := range map[string][]string{
		"/plain/":  nil,
		"/typed/":  {"hosting", "go live"},
		"/params/": {"i18n", "translation"},
		"/one/":    {"deploy"},
	} {
		if got := docs[url].Keywords; strings.Join(got, "|") != strings.Join(want, "|") {
			t.Errorf("%s: keywords = %q, want %q", url, got, want)
		}
		if got := docs[url+"#first"].Keywords; got != nil {
			t.Errorf("%s#first: a heading has keywords %q", url, got)
		}
	}

	docs = build(true, cache, page("typed", []string{"servers"}))
	if got := strings.Join(docs["/typed/"].Keywords, "|"); got != "servers" {
		t.Errorf("after an incremental rebuild, keywords = %q, want servers", got)
	}
}

// The synonyms of the page's language go to the modal with the strings.
func TestSearch_BeforeRenderSendsTheSynonyms(t *testing.T) {
	sent := func(t *testing.T, p *Plugin, lang string) (string, bool) {
		t.Helper()
		rd := &engine.RouteData{}
		err := p.Hooks.BeforeRender(&BeforeRenderContext{
			Page:      &engine.Page{PageIdentity: engine.PageIdentity{Title: "X"}, PageI18n: engine.PageI18n{Lang: lang}},
			RouteData: rd,
		})
		if err != nil {
			t.Fatalf("BeforeRender(%q): %v", lang, err)
		}
		script := string(rd.InlineScripts[0])
		raw := strings.TrimSuffix(script[strings.Index(script, "pluginConfig.search=")+len("pluginConfig.search="):], ";")
		var cfg map[string]json.RawMessage
		if err := json.Unmarshal([]byte(raw), &cfg); err != nil {
			t.Fatalf("lang %q: config is not JSON: %v\n%s", lang, err, raw)
		}
		table, ok := cfg["synonyms"]
		return string(table), ok
	}

	if _, ok := sent(t, newSearchPlugin(nil), "en"); ok {
		t.Error("a site without synonyms sends a synonyms key")
	}

	// As YAML decodes them: a list for every language.
	all := newSearchPlugin(map[string]any{"synonyms": []any{
		[]any{"k8s", "kubernetes"},
		map[string]any{"word": "db", "also": []any{"postgres", "sqlite"}},
	}})
	const want = `[["k8s","kubernetes"],{"also":["postgres","sqlite"],"word":"db"}]`
	for _, lang := range []string{"", "en", "fr"} {
		if got, _ := sent(t, all, lang); got != want {
			t.Errorf("lang %q: synonyms = %s, want %s", lang, got, want)
		}
	}

	// A map gives each language its own table. A regional code uses that of
	// its base language, and a language without a table has none.
	byLang := newSearchPlugin(map[string]any{"synonyms": map[string]any{
		"en": []any{[]any{"k8s", "kubernetes"}},
		"PT": []any{[]any{"bd", "banco de dados"}},
	}})
	for lang, want := range map[string]string{
		"en": `[["k8s","kubernetes"]]`, "pt-BR": `[["bd","banco de dados"]]`, "pt": `[["bd","banco de dados"]]`, "fr": "",
	} {
		if got, _ := sent(t, byLang, lang); got != want {
			t.Errorf("lang %q: synonyms = %s, want %s", lang, got, want)
		}
	}
}

// An entry that the search library would refuse is left out and named, so
// that one wrong entry does not leave the site without search.
func TestReadSearchSynonyms_LeavesOutWrongEntries(t *testing.T) {
	s := readSearchSynonyms([]any{
		[]any{"k8s", "kubernetes"},
		[]any{"alone"},
		[]any{"js", 7},
		[]any{"dash", " - "},
		"text",
		map[string]any{"word": "db"},
		map[string]any{"word": "db", "also": []any{}},
		map[string]any{"word": "db", "also": []any{"sql"}, "both": true},
		map[string]any{"word": "db", "also": []any{"postgres"}},
	})
	if got, _ := json.Marshal(s.forLang("en")); string(got) != `[["k8s","kubernetes"],{"also":["postgres"],"word":"db"}]` {
		t.Errorf("table = %s", got)
	}
	if len(s.problems) != 7 {
		t.Fatalf("problems = %d, want 7: %q", len(s.problems), s.problems)
	}
	if want := "synonyms entry 2 must be a list of two terms or more; ignored"; s.problems[0] != want {
		t.Errorf("first problem = %q, want %q", s.problems[0], want)
	}

	for name, raw := range map[string]any{"a text": "k8s", "a number": 3} {
		if s := readSearchSynonyms(raw); len(s.problems) != 1 || s.forLang("en") != nil {
			t.Errorf("%s: problems = %q, table = %v", name, s.problems, s.forLang("en"))
		}
	}
	lang := readSearchSynonyms(map[string]any{"en": "k8s", "fr": []any{[]any{"k8s"}}})
	if len(lang.problems) != 2 || !strings.Contains(lang.problems[0], `for "en"`) || !strings.Contains(lang.problems[1], `entry 1 for "fr"`) {
		t.Errorf("problems = %q", lang.problems)
	}
	if s := readSearchSynonyms(nil); len(s.problems) != 0 || s.forLang("en") != nil {
		t.Errorf("no setting: %+v", s)
	}
}

// The build reports the entries that were left out.
func TestSearch_BuildDoneWarnsOfWrongSynonyms(t *testing.T) {
	var warnings []engine.ValidationWarning
	ctx := &BuildDoneContext{
		Config:    config.Defaults(),
		OutputDir: t.TempDir(),
		Site:      &engine.SiteContext{BaseURL: "https://example.com"},
	}
	ctx.SetWarnings(&warnings)
	p := newSearchPlugin(map[string]any{"synonyms": []any{[]any{"alone"}, []any{"k8s", "kubernetes"}}})
	if err := p.Hooks.BuildDone(ctx); err != nil {
		t.Fatalf("BuildDone failed: %v", err)
	}
	if len(warnings) != 1 || warnings[0].Field != "plugins.config.search.synonyms" || !strings.Contains(warnings[0].Message, "entry 1") {
		t.Errorf("warnings = %+v", warnings)
	}
}
