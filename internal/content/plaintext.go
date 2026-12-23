package content

import (
	"strings"

	"github.com/yuin/goldmark"
	"github.com/yuin/goldmark/ast"
	"github.com/yuin/goldmark/extension"
	"github.com/yuin/goldmark/text"
	"github.com/yuin/goldmark/util"
)

// plainMarkdown parses a paragraph for plainInline. It knows CommonMark and
// GFM strikethrough only: Sarde's own inline syntax is left as written.
var plainMarkdown = goldmark.New(goldmark.WithExtensions(extension.Strikethrough))

// plainInline reduces a paragraph of Markdown to the text a reader sees:
// emphasis, strikethrough and code span markers go, a link keeps its text, an
// autolink its address, backslash escapes and entities are resolved, and
// inline HTML tags and images are dropped. A description is shown as plain
// text (a meta tag, a search result, a feed), where the markers would show.
// Parsing with Goldmark follows the rules of the page render, so a name such
// as max_content_length keeps its underscores.
func plainInline(markdown string) string {
	if markdown == "" {
		return ""
	}
	src := []byte(markdown)
	doc := plainMarkdown.Parser().Parse(text.NewReader(src))

	var b strings.Builder
	_ = ast.Walk(doc, func(n ast.Node, entering bool) (ast.WalkStatus, error) {
		if !entering {
			return ast.WalkContinue, nil
		}
		switch n := n.(type) {
		case *ast.Text:
			value := n.Segment.Value(src)
			if !n.IsRaw() {
				value = util.ResolveEntityNames(util.ResolveNumericReferences(util.UnescapePunctuations(value)))
			}
			b.Write(value)
			if n.SoftLineBreak() || n.HardLineBreak() {
				b.WriteByte(' ')
			}
		case *ast.String:
			b.Write(n.Value)
		case *ast.AutoLink:
			b.Write(n.Label(src))
			return ast.WalkSkipChildren, nil
		case *ast.Image, *ast.RawHTML:
			return ast.WalkSkipChildren, nil
		}
		return ast.WalkContinue, nil
	})
	return strings.Join(strings.Fields(b.String()), " ")
}
