// Package slideviewer provides a built-in plugin that ships the SlideViewer
// runtime, which turns a page with the presentation layout into a slide deck.
// Config key `plugins.config.slideviewer.always: true` forces load on every
// page.
//
// The viewer's markup is the theme partial slide-viewer-shell.html, which the
// script binds to by element ID.
//
// The `assets/` directory holds the bundle built in the slide-viewer repo
// (https://github.com/frostybee/slide-viewer). Do not edit it here. To update
// it, run from the repo root:
//
//	go run ./tools/slideviewer-vendor
//
// VERSION names the slide-viewer version the bundle was copied from.
package slideviewer

import (
	_ "embed"

	"github.com/getsarde/sarde/internal/asset"
	"github.com/getsarde/sarde/internal/engine"
	"github.com/getsarde/sarde/internal/plugin"
	"github.com/getsarde/sarde/internal/plugin/cfgutil"
)

// Name is the plugin's slug.
const Name = "slideviewer"

const vendorPrefix = "assets/vendor/slideviewer/"

//go:embed assets/slideviewer.css
var cssData []byte

//go:embed assets/slideviewer.js
var jsData []byte

// The output names carry a hash of the content, so a browser never runs a
// cached viewer against the markup of a newer Sarde.
var (
	cssPath = vendorPrefix + asset.FingerprintedName("slideviewer.css", asset.Fingerprint(cssData))
	jsPath  = vendorPrefix + asset.FingerprintedName("slideviewer.js", asset.Fingerprint(jsData))
)

// New constructs the SlideViewer plugin from its config map.
func New(cfg map[string]any) *plugin.Plugin {
	always := cfgutil.Bool(cfg, "always", false)
	return &plugin.Plugin{
		Name: Name,
		Hooks: plugin.PluginHooks{
			BeforeRender: func(ctx *plugin.BeforeRenderContext) error {
				rd := ctx.RouteData
				if !always && rd.Layout != engine.LayoutPresentation {
					return nil
				}
				rd.Styles = cfgutil.AppendUnique(rd.Styles, "/"+cssPath)
				rd.ModuleScripts = cfgutil.AppendUnique(rd.ModuleScripts, "/"+jsPath)
				return nil
			},
			BuildDone: buildDone,
		},
	}
}

func buildDone(ctx *plugin.BuildDoneContext) error {
	// The first build of a session is always a full one and incremental
	// rebuilds never prune output, so the files are already on disk.
	if ctx.Incremental {
		return nil
	}
	if err := ctx.WriteFile(cssPath, cssData); err != nil {
		return err
	}
	return ctx.WriteFile(jsPath, jsData)
}
