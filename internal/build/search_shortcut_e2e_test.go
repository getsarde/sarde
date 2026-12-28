package build

import (
	"strings"
	"testing"

	"github.com/getsarde/sarde/internal/config"
)

// TestBuild_SearchShortcut_Default pins what a site that sets no shortcut
// gets: the hint for Ctrl+K and Command+K on the button, the search script as
// a module, so that it is loaded with the page, and the shortcut in the
// config the search plugin sends to the browser.
func TestBuild_SearchShortcut_Default(t *testing.T) {
	cfg := config.Defaults()
	cfg.Plugins.Enabled = []string{"search"}

	_, homeHTML, warnings := buildSearchSite(t, cfg)

	for _, want := range []string{
		`<span class="sarde-search-kbd" aria-hidden="true"><kbd class="sarde-kbd-ctrl">Ctrl</kbd><kbd class="sarde-kbd-meta">⌘</kbd><kbd>K</kbd></span>`,
		`<script type="module" src="/assets/js/static-search.js"></script>`,
		`"shortcut":"Mod+K"`,
	} {
		if !strings.Contains(homeHTML, want) {
			t.Errorf("the home page does not have %s", want)
		}
	}
	if strings.Contains(homeHTML, `<script defer src="/assets/js/static-search.js"`) {
		t.Error("static-search.js is a plain script: it imports the loader, so it must be a module")
	}
	for _, w := range warnings {
		if strings.Contains(w, "shortcut") {
			t.Errorf("unexpected warning: %s", w)
		}
	}
}

// TestBuild_SearchShortcut_List: the button shows the first shortcut, with
// the modifiers of both kinds of computer, and the browser gets the list.
func TestBuild_SearchShortcut_List(t *testing.T) {
	cfg := config.Defaults()
	cfg.Plugins.Enabled = []string{"search"}
	cfg.Search.Shortcut = config.SearchShortcut{Set: true, Keys: []string{"Mod+Shift+P", "/"}}

	_, homeHTML, _ := buildSearchSite(t, cfg)

	for _, want := range []string{
		`<kbd class="sarde-kbd-ctrl">Ctrl</kbd><kbd class="sarde-kbd-ctrl">Shift</kbd><kbd class="sarde-kbd-meta">⇧</kbd><kbd class="sarde-kbd-meta">⌘</kbd><kbd>P</kbd></span>`,
		`"shortcut":["Mod+Shift+P","/"]`,
	} {
		if !strings.Contains(homeHTML, want) {
			t.Errorf("the home page does not have %s", want)
		}
	}
}

// TestBuild_SearchShortcut_Off: without a shortcut, the button has no hint
// and the browser is told to bind no key. The button itself stays.
func TestBuild_SearchShortcut_Off(t *testing.T) {
	cfg := config.Defaults()
	cfg.Plugins.Enabled = []string{"search"}
	cfg.Search.Shortcut = config.SearchShortcut{Set: true}

	_, homeHTML, _ := buildSearchSite(t, cfg)

	if strings.Contains(homeHTML, "sarde-search-kbd") {
		t.Error("the button has a key hint, and there is no shortcut")
	}
	for _, want := range []string{`class="sarde-search-trigger"`, `"shortcut":false`} {
		if !strings.Contains(homeHTML, want) {
			t.Errorf("the home page does not have %s", want)
		}
	}
}

// TestBuild_SearchShortcut_TelescopeClash: Telescope takes Ctrl or Command
// and its own key before the search sees them, so the same shortcut for the
// search is reported.
func TestBuild_SearchShortcut_TelescopeClash(t *testing.T) {
	build := func(shortcut string, telescopeKey string) []string {
		cfg := config.Defaults()
		cfg.Plugins.Enabled = []string{"search", "telescope"}
		cfg.Search.Shortcut = config.SearchShortcut{Set: true, Keys: []string{"Mod+K", shortcut}}
		if telescopeKey != "" {
			cfg.Plugins.Config = map[string]map[string]any{"telescope": {"shortcut_key": telescopeKey}}
		}
		_, _, warnings := buildSearchSite(t, cfg)
		var clashes []string
		for _, w := range warnings {
			if strings.Contains(w, "Telescope") {
				clashes = append(clashes, w)
			}
		}
		return clashes
	}
	if got := build("Mod+/", ""); len(got) != 1 || !strings.Contains(got[0], `"Mod+/"`) || !strings.Contains(got[0], "shortcut_key") {
		t.Errorf("Mod+/ with Telescope's default key: want one warning that names both, got %q", got)
	}
	if got := build("Ctrl+P", "p"); len(got) != 1 {
		t.Errorf("Ctrl+P with Telescope on p: want one warning, got %q", got)
	}
	for _, free := range []string{"/", "Mod+Shift+/", "Alt+/"} {
		if got := build(free, ""); len(got) != 0 {
			t.Errorf("%s does not clash with Telescope's Ctrl+/, got %q", free, got)
		}
	}
}
