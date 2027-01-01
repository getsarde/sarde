package config

import (
	"fmt"
	"strconv"
	"strings"

	"github.com/getsarde/sarde/internal/engine"
	"github.com/getsarde/sarde/internal/validate"
	"github.com/getsarde/sarde/internal/webfonts"
)

// Validate checks the merged SiteConfig for invalid values.
// knownPlugins is the set of valid plugin names, collected by the build layer
// from the actual plugin registries. If nil, plugin name validation is skipped.
func Validate(cfg *SiteConfig, knownPlugins []string) (errs []validate.Error, warns []validate.Error) {
	var c validate.Checker // hard errors
	var w validate.Checker // warnings

	validateRequired(&c, cfg)
	validateRecommended(&w, cfg)
	validateEnums(&c, cfg)
	validateRanges(&c, cfg)
	validateInterdependencies(&c, cfg)
	validateSearchShortcut(&c, cfg)
	validateCollections(&c, cfg)
	validateCollectionSort(&w, cfg)
	validateSliceElements(&c, cfg, knownPlugins)
	return c.Errors(), w.Errors()
}

// --- Hard-error required fields ---

func validateRequired(c *validate.Checker, cfg *SiteConfig) {
	c.Required("site.title", cfg.Site.Title)
	c.Required("site.language", cfg.Site.Language)
	c.Required("build.output", cfg.Build.Output)
	c.Required("content.dir", cfg.Content.Dir)
}

// --- Warning-level recommended fields ---

func validateRecommended(w *validate.Checker, cfg *SiteConfig) {
	w.Required("site.url", cfg.Site.URL)
	w.Required("site.description", cfg.Site.Description)
	if cfg.Deploy.CNAME != "" && cfg.Deploy.Provider != "" && cfg.Deploy.Provider != "github" {
		w.Check("deploy.cname", cfg.Deploy.CNAME, false,
			"deploy.cname only applies to the github provider; other hosts set custom domains in their dashboard")
	}
}

// --- Enum checks ---

func validateEnums(c *validate.Checker, cfg *SiteConfig) {
	c.OneOf("icons.render", cfg.Icons.Render, []string{"inline", "sprite"})
	c.OneOf("link_validation.on_broken", cfg.LinkValidation.OnBroken, []string{"error", "warn", "ignore"})
	c.OneOf("link_validation.on_broken_anchor", cfg.LinkValidation.OnBrokenAnchor, []string{"error", "warn", "ignore"})
	c.OneOf("link_validation.on_relative_links", cfg.LinkValidation.OnRelativeLinks, []string{"error", "warn", "ignore"})
	c.OneOf("link_validation.on_local_links", cfg.LinkValidation.OnLocalLinks, []string{"error", "warn", "ignore"})
	c.OneOf("link_validation.on_unverified_internal", cfg.LinkValidation.OnUnverifiedInternal, []string{"error", "warn", "ignore"})
	c.OneOf("link_validation.report", cfg.LinkValidation.Report, []string{"pretty", "json", "github-actions"})
	c.OneOf("link_validation.level", cfg.LinkValidation.Level, []string{"error", "warn", "ignore"})
	c.OneOf("link_validation.same_site_policy", cfg.LinkValidation.SameSitePolicy, []string{"error", "warn", "ignore"})
	c.OneOf("link_validation.external.on_broken", cfg.LinkValidation.External.OnBroken, []string{"error", "warn", "ignore"})
	c.OneOf("link_validation.external.method", cfg.LinkValidation.External.Method, []string{"head-then-get", "head", "get"})
	c.OneOf("deploy.provider", cfg.Deploy.Provider, []string{"github", "netlify", "cloudflare", "vercel", "custom"})
	c.OneOf("deploy.redirect_format", cfg.Deploy.RedirectFormat, []string{"html", "netlify", "vercel", "all"})
	c.OneOf("prefetch.strategy", cfg.Prefetch.Strategy, []string{"hover", "visible", "idle"})
	c.OneOf("images.placeholder", cfg.Images.Placeholder, []string{"lqip", "blur", "dominantColor", "none"})
	c.OneOf("search.provider", cfg.Search.Provider, []string{"lanterno"})
	c.OneOf("markdown.codeblocks.engine", cfg.Markdown.Codeblocks.Engine, []string{"nuri", "chroma"})
	c.OneOf("markdown.codeblocks.style", cfg.Markdown.Codeblocks.Style, []string{"class"})
	c.OneOf("markdown.asides.style", cfg.Markdown.Asides.Style, []string{"classic", "galaxy"})
	c.OneOf("theme.web_fonts", cfg.Theme.WebFonts, webfonts.Providers)
	c.OneOf("build.last_updated", string(cfg.Build.LastUpdated), []string{"git", "mtime", "false", "off", "none"})
}

// --- Search shortcut ---

// validateSearchShortcut refuses a shortcut the search library cannot read:
// in the browser it would stop the search from opening at all.
func validateSearchShortcut(c *validate.Checker, cfg *SiteConfig) {
	for _, text := range cfg.Search.Shortcut.List() {
		if _, err := ParseSearchShortcut(text); err != nil {
			c.Check("search.shortcut", text, false, "not a shortcut: write one key, after Mod, Ctrl, Alt or Shift, such as \"Mod+K\" or \"/\"")
		}
	}
}

// --- Range checks ---

func validateRanges(c *validate.Checker, cfg *SiteConfig) {
	c.IntRange("server.port", cfg.Server.Port, 1, 65535)
	c.IntRange("toc.min_level", cfg.TOC.MinLevel, 1, 6)
	c.IntRange("toc.max_level", cfg.TOC.MaxLevel, 1, 6)
	c.IntRange("markdown.toc.min_heading_level", cfg.Markdown.TOC.MinHeadingLevel, 1, 6)
	c.IntRange("markdown.toc.max_heading_level", cfg.Markdown.TOC.MaxHeadingLevel, 1, 6)
	c.IntRange("images.quality", cfg.Images.Quality, 1, 100)
	c.IntMin("images.max_width", cfg.Images.MaxWidth, 1)
	c.IntMin("link_validation.external.concurrency", cfg.LinkValidation.External.Concurrency, 1)
	c.IntMin("content.summary_length", cfg.Content.SummaryLength, 1)
	c.IntMin("prefetch.delay", IntVal(cfg.Prefetch.Delay, 0), 0)
	c.IntMin("content_lint.rules.heading_max_length", cfg.ContentLint.Rules.HeadingMaxLength, 1)
	if scale := cfg.Theme.FontScale; scale != 0 {
		c.Check("theme.font_scale", strconv.FormatFloat(scale, 'f', -1, 64),
			scale >= MinFontScale && scale <= MaxFontScale,
			fmt.Sprintf("must be between %g and %g", MinFontScale, MaxFontScale))
	}
}

// --- Cross-field constraints ---

func validateInterdependencies(c *validate.Checker, cfg *SiteConfig) {
	c.LessOrEqual("toc.min_level", cfg.TOC.MinLevel, "toc.max_level", cfg.TOC.MaxLevel)
	c.LessOrEqual("markdown.toc.min_heading_level", cfg.Markdown.TOC.MinHeadingLevel,
		"markdown.toc.max_heading_level", cfg.Markdown.TOC.MaxHeadingLevel)
	c.Check("homepage.hero.image",
		"code and image are both set",
		cfg.Homepage.Hero.Code == nil || cfg.Homepage.Hero.Image == nil,
		"homepage.hero.code and homepage.hero.image are mutually exclusive; remove one")
	c.Check("deploy.cname", cfg.Deploy.CNAME,
		cfg.Deploy.CNAME == "" || IsBareHostname(cfg.Deploy.CNAME),
		"deploy.cname must be a bare domain such as docs.example.com (no scheme, path or port)")
}

// IsBareHostname reports whether s is a plain DNS name with at least two
// labels: letters, digits and hyphens only, each label 1 to 63 characters,
// no leading or trailing hyphen. A scheme, path, port or wildcard fails.
func IsBareHostname(s string) bool {
	if len(s) == 0 || len(s) > 253 {
		return false
	}
	labels := strings.Split(s, ".")
	if len(labels) < 2 {
		return false
	}
	for _, label := range labels {
		if len(label) == 0 || len(label) > 63 {
			return false
		}
		if label[0] == '-' || label[len(label)-1] == '-' {
			return false
		}
		for _, r := range label {
			isAlnum := (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9')
			if !isAlnum && r != '-' {
				return false
			}
		}
	}
	return true
}

// --- Per-collection, per-taxonomy, per-language checks ---

// sortFields are the keys collections.<name>.sort accepts (collection.SortPages).
var sortFields = []string{"date", "order", "title", "slug"}

// validateCollectionSort warns about a sort value that builds but does not
// sort as written: an unknown field sorts by title, and a direction other
// than asc or desc sorts ascending. A warning, not an error, so a site that
// has built with such a value keeps building.
func validateCollectionSort(w *validate.Checker, cfg *SiteConfig) {
	for name, col := range cfg.Collections {
		if col == nil || col.Sort == "" {
			continue
		}
		path := "collections." + name + ".sort"
		parts := strings.Fields(col.Sort)
		w.Check(path, col.Sort, len(parts) > 0 && slicesContains(sortFields, parts[0]),
			"sort field must be one of: date, order, title, slug; any other field sorts by title")
		if len(parts) > 1 {
			dir := strings.ToLower(parts[1])
			w.Check(path, col.Sort, dir == "asc" || dir == "desc",
				"sort direction must be asc or desc; any other direction sorts ascending")
		}
	}
}

func slicesContains(list []string, v string) bool {
	for _, s := range list {
		if s == v {
			return true
		}
	}
	return false
}

func validateCollections(c *validate.Checker, cfg *SiteConfig) {
	for name, col := range cfg.Collections {
		prefix := "collections." + name
		if col.Layout != "" {
			c.Check(prefix+".layout", col.Layout, engine.ValidateLayout(engine.LayoutType(col.Layout)),
				"must be one of: default, docs, splash, wide, full, centered, split, presentation, labs")
		}
		c.OneOf(prefix+".i18n_fallback", col.I18nFallback, []string{"default", "omit"})
		c.IntMin(prefix+".paginate", IntVal(col.Paginate, 0), 0)

		if col.Sidebar != nil {
			c.IntRange(prefix+".sidebar.max_depth", col.Sidebar.MaxDepth, 1, 10)
		}
		if col.TOC != nil {
			c.IntRange(prefix+".toc.depth", col.TOC.Depth, 1, 6)
		}

		if col.Versioning != nil {
			c.OneOf(prefix+".versioning.fallback", col.Versioning.Fallback, []string{"default", "omit"})
			for i, v := range col.Versioning.Versions {
				vp := fmt.Sprintf("%s.versioning.versions[%d]", prefix, i)
				c.OneOf(vp+".banner", string(v.Banner), []string{"none", "unmaintained", "unreleased"})
				c.OneOf(vp+".redirect", string(v.Redirect), []string{"same-page", "root"})
			}
		}
	}
	for name, tax := range cfg.Taxonomies {
		c.OneOf("taxonomies."+name+".undefined_tags", tax.UndefinedTags,
			[]string{"warn", "error", "ignore", "create"})
		c.IntMin("taxonomies."+name+".paginate_by", IntVal(tax.PaginateBy, 0), 0)
	}
	for code, lang := range cfg.I18n.Languages {
		c.OneOf("i18n.languages."+code+".dir", lang.Dir, []string{"ltr", "rtl"})
	}
}

// --- Slice element validation ---

func validateSliceElements(c *validate.Checker, cfg *SiteConfig, knownPlugins []string) {
	validFormats := []string{"jpeg", "jpg", "png", "webp", "avif"}
	for i, f := range cfg.Images.Formats {
		c.OneOf(fmt.Sprintf("images.formats[%d]", i), f, validFormats)
	}
	for i, w := range cfg.Images.Widths {
		if w < 1 {
			c.Check(fmt.Sprintf("images.widths[%d]", i), strconv.Itoa(w), false,
				"must be at least 1")
		}
	}
	if len(knownPlugins) > 0 {
		for i, name := range cfg.Plugins.Enabled {
			c.OneOf(fmt.Sprintf("plugins.enabled[%d]", i), name, knownPlugins)
		}
		for i, name := range cfg.Plugins.Disabled {
			c.OneOf(fmt.Sprintf("plugins.disabled[%d]", i), name, knownPlugins)
		}
	}
}
