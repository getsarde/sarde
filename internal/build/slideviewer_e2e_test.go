package build

import (
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/getsarde/sarde/embedded"
	"github.com/getsarde/sarde/internal/config"
)

// buildDeckSite builds the fixture site plus one slides deck. It returns the
// output directory and the messages of the plugin warnings.
func buildDeckSite(t *testing.T, edit func(projDir string, cfg *config.SiteConfig)) (distDir string, warnings []string) {
	t.Helper()
	projDir := createFixtureSite(t)
	writeFixture(t, projDir, "content/slides/_index.md", "---\ntitle: Slides\n---\n")
	writeFixture(t, projDir, "content/slides/intro.md", "---\ntitle: Intro\n---\n# One\n\n---\n\n# Two\n")
	cfg := config.Defaults()
	if edit != nil {
		edit(projDir, cfg)
	}
	result, err := NewSiteBuilder(BuildOptions{
		ProjectDir:  projDir,
		Config:      cfg,
		ThemeConfig: buildThemeConfig(),
		EmbeddedFS:  embedded.ThemeFS(),
	}).Build()
	if err != nil {
		t.Fatalf("Build failed: %v", err)
	}
	for _, w := range result.Warnings {
		if w.Field == "plugin" {
			warnings = append(warnings, w.Message)
		}
	}
	return filepath.Join(projDir, "dist"), warnings
}

const viewerURL = "/assets/vendor/slideviewer/slideviewer."

func viewerFiles(t *testing.T, distDir string) []string {
	t.Helper()
	files, err := filepath.Glob(filepath.Join(distDir, "assets", "vendor", "slideviewer", "*"))
	if err != nil {
		t.Fatal(err)
	}
	return files
}

func TestBuild_SlideViewer_OnByDefault(t *testing.T) {
	distDir, warnings := buildDeckSite(t, nil)
	if len(warnings) != 0 {
		t.Errorf("unexpected plugin warnings: %v", warnings)
	}
	files := viewerFiles(t, distDir)
	if len(files) != 2 {
		t.Fatalf("viewer files = %v, want one script and one stylesheet", files)
	}
	deck := readFixture(t, distDir, "slides/intro/index.html")
	for _, f := range files {
		if url := "/assets/vendor/slideviewer/" + filepath.Base(f); !strings.Contains(deck, url) {
			t.Errorf("deck does not load %s", url)
		}
	}
	for _, page := range []string{"docs/getting-started/index.html", "slides/index.html"} {
		if strings.Contains(readFixture(t, distDir, page), viewerURL) {
			t.Errorf("%s loads the viewer", page)
		}
	}
}

func TestBuild_SlideViewer_Disabled(t *testing.T) {
	distDir, warnings := buildDeckSite(t, func(_ string, cfg *config.SiteConfig) {
		cfg.Plugins.Disabled = []string{"slideviewer"}
	})
	if len(warnings) != 0 {
		t.Errorf("turning the plugin off is a choice, got warnings: %v", warnings)
	}
	if files := viewerFiles(t, distDir); len(files) != 0 {
		t.Errorf("viewer files written: %v", files)
	}
	if strings.Contains(readFixture(t, distDir, "slides/intro/index.html"), viewerURL) {
		t.Error("deck loads the viewer")
	}
}

func TestBuild_SlideViewer_MissingFromEnabledWarns(t *testing.T) {
	_, warnings := buildDeckSite(t, func(_ string, cfg *config.SiteConfig) {
		cfg.Plugins.Enabled = []string{"search", "seo"}
	})
	if len(warnings) != 1 || !strings.Contains(warnings[0], "presentation layout") {
		t.Errorf("warnings = %v, want one about the presentation layout", warnings)
	}

	// A site with no deck has nothing to warn about. A page outside a
	// collection is not one, since its template ignores the layout field.
	_, warnings = buildDeckSite(t, func(projDir string, cfg *config.SiteConfig) {
		cfg.Plugins.Enabled = []string{"search", "seo"}
		if err := os.RemoveAll(filepath.Join(projDir, "content", "slides")); err != nil {
			t.Fatal(err)
		}
		writeFixture(t, projDir, "content/about.md", "---\ntitle: About\nlayout: presentation\n---\nAbout.\n")
	})
	if len(warnings) != 0 {
		t.Errorf("site without decks: %v", warnings)
	}
}

func TestBuild_SlideViewer_OldExternalCopy(t *testing.T) {
	distDir, warnings := buildDeckSite(t, func(projDir string, _ *config.SiteConfig) {
		writeFixture(t, projDir, "plugins/slideviewer/plugin.yaml",
			"name: SlideViewer\nslug: slideviewer\nversion: 1.0.0\ninject:\n  when: layout\n  layout: presentation\n  module_scripts: [js/SlideViewer.min.js]\n")
		writeFixture(t, projDir, "plugins/slideviewer/assets/js/SlideViewer.min.js", "// old\n")
	})
	if len(warnings) != 1 || !strings.Contains(warnings[0], "delete plugins/slideviewer") {
		t.Errorf("warnings = %v, want one that says to delete the folder", warnings)
	}
	deck := readFixture(t, distDir, "slides/intro/index.html")
	if !strings.Contains(deck, viewerURL) || strings.Contains(deck, "SlideViewer.min.js") {
		t.Error("deck must load the built-in viewer and not the old copy")
	}
	if !slices.Contains(config.Defaults().Plugins.Enabled, "slideviewer") {
		t.Error("slideviewer is not enabled by default")
	}
}
