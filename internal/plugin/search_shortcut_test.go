package plugin

import (
	"encoding/json"
	"os/exec"
	"reflect"
	"testing"

	"github.com/getsarde/sarde/internal/config"
)

// TestSearchShortcut_MatchesLoader compares what Sarde reads of
// search.shortcut at build time with what the loader of the search modal
// reads in the browser (search_assets/lanterno-ui-loader.js): which texts are
// shortcuts, and the keys shown for them on a Mac and on other computers.
// It fails when a new copy of the library changes the rules.
func TestSearchShortcut_MatchesLoader(t *testing.T) {
	node, err := exec.LookPath("node")
	if err != nil {
		t.Skip("node is not installed")
	}
	texts := []string{
		"Mod+K", "mod + k", "Ctrl+Shift+P", "Alt+1", "/", "Mod+/", "?", "f2", "Shift+F12", "Mod+Mod+K",
		"Ctrl+Alt+Mod+`", "Ctrl+Alt+Shift+Mod+9", "~", "Mod+,", "Mod+=", "Alt+[",
		"", "Cmd+K", "Mod", "Mod+", "+", "Mod++", "K+Mod", "Mod+KK", "F13", "F0", "Space", "Mod+Enter", "Mod K", "Meta+K",
	}
	input, _ := json.Marshal(texts)
	const script = `
const { shortcutLabels } = await import("./search_assets/lanterno-ui-loader.js");
const read = (text, mac) => { try { return shortcutLabels(text, mac); } catch { return null; } };
console.log(JSON.stringify(JSON.parse(process.argv[1]).map((text) => ({ other: read(text, false), mac: read(text, true) }))));`
	out, err := exec.Command(node, "--input-type=module", "-e", script, string(input)).Output()
	if err != nil {
		t.Fatalf("node: %v\n%s", err, out)
	}
	var loader []struct{ Other, Mac []string }
	if err := json.Unmarshal(out, &loader); err != nil || len(loader) != len(texts) {
		t.Fatalf("the loader answered %q: %v", out, err)
	}
	shortcuts := 0
	for i, text := range texts {
		keys, err := config.ParseSearchShortcut(text)
		if (err == nil) != (loader[i].Other != nil) {
			t.Errorf("%q: Sarde reads it as a shortcut: %v, the loader: %v", text, err == nil, loader[i].Other != nil)
			continue
		}
		if err != nil {
			continue
		}
		shortcuts++
		hint := keys.Hint()
		if got := append(append([]string{}, hint.Other...), hint.Key); !reflect.DeepEqual(got, loader[i].Other) {
			t.Errorf("%q: Sarde shows %q, the loader %q", text, got, loader[i].Other)
		}
		if got := append(append([]string{}, hint.Mac...), hint.Key); !reflect.DeepEqual(got, loader[i].Mac) {
			t.Errorf("%q on a Mac: Sarde shows %q, the loader %q", text, got, loader[i].Mac)
		}
	}
	if shortcuts < 10 {
		t.Errorf("only %d of the texts are shortcuts: the comparison checks too little", shortcuts)
	}
}
