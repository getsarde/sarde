package slideviewer

import (
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/getsarde/sarde/internal/engine"
	"github.com/getsarde/sarde/internal/plugin"
)

func beforeRender(t *testing.T, p *plugin.Plugin, rd *engine.RouteData) {
	t.Helper()
	if err := p.Hooks.BeforeRender(&plugin.BeforeRenderContext{Page: &engine.Page{}, RouteData: rd}); err != nil {
		t.Fatalf("BeforeRender: %v", err)
	}
}

func TestBeforeRender_InjectsOnPresentationOnly(t *testing.T) {
	p := New(nil)

	deck := &engine.RouteData{Layout: engine.LayoutPresentation}
	beforeRender(t, p, deck)
	beforeRender(t, p, deck) // a second run must not add the assets twice
	if len(deck.Styles) != 1 || len(deck.ModuleScripts) != 1 || len(deck.Scripts) != 0 {
		t.Errorf("deck: Styles %v, ModuleScripts %v, Scripts %v", deck.Styles, deck.ModuleScripts, deck.Scripts)
	}

	docs := &engine.RouteData{Layout: engine.LayoutDocs}
	beforeRender(t, p, docs)
	if len(docs.Styles)+len(docs.ModuleScripts) != 0 {
		t.Errorf("docs page got viewer assets: %v %v", docs.Styles, docs.ModuleScripts)
	}
}

func TestBeforeRender_AlwaysConfigForces(t *testing.T) {
	rd := &engine.RouteData{Layout: engine.LayoutDocs}
	beforeRender(t, New(map[string]any{"always": true}), rd)
	if len(rd.Styles) != 1 || len(rd.ModuleScripts) != 1 {
		t.Errorf("always: Styles %v, ModuleScripts %v", rd.Styles, rd.ModuleScripts)
	}
}

func TestBuildDone_WritesTheInjectedFiles(t *testing.T) {
	out := t.TempDir()
	p := New(nil)
	if err := p.Hooks.BuildDone(&plugin.BuildDoneContext{OutputDir: out}); err != nil {
		t.Fatalf("BuildDone: %v", err)
	}
	rd := &engine.RouteData{Layout: engine.LayoutPresentation}
	beforeRender(t, p, rd)
	for _, url := range []string{rd.Styles[0], rd.ModuleScripts[0]} {
		if !strings.HasPrefix(url, "/"+vendorPrefix) {
			t.Errorf("%s is not under /%s", url, vendorPrefix)
		}
		info, err := os.Stat(filepath.Join(out, filepath.FromSlash(strings.TrimPrefix(url, "/"))))
		if err != nil {
			t.Errorf("injected URL has no file: %v", err)
		} else if info.Size() == 0 {
			t.Errorf("%s is empty", url)
		}
	}
}

func TestBuildDone_SkipsIncremental(t *testing.T) {
	out := t.TempDir()
	if err := New(nil).Hooks.BuildDone(&plugin.BuildDoneContext{OutputDir: out, Incremental: true}); err != nil {
		t.Fatalf("BuildDone: %v", err)
	}
	if _, err := os.Stat(filepath.Join(out, "assets")); !os.IsNotExist(err) {
		t.Error("incremental BuildDone must not rewrite the viewer")
	}
}

// The bundle must be the built one: a module with no imports left, since only
// these two files reach the site.
func TestAssets_AreBundled(t *testing.T) {
	if bytes.Contains(jsData, []byte("Manager.js")) {
		t.Error("slideviewer.js still imports its modules; copy dist/, not js/")
	}
	if bytes.Contains(cssData, []byte("@import")) {
		t.Error("slideviewer.css still has @import; copy dist/, not css/")
	}
}
