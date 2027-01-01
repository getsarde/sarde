package config

import (
	"fmt"
	"slices"
	"sort"

	"github.com/getsarde/sarde/internal/consts"
	"github.com/getsarde/sarde/internal/devlog"
	"gopkg.in/yaml.v3"
)

// ---------------------------------------------------------------------------
// Helpers for *bool fields
// ---------------------------------------------------------------------------

// BoolPtr returns a pointer to the given bool value.
func BoolPtr(v bool) *bool { return &v }

// BoolVal dereferences a *bool, returning fallback if nil.
func BoolVal(p *bool, fallback bool) bool {
	if p != nil {
		return *p
	}
	return fallback
}

// IntPtr returns a pointer to the given int value.
func IntPtr(v int) *int { return &v }

// IntVal dereferences a *int, returning fallback if nil.
func IntVal(p *int, fallback int) int {
	if p != nil {
		return *p
	}
	return fallback
}

// ---------------------------------------------------------------------------
// SiteConfig — top-level configuration matching sarde.yaml
// ---------------------------------------------------------------------------

// SiteConfig is the complete site configuration. Every field maps to a
// top-level key in sarde.yaml. Booleans use *bool so the merge layer can
// distinguish "not set" from "explicitly false".
type SiteConfig struct {
	Site           SiteIdentity                     `yaml:"site"`
	Social         []SocialLink                     `yaml:"social"`
	Theme          ThemeSettings                    `yaml:"theme"`
	TOC            TOCSettings                      `yaml:"toc"`
	Header         HeaderSettings                   `yaml:"header"`
	Footer         FooterSettings                   `yaml:"footer"`
	Head           HeadSettings                     `yaml:"head"`
	Build          BuildSettings                    `yaml:"build"`
	Markdown       MarkdownSettings                 `yaml:"markdown"`
	Prefetch       PrefetchSettings                 `yaml:"prefetch"`
	Images         ImageSettings                    `yaml:"images"`
	Search         SearchSettings                   `yaml:"search"`
	Icons          IconSettings                     `yaml:"icons"`
	LinkValidation LinkValidationSettings           `yaml:"link_validation"`
	ContentLint    ContentLintSettings              `yaml:"content_lint"`
	Analytics      AnalyticsSettings                `yaml:"analytics"`
	Deploy         DeployConfig                     `yaml:"deploy"`
	Redirects      map[string]string                `yaml:"redirects"`
	Collections    map[string]*CollectionSiteConfig `yaml:"collections"`
	Homepage       HomepageSettings                 `yaml:"homepage"`
	Plugins        PluginSettings                   `yaml:"plugins"`
	Taxonomies     map[string]TaxonomyConfig        `yaml:"taxonomies"`
	Server         ServerSettings                   `yaml:"server"`
	Permalinks     map[string]string                `yaml:"permalinks"`
	I18n           I18nSettings                     `yaml:"i18n"`
	Content        ContentSettings                  `yaml:"content"`
	LlmsTxt        LlmsTxtSettings                  `yaml:"llms_txt"`
	Security       SecurityConfig                   `yaml:"security"`

	// SidebarFile is the parsed root-level sidebar.yaml (nil when absent).
	// Populated programmatically by Resolve, never from sarde.yaml content.
	SidebarFile SidebarFile `yaml:"-"`
}

// SitemapActive reports whether the build writes sitemap.xml: the sitemap
// plugin is in plugins.enabled and not in plugins.disabled, and build.sitemap
// is not false. The build count, the <link rel="sitemap"> tag and the
// robots.txt Sitemap line all read this, so they cannot disagree.
func (c *SiteConfig) SitemapActive() bool {
	return BoolVal(c.Build.Sitemap, true) &&
		slices.Contains(c.Plugins.Enabled, "sitemap") &&
		!slices.Contains(c.Plugins.Disabled, "sitemap")
}

// CollectionFallbackOverride returns the i18n fallback policy a collection
// sets for itself: versioning.fallback when versioning is on and sets one,
// else the collection's i18n_fallback, else "" (inherit the site policy).
func (c *SiteConfig) CollectionFallbackOverride(name string) string {
	colCfg := c.Collections[name]
	if colCfg == nil {
		return ""
	}
	if v := colCfg.Versioning; v != nil && BoolVal(v.Enabled, false) && v.Fallback != "" {
		return v.Fallback
	}
	return colCfg.I18nFallback
}

// CollectionFallback returns the i18n fallback policy that applies to a
// collection: its own override, else the site's i18n.fallback.
func (c *SiteConfig) CollectionFallback(name string) string {
	if fb := c.CollectionFallbackOverride(name); fb != "" {
		return fb
	}
	return c.I18n.Fallback
}

// ---------------------------------------------------------------------------
// Site Identity
// ---------------------------------------------------------------------------

type SiteIdentity struct {
	Title          string `yaml:"title"`
	Description    string `yaml:"description"`
	Author         string `yaml:"author"`
	URL            string `yaml:"url"`
	Logo           Logo   `yaml:"logo"`
	Favicon        string `yaml:"favicon"`
	Language       string `yaml:"language"`
	EditURL        string `yaml:"edit_url"`
	TitleDelimiter string `yaml:"title_delimiter"`
	HeadingLinks   *bool  `yaml:"heading_links"`
	Custom404      string `yaml:"custom_404"`
}

// Logo supports both string and object forms in YAML:
//
//	logo: "/img/logo.svg"
//	logo:
//	  light: "/img/logo-light.svg"
//	  dark:  "/img/logo-dark.svg"
//	  alt:   "My Site"
//	  replaces_title: true
type Logo struct {
	Light string `yaml:"light"`
	Dark  string `yaml:"dark"`
	Alt   string `yaml:"alt"`
	// ReplacesTitle visually hides the site title text so only the logo shows.
	// The title stays in the DOM (screen-reader only) so the link keeps an
	// accessible name.
	ReplacesTitle *bool `yaml:"replaces_title"`
}

func (l *Logo) UnmarshalYAML(value *yaml.Node) error {
	if value.Kind == yaml.ScalarNode {
		l.Light = value.Value
		l.Dark = value.Value
		return nil
	}
	type plain Logo
	return value.Decode((*plain)(l))
}

// ---------------------------------------------------------------------------
// Social Links
// ---------------------------------------------------------------------------

type SocialLink struct {
	Label string `yaml:"label"`
	URL   string `yaml:"url"`
	Icon  string `yaml:"icon"`
}

// ---------------------------------------------------------------------------
// Theme & Appearance
// ---------------------------------------------------------------------------

type ThemeSettings struct {
	Name          string            `yaml:"name"`
	Preset        string            `yaml:"preset"`
	Dark          *bool             `yaml:"dark"`
	Overrides     map[string]string `yaml:"overrides"`
	DarkOverrides map[string]string `yaml:"dark_overrides"`
	PrimaryColor  string            `yaml:"primary_color"`
	AccentColor   string            `yaml:"accent_color"`
	FontFamily    string            `yaml:"font_family"`
	FontMono      string            `yaml:"font_mono"`
	FontHeading   string            `yaml:"font_heading"`
	FontScale     float64           `yaml:"font_scale"`
	CodeLight     string            `yaml:"code_light"`
	CodeDark      string            `yaml:"code_dark"`

	// WebFonts loads the theme's fonts that are not bundled from a web font
	// service: "google" (Google Fonts) or "bunny" (Bunny Fonts). Empty
	// leaves them to whatever the visitor has installed. Only families in
	// the Google Fonts library are requested (internal/webfonts).
	WebFonts string `yaml:"web_fonts"`

	// DateFormat controls the "last updated" date display. Accepts the
	// preset names "short", "long", and "iso", or any raw Go layout. Kept raw
	// here: the dateFormat template function resolves presets per page
	// language (CLDR data when available, NormalizeDateFormat otherwise).
	// Custom Go layouts always render English month names.
	DateFormat string `yaml:"date_format"`
}

// ---------------------------------------------------------------------------
// Table of Contents
// ---------------------------------------------------------------------------

type TOCSettings struct {
	Enabled  *bool `yaml:"enabled"`
	MinLevel int   `yaml:"min_level"`
	MaxLevel int   `yaml:"max_level"`
}

// ---------------------------------------------------------------------------
// Header & Footer
// ---------------------------------------------------------------------------

type HeaderSettings struct {
	Search      *bool     `yaml:"search"`
	ThemeToggle *bool     `yaml:"theme_toggle"`
	Social      *bool     `yaml:"social"`
	Links       []NavLink `yaml:"links"`
}

type FooterSettings struct {
	Text    string    `yaml:"text"`
	Links   []NavLink `yaml:"links"`
	Credits *bool     `yaml:"credits"`
}

// NavLink is a labeled URL used in header and footer navigation.
type NavLink struct {
	Label    string `yaml:"label"`
	URL      string `yaml:"url"`
	External bool   `yaml:"external"`
}

// ---------------------------------------------------------------------------
// Custom Head Tags
// ---------------------------------------------------------------------------

type HeadSettings struct {
	Tags      []HeadTag `yaml:"tags"`
	CustomCSS []string  `yaml:"custom_css"`
	CustomJS  []string  `yaml:"custom_js"`
}

type HeadTag struct {
	Tag     string            `yaml:"tag"`
	Attrs   map[string]string `yaml:"attrs"`
	Content string            `yaml:"content"`
}

// ---------------------------------------------------------------------------
// Build Settings
// ---------------------------------------------------------------------------

type BuildSettings struct {
	Output   string `yaml:"output"`
	BasePath string `yaml:"base_path"`
	Clean    *bool  `yaml:"clean"`
	Sitemap  *bool  `yaml:"sitemap"`
	Minify   *bool  `yaml:"minify"`
	// LastUpdated selects the strategy for page "last updated" timestamps:
	//   "git"   — last commit time for the file, fall back to mtime on error (default)
	//   "mtime" — filesystem modification time
	//   "false" / "off" — disabled; no timestamp rendered
	// Legacy YAML bool form is accepted: true → "mtime", false → "false" (with deprecation warning).
	LastUpdated LastUpdatedStrategy `yaml:"last_updated"`
	Feed        *bool               `yaml:"feed"`
	Drafts      *bool               `yaml:"drafts"`
	Future      *bool               `yaml:"future"`
	Expired     *bool               `yaml:"expired"`
	Parallel    *bool               `yaml:"parallel"`
	Cache       *bool               `yaml:"cache"`
}

// LastUpdatedStrategy is a string enum with back-compat for the legacy bool form.
type LastUpdatedStrategy string

// UnmarshalYAML accepts strings ("git", "mtime", "false") and legacy bools
// (true → "mtime", false → "false") with a deprecation warning.
func (l *LastUpdatedStrategy) UnmarshalYAML(value *yaml.Node) error {
	if value.Kind == yaml.ScalarNode && value.Tag == "!!bool" {
		switch value.Value {
		case "true":
			*l = "mtime"
		case "false":
			*l = "false"
		default:
			return fmt.Errorf("build.last_updated: invalid bool %q", value.Value)
		}
		devlog.Warn("config", "build.last_updated as bool is deprecated; use \"git\", \"mtime\", or \"false\"")
		return nil
	}
	var s string
	if err := value.Decode(&s); err != nil {
		return err
	}
	*l = LastUpdatedStrategy(s)
	return nil
}

// ---------------------------------------------------------------------------
// Markdown Settings
// ---------------------------------------------------------------------------

type MarkdownSettings struct {
	KaTeX               *bool               `yaml:"katex"`
	Mermaid             *bool               `yaml:"mermaid"`
	CDN                 *bool               `yaml:"cdn"`
	Unsafe              *bool               `yaml:"unsafe"`
	Typographer         *bool               `yaml:"typographer"`
	GithubAlerts        *bool               `yaml:"github_alerts"`
	TripleColonCallouts *bool               `yaml:"triple_colon_callouts"`
	HardWraps           *bool               `yaml:"hard_wraps"`
	TOC                 MarkdownTOCSettings `yaml:"toc"`
	Codeblocks          CodeblocksSettings  `yaml:"codeblocks"`
	Asides              AsidesSettings      `yaml:"asides"`
}

type MarkdownTOCSettings struct {
	MinHeadingLevel int `yaml:"min_heading_level"`
	MaxHeadingLevel int `yaml:"max_heading_level"`
}

// AsidesSettings controls how :::note / :::tip aside blocks are styled.
// Style selects the visual treatment and its matching icon set: "classic"
// (the default) or "galaxy". Any other value, including empty, behaves as
// classic.
type AsidesSettings struct {
	Style string `yaml:"style"`
}

type CodeblocksSettings struct {
	Engine           string `yaml:"engine"`
	Style            string `yaml:"style"`
	LightTheme       string `yaml:"light_theme"`
	DarkTheme        string `yaml:"dark_theme"`
	Theme            string `yaml:"theme"`
	DarkModeSelector string `yaml:"dark_mode_selector"`
}

// ---------------------------------------------------------------------------
// Prefetch
// ---------------------------------------------------------------------------

type PrefetchSettings struct {
	Enabled  *bool  `yaml:"enabled"`
	Strategy string `yaml:"strategy"`
	Delay    *int   `yaml:"delay"`
}

// ---------------------------------------------------------------------------
// Images
// ---------------------------------------------------------------------------

type ImageSettings struct {
	Widths      []int    `yaml:"widths"`
	Formats     []string `yaml:"formats"`
	Quality     int      `yaml:"quality"`
	Placeholder string   `yaml:"placeholder"`
	MaxWidth    int      `yaml:"max_width"`
	LazyLoading *bool    `yaml:"lazy_loading"`
	Dimensions  *bool    `yaml:"dimensions"`
}

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------

type SearchSettings struct {
	Enabled  *bool  `yaml:"enabled"`
	Provider string `yaml:"provider"`
	// Shortcut has the keys that open the search modal. See SearchShortcut.
	Shortcut SearchShortcut `yaml:"shortcut"`
	// Credit shows the name of the search library in the footer of the modal.
	Credit *bool `yaml:"credit"`
}

// ---------------------------------------------------------------------------
// Icons
// ---------------------------------------------------------------------------

// IconSettings configures the SVG icon system: the default set used for bare
// (prefixless) names, extra Iconify sets to load, a directory of local *.svg
// files (resolved before any set), an attribution line for sets that require
// one, and the output render mode.
type IconSettings struct {
	DefaultPrefix string    `yaml:"default_prefix"`
	Sets          []IconSet `yaml:"sets"`
	SetsDir       string    `yaml:"sets_dir"`
	LocalDir      string    `yaml:"local_dir"`
	Attribution   string    `yaml:"attribution"`
	// Render selects the icon output mode: "inline" (default) emits a full SVG
	// per use; "sprite" emits one hidden <symbol> per unique icon per page and
	// references it with <use>.
	Render string `yaml:"render"`
}

// IconSet names an extra Iconify JSON collection to load, by prefix, from a
// file path (relative to the project root).
type IconSet struct {
	Prefix string `yaml:"prefix"`
	File   string `yaml:"file"`
}

// ---------------------------------------------------------------------------
// Link Validation
// ---------------------------------------------------------------------------

type LinkValidationSettings struct {
	Enabled              *bool                 `yaml:"enabled"`
	Level                string                `yaml:"level"`
	OnBroken             string                `yaml:"on_broken"`              // "error" (default) | "warn" | "ignore"
	OnBrokenAnchor       string                `yaml:"on_broken_anchor"`       // "error" (default) | "warn" | "ignore"
	Report               string                `yaml:"report"`                 // "pretty" (default) | "json" | "github-actions"
	OnRelativeLinks      string                `yaml:"on_relative_links"`      // "warn" (default) | "error" | "ignore"
	OnLocalLinks         string                `yaml:"on_local_links"`         // "warn" (default) | "error" | "ignore"
	OnUnverifiedInternal string                `yaml:"on_unverified_internal"` // "warn" (default) | "error" | "ignore" — extension-less internal links that didn't resolve in-lane
	CheckAnchors         *bool                 `yaml:"check_anchors"`
	CheckImages          *bool                 `yaml:"check_images"`
	SameSitePolicy       string                `yaml:"same_site_policy"`
	SiteRootEscapePrefix string                `yaml:"site_root_escape_prefix"` // prefix (e.g. "site:") routing a link to the site root, bypassing lane logic
	Exclude              []string              `yaml:"exclude"`
	Ignore               []string              `yaml:"ignore"`
	FailBuild            *bool                 `yaml:"fail_build"`
	External             ExternalCheckSettings `yaml:"external"`
}

type ExternalCheckSettings struct {
	Check       *bool    `yaml:"check"`       // default: false
	Concurrency int      `yaml:"concurrency"` // default: 8
	Timeout     string   `yaml:"timeout"`     // default: "10s" (parsed with time.ParseDuration)
	Cache       string   `yaml:"cache"`       // default: ".sarde/linkcache.json"
	CacheTTL    string   `yaml:"cache_ttl"`   // default: "72h"
	OnBroken    string   `yaml:"on_broken"`   // "warn" (default) | "error" | "ignore"
	Ignore      []string `yaml:"ignore"`      // URL glob patterns to skip
	Method      string   `yaml:"method"`      // "head-then-get" (default) | "head" | "get"
}

func (s *LinkValidationSettings) EffectiveOnBroken() string {
	if s.OnBroken != "" {
		return s.OnBroken
	}
	return "error"
}

func (s *LinkValidationSettings) EffectiveOnBrokenAnchor() string {
	if s.OnBrokenAnchor != "" {
		return s.OnBrokenAnchor
	}
	return "error"
}

func (s *LinkValidationSettings) EffectiveOnRelativeLinks() string {
	if s.OnRelativeLinks != "" {
		return s.OnRelativeLinks
	}
	return "warn"
}

func (s *LinkValidationSettings) EffectiveOnLocalLinks() string {
	if s.OnLocalLinks != "" {
		return s.OnLocalLinks
	}
	return "warn"
}

func (s *LinkValidationSettings) EffectiveOnUnverifiedInternal() string {
	if s.OnUnverifiedInternal != "" {
		return s.OnUnverifiedInternal
	}
	return "warn"
}

func (s *LinkValidationSettings) EffectiveReport() string {
	if s.Report != "" {
		return s.Report
	}
	return "pretty"
}

func (s *LinkValidationSettings) EffectiveExternalOnBroken() string {
	if s.External.OnBroken != "" {
		return s.External.OnBroken
	}
	return "warn"
}

// ---------------------------------------------------------------------------
// Content Linting
// ---------------------------------------------------------------------------

type ContentLintSettings struct {
	Enabled *bool            `yaml:"enabled"`
	Rules   ContentLintRules `yaml:"rules"`
}

type ContentLintRules struct {
	HeadingMaxLength    int      `yaml:"heading_max_length"`
	HeadingIncrement    *bool    `yaml:"heading_increment"`
	ImageAltRequired    *bool    `yaml:"image_alt_required"`
	NoEmptyLinks        *bool    `yaml:"no_empty_links"`
	FrontmatterRequired []string `yaml:"frontmatter_required"`
	TabsMarkerSyntax    *bool    `yaml:"tabs_marker_syntax"`
}

// ---------------------------------------------------------------------------
// Analytics
// ---------------------------------------------------------------------------

type AnalyticsSettings struct {
	Provider string `yaml:"provider"`
	SiteID   string `yaml:"site_id"`
	Script   string `yaml:"script"`
}

// ---------------------------------------------------------------------------
// Deployment
// ---------------------------------------------------------------------------

// DeployConfig holds the non-secret deploy settings. Provider tokens are
// never read from sarde.yaml: each API deployer takes its token from an
// environment variable (see internal/deploy).
type DeployConfig struct {
	Provider       string `yaml:"provider"`        // github, netlify, cloudflare, vercel, custom
	Branch         string `yaml:"branch"`          // GitHub Pages branch (default: gh-pages)
	CNAME          string `yaml:"cname"`           // GitHub Pages custom domain, written to CNAME (e.g. docs.example.com)
	SiteID         string `yaml:"site_id"`         // Netlify site API ID
	AccountID      string `yaml:"account_id"`      // Cloudflare account ID (CLOUDFLARE_ACCOUNT_ID overrides)
	ProjectName    string `yaml:"project_name"`    // Cloudflare Pages project name
	ProjectID      string `yaml:"project_id"`      // Vercel project ID or name
	TeamID         string `yaml:"team_id"`         // Vercel team ID for team-owned projects (VERCEL_ORG_ID overrides)
	Command        string `yaml:"command"`         // Custom deploy command
	RedirectFormat string `yaml:"redirect_format"` // html, netlify, vercel, all (default: all)
}

// ---------------------------------------------------------------------------
// Collections (sarde.yaml level)
// ---------------------------------------------------------------------------

type CollectionSiteConfig struct {
	Enabled      *bool                     `yaml:"enabled"`
	Path         string                    `yaml:"path"`
	URLPrefix    string                    `yaml:"url_prefix"`
	Sort         string                    `yaml:"sort"`
	Layout       string                    `yaml:"layout"`
	Permalink    string                    `yaml:"permalink"`
	Paginate     *int                      `yaml:"paginate"` // nil = inferred; 0 turns pagination off
	Feed         *bool                     `yaml:"feed"`
	Tabs         *bool                     `yaml:"tabs"`
	Sidebar      *CollectionSidebarConfig  `yaml:"sidebar"`
	TOC          *CollectionTOCConfig      `yaml:"toc"`
	PrevNext     *CollectionPrevNextConfig `yaml:"prev_next"`
	Versioning   *VersioningConfig         `yaml:"versioning"`
	Labs         *CollectionLabsConfig     `yaml:"labs"`
	I18nFallback string                    `yaml:"i18n_fallback"` // "" (inherit site), "default", or "omit"
}

// CollectionLabsConfig holds labs-specific overrides in sarde.yaml.
type CollectionLabsConfig struct {
	Label string `yaml:"label"` // "Lab", "Exercise", "Activity", etc.
}

// ---------------------------------------------------------------------------
// Versioning
// ---------------------------------------------------------------------------

// VersioningConfig controls docs versioning for a collection.
type VersioningConfig struct {
	Enabled                   *bool          `yaml:"enabled"`
	LastVersion               string         `yaml:"last_version"`
	PublishLatestAtVersionURL bool           `yaml:"publish_latest_at_version_url"`
	Fallback                  string         `yaml:"fallback"` // "" (inherit site), "default", or "omit"
	Versions                  []VersionEntry `yaml:"versions"`
}

// VersionEntry describes one version of a versioned docs collection.
type VersionEntry struct {
	ID       string          `yaml:"id"`
	Label    string          `yaml:"label"`
	Path     string          `yaml:"path"`
	Banner   VersionBanner   `yaml:"banner"`
	Redirect VersionRedirect `yaml:"redirect"`
}

type VersionBanner string

const (
	BannerNone         VersionBanner = "none"
	BannerUnmaintained VersionBanner = "unmaintained"
	BannerUnreleased   VersionBanner = "unreleased"
)

type VersionRedirect string

const (
	RedirectSamePage VersionRedirect = "same-page"
	RedirectRoot     VersionRedirect = "root"
)

// ValidateVersioning checks that a versioning config is self-consistent:
// LastVersion must appear in Versions[].ID, and version IDs must be unique.
func ValidateVersioning(colName string, vc *VersioningConfig) error {
	if vc == nil || !BoolVal(vc.Enabled, false) {
		return nil
	}
	seen := make(map[string]bool, len(vc.Versions))
	for _, v := range vc.Versions {
		if v.ID == "" {
			return fmt.Errorf("collection %q: version entry has empty ID", colName)
		}
		if seen[v.ID] {
			return fmt.Errorf("collection %q: duplicate version ID %q", colName, v.ID)
		}
		seen[v.ID] = true
	}
	if vc.LastVersion != "" && !seen[vc.LastVersion] {
		return fmt.Errorf("collection %q: last_version %q not found in versions list", colName, vc.LastVersion)
	}
	return nil
}

type CollectionSidebarConfig struct {
	Collapsible        *bool `yaml:"collapsible"`
	CollapsedByDefault *bool `yaml:"collapsed_by_default"`
	MaxDepth           int   `yaml:"max_depth"`
	Search             *bool `yaml:"search"`
	CollapseLevel      *int  `yaml:"collapse_level"`
}

type CollectionTOCConfig struct {
	Enabled         *bool `yaml:"enabled"`
	Depth           int   `yaml:"depth"`
	ScrollHighlight *bool `yaml:"scroll_highlight"`
}

type CollectionPrevNextConfig struct {
	Enabled *bool    `yaml:"enabled"`
	Labels  []string `yaml:"labels"`
}

// ---------------------------------------------------------------------------
// Taxonomy
// ---------------------------------------------------------------------------

// TaxonomyConfig holds per-taxonomy settings.
// Accepts both short form ("tag") and full form ({singular: "tag", paginate_by: 20}) in YAML.
type TaxonomyConfig struct {
	Singular      string `yaml:"singular"`
	PaginateBy    *int   `yaml:"paginate_by"` // nil = 10 per page; 0 turns pagination off
	UndefinedTags string `yaml:"undefined_tags"`
	Render        *bool  `yaml:"render"`
	ShowTags      *bool  `yaml:"show_tags"`
}

// EffectivePaginateBy returns the terms per page on a term listing: 10 when
// unset, and 0 when pagination is turned off.
func (tc TaxonomyConfig) EffectivePaginateBy() int {
	return IntVal(tc.PaginateBy, consts.DefaultPaginateBy)
}

// ShouldRender returns true if this taxonomy should generate pages.
// Default is true when Render is nil (not explicitly set).
func (tc TaxonomyConfig) ShouldRender() bool {
	return tc.Render == nil || *tc.Render
}

func (tc *TaxonomyConfig) UnmarshalYAML(value *yaml.Node) error {
	if value.Kind == yaml.ScalarNode {
		tc.Singular = value.Value
		return nil
	}
	type raw TaxonomyConfig
	return value.Decode((*raw)(tc))
}

// ---------------------------------------------------------------------------
// Homepage
// ---------------------------------------------------------------------------

type HomepageSettings struct {
	Template string       `yaml:"template"`
	Hero     HeroSettings `yaml:"hero"`
}

type HeroSettings struct {
	Eyebrow      string             `yaml:"eyebrow"`
	Title        string             `yaml:"title"`
	Subtitle     string             `yaml:"subtitle"`
	CTA          *HeroCTA           `yaml:"cta"`
	SecondaryCTA *HeroCTA           `yaml:"secondary_cta"`
	Stats        []HeroStat         `yaml:"stats"`
	Code         *HeroCode          `yaml:"code"`
	Image        *HeroImageSettings `yaml:"image"`
	Background   string             `yaml:"background"`
}

type HeroCTA struct {
	Label string `yaml:"label"`
	URL   string `yaml:"url"`
	Icon  string `yaml:"icon"`
}

type HeroStat struct {
	Value string `yaml:"value"`
	Label string `yaml:"label"`
}

type HeroCode struct {
	Title    string `yaml:"title"`
	Language string `yaml:"language"`
	Body     string `yaml:"body"`
}

type HeroImageSettings struct {
	Src   string `yaml:"src"`
	Light string `yaml:"light"`
	Dark  string `yaml:"dark"`
	Alt   string `yaml:"alt"`
	HTML  string `yaml:"html"`
}

// ---------------------------------------------------------------------------
// Plugins
// ---------------------------------------------------------------------------

type PluginSettings struct {
	Enabled  []string                  `yaml:"enabled"`
	Disabled []string                  `yaml:"disabled"`
	Config   map[string]map[string]any `yaml:"config"`
}

// ---------------------------------------------------------------------------
// Server
// ---------------------------------------------------------------------------

type ServerSettings struct {
	Host       string `yaml:"host"`
	Port       int    `yaml:"port"`
	LiveReload *bool  `yaml:"live_reload"`
}

// ---------------------------------------------------------------------------
// i18n
// ---------------------------------------------------------------------------

type I18nSettings struct {
	DefaultLanguage string                    `yaml:"default_language"`
	Strategy        string                    `yaml:"strategy"` // "prefix-except-default" (default)
	Fallback        string                    `yaml:"fallback"` // "default" | "omit"
	Strict          bool                      `yaml:"strict"`
	Languages       map[string]LanguageConfig `yaml:"languages"`
}

type LanguageConfig struct {
	Name   string `yaml:"name"`
	Title  string `yaml:"title"`
	Weight int    `yaml:"weight"`
	Dir    string `yaml:"dir"` // "ltr" or "rtl"
}

// IsMultiLang returns true when the site has multiple languages configured.
func (s *I18nSettings) IsMultiLang() bool {
	return len(s.Languages) > 0
}

// GetDefaultLanguage returns the configured default language code, or "en" if unset.
func (s *I18nSettings) GetDefaultLanguage() string {
	if s.DefaultLanguage != "" {
		return s.DefaultLanguage
	}
	return "en"
}

// IsLanguageCode reports whether seg is a registered language code.
func (s *I18nSettings) IsLanguageCode(seg string) bool {
	_, ok := s.Languages[seg]
	return ok
}

// Language returns the config for a language code, or false if not found.
func (s *I18nSettings) Language(code string) (LanguageConfig, bool) {
	lc, ok := s.Languages[code]
	return lc, ok
}

// ResolveLang returns the default language code when lang is empty, otherwise lang.
func (s *I18nSettings) ResolveLang(lang string) string {
	if lang == "" {
		return s.GetDefaultLanguage()
	}
	return lang
}

// LanguageCodes returns all configured language codes sorted by weight then alphabetically.
func (s *I18nSettings) LanguageCodes() []string {
	codes := make([]string, 0, len(s.Languages))
	for code := range s.Languages {
		codes = append(codes, code)
	}
	sort.Slice(codes, func(i, j int) bool {
		wi, wj := s.Languages[codes[i]].Weight, s.Languages[codes[j]].Weight
		if wi != wj {
			return wi < wj
		}
		return codes[i] < codes[j]
	})
	return codes
}

// ---------------------------------------------------------------------------
// Content
// ---------------------------------------------------------------------------

type ContentSettings struct {
	Dir           string `yaml:"dir"`
	SummaryLength int    `yaml:"summary_length"`
}

// ---------------------------------------------------------------------------
// llms.txt
// ---------------------------------------------------------------------------

type LlmsTxtSettings struct {
	Enabled     *bool `yaml:"enabled"`
	IncludeBlog *bool `yaml:"include_blog"`
}

// ---------------------------------------------------------------------------
// Security
// ---------------------------------------------------------------------------

// SecurityConfig holds security-related settings for content rendering.
type SecurityConfig struct {
	BlockedHrefSchemes []string `yaml:"blocked_href_schemes"`
}
