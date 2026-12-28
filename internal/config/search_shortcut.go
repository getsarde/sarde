package config

import (
	"fmt"
	"regexp"
	"strings"

	"gopkg.in/yaml.v3"
)

// DefaultSearchShortcut opens search when a site names no shortcut: Ctrl+K,
// or Command+K on a Mac.
const DefaultSearchShortcut = "Mod+K"

// SearchShortcut is search.shortcut: the keys that open the search modal. In
// sarde.yaml it is one shortcut ("Mod+K"), a list of them, or false for none.
// The search library reads the shortcuts in the browser (bindSearch of
// lantern-search). The grammar and the labels here follow its shortcut.ts,
// and TestSearchShortcut_MatchesLoader of the plugin package compares the two.
type SearchShortcut struct {
	// Set says that a config file gave the key. Without it, the shortcut is
	// DefaultSearchShortcut.
	Set bool
	// Keys are the shortcuts as written. None, with Set, means no shortcut.
	Keys []string
}

// UnmarshalYAML accepts a shortcut, a list of shortcuts, and a bool: false
// for no shortcut, true for the default.
func (s *SearchShortcut) UnmarshalYAML(value *yaml.Node) error {
	switch value.Kind {
	case yaml.ScalarNode:
		switch value.Tag {
		case "!!null":
			return nil
		case "!!bool":
			var on bool
			if err := value.Decode(&on); err != nil {
				return err
			}
			if !on {
				*s = SearchShortcut{Set: true}
			}
			return nil
		}
		// A key such as 1 is a number to YAML, and a shortcut here.
		*s = SearchShortcut{Set: true, Keys: []string{value.Value}}
		return nil
	case yaml.SequenceNode:
		keys := make([]string, 0, len(value.Content))
		for _, item := range value.Content {
			if item.Kind != yaml.ScalarNode {
				return fmt.Errorf("search.shortcut: a list holds shortcuts such as \"Mod+K\"")
			}
			keys = append(keys, item.Value)
		}
		*s = SearchShortcut{Set: true, Keys: keys}
		return nil
	}
	return fmt.Errorf("search.shortcut: write a shortcut such as \"Mod+K\", a list of shortcuts, or false")
}

// List returns the shortcuts that open search. It is empty when the site
// turned the shortcut off.
func (s SearchShortcut) List() []string {
	if !s.Set {
		return []string{DefaultSearchShortcut}
	}
	return s.Keys
}

// Browser returns the value for the shortcut option of the search library:
// false, one shortcut, or a list.
func (s SearchShortcut) Browser() any {
	switch keys := s.List(); len(keys) {
	case 0:
		return false
	case 1:
		return keys[0]
	default:
		return keys
	}
}

// Hint returns the keys of the first shortcut for the search button, or nil
// when there is no shortcut or it cannot be read.
func (s SearchShortcut) Hint() *SearchShortcutHint {
	keys := s.List()
	if len(keys) == 0 {
		return nil
	}
	parsed, err := ParseSearchShortcut(keys[0])
	if err != nil {
		return nil
	}
	return parsed.Hint()
}

// SearchShortcutKeys is a shortcut as it was read from a text such as
// "Mod+K".
type SearchShortcutKeys struct {
	// Mod is Command on an Apple device and Ctrl on others.
	Mod, Ctrl, Alt, Shift bool
	// Key is a lower-case letter, a digit, a punctuation character, or a
	// function key such as "F2".
	Key string
}

// SearchShortcutHint has the keys of a shortcut as a reader sees them. A page
// carries both sets of modifiers, and a stylesheet shows the set of the
// reader's computer.
type SearchShortcutHint struct {
	// Other are the modifiers on a computer that is not a Mac: "Ctrl", "Alt".
	Other []string
	// Mac are the modifiers on a Mac: "⌃", "⌥", "⇧", "⌘".
	Mac []string
	// Key is the key itself, in upper case.
	Key string
}

// A letter, a digit, F1 to F12, or a punctuation character. "+" joins the
// parts, so it is no key.
var searchShortcutKey = regexp.MustCompile("^([a-z0-9]|f[1-9]|f1[0-2]|[!-*,-/:-@\\[-`{-~])$")

// ParseSearchShortcut reads a shortcut: modifiers and one key, joined by "+",
// in any letter case.
func ParseSearchShortcut(text string) (SearchShortcutKeys, error) {
	parts := strings.Split(strings.ToLower(text), "+")
	for i, part := range parts {
		parts[i] = strings.TrimSpace(part)
	}
	var keys SearchShortcutKeys
	keys.Key = parts[len(parts)-1]
	known := searchShortcutKey.MatchString(keys.Key)
	for _, modifier := range parts[:len(parts)-1] {
		switch modifier {
		case "mod":
			keys.Mod = true
		case "ctrl":
			keys.Ctrl = true
		case "alt":
			keys.Alt = true
		case "shift":
			keys.Shift = true
		default:
			known = false
		}
	}
	if !known {
		return SearchShortcutKeys{}, fmt.Errorf("%q is not a shortcut: write one key, after Mod, Ctrl, Alt or Shift, such as \"Mod+K\" or \"/\"", text)
	}
	if len(keys.Key) > 1 {
		keys.Key = strings.ToUpper(keys.Key)
	}
	return keys, nil
}

// Hint returns the keys as a reader sees them.
func (k SearchShortcutKeys) Hint() *SearchShortcutHint {
	hint := &SearchShortcutHint{Key: strings.ToUpper(k.Key)}
	add := func(on bool, list *[]string, label string) {
		if on {
			*list = append(*list, label)
		}
	}
	add(k.Ctrl || k.Mod, &hint.Other, "Ctrl")
	add(k.Alt, &hint.Other, "Alt")
	add(k.Shift, &hint.Other, "Shift")
	add(k.Ctrl, &hint.Mac, "⌃")
	add(k.Alt, &hint.Mac, "⌥")
	add(k.Shift, &hint.Mac, "⇧")
	add(k.Mod, &hint.Mac, "⌘")
	return hint
}
