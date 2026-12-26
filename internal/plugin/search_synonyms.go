package plugin

import (
	"fmt"
	"sort"
	"strings"
	"unicode"
)

// searchSynonyms holds plugins.config.search.synonyms: the terms that mean
// the same on the site. The search library applies them to what a reader
// types, so a table changes without a new search index.
//
// The setting is a list, for every language of the site, or a map from a
// language code to the list of that language. An entry of a list is a group,
// a list of two terms or more that find each other, or a one-way entry,
// {word, also}: a search for word also finds the terms of also.
//
//	synonyms:
//	  - [k8s, kubernetes]
//	  - { word: db, also: [postgres] }
type searchSynonyms struct {
	all      []any            // for every language
	byLang   map[string][]any // by language code, in lower case
	problems []string         // what was left out, for the build to report
}

// forLang gives the table of a language: its own when the setting has one for
// its code or for its base language ("pt" for "pt-BR"), and otherwise the one
// for every language.
func (s searchSynonyms) forLang(lang string) []any {
	lang = strings.ToLower(lang)
	if table, ok := s.byLang[lang]; ok {
		return table
	}
	if base, _, found := strings.Cut(lang, "-"); found {
		if table, ok := s.byLang[base]; ok {
			return table
		}
	}
	return s.all
}

// readSearchSynonyms reads the setting. An entry of the wrong shape is left
// out and named in problems: the search library refuses a whole table for one
// wrong entry, which would leave the site without search.
func readSearchSynonyms(raw any) searchSynonyms {
	var s searchSynonyms
	switch v := raw.(type) {
	case nil:
	case []any:
		s.all = s.readTable(v, "")
	case map[string]any:
		langs := make([]string, 0, len(v))
		for lang := range v {
			langs = append(langs, lang)
		}
		sort.Strings(langs)
		s.byLang = make(map[string][]any, len(v))
		for _, lang := range langs {
			entries, ok := v[lang].([]any)
			if !ok {
				s.problems = append(s.problems, fmt.Sprintf("synonyms for %q must be a list of groups and {word, also} entries; ignored", lang))
				continue
			}
			s.byLang[strings.ToLower(lang)] = s.readTable(entries, lang)
		}
	default:
		s.problems = append(s.problems, "synonyms must be a list of groups and {word, also} entries, or a map from a language code to such a list; ignored")
	}
	return s
}

// readTable keeps the entries of the right shape, in the form the search
// library takes: a group as a list of strings, a one-way entry as a map.
func (s *searchSynonyms) readTable(entries []any, lang string) []any {
	where := ""
	if lang != "" {
		where = fmt.Sprintf(" for %q", lang)
	}
	var table []any
	for i, entry := range entries {
		skip := func(why string) {
			s.problems = append(s.problems, fmt.Sprintf("synonyms entry %d%s %s; ignored", i+1, where, why))
		}
		switch v := entry.(type) {
		case []any:
			terms, ok := synonymTerms(v)
			if !ok || len(terms) < 2 {
				skip("must be a list of two terms or more")
				continue
			}
			table = append(table, terms)
		case map[string]any:
			word, _ := v["word"].(string)
			also, _ := v["also"].([]any)
			terms, ok := synonymTerms(also)
			if len(v) != 2 || !isSynonymTerm(word) || !ok || len(terms) == 0 {
				skip("must be {word, also}, with a term and a list of terms")
				continue
			}
			table = append(table, map[string]any{"word": word, "also": terms})
		default:
			skip("must be a list of terms or {word, also}")
		}
	}
	return table
}

// synonymTerms gives a list as terms, and false when one of its items is not
// a term.
func synonymTerms(items []any) ([]string, bool) {
	terms := make([]string, 0, len(items))
	for _, item := range items {
		term, ok := item.(string)
		if !ok || !isSynonymTerm(term) {
			return nil, false
		}
		terms = append(terms, term)
	}
	return terms, true
}

// isSynonymTerm says whether a text has a letter or a digit, which the
// search library asks of a term.
func isSynonymTerm(term string) bool {
	return strings.IndexFunc(term, func(r rune) bool {
		return unicode.IsLetter(r) || unicode.IsDigit(r)
	}) >= 0
}
