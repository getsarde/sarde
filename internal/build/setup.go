package build

import (
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"sort"
	"strings"

	"github.com/getsarde/sarde/embedded"
	"github.com/getsarde/sarde/internal/collection"
	"github.com/getsarde/sarde/internal/config"
	"github.com/getsarde/sarde/internal/consts"
	"github.com/getsarde/sarde/internal/content/markdown"
	"github.com/getsarde/sarde/internal/devlog"
	"github.com/getsarde/sarde/internal/engine"
	"github.com/getsarde/sarde/internal/i18n"
	"github.com/getsarde/sarde/internal/outputpath"
	"github.com/getsarde/sarde/internal/plugin"
	"github.com/getsarde/sarde/internal/plugin/announcements"
	"github.com/getsarde/sarde/internal/plugin/cfgutil"
	"github.com/getsarde/sarde/internal/plugin/clientplugins"
	"github.com/getsarde/sarde/internal/plugin/external"
	"github.com/getsarde/sarde/internal/plugin/katex"
	"github.com/getsarde/sarde/internal/plugin/mermaid"
	"github.com/getsarde/sarde/internal/plugin/slideviewer"
	"github.com/getsarde/sarde/internal/plugin/socialcards"
	"github.com/getsarde/sarde/internal/plugin/telescope"
	"github.com/getsarde/sarde/internal/workers"
)

// registerSubpackagePlugins wires plugins whose assets live in their own
// subpackage (and therefore can't be referenced from internal/plugin/registry.go
// without creating an import cycle).
func registerSubpackagePlugins(mgr *plugin.Manager, enabled []string, configs map[string]map[string]any, pluginAssetsDir string) {
	if err := clientplugins.Initialize(); err != nil {
		devlog.Warn("build", "clientplugins init: %v", err)
	}
	for _, name := range enabled {
		switch name {
		case "katex":
			mgr.Register(katex.New(configs[name]))
		case "mermaid":
			mgr.Register(mermaid.New(configs[name]))
		case slideviewer.Name:
			mgr.Register(slideviewer.New(configs[name]))
		case "announcements":
			// Registered in Build() after stringTable is available (needs i18n).
		case "telescope":
			// Registered in Build() after stringTable is available (needs i18n).
		case "social_cards":
			mgr.Register(socialcards.New(configs[name]))
		}
	}
	clientplugins.RegisterAll(mgr, enabled, configs, pluginAssetsDir)
}

// appendVersionedLatestPages appends duplicate RenderedPage entries for
// collections with PublishLatestAtVersionURL enabled. These duplicates emit
// the latest-version content at the explicit versioned URL (e.g.
// /docs/v2/guides/auth/) alongside the alias URL (/docs/guides/auth/).
func appendVersionedLatestPages(rendered []RenderedPage, collections map[string]*engine.Collection, r *engine.URLResolver) []RenderedPage {
	for _, col := range collections {
		vc := col.Config.Versioning
		if vc == nil || !vc.Enabled || !vc.PublishLatestAtVersionURL || vc.LastVersion == "" {
			continue
		}
		for i := range rendered {
			rp := &rendered[i]
			if rp.Page == nil || rp.Page.Collection != col {
				continue
			}
			if rp.Page.Version != vc.LastVersion {
				continue
			}
			versionedOutPath := PageOutputPath(r.OutputRelPath(rp.Page.RelPermalink, rp.Page.Lang, vc.LastVersion))
			rendered = append(rendered, RenderedPage{
				Page:    rp.Page,
				HTML:    rp.HTML,
				OutPath: versionedOutPath,
			})
		}
	}
	return rendered
}

// buildScannerVersionIDs constructs the collection→versionIDs map from config
// for the scanner's version detection pass.
func buildScannerVersionIDs(collections map[string]*config.CollectionSiteConfig) map[string]map[string]bool {
	if len(collections) == 0 {
		return nil
	}
	result := make(map[string]map[string]bool)
	for name, colCfg := range collections {
		if colCfg == nil || colCfg.Versioning == nil || !config.BoolVal(colCfg.Versioning.Enabled, false) {
			continue
		}
		ids := make(map[string]bool, len(colCfg.Versioning.Versions))
		for _, v := range colCfg.Versioning.Versions {
			if v.ID != "" {
				ids[v.ID] = true
			}
		}
		if len(ids) > 0 {
			result[name] = ids
		}
	}
	if len(result) == 0 {
		return nil
	}
	return result
}

// buildResolverRegistries extracts collection mounts and a union of version IDs
// from all built collections for the URL resolver.
func buildResolverRegistries(collections map[string]*engine.Collection) ([]string, map[string]bool) {
	mounts := make([]string, 0, len(collections))
	versionIDs := make(map[string]bool)
	for name, col := range collections {
		mounts = append(mounts, "/"+name)
		if col.Config != nil && col.Config.Versioning != nil && col.Config.Versioning.Enabled {
			for _, vd := range col.Config.Versioning.Versions {
				versionIDs[vd.ID] = true
			}
		}
	}
	return mounts, versionIDs
}

// subpackagePluginNames lists Go subpackage plugins registered via
// registerSubpackagePlugins (not in plugin.BuiltinNames()).
var subpackagePluginNames = []string{"katex", "mermaid", "announcements", "social_cards", "telescope", slideviewer.Name}

// KnownPluginNames returns the union of all valid plugin names from the
// Go-side registry, subpackage plugins, client-side manifest, and external
// plugins discovered under {projectDir}/plugins. An empty projectDir skips
// external discovery. Sorted and without duplicates (a project folder may
// share a built-in's name), so error messages listing it are stable.
func KnownPluginNames(projectDir string) []string {
	_ = clientplugins.Initialize()
	names := plugin.BuiltinNames()
	names = append(names, subpackagePluginNames...)
	names = append(names, clientplugins.PluginSlugs()...)
	if projectDir != "" {
		names = append(names, external.DiscoverSlugs(projectDir)...)
	}
	slices.Sort(names)
	return slices.Compact(names)
}

// ReservedPluginNames returns KnownPluginNames plus the deprecated kebab-case
// alias of every snake_case name. An external plugin may not claim a legacy
// spelling: the config alias layer still resolves it to the canonical plugin,
// and the kebab-ized vendor asset prefix would collide with the snake original.
func ReservedPluginNames(projectDir string) []string {
	known := KnownPluginNames(projectDir)
	names := append([]string(nil), known...)
	for _, name := range known {
		if kebab := strings.ReplaceAll(name, "_", "-"); kebab != name {
			names = append(names, kebab)
		}
	}
	return names
}

// warnSearchShortcutClash reports a search shortcut that is also Telescope's.
// Telescope opens with Ctrl or Command and its shortcut_key, and its listener
// runs before the one of the search, so the search would never open.
func warnSearchShortcutClash(cfg *config.SiteConfig, enabled []string) []engine.ValidationWarning {
	on := make(map[string]bool, len(enabled))
	for _, name := range enabled {
		on[name] = true
	}
	if !on["search"] || !on["telescope"] {
		return nil
	}
	key := "/"
	if v, ok := cfg.Plugins.Config["telescope"]["shortcut_key"].(string); ok && v != "" {
		key = v
	}
	for _, text := range cfg.Search.Shortcut.List() {
		keys, err := config.ParseSearchShortcut(text)
		if err != nil || !(keys.Mod || keys.Ctrl) || keys.Alt || keys.Shift || !strings.EqualFold(keys.Key, key) {
			continue
		}
		return []engine.ValidationWarning{{
			File:  "sarde.yaml",
			Field: "search.shortcut",
			Message: fmt.Sprintf("%q also opens the Telescope palette (plugins.config.telescope.shortcut_key is %q), "+
				"which takes the keys first: search will not open with it. Change one of the two", text, key),
		}}
	}
	return nil
}

// warnPresentationWithoutViewer reports pages with the presentation layout on
// a site whose plugins.enabled list leaves slideviewer out. The list replaces
// the default one, so the omission is easy to miss and the decks become plain
// pages. Naming the plugin in plugins.disabled is a choice and is not reported.
func warnPresentationWithoutViewer(cfg *config.SiteConfig, pages []*engine.Page) []engine.ValidationWarning {
	if slices.Contains(cfg.Plugins.Enabled, slideviewer.Name) || slices.Contains(cfg.Plugins.Disabled, slideviewer.Name) {
		return nil
	}
	for _, p := range pages {
		if !isPresentationPage(p) {
			continue
		}
		return []engine.ValidationWarning{{
			File:  "sarde.yaml: plugins.enabled",
			Field: "plugin",
			Message: fmt.Sprintf("the site has pages with the presentation layout, but the %q plugin is not enabled, so they show as plain pages. "+
				"Add it to plugins.enabled, or to plugins.disabled to keep them plain", slideviewer.Name),
			Level: "warning",
		}}
	}
	return nil
}

// isPresentationPage reports whether the page renders with the presentation
// layout: its own or cascaded layout, else that of its collection. A page
// outside a collection never does; its template ignores the layout field.
func isPresentationPage(p *engine.Page) bool {
	if p.Collection == nil {
		return false
	}
	if v, ok := p.Params["layout"].(string); ok && v != "" {
		return engine.ResolveLayout(v) == engine.LayoutPresentation
	}
	return p.Collection.Config != nil && p.Collection.Config.Layout == engine.LayoutPresentation
}

// warnUnusedPluginConfig reports plugins.config entries whose plugin is not
// active, and whose settings are therefore silently ignored. External plugins
// are enabled by their presence under plugins/ rather than by plugins.enabled,
// so they count as active unless explicitly disabled.
func warnUnusedPluginConfig(cfg *config.SiteConfig, enabled []string, projectDir string) []engine.ValidationWarning {
	if len(cfg.Plugins.Config) == 0 {
		return nil
	}

	active := make(map[string]bool, len(enabled))
	for _, name := range enabled {
		active[name] = true
	}
	disabled := make(map[string]bool, len(cfg.Plugins.Disabled))
	for _, name := range cfg.Plugins.Disabled {
		disabled[name] = true
	}
	for _, slug := range external.DiscoverSlugs(projectDir) {
		if !disabled[slug] {
			active[slug] = true
		}
	}

	known := make(map[string]bool)
	for _, name := range KnownPluginNames(projectDir) {
		known[name] = true
	}

	names := make([]string, 0, len(cfg.Plugins.Config))
	for name := range cfg.Plugins.Config {
		names = append(names, name)
	}
	sort.Strings(names)

	var warnings []engine.ValidationWarning
	for _, name := range names {
		if active[name] {
			warnings = append(warnings, warnPluginConfigKeys(name, cfg.Plugins.Config[name])...)
			continue
		}
		// Search turned off by the site-level switch is deliberate, not a
		// forgotten plugins.enabled entry; keeping its config is fine.
		if name == "search" && !config.BoolVal(cfg.Search.Enabled, true) {
			continue
		}
		ref := "sarde.yaml: plugins.config." + name
		if known[name] {
			warnings = append(warnings, engine.ValidationWarning{
				File:    ref,
				Field:   "plugin",
				Message: fmt.Sprintf("plugin %q is not in plugins.enabled, configuration ignored", name),
				Level:   "warning",
			})
			continue
		}
		warnings = append(warnings, engine.ValidationWarning{
			File:    ref,
			Field:   "plugin",
			Message: fmt.Sprintf("unknown plugin %q, configuration ignored", name),
			Level:   "warning",
		})
	}
	return warnings
}

// warnPluginConfigKeys reports unknown and deprecated field keys in one
// active plugin's config block. Only plugins with a declared field set are
// checked (today the client plugins); Go built-ins and external plugins have
// none and are skipped so they cannot produce false positives.
func warnPluginConfigKeys(slug string, userCfg map[string]any) []engine.ValidationWarning {
	fields := clientplugins.FieldNames(slug)
	if len(fields) == 0 && slug == "telescope" {
		fields = telescope.FieldNames()
	}
	if len(fields) == 0 || len(userCfg) == 0 {
		return nil
	}
	declared := make(map[string]bool, len(fields))
	aliases := make(map[string]string, len(fields))
	for _, f := range fields {
		declared[f] = true
		if a := cfgutil.CamelAlias(f); a != "" {
			aliases[a] = f
		}
	}

	keys := make([]string, 0, len(userCfg))
	for k := range userCfg {
		keys = append(keys, k)
	}
	sort.Strings(keys)

	ref := "sarde.yaml: plugins.config." + slug
	var warnings []engine.ValidationWarning
	for _, k := range keys {
		if declared[k] {
			continue
		}
		if canonical, ok := aliases[k]; ok {
			warnings = append(warnings, engine.ValidationWarning{
				File:    ref,
				Field:   "plugin",
				Message: fmt.Sprintf("config key %q is deprecated; use %q", k, canonical),
				Level:   "warning",
			})
			continue
		}
		warnings = append(warnings, engine.ValidationWarning{
			File:    ref,
			Field:   "plugin",
			Message: fmt.Sprintf("unknown config key %q, ignored", k),
			Level:   "warning",
		})
	}
	return warnings
}

// filterDisabled returns enabled minus any names present in disabled.
// effectivePluginDisabled returns plugins.disabled extended with plugins that
// a site-level switch turns off. `search.enabled: false` is the documented
// way to remove site search, so it must unregister the search plugin (no
// index, no runtime script) in addition to hiding the header button.
// The sitemap plugin is unregistered whenever SiteConfig.SitemapActive says
// the sitemap is off, which covers `build.sitemap: false`.
func effectivePluginDisabled(cfg *config.SiteConfig) []string {
	disabled := cfg.Plugins.Disabled
	if !config.BoolVal(cfg.Search.Enabled, true) {
		disabled = append(append([]string(nil), disabled...), "search")
	}
	if !cfg.SitemapActive() {
		disabled = append(append([]string(nil), disabled...), "sitemap")
	}
	return disabled
}

func filterDisabled(enabled, disabled []string) []string {
	if len(disabled) == 0 {
		return enabled
	}
	off := make(map[string]bool, len(disabled))
	for _, name := range disabled {
		off[name] = true
	}
	kept := make([]string, 0, len(enabled))
	for _, name := range enabled {
		if !off[name] {
			kept = append(kept, name)
		}
	}
	return kept
}

func (b *SiteBuilder) phaseInitialize(s *buildState) error {
	s.contentDir = b.resolveContentDir()

	outputDir, err := outputpath.ResolveOutputDir(b.projectDir, b.config.Build.Output)
	if err != nil {
		return err
	}
	s.outputDir = outputDir
	s.parallel = config.BoolVal(b.config.Build.Parallel, true)
	s.workerCount = workers.Count()

	s.isMultiLang = b.config.I18n.IsMultiLang()
	s.defaultLang = b.config.I18n.GetDefaultLanguage()
	stringTable, err := i18n.LoadStrings(embedded.I18nFS(), b.projectDir, b.config.Theme.Name, s.defaultLang)
	if err != nil {
		return fmt.Errorf("loading i18n strings: %w", err)
	}
	if b.config.I18n.Strict {
		stringTable.SetStrict(true)
	}
	s.stringTable = stringTable
	b.stringTable = stringTable
	// Installed on every build (not only the first) so plugins translating in
	// BeforeRender pick up string changes on incremental rebuilds too.
	b.pluginMgr.SetStringTable(stringTable)

	if s.isMultiLang {
		langCodes := make(map[string]bool)
		for code := range b.config.I18n.Languages {
			langCodes[code] = true
		}
		b.scanner.Languages = langCodes
		b.scanner.DefaultLang = s.defaultLang
	}
	b.scanner.VersionIDs = buildScannerVersionIDs(b.config.Collections)

	if !b.built {
		for _, name := range filterDisabled(b.config.Plugins.Enabled, effectivePluginDisabled(b.config)) {
			switch name {
			case "announcements":
				b.pluginMgr.Register(announcements.NewWithStrings(
					b.config.Plugins.Config[name],
					b.currentStringTable,
					b.tmplEngine.CurrentLangPtr(),
				))
			case "telescope":
				b.pluginMgr.Register(telescope.NewWithStrings(
					b.config.Plugins.Config[name],
					b.currentStringTable,
				))
			}
		}
		if err := b.pluginMgr.RunConfigSetup(b.config); err != nil {
			return err
		}
		b.loadIconSources()
	}
	s.recordTiming("Initializing")
	return nil
}

func (b *SiteBuilder) phaseDiscover(s *buildState) error {
	files, err := b.scanner.DiscoverFiles(s.contentDir)
	if err != nil {
		return fmt.Errorf("discovering content: %w", err)
	}
	s.files = files
	s.recordTiming("Discovering content")
	return nil
}

func (b *SiteBuilder) phaseParse(s *buildState) error {
	gitIndex, gitWarning := b.resolveGitIndex(s.files, s.contentDir)
	b.lastGitIndex = gitIndex

	parseOpts := collection.BuildOptions{Parallel: s.parallel, WorkerCount: s.workerCount}
	collections, warnings, err := collection.BuildCollectionsWithOptions(s.files, b.config, s.contentDir, gitIndex, parseOpts)
	if err != nil {
		return fmt.Errorf("building collections: %w", err)
	}
	standalones, err := collection.BuildStandalonePagesWithOptions(s.files, s.contentDir, b.config.Content.SummaryLength, string(b.config.Build.LastUpdated), gitIndex, parseOpts)
	if err != nil {
		return fmt.Errorf("building standalone pages: %w", err)
	}
	s.collections = collections
	s.standalones = standalones
	s.warnings = warnings
	if gitWarning != nil {
		s.warnings = append(s.warnings, *gitWarning)
	}
	// External-plugin diagnostics (skipped manifests, missing licenses) are
	// collected once at builder construction but surfaced on every build.
	s.warnings = append(s.warnings, b.externalPluginWarnings...)
	s.recordTiming("Parsing content")
	return nil
}

func detectFavicon(projectDir string) string {
	for _, name := range []string{"favicon.svg", "favicon.ico", "favicon.png"} {
		p := filepath.Join(projectDir, consts.DirPublic, name)
		if info, err := os.Stat(p); err == nil && !info.IsDir() {
			return "/" + name
		}
	}
	return ""
}

func faviconMIME(path string) string {
	switch {
	case strings.HasSuffix(path, ".svg"):
		return "image/svg+xml"
	case strings.HasSuffix(path, ".ico"):
		return "image/x-icon"
	case strings.HasSuffix(path, ".png"):
		return "image/png"
	default:
		return ""
	}
}

// warnKazariDarkMode reports a darkMode entry in the project's Kazari config
// that differs from Sarde's. Sarde applies its own dark-mode selector after
// the file (see markdown.BuildKazariEngine), so such an entry has no effect.
// A file that does not parse is left to Kazari's loader, which reports it.
func warnKazariDarkMode(projectDir, selector string) []engine.ValidationWarning {
	name, fc := markdown.LoadKazariConfig(projectDir)
	if fc == nil || fc.DarkMode == nil {
		return nil
	}
	if fc.DarkMode.Kind == "selector" && sameSelector(fc.DarkMode.Selector, selector) {
		return nil
	}
	return []engine.ValidationWarning{{
		File:  name,
		Field: "darkMode",
		Message: fmt.Sprintf("darkMode is ignored; code blocks follow the site theme (%s). "+
			"Set markdown.codeblocks.dark_mode_selector in sarde.yaml to change it", selector),
		Level: "warning",
	}}
}

// sameSelector compares two CSS selectors ignoring quotes and whitespace,
// so [data-theme="dark"] and [data-theme=dark] count as equal.
func sameSelector(a, b string) bool {
	norm := func(s string) string {
		return strings.NewReplacer(`"`, "", "'", "", " ", "").Replace(s)
	}
	return norm(a) == norm(b)
}
