package config

import (
	"fmt"
	"path/filepath"
	"sort"
	"strings"

	"github.com/getsarde/sarde/internal/consts"
	"github.com/getsarde/sarde/internal/devlog"
	"github.com/getsarde/sarde/internal/validate"
)

// ValidationError carries the structured validation failures so machine
// consumers (`--format json`, Sarde Studio) can present them individually.
// Its Error() string is identical to the previous flattened form, so pretty
// (terminal) output is unchanged.
type ValidationError struct {
	Errors []validate.Error
}

func (e *ValidationError) Error() string {
	return fmt.Sprintf("config validation failed:\n%s", validate.FormatErrors(e.Errors))
}

// ResolveOptions provides inputs for the 5-layer config cascade.
type ResolveOptions struct {
	ConfigPath   string         // path to sarde.yaml (default: "sarde.yaml")
	ThemeDir     string         // path to active theme dir (empty = skip theme layer)
	CLIFlags     map[string]any // flag overrides from Cobra
	EnvPrefix    string         // env var prefix (default: "SARDE")
	Strict       bool           // reject unknown fields in user sarde.yaml
	KnownPlugins []string       // valid plugin names (collected by build layer from registries)
}

// Resolve loads and merges all config layers, returning the final SiteConfig.
//
// Layer precedence (last wins):
//  1. Embedded defaults (compiled into binary)
//  2. theme.yaml (from active theme directory)
//  3. sarde.yaml (user's project-level config)
//  4. CLI flags
//  5. Environment variables (SARDE_ prefix)
func Resolve(opts ResolveOptions) (*SiteConfig, error) {
	// Layer 1: embedded defaults
	cfg := Defaults()

	// Layer 2: theme.yaml (if theme dir specified)
	if opts.ThemeDir != "" {
		themePath := filepath.Join(opts.ThemeDir, consts.FileThemeConfig)
		themeCfg, err := LoadFile(themePath)
		if err != nil {
			return nil, err
		}
		if themeCfg != nil {
			mergeConfig(cfg, themeCfg)
		}
	}

	// Layer 3: user's sarde.yaml
	configPath := opts.ConfigPath
	if configPath == "" {
		configPath = consts.FileSiteConfig
	}
	var (
		userCfg *SiteConfig
		err     error
	)
	if opts.Strict {
		userCfg, err = LoadFileStrict(configPath)
	} else {
		userCfg, err = LoadFile(configPath)
	}
	if err != nil {
		return nil, err
	}
	if userCfg != nil {
		mergeConfig(cfg, userCfg)
		for _, msg := range codeThemeDeprecations(userCfg) {
			devlog.Warn("config", "%s", msg)
		}
		for _, msg := range inertKeyDeprecations(userCfg) {
			devlog.Warn("config", "%s", msg)
		}
	}

	// Optional root-level sidebar.yaml (sibling of sarde.yaml). Not a cascade
	// layer: a single opt-in file, loaded whole. nil when absent.
	sidebarFile, err := LoadSidebarFile(filepath.Dir(configPath))
	if err != nil {
		return nil, err
	}
	cfg.SidebarFile = sidebarFile

	// Layer 4: CLI flags
	if len(opts.CLIFlags) > 0 {
		applyCLIFlagOverrides(cfg, opts.CLIFlags)
	}

	// Layer 5: environment variables
	applyEnvOverrides(cfg, opts.EnvPrefix)

	// Canonicalize deprecated kebab-case plugin slugs. Must run before the
	// Validate call below, or legacy spellings would be flagged as unknown
	// plugins; everything downstream then only ever sees canonical slugs.
	normalizePluginSlugs(&cfg.Plugins, opts.KnownPlugins)

	// After the environment layer, so that the old value is accepted from
	// SARDE_SEARCH_PROVIDER too, and before Validate, which knows only the
	// new one.
	normalizeSearchProvider(&cfg.Search)

	// Normalize fields that accept multiple input forms. theme.date_format is
	// deliberately NOT normalized here: the dateFormat template function needs
	// the raw preset name ("short"/"long"/"iso") to pick a locale-aware CLDR
	// format per page language, and only falls back to NormalizeDateFormat for
	// custom Go layouts or languages without CLDR data.
	cfg.Build.BasePath = NormalizeBasePath(cfg.Build.BasePath)

	// Apply i18n defaults and validation.
	if err := normalizeI18n(&cfg.I18n); err != nil {
		return nil, err
	}

	// Validate the merged config.
	errs, warns := Validate(cfg, opts.KnownPlugins)
	for _, w := range warns {
		devlog.Warn("config", "%s", w.Error())
	}
	if len(errs) > 0 {
		return nil, &ValidationError{Errors: errs}
	}

	return cfg, nil
}

func normalizeI18n(i *I18nSettings) error {
	if !i.IsMultiLang() {
		return nil
	}

	// Defaults
	if i.Strategy == "" {
		i.Strategy = "prefix-except-default"
	}
	if i.Fallback == "" {
		i.Fallback = "default"
	}
	for code, lc := range i.Languages {
		if lc.Dir == "" {
			lc.Dir = "ltr"
			i.Languages[code] = lc
		}
	}

	// Validation
	if i.Strategy != "prefix-except-default" {
		return fmt.Errorf("i18n: unsupported strategy %q (only \"prefix-except-default\" is supported)", i.Strategy)
	}
	if i.Fallback != "default" && i.Fallback != "omit" {
		return fmt.Errorf("i18n: unsupported fallback %q (must be \"default\" or \"omit\")", i.Fallback)
	}
	defLang := i.GetDefaultLanguage()
	if _, ok := i.Languages[defLang]; !ok {
		return fmt.Errorf("i18n: default_language %q is not listed in languages", defLang)
	}

	return nil
}

// ---------------------------------------------------------------------------
// CLI flag application
// ---------------------------------------------------------------------------

func applyCLIFlagOverrides(cfg *SiteConfig, flags map[string]any) {
	if v, ok := flags["site.url"].(string); ok && v != "" {
		cfg.Site.URL = v
	}
	if v, ok := flags["build.drafts"].(bool); ok {
		cfg.Build.Drafts = BoolPtr(v)
	}
	if v, ok := flags["build.future"].(bool); ok {
		cfg.Build.Future = BoolPtr(v)
	}
}

// ---------------------------------------------------------------------------
// mergeConfig overlays non-zero values from over onto base.
// ---------------------------------------------------------------------------

func mergeConfig(base, over *SiteConfig) {
	mergeSiteIdentity(&base.Site, &over.Site)
	mergeSocial(&base.Social, over.Social)
	mergeTheme(&base.Theme, &over.Theme)
	mergeTOC(&base.TOC, &over.TOC)
	mergeHeader(&base.Header, &over.Header)
	mergeFooter(&base.Footer, &over.Footer)
	mergeHead(&base.Head, &over.Head)
	mergeBuild(&base.Build, &over.Build)
	mergeMarkdown(&base.Markdown, &over.Markdown)
	mergePrefetch(&base.Prefetch, &over.Prefetch)
	mergeImages(&base.Images, &over.Images)
	mergeSearch(&base.Search, &over.Search)
	mergeIcons(&base.Icons, &over.Icons)
	mergeLinkValidation(&base.LinkValidation, &over.LinkValidation)
	mergeContentLint(&base.ContentLint, &over.ContentLint)
	mergeAnalytics(&base.Analytics, &over.Analytics)
	mergeDeploy(&base.Deploy, &over.Deploy)
	mergeStringMap(&base.Redirects, over.Redirects)
	mergeCollections(&base.Collections, over.Collections)
	mergeHomepage(&base.Homepage, &over.Homepage)
	mergePlugins(&base.Plugins, &over.Plugins)
	mergeTaxonomies(&base.Taxonomies, over.Taxonomies)
	mergeServer(&base.Server, &over.Server)
	mergeStringMap(&base.Permalinks, over.Permalinks)
	mergeI18n(&base.I18n, &over.I18n)
	mergeContent(&base.Content, &over.Content)
	mergeLlmsTxt(&base.LlmsTxt, &over.LlmsTxt)
	mergeSecurity(&base.Security, &over.Security)
}

// ---------------------------------------------------------------------------
// Per-section merge helpers
// ---------------------------------------------------------------------------

func mergeSiteIdentity(base, over *SiteIdentity) {
	mergeStr(&base.Title, over.Title)
	mergeStr(&base.Description, over.Description)
	mergeStr(&base.URL, over.URL)
	mergeLogo(&base.Logo, &over.Logo)
	mergeStr(&base.Favicon, over.Favicon)
	mergeStr(&base.Language, over.Language)
	mergeStr(&base.EditURL, over.EditURL)
	mergeStr(&base.TitleDelimiter, over.TitleDelimiter)
	mergeBoolP(&base.HeadingLinks, over.HeadingLinks)
	mergeStr(&base.Custom404, over.Custom404)
}

func mergeLogo(base, over *Logo) {
	mergeStr(&base.Light, over.Light)
	mergeStr(&base.Dark, over.Dark)
	mergeStr(&base.Alt, over.Alt)
	mergeBoolP(&base.ReplacesTitle, over.ReplacesTitle)
}

func mergeSocial(base *[]SocialLink, over []SocialLink) {
	if len(over) > 0 {
		*base = over
	}
}

func mergeTheme(base, over *ThemeSettings) {
	mergeStr(&base.Name, over.Name)
	mergeStr(&base.Preset, over.Preset)
	mergeBoolP(&base.Dark, over.Dark)
	if len(over.Overrides) > 0 {
		base.Overrides = over.Overrides
	}
	if len(over.DarkOverrides) > 0 {
		base.DarkOverrides = over.DarkOverrides
	}
	mergeStr(&base.PrimaryColor, over.PrimaryColor)
	mergeStr(&base.AccentColor, over.AccentColor)
	mergeStr(&base.FontFamily, over.FontFamily)
	mergeStr(&base.FontMono, over.FontMono)
	mergeStr(&base.FontHeading, over.FontHeading)
	if over.FontScale != 0 {
		base.FontScale = over.FontScale
	}
	mergeStr(&base.CodeLight, over.CodeLight)
	mergeStr(&base.CodeDark, over.CodeDark)
	mergeStr(&base.DateFormat, over.DateFormat)
	mergeStr(&base.WebFonts, over.WebFonts)
}

func mergeTOC(base, over *TOCSettings) {
	mergeBoolP(&base.Enabled, over.Enabled)
	mergeInt(&base.MinLevel, over.MinLevel)
	mergeInt(&base.MaxLevel, over.MaxLevel)
}

func mergeHeader(base, over *HeaderSettings) {
	mergeBoolP(&base.Search, over.Search)
	mergeBoolP(&base.ThemeToggle, over.ThemeToggle)
	mergeBoolP(&base.Social, over.Social)
	if len(over.Links) > 0 {
		base.Links = over.Links
	}
}

func mergeFooter(base, over *FooterSettings) {
	mergeStr(&base.Text, over.Text)
	if len(over.Links) > 0 {
		base.Links = over.Links
	}
	mergeBoolP(&base.Credits, over.Credits)
}

func mergeHead(base, over *HeadSettings) {
	if len(over.Tags) > 0 {
		base.Tags = over.Tags
	}
	if len(over.CustomCSS) > 0 {
		base.CustomCSS = over.CustomCSS
	}
	if len(over.CustomJS) > 0 {
		base.CustomJS = over.CustomJS
	}
}

func mergeBuild(base, over *BuildSettings) {
	mergeStr(&base.Output, over.Output)
	mergeStr(&base.BasePath, over.BasePath)
	mergeBoolP(&base.Clean, over.Clean)
	mergeBoolP(&base.Sitemap, over.Sitemap)
	mergeBoolP(&base.Minify, over.Minify)
	if over.LastUpdated != "" {
		base.LastUpdated = over.LastUpdated
	}
	mergeBoolP(&base.Feed, over.Feed)
	mergeBoolP(&base.Drafts, over.Drafts)
	mergeBoolP(&base.Future, over.Future)
	mergeBoolP(&base.Expired, over.Expired)
	mergeBoolP(&base.Parallel, over.Parallel)
	mergeBoolP(&base.Cache, over.Cache)
}

func mergeMarkdown(base, over *MarkdownSettings) {
	mergeBoolP(&base.KaTeX, over.KaTeX)
	mergeBoolP(&base.Mermaid, over.Mermaid)
	mergeBoolP(&base.CDN, over.CDN)
	mergeBoolP(&base.Unsafe, over.Unsafe)
	mergeBoolP(&base.Typographer, over.Typographer)
	mergeBoolP(&base.GithubAlerts, over.GithubAlerts)
	mergeBoolP(&base.TripleColonCallouts, over.TripleColonCallouts)
	mergeBoolP(&base.HardWraps, over.HardWraps)
	mergeInt(&base.TOC.MinHeadingLevel, over.TOC.MinHeadingLevel)
	mergeInt(&base.TOC.MaxHeadingLevel, over.TOC.MaxHeadingLevel)
	mergeStr(&base.Codeblocks.Engine, over.Codeblocks.Engine)
	mergeStr(&base.Codeblocks.Style, over.Codeblocks.Style)
	mergeStr(&base.Codeblocks.LightTheme, over.Codeblocks.LightTheme)
	mergeStr(&base.Codeblocks.DarkTheme, over.Codeblocks.DarkTheme)
	mergeStr(&base.Codeblocks.Theme, over.Codeblocks.Theme)
	mergeStr(&base.Codeblocks.DarkModeSelector, over.Codeblocks.DarkModeSelector)
	mergeStr(&base.Asides.Style, over.Asides.Style)
}

func mergePrefetch(base, over *PrefetchSettings) {
	mergeBoolP(&base.Enabled, over.Enabled)
	mergeStr(&base.Strategy, over.Strategy)
	mergeIntP(&base.Delay, over.Delay)
}

func mergeImages(base, over *ImageSettings) {
	if len(over.Widths) > 0 {
		base.Widths = over.Widths
	}
	if len(over.Formats) > 0 {
		base.Formats = over.Formats
	}
	mergeInt(&base.Quality, over.Quality)
	mergeStr(&base.Placeholder, over.Placeholder)
	mergeInt(&base.MaxWidth, over.MaxWidth)
	mergeBoolP(&base.LazyLoading, over.LazyLoading)
	mergeBoolP(&base.Dimensions, over.Dimensions)
}

func mergeSearch(base, over *SearchSettings) {
	mergeBoolP(&base.Enabled, over.Enabled)
	mergeStr(&base.Provider, over.Provider)
	if over.Shortcut.Set {
		base.Shortcut = over.Shortcut
	}
	mergeBoolP(&base.Credit, over.Credit)
}

func mergeIcons(base, over *IconSettings) {
	mergeStr(&base.DefaultPrefix, over.DefaultPrefix)
	if len(over.Sets) > 0 {
		base.Sets = over.Sets
	}
	mergeStr(&base.SetsDir, over.SetsDir)
	mergeStr(&base.LocalDir, over.LocalDir)
	mergeStr(&base.Attribution, over.Attribution)
	mergeStr(&base.Render, over.Render)
}

func mergeLinkValidation(base, over *LinkValidationSettings) {
	mergeBoolP(&base.Enabled, over.Enabled)
	mergeStr(&base.Level, over.Level)
	mergeStr(&base.OnBroken, over.OnBroken)
	mergeStr(&base.OnBrokenAnchor, over.OnBrokenAnchor)
	mergeStr(&base.Report, over.Report)
	mergeStr(&base.OnRelativeLinks, over.OnRelativeLinks)
	mergeStr(&base.OnLocalLinks, over.OnLocalLinks)
	mergeStr(&base.OnUnverifiedInternal, over.OnUnverifiedInternal)
	mergeBoolP(&base.CheckAnchors, over.CheckAnchors)
	mergeBoolP(&base.CheckImages, over.CheckImages)
	mergeStr(&base.SameSitePolicy, over.SameSitePolicy)
	mergeStr(&base.SiteRootEscapePrefix, over.SiteRootEscapePrefix)
	mergeBoolP(&base.FailBuild, over.FailBuild)
	if len(over.Exclude) > 0 {
		base.Exclude = over.Exclude
	}
	if len(over.Ignore) > 0 {
		base.Ignore = over.Ignore
	}
	mergeExternalCheck(&base.External, &over.External)
}

func mergeExternalCheck(base, over *ExternalCheckSettings) {
	mergeBoolP(&base.Check, over.Check)
	mergeInt(&base.Concurrency, over.Concurrency)
	mergeStr(&base.Timeout, over.Timeout)
	mergeStr(&base.Cache, over.Cache)
	mergeStr(&base.CacheTTL, over.CacheTTL)
	mergeStr(&base.OnBroken, over.OnBroken)
	mergeStr(&base.Method, over.Method)
	if len(over.Ignore) > 0 {
		base.Ignore = over.Ignore
	}
}

func mergeContentLint(base, over *ContentLintSettings) {
	mergeBoolP(&base.Enabled, over.Enabled)
	mergeInt(&base.Rules.HeadingMaxLength, over.Rules.HeadingMaxLength)
	mergeBoolP(&base.Rules.HeadingIncrement, over.Rules.HeadingIncrement)
	mergeBoolP(&base.Rules.ImageAltRequired, over.Rules.ImageAltRequired)
	mergeBoolP(&base.Rules.NoEmptyLinks, over.Rules.NoEmptyLinks)
	if len(over.Rules.FrontmatterRequired) > 0 {
		base.Rules.FrontmatterRequired = over.Rules.FrontmatterRequired
	}
}

func mergeAnalytics(base, over *AnalyticsSettings) {
	mergeStr(&base.Provider, over.Provider)
	mergeStr(&base.SiteID, over.SiteID)
	mergeStr(&base.Script, over.Script)
}

func mergeDeploy(base, over *DeployConfig) {
	mergeStr(&base.Provider, over.Provider)
	mergeStr(&base.Branch, over.Branch)
	mergeStr(&base.CNAME, over.CNAME)
	mergeStr(&base.SiteID, over.SiteID)
	mergeStr(&base.AccountID, over.AccountID)
	mergeStr(&base.ProjectName, over.ProjectName)
	mergeStr(&base.ProjectID, over.ProjectID)
	mergeStr(&base.TeamID, over.TeamID)
	mergeStr(&base.Command, over.Command)
	mergeStr(&base.RedirectFormat, over.RedirectFormat)
}

func mergeCollections(base *map[string]*CollectionSiteConfig, over map[string]*CollectionSiteConfig) {
	if len(over) == 0 {
		return
	}
	if *base == nil {
		*base = make(map[string]*CollectionSiteConfig)
	}
	for k, v := range over {
		existing, ok := (*base)[k]
		if !ok || existing == nil {
			(*base)[k] = v
			continue
		}
		mergeStr(&existing.Path, v.Path)
		mergeStr(&existing.URLPrefix, v.URLPrefix)
		mergeStr(&existing.Sort, v.Sort)
		mergeStr(&existing.Layout, v.Layout)
		mergeStr(&existing.Permalink, v.Permalink)
		mergeIntP(&existing.Paginate, v.Paginate)
		mergeBoolP(&existing.Enabled, v.Enabled)
		mergeBoolP(&existing.Feed, v.Feed)
		mergeBoolP(&existing.Tabs, v.Tabs)
		if v.Sidebar != nil {
			existing.Sidebar = v.Sidebar
		}
		if v.TOC != nil {
			existing.TOC = v.TOC
		}
		if v.PrevNext != nil {
			existing.PrevNext = v.PrevNext
		}
		if v.Versioning != nil {
			existing.Versioning = v.Versioning
		}
		mergeStr(&existing.I18nFallback, v.I18nFallback)
		(*base)[k] = existing
	}
}

func mergeHomepage(base, over *HomepageSettings) {
	mergeStr(&base.Template, over.Template)
	mergeStr(&base.Hero.Eyebrow, over.Hero.Eyebrow)
	mergeStr(&base.Hero.Title, over.Hero.Title)
	mergeStr(&base.Hero.Subtitle, over.Hero.Subtitle)
	mergeStr(&base.Hero.Background, over.Hero.Background)
	if over.Hero.CTA != nil {
		base.Hero.CTA = over.Hero.CTA
	}
	if over.Hero.SecondaryCTA != nil {
		base.Hero.SecondaryCTA = over.Hero.SecondaryCTA
	}
	if len(over.Hero.Stats) > 0 {
		base.Hero.Stats = over.Hero.Stats
	}
	if over.Hero.Code != nil {
		base.Hero.Code = over.Hero.Code
	}
	if over.Hero.Image != nil {
		base.Hero.Image = over.Hero.Image
	}
}

func mergePlugins(base, over *PluginSettings) {
	if len(over.Enabled) > 0 {
		base.Enabled = over.Enabled
	}
	if len(over.Disabled) > 0 {
		base.Disabled = over.Disabled
	}
	if len(over.Config) > 0 {
		base.Config = over.Config
	}
}

// codeThemeDeprecations returns a warning for each code block theme key that
// the user's sarde.yaml sets. Code block themes belong in the themes entry of
// kazari.config.yaml, which wins over light_theme and dark_theme; the other
// three keys never took effect.
func codeThemeDeprecations(u *SiteConfig) []string {
	var msgs []string
	cb := u.Markdown.Codeblocks
	if cb.LightTheme != "" {
		msgs = append(msgs, "markdown.codeblocks.light_theme is deprecated; set themes.light in kazari.config.yaml")
	}
	if cb.DarkTheme != "" {
		msgs = append(msgs, "markdown.codeblocks.dark_theme is deprecated; set themes.dark in kazari.config.yaml")
	}
	if cb.Theme != "" {
		msgs = append(msgs, "markdown.codeblocks.theme is deprecated and has no effect; set themes in kazari.config.yaml")
	}
	if u.Theme.CodeLight != "" {
		msgs = append(msgs, "theme.code_light is deprecated and has no effect; set themes.light in kazari.config.yaml")
	}
	if u.Theme.CodeDark != "" {
		msgs = append(msgs, "theme.code_dark is deprecated and has no effect; set themes.dark in kazari.config.yaml")
	}
	return msgs
}

// normalizeSearchProvider accepts the former values of search.provider as
// deprecated names for "lanterno", and warns: "orama", from when the search
// ran on Orama, and "lantern", the name Lanterno had before. Sites wrote the
// old values because the default config and the documentation showed them.
func normalizeSearchProvider(s *SearchSettings) {
	if s.Provider == "orama" || s.Provider == "lantern" {
		devlog.Warn("config", `search.provider %q is deprecated; use "lanterno"`, s.Provider)
		s.Provider = "lanterno"
	}
}

// inertKeyDeprecations returns a warning for each key the user's sarde.yaml
// sets that Sarde parses but never acts on, naming the setting that does the
// job where there is one. The keys stay in the schema, since an unknown key
// fails the build.
func inertKeyDeprecations(u *SiteConfig) []string {
	var msgs []string
	add := func(set bool, key, advice string) {
		if set {
			msgs = append(msgs, key+" is deprecated and has no effect; "+advice)
		}
	}
	md := u.Markdown
	add(md.KaTeX != nil, "markdown.katex", "turn the katex plugin on or off with plugins.enabled and plugins.disabled")
	add(md.Mermaid != nil, "markdown.mermaid", "turn the mermaid plugin on or off with plugins.enabled and plugins.disabled")
	add(md.CDN != nil, "markdown.cdn", "KaTeX and Mermaid assets are always bundled with the site")
	add(md.Unsafe != nil, "markdown.unsafe", "raw HTML in Markdown always renders")
	add(md.Typographer != nil, "markdown.typographer", "remove the key")
	add(md.GithubAlerts != nil, "markdown.github_alerts", "write GitHub-style asides as :::gh-note blocks")
	add(md.TripleColonCallouts != nil, "markdown.triple_colon_callouts", "::: blocks always parse")
	add(md.Codeblocks.Style != "", "markdown.codeblocks.style", "remove the key")

	lv := u.LinkValidation
	add(lv.Level != "", "link_validation.level", "set link_validation.on_broken and the other on_* policies")
	add(lv.CheckAnchors != nil, "link_validation.check_anchors", "set link_validation.on_broken_anchor (ignore skips anchor checks)")
	add(lv.CheckImages != nil, "link_validation.check_images", "image links follow link_validation.on_broken")
	add(lv.FailBuild != nil, "link_validation.fail_build", "link_validation.on_broken: error fails the build")
	add(len(lv.Ignore) > 0, "link_validation.ignore", "use link_validation.exclude")

	add(u.Prefetch.Strategy != "", "prefetch.strategy", "links prefetch on hover and when they scroll into view")
	add(u.Prefetch.Delay != nil, "prefetch.delay", "links prefetch on hover and when they scroll into view")
	add(u.Site.Custom404 != "", "site.custom_404", "add content/404.md to customize the 404 page")

	for _, code := range sortedMapKeys(u.I18n.Languages) {
		add(u.I18n.Languages[code].Title != "", "i18n.languages."+code+".title", "remove the key")
	}
	for _, name := range sortedMapKeys(u.Collections) {
		col := u.Collections[name]
		if col == nil {
			continue
		}
		prefix := "collections." + name
		add(col.URLPrefix != "", prefix+".url_prefix", "the collection's URL comes from its folder name")
		if sb := col.Sidebar; sb != nil {
			add(sb.Collapsible != nil, prefix+".sidebar.collapsible", "sidebar groups always collapse and expand; set collapsed_by_default or collapse_level to choose which start closed")
			add(sb.Search != nil, prefix+".sidebar.search", "remove the key")
		}
	}
	return msgs
}

func sortedMapKeys[V any](m map[string]V) []string {
	keys := make([]string, 0, len(m))
	for k := range m {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	return keys
}

// normalizePluginSlugs rewrites deprecated kebab-case plugin slugs to their
// canonical snake_case form in Enabled, Disabled, and the Config keys. A kebab
// spelling is treated as an alias only when its snake form is a known plugin,
// so hyphenated external plugin slugs are left untouched. When a legacy and a
// canonical spelling appear together, lists are deduplicated and the canonical
// config block wins. Each legacy slug produces one deprecation warning.
func normalizePluginSlugs(p *PluginSettings, knownPlugins []string) {
	if len(knownPlugins) == 0 {
		return
	}
	known := make(map[string]bool, len(knownPlugins))
	for _, name := range knownPlugins {
		known[name] = true
	}
	legacySeen := make(map[string]string)
	canon := func(slug string) string {
		if !strings.Contains(slug, "-") {
			return slug
		}
		snake := strings.ReplaceAll(slug, "-", "_")
		if !known[snake] {
			return slug
		}
		legacySeen[slug] = snake
		return snake
	}

	canonList := func(list []string) []string {
		if len(list) == 0 {
			return list
		}
		seen := make(map[string]bool, len(list))
		kept := list[:0]
		for _, slug := range list {
			c := canon(slug)
			if seen[c] {
				continue
			}
			seen[c] = true
			kept = append(kept, c)
		}
		return kept
	}
	p.Enabled = canonList(p.Enabled)
	p.Disabled = canonList(p.Disabled)

	if len(p.Config) > 0 {
		rekeyed := make(map[string]map[string]any, len(p.Config))
		for slug, cfg := range p.Config {
			c := canon(slug)
			if c != slug {
				if _, ok := p.Config[c]; ok {
					continue // canonical spelling wins
				}
			}
			rekeyed[c] = cfg
		}
		p.Config = rekeyed
	}

	legacy := make([]string, 0, len(legacySeen))
	for slug := range legacySeen {
		legacy = append(legacy, slug)
	}
	sort.Strings(legacy)
	for _, slug := range legacy {
		devlog.Warn("config", "plugin slug %q is deprecated; use %q", slug, legacySeen[slug])
	}
}

func mergeServer(base, over *ServerSettings) {
	mergeStr(&base.Host, over.Host)
	mergeInt(&base.Port, over.Port)
	mergeBoolP(&base.LiveReload, over.LiveReload)
}

func mergeI18n(base, over *I18nSettings) {
	mergeStr(&base.DefaultLanguage, over.DefaultLanguage)
	mergeStr(&base.Strategy, over.Strategy)
	mergeStr(&base.Fallback, over.Fallback)
	// Strict is a plain bool: an overriding layer can enable it but not
	// disable one set by a lower layer. Converting to *bool would allow
	// explicit disabling but is a wider change than needed here.
	if over.Strict {
		base.Strict = true
	}
	if len(over.Languages) > 0 {
		base.Languages = over.Languages
	}
}

func mergeContent(base, over *ContentSettings) {
	mergeStr(&base.Dir, over.Dir)
	mergeInt(&base.SummaryLength, over.SummaryLength)
}

func mergeLlmsTxt(base, over *LlmsTxtSettings) {
	mergeBoolP(&base.Enabled, over.Enabled)
	mergeBoolP(&base.IncludeBlog, over.IncludeBlog)
}

func mergeSecurity(base, over *SecurityConfig) {
	if len(over.BlockedHrefSchemes) > 0 {
		base.BlockedHrefSchemes = over.BlockedHrefSchemes
	}
}

// ---------------------------------------------------------------------------
// Primitive merge helpers
// ---------------------------------------------------------------------------

func mergeStr(base *string, over string) {
	if over != "" {
		*base = over
	}
}

func mergeInt(base *int, over int) {
	if over != 0 {
		*base = over
	}
}

func mergeBoolP(base **bool, over *bool) {
	if over != nil {
		*base = over
	}
}

func mergeIntP(base **int, over *int) {
	if over != nil {
		*base = over
	}
}

// mergeStringMap merges over into base per-key (later layer wins per key),
// rather than replacing the whole map. This preserves earlier-layer entries
// (e.g. theme-provided redirects/permalinks) when a later layer adds its own.
func mergeStringMap(base *map[string]string, over map[string]string) {
	if len(over) == 0 {
		return
	}
	if *base == nil {
		*base = make(map[string]string, len(over))
	}
	for k, v := range over {
		(*base)[k] = v
	}
}

func mergeTaxonomies(base *map[string]TaxonomyConfig, over map[string]TaxonomyConfig) {
	if len(over) == 0 {
		return
	}
	if *base == nil {
		*base = make(map[string]TaxonomyConfig)
	}
	for k, v := range over {
		existing, ok := (*base)[k]
		if !ok {
			(*base)[k] = v
			continue
		}
		if v.Singular != "" {
			existing.Singular = v.Singular
		}
		mergeIntP(&existing.PaginateBy, v.PaginateBy)
		if v.Render != nil {
			existing.Render = v.Render
		}
		if v.ShowTags != nil {
			existing.ShowTags = v.ShowTags
		}
		if v.UndefinedTags != "" {
			existing.UndefinedTags = v.UndefinedTags
		}
		(*base)[k] = existing
	}
}
