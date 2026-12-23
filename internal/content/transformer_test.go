package content

import (
	"html/template"
	"strings"
	"testing"

	"github.com/getsarde/sarde/internal/engine"
)

func TestTransform_WordCount(t *testing.T) {
	page := &engine.Page{PageContent: engine.PageContent{RawContent: "Hello world this is a test of word counting"}}
	tr := &Transformer{SummaryLength: 70}
	tr.Transform(page)

	if page.WordCount != 9 {
		t.Errorf("WordCount = %d, want 9", page.WordCount)
	}
}

func TestTransform_ReadingTime(t *testing.T) {
	// 200 words = 1 minute
	words := strings.Repeat("word ", 200)
	page := &engine.Page{PageContent: engine.PageContent{RawContent: words}}
	tr := &Transformer{SummaryLength: 70}
	tr.Transform(page)

	if page.ReadingTime != 1 {
		t.Errorf("ReadingTime = %d, want 1 for 200 words", page.ReadingTime)
	}

	// 201 words = 2 minutes (ceil)
	words = strings.Repeat("word ", 201)
	page = &engine.Page{PageContent: engine.PageContent{RawContent: words}}
	tr.Transform(page)

	if page.ReadingTime != 2 {
		t.Errorf("ReadingTime = %d, want 2 for 201 words", page.ReadingTime)
	}
}

func TestTransform_ReadingTimeMinimum(t *testing.T) {
	page := &engine.Page{PageContent: engine.PageContent{RawContent: "Just a few words."}}
	tr := &Transformer{SummaryLength: 70}
	tr.Transform(page)

	if page.ReadingTime != 1 {
		t.Errorf("ReadingTime = %d, want 1 (minimum)", page.ReadingTime)
	}
}

func TestTransform_ReadingTimeEmpty(t *testing.T) {
	page := &engine.Page{PageContent: engine.PageContent{RawContent: ""}}
	tr := &Transformer{SummaryLength: 70}
	tr.Transform(page)

	if page.ReadingTime != 0 {
		t.Errorf("ReadingTime = %d, want 0 for empty content", page.ReadingTime)
	}
}

func TestTransform_SummaryFromDescription(t *testing.T) {
	page := &engine.Page{
		PageContent: engine.PageContent{RawContent: "# Title\n\nThis is the body paragraph.\n"},
		PageMeta:    engine.PageMeta{Description: "This is the description."},
	}
	tr := &Transformer{SummaryLength: 70}
	tr.Transform(page)

	if page.Summary != template.HTML("This is the description.") {
		t.Errorf("Summary = %q, want description", page.Summary)
	}
}

func TestTransform_SummaryFromFirstParagraph(t *testing.T) {
	page := &engine.Page{
		PageContent: engine.PageContent{RawContent: "# My Title\n\nThis is the first paragraph of content.\n\nSecond paragraph.\n"},
	}
	tr := &Transformer{SummaryLength: 70}
	tr.Transform(page)

	want := "This is the first paragraph of content."
	if string(page.Summary) != want {
		t.Errorf("Summary = %q, want %q", page.Summary, want)
	}
}

func TestTransform_SummaryTruncation(t *testing.T) {
	// Description is set, so Summary uses Description directly (not word-truncated).
	// To test word truncation, set Description explicitly so auto-fill is skipped.
	page := &engine.Page{
		PageContent: engine.PageContent{RawContent: "This is a long paragraph that goes on and on with many words to test truncation behavior.\n"},
		PageMeta:    engine.PageMeta{Description: "Short desc."},
	}
	tr := &Transformer{SummaryLength: 5}
	tr.Transform(page)

	want := "Short desc."
	if string(page.Summary) != want {
		t.Errorf("Summary = %q, want %q", page.Summary, want)
	}
}

func TestTransform_SummaryTruncation_NoDescription(t *testing.T) {
	// When Description is empty AND auto-description fills it,
	// Summary should use the auto-filled Description.
	page := &engine.Page{
		PageContent: engine.PageContent{RawContent: "This is a long paragraph that goes on and on with many words to test truncation behavior.\n"},
	}
	tr := &Transformer{SummaryLength: 5}
	tr.Transform(page)

	// Auto-description fills page.Description, then Summary uses it.
	if page.Description == "" {
		t.Error("expected Description to be auto-filled")
	}
	if string(page.Summary) != page.Description {
		t.Errorf("Summary = %q, want Description %q", page.Summary, page.Description)
	}
}

func TestTransform_SummaryPreservesExisting(t *testing.T) {
	page := &engine.Page{
		PageContent: engine.PageContent{Summary: "Existing summary.", RawContent: "# Title\n\nBody text.\n"},
	}
	tr := &Transformer{SummaryLength: 70}
	tr.Transform(page)

	if page.Summary != "Existing summary." {
		t.Errorf("Summary = %q, should preserve existing", page.Summary)
	}
}

func TestTransform_AllDirectiveBody_SummaryEmpty(t *testing.T) {
	// A homepage-style body that is entirely directive blocks must yield an
	// empty Description and Summary, never the raw directive syntax.
	raw := `# Welcome

:::card-grid
:::link-card[Getting Started](href="/docs/getting-started" icon="rocket" description="Install and build")
:::link-card[Guides](href="/guides" icon="book" description="Learn the concepts")
:::
:::
`
	page := &engine.Page{PageContent: engine.PageContent{RawContent: raw}}
	tr := &Transformer{SummaryLength: 70}
	tr.Transform(page)

	if page.Description != "" {
		t.Errorf("Description = %q, want empty for an all-directive body", page.Description)
	}
	if page.Summary != "" {
		t.Errorf("Summary = %q, want empty for an all-directive body", page.Summary)
	}
}

func TestFirstProseParagraph_SkipsNestedDirectiveBlocks(t *testing.T) {
	// Same-length fences nest (":::card-grid" containing ":::card", both
	// closed by bare ":::"); a boolean toggle miscounts this shape. Only the
	// trailing prose after the outer close may be extracted.
	raw := `:::card-grid
:::card(title="Fast" icon="zap")
Zero-allocation routing engine inside the card.
:::
:::card(title="Flexible" icon="settings")
More card prose here.
:::
:::

Real trailing prose paragraph.
`
	want := "Real trailing prose paragraph."
	if got := firstProseParagraph(raw); got != want {
		t.Errorf("firstProseParagraph = %q, want %q", got, want)
	}
	if got := extractDescription(raw, 160); got != want {
		t.Errorf("extractDescription = %q, want %q", got, want)
	}
	if got := extractSummary(raw, 70); got != want {
		t.Errorf("extractSummary = %q, want %q", got, want)
	}
}

func TestFirstProseParagraph_StrayCloserClampsDepth(t *testing.T) {
	// An extra ":::" closer must not push the depth negative and swallow the
	// prose that follows.
	raw := ":::note\ninside a directive\n:::\n:::\n\nProse after a stray closer.\n"
	want := "Prose after a stray closer."
	if got := firstProseParagraph(raw); got != want {
		t.Errorf("firstProseParagraph = %q, want %q", got, want)
	}
}

func TestFirstProseParagraph_CodeFenceContainingColons(t *testing.T) {
	// A ":::" line inside a fenced code block is code, not a directive fence.
	raw := "```\n:::card-grid\n:::\n```\n\nProse after the code block.\n"
	want := "Prose after the code block."
	if got := firstProseParagraph(raw); got != want {
		t.Errorf("firstProseParagraph = %q, want %q", got, want)
	}
}

func TestFirstProseParagraph_TildeAndLongerFences(t *testing.T) {
	tests := []struct {
		name string
		raw  string
	}{
		{"tilde fence", "~~~\ncode line\n~~~\n\nProse."},
		{"longer fence holding a shorter one", "````md\n```\ncode line\n```\n````\n\nProse."},
		{"backticks inside a tilde fence", "~~~\n```\ncode line\n~~~\n\nProse."},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := firstProseParagraph(tt.raw); got != "Prose." {
				t.Errorf("firstProseParagraph = %q, want %q", got, "Prose.")
			}
		})
	}
}

// An image is not prose: an opening image line is skipped, and an image
// inside a sentence is dropped, so a list card or meta description never
// shows an image or its Markdown.
func TestFirstProseParagraph_SkipsImages(t *testing.T) {
	tests := []struct{ name, raw, want string }{
		{"image-only first paragraph", "![Cover](/img/cover.jpg)\n\nThe real opening.\n", "The real opening."},
		{"linked image line", "[![Badge](badge.svg)](https://ci.example.com)\n\nProse.\n", "Prose."},
		{"two images on one line", "![a](a.png) ![b](b.png)\n\nProse.\n", "Prose."},
		{"image inside prose", "Look at ![the chart](chart.png) closely.\n", "Look at closely."},
		{"image line ends the paragraph", "Opening line.\n![Figure](fig.png)\n", "Opening line."},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := firstProseParagraph(tt.raw); got != tt.want {
				t.Errorf("firstProseParagraph = %q, want %q", got, tt.want)
			}
		})
	}
}

func TestExtractSummary_SkipsHTMLBlocks(t *testing.T) {
	// extractSummary shares the scanner's HTML-block skip that previously
	// only extractDescription had.
	raw := "<div class=\"hero\">\n\nActual prose paragraph.\n"
	want := "Actual prose paragraph."
	if got := extractSummary(raw, 70); got != want {
		t.Errorf("extractSummary = %q, want %q", got, want)
	}
}

func TestTransform_DescriptionInferred(t *testing.T) {
	tests := []struct {
		name        string
		raw         string
		description string
		want        bool
	}{
		{"inferred from first paragraph", "# Title\n\nOpening sentence.\n", "", true},
		{"set in frontmatter", "# Title\n\nOpening sentence.\n", "Written by the author.", false},
		{"no prose to infer from", "# Title\n\n```go\nfmt.Println()\n```\n", "", false},
		{"only a tilde-fenced block", "# Title\n\n~~~go\nfmt.Println()\n~~~\n", "", false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			page := &engine.Page{
				PageContent: engine.PageContent{RawContent: tt.raw},
				PageMeta:    engine.PageMeta{Description: tt.description},
			}
			tr := &Transformer{SummaryLength: 70}
			tr.Transform(page)
			if page.DescriptionInferred != tt.want {
				t.Errorf("DescriptionInferred = %v, want %v (Description %q)", page.DescriptionInferred, tt.want, page.Description)
			}
		})
	}
}

func TestExtractDescription_PlainText(t *testing.T) {
	tests := []struct {
		name, markdown, want string
	}{
		{"strong asterisks", "**Cross-Origin Resource Sharing** (CORS) is a mechanism.", "Cross-Origin Resource Sharing (CORS) is a mechanism."},
		{"strong underscores", "__Bold__ text.", "Bold text."},
		{"emphasis", "An *important* and _subtle_ point.", "An important and subtle point."},
		{"code span", "Call `var_dump()` to inspect.", "Call var_dump() to inspect."},
		{"code span keeps markers inside", "Write `**bold**` for bold.", "Write **bold** for bold."},
		{"link", "Read the [install guide](/docs/install/) first.", "Read the install guide first."},
		{"link with emphasis", "See [**the** guide](https://example.com \"Title\").", "See the guide."},
		{"autolink", "Visit <https://example.com> today.", "Visit https://example.com today."},
		{"strikethrough", "This is ~~old~~ new.", "This is old new."},
		{"backslash escapes", `Use \*literal\* stars.`, "Use *literal* stars."},
		{"snake case name", "Set max_content_length and post_max_size.", "Set max_content_length and post_max_size."},
		{"lone asterisk", "Compute 2 * 3 * 4.", "Compute 2 * 3 * 4."},
		{"entities", "Tom &amp; Jerry &copy; &#169;.", "Tom & Jerry \u00a9 \u00a9."},
		{"inline html", "Press <kbd>Ctrl</kbd> + <kbd>K</kbd>.", "Press Ctrl + K."},
		{"image in prose", "Before ![logo](a.png) after **this**.", "Before after this."},
		{"wrapped lines", "First **line**\ncontinues `here`.", "First line continues here."},
		{"plain", "Nothing to strip here.", "Nothing to strip here."},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := extractDescription(tt.markdown, 160); got != tt.want {
				t.Errorf("extractDescription = %q, want %q", got, tt.want)
			}
			if got := extractSummary(tt.markdown, 70); got != tt.want {
				t.Errorf("extractSummary = %q, want %q", got, tt.want)
			}
		})
	}
}

// The limits count the text a reader sees, not the Markdown markers.
func TestExtractDescription_TruncatesAfterStripping(t *testing.T) {
	markdown := "**aaaa** **bbbb** **cccc**"
	if got, want := extractDescription(markdown, 14), "aaaa bbbb cccc"; got != want {
		t.Errorf("extractDescription = %q, want %q", got, want)
	}
	if got, want := extractDescription(markdown, 12), "aaaa bbbb..."; got != want {
		t.Errorf("extractDescription = %q, want %q", got, want)
	}
	if got, want := extractSummary("**one** `two` [three](/x/) four", 3), "one two three..."; got != want {
		t.Errorf("extractSummary = %q, want %q", got, want)
	}
}

// Summary is HTML: an inferred one must show a tag named in a code span as
// text. Description stays plain, for consumers that escape it themselves.
func TestTransform_InferredSummaryIsEscaped(t *testing.T) {
	page := &engine.Page{
		PageContent: engine.PageContent{RawContent: "Wrap it in a `<div>` & **go**.\n"},
	}
	(&Transformer{SummaryLength: 70}).Transform(page)

	if want := "Wrap it in a <div> & go."; page.Description != want {
		t.Errorf("Description = %q, want %q", page.Description, want)
	}
	if want := template.HTML("Wrap it in a &lt;div&gt; &amp; go."); page.Summary != want {
		t.Errorf("Summary = %q, want %q", page.Summary, want)
	}
}

func TestTransform_FrontmatterDescriptionSummaryAsWritten(t *testing.T) {
	page := &engine.Page{
		PageContent: engine.PageContent{RawContent: "Body.\n"},
		PageMeta:    engine.PageMeta{Description: "A <em>hand-written</em> **one**."},
	}
	(&Transformer{SummaryLength: 70}).Transform(page)

	if want := template.HTML("A <em>hand-written</em> **one**."); page.Summary != want {
		t.Errorf("Summary = %q, want %q", page.Summary, want)
	}
}
