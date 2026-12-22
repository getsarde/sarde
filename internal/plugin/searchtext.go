package plugin

import (
	"strings"

	nethtml "golang.org/x/net/html"
)

// searchSkipTags are elements whose entire subtree is never searchable text.
// A button holds an icon or a control label, never page content.
var searchSkipTags = map[string]bool{
	"script":   true,
	"style":    true,
	"noscript": true,
	"svg":      true,
	"iframe":   true,
	"template": true,
	"button":   true,
}

// searchSkipClasses mark subtrees to exclude from search text by exact class
// token: "sarde-mermaid" (diagram source), "sarde-math" (raw LaTeX source
// rendered client-side), and three parts of a Kazari code block: the language
// label ("kz-lang", the same word on every block) and the line-number gutter
// ("kz-gutter", "kz-ln"). Matching is per token, not substring: "kz-line" is
// the code text itself and stays searchable.
//
// "not-content" is not among them. Asides, tabs, details, steps, cards and
// code blocks carry it to opt out of prose styling, and their text is content
// a reader searches for.
var searchSkipClasses = map[string]bool{
	"sarde-mermaid": true,
	"sarde-math":    true,
	"kz-lang":       true,
	"kz-gutter":     true,
	"kz-ln":         true,
}

// SearchTextOptions selects what ExtractSearchSections keeps.
type SearchTextOptions struct {
	// IndexCode keeps the text of code blocks. Inline <code> is part of its
	// sentence and is always kept.
	IndexCode bool
}

// skip reports whether n's subtree is left out of the search text.
func (o SearchTextOptions) skip(n *nethtml.Node) bool {
	if searchSkipTags[n.Data] {
		return true
	}
	if !o.IndexCode && n.Data == "pre" {
		return true
	}
	return hasClass(n, func(cls string) bool {
		if searchSkipClasses[cls] {
			return true
		}
		return !o.IndexCode && isCodeBlockClass(cls)
	})
}

// isCodeBlockClass reports whether cls belongs to code block markup: Kazari's
// wrapper ("kazari-block"), its frame (<figure class="frame">) and its "kz-"
// parts.
func isCodeBlockClass(cls string) bool {
	return cls == "kazari-block" || cls == "frame" || strings.HasPrefix(cls, "kz-")
}

// ExtractSearchText returns the searchable plain text of rendered page HTML,
// code blocks included. Unlike StripHTML it parses the markup, so it can drop
// subtrees that render as UI rather than content (diagram DSLs, raw math
// source, code block controls and line numbers) and it decodes entities
// exactly once. Whitespace is collapsed and a space separates block-level
// elements. On a parse failure it falls back to StripHTML.
func ExtractSearchText(s string) string {
	intro, _ := ExtractSearchSections(s, nil, SearchTextOptions{IndexCode: true})
	return intro
}

// ExtractSearchSections splits the searchable text of rendered page HTML at
// the headings named in headingIDs. intro is the text before the first such
// heading; sections maps a heading's ID to the text from that heading up to
// the next one. A heading's own text is left out of its section, where the
// caller already has it as the title. A heading with no ID, an ID outside
// headingIDs, or an ID seen before does not start a section: it is ordinary
// text of the section it sits in.
func ExtractSearchSections(s string, headingIDs map[string]bool, opts SearchTextOptions) (intro string, sections map[string]string) {
	return extractSegments(s, opts.skip, headingIDs)
}

// proseSkipTags are elements whose subtree is never part of a page's prose:
// the search skips plus code blocks.
var proseSkipTags = map[string]bool{
	"script":   true,
	"style":    true,
	"noscript": true,
	"svg":      true,
	"iframe":   true,
	"template": true,
	"button":   true,
	"pre":      true,
}

// proseSkipClasses are the class tokens of diagram and math markup: Mermaid
// source and raw math. Code block markup is matched by isCodeBlockClass.
// "not-content" is not among them: cards and asides carry it and are prose.
var proseSkipClasses = map[string]bool{
	"sarde-mermaid": true,
	"sarde-math":    true,
}

// ExtractProseText returns the prose of rendered page HTML: ExtractSearchText
// without code blocks, for a description written from the page body. Inline
// <code> stays, as part of its sentence. Entities are decoded once.
func ExtractProseText(s string) string {
	text, _ := extractSegments(s, func(n *nethtml.Node) bool {
		return proseSkipTags[n.Data] || hasClass(n, func(cls string) bool {
			return proseSkipClasses[cls] || isCodeBlockClass(cls)
		})
	}, nil)
	return text
}

// inlineTags are elements that sit inside a line of text. Their boundaries
// add no space, so "<strong>operator</strong>," reads "operator," and a code
// token split into spans ("<span>$</span><span>rating</span>") reads
// "$rating". Every other element separates its text from its neighbours'.
var inlineTags = map[string]bool{
	"span": true, "a": true, "strong": true, "em": true, "b": true, "i": true,
	"u": true, "s": true, "code": true, "kbd": true, "mark": true, "sub": true,
	"sup": true, "abbr": true, "del": true, "ins": true, "small": true,
	"q": true, "cite": true, "var": true, "samp": true, "time": true,
}

// headingTags are the elements that can start a section.
var headingTags = map[string]bool{
	"h1": true, "h2": true, "h3": true, "h4": true, "h5": true, "h6": true,
}

// extractSegments is the walk behind the Extract functions: the text of every
// subtree `skip` keeps, whitespace collapsed, cut into segments at the
// headings named in headingIDs (see ExtractSearchSections). With no
// headingIDs all text is in intro.
func extractSegments(s string, skip func(*nethtml.Node) bool, headingIDs map[string]bool) (intro string, sections map[string]string) {
	doc, err := nethtml.Parse(strings.NewReader(s))
	if err != nil {
		return StripHTML(s), nil
	}

	b := &strings.Builder{}
	b.Grow(len(s) / 2)
	lastSpace := true
	var order []string
	builders := map[string]*strings.Builder{}

	space := func() {
		if !lastSpace {
			b.WriteByte(' ')
			lastSpace = true
		}
	}
	writeText := func(text string) {
		for _, r := range text {
			if r <= ' ' {
				space()
				continue
			}
			b.WriteRune(r)
			lastSpace = false
		}
	}

	introBuilder := b
	var walk func(*nethtml.Node)
	walk = func(n *nethtml.Node) {
		if n.Type == nethtml.TextNode {
			writeText(n.Data)
			return
		}
		block := false
		if n.Type == nethtml.ElementNode {
			if skip(n) {
				return
			}
			if headingTags[n.Data] {
				if id := attr(n, "id"); id != "" && headingIDs[id] && builders[id] == nil {
					b = &strings.Builder{}
					builders[id] = b
					order = append(order, id)
					lastSpace = true
					return
				}
			}
			block = !inlineTags[n.Data]
		}
		if block {
			space()
		}
		for c := n.FirstChild; c != nil; c = c.NextSibling {
			walk(c)
		}
		if block {
			space()
		}
	}
	walk(doc)

	if len(order) > 0 {
		sections = make(map[string]string, len(order))
		for _, id := range order {
			sections[id] = strings.TrimSpace(builders[id].String())
		}
	}
	return strings.TrimSpace(introBuilder.String()), sections
}

// attr returns the value of n's attribute key, or "".
func attr(n *nethtml.Node, key string) string {
	for _, a := range n.Attr {
		if a.Key == key {
			return a.Val
		}
	}
	return ""
}

// hasClass reports whether one of n's class tokens satisfies match.
func hasClass(n *nethtml.Node, match func(string) bool) bool {
	for _, a := range n.Attr {
		if a.Key != "class" {
			continue
		}
		for _, cls := range strings.Fields(a.Val) {
			if match(cls) {
				return true
			}
		}
	}
	return false
}
