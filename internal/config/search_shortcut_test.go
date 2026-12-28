package config

import (
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"gopkg.in/yaml.v3"
)

func TestParseSearchShortcut(t *testing.T) {
	read := map[string]SearchShortcutKeys{
		"Mod+K":          {Mod: true, Key: "k"},
		"mod + k":        {Mod: true, Key: "k"},
		"Ctrl+Shift+P":   {Ctrl: true, Shift: true, Key: "p"},
		"Alt+1":          {Alt: true, Key: "1"},
		"/":              {Key: "/"},
		"Mod+/":          {Mod: true, Key: "/"},
		"f2":             {Key: "F2"},
		"Shift+F12":      {Shift: true, Key: "F12"},
		"Mod+Mod+K":      {Mod: true, Key: "k"},
		"Ctrl+Alt+Mod+`": {Mod: true, Ctrl: true, Alt: true, Key: "`"},
	}
	for text, want := range read {
		got, err := ParseSearchShortcut(text)
		if err != nil {
			t.Errorf("ParseSearchShortcut(%q): %v", text, err)
		} else if got != want {
			t.Errorf("ParseSearchShortcut(%q) = %+v, want %+v", text, got, want)
		}
	}
	for _, text := range []string{"", "Cmd+K", "Mod", "Mod+", "+", "Mod++", "K+Mod", "Mod+KK", "F13", "Space", "Mod+Enter", "é", "Mod K"} {
		if got, err := ParseSearchShortcut(text); err == nil {
			t.Errorf("ParseSearchShortcut(%q) = %+v, want an error", text, got)
		} else if !strings.Contains(err.Error(), "is not a shortcut") {
			t.Errorf("ParseSearchShortcut(%q): the error does not say what is wrong: %v", text, err)
		}
	}
}

func TestSearchShortcut_YAML(t *testing.T) {
	cases := []struct {
		yaml    string
		list    []string
		browser any
		set     bool
	}{
		{"enabled: true", []string{"Mod+K"}, "Mod+K", false},
		{"shortcut:", []string{"Mod+K"}, "Mod+K", false},
		{"shortcut: true", []string{"Mod+K"}, "Mod+K", false},
		{"shortcut: Mod+J", []string{"Mod+J"}, "Mod+J", true},
		{`shortcut: "/"`, []string{"/"}, "/", true},
		{"shortcut: 1", []string{"1"}, "1", true},
		{`shortcut: [Mod+K, "/"]`, []string{"Mod+K", "/"}, []string{"Mod+K", "/"}, true},
		{"shortcut: false", nil, false, true},
		{"shortcut: []", []string{}, false, true},
	}
	for _, tc := range cases {
		var got SearchSettings
		if err := yaml.Unmarshal([]byte(tc.yaml), &got); err != nil {
			t.Errorf("%s: %v", tc.yaml, err)
			continue
		}
		s := got.Shortcut
		if s.Set != tc.set || len(s.List()) != len(tc.list) || (len(tc.list) > 0 && !reflect.DeepEqual(s.List(), tc.list)) {
			t.Errorf("%s: Set %v and List %q, want %v and %q", tc.yaml, s.Set, s.List(), tc.set, tc.list)
		}
		if !reflect.DeepEqual(s.Browser(), tc.browser) {
			t.Errorf("%s: Browser() = %#v, want %#v", tc.yaml, s.Browser(), tc.browser)
		}
	}
	for _, text := range []string{"shortcut: {key: K}", "shortcut: [[Mod+K]]"} {
		var got SearchSettings
		if err := yaml.Unmarshal([]byte(text), &got); err == nil || !strings.Contains(err.Error(), "search.shortcut") {
			t.Errorf("%s: want an error that names search.shortcut, got %v", text, err)
		}
	}
}

func TestSearchShortcut_Hint(t *testing.T) {
	cases := []struct {
		shortcut SearchShortcut
		want     *SearchShortcutHint
	}{
		{SearchShortcut{}, &SearchShortcutHint{Other: []string{"Ctrl"}, Mac: []string{"⌘"}, Key: "K"}},
		{SearchShortcut{Set: true, Keys: []string{"/", "Mod+K"}}, &SearchShortcutHint{Key: "/"}},
		{SearchShortcut{Set: true, Keys: []string{"Ctrl+Alt+Shift+f2"}}, &SearchShortcutHint{Other: []string{"Ctrl", "Alt", "Shift"}, Mac: []string{"⌃", "⌥", "⇧"}, Key: "F2"}},
		{SearchShortcut{Set: true, Keys: []string{"Mod+Shift+P"}}, &SearchShortcutHint{Other: []string{"Ctrl", "Shift"}, Mac: []string{"⇧", "⌘"}, Key: "P"}},
		{SearchShortcut{Set: true}, nil},
		{SearchShortcut{Set: true, Keys: []string{"Cmd+K"}}, nil},
	}
	for _, tc := range cases {
		if got := tc.shortcut.Hint(); !reflect.DeepEqual(got, tc.want) {
			t.Errorf("Hint of %q = %+v, want %+v", tc.shortcut.List(), got, tc.want)
		}
	}
}

// A site file that sets the key replaces the default, and one that does not
// leaves it.
func TestSearchShortcut_DefaultAndMerge(t *testing.T) {
	cfg := Defaults()
	if got := cfg.Search.Shortcut.List(); !reflect.DeepEqual(got, []string{DefaultSearchShortcut}) {
		t.Fatalf("the default shortcut is %q, want %q", got, DefaultSearchShortcut)
	}
	base := cfg.Search
	mergeSearch(&base, &SearchSettings{})
	if got := base.Shortcut.List(); !reflect.DeepEqual(got, []string{DefaultSearchShortcut}) {
		t.Errorf("a file without the key changed the shortcut to %q", got)
	}
	mergeSearch(&base, &SearchSettings{Shortcut: SearchShortcut{Set: true}})
	if got := base.Shortcut.List(); len(got) != 0 {
		t.Errorf("false left the shortcut %q", got)
	}
}

func TestSearchShortcut_Validation(t *testing.T) {
	resolve := func(shortcut string) error {
		path := filepath.Join(t.TempDir(), "sarde.yaml")
		text := "site:\n  title: Test\n  url: https://example.com\nsearch:\n  shortcut: " + shortcut + "\n"
		if err := os.WriteFile(path, []byte(text), 0o644); err != nil {
			t.Fatal(err)
		}
		_, err := Resolve(ResolveOptions{ConfigPath: path, EnvPrefix: "SARDE_SHORTCUT_TEST_UNSET", Strict: true})
		return err
	}
	for _, good := range []string{`"Mod+K"`, `["Mod+J", "/"]`, "false"} {
		if err := resolve(good); err != nil {
			t.Errorf("shortcut: %s does not resolve: %v", good, err)
		}
	}
	for _, bad := range []string{`"Cmd+K"`, `["Mod+K", "Space"]`, `""`} {
		if err := resolve(bad); err == nil || !strings.Contains(err.Error(), "search.shortcut") {
			t.Errorf("shortcut: %s: want an error that names search.shortcut, got %v", bad, err)
		}
	}
}
