---
title: Frontmatter
description: "Reference for every frontmatter field, its default, and how it is auto-inferred when omitted"
sidebar:
  order: 2
---

Frontmatter is optional metadata at the top of a Markdown file. Sarde uses it to control page titles, dates, sidebar ordering, layout, and more. Fields not provided are auto-inferred from the filename, content, or file metadata.

## Formats

Sarde supports three frontmatter formats. All three use the same field names.

:::tabs

== YAML

```yaml title="YAML (---)"
---
title: My Page
date: 2024-03-15
tags:
  - tutorial
---
```

== TOML

```toml title="TOML (+++)"
+++
title = "My Page"
date = 2024-03-15
tags = ["tutorial"]
+++
```

== JSON

```json title="JSON ({...})"
{
  "title": "My Page",
  "date": "2024-03-15",
  "tags": ["tutorial"]
}
```

:::

If a file has no frontmatter delimiters, the entire file is treated as Markdown content.

JSON frontmatter has no closing delimiter, so the parser finds the end of the block by matching braces. The match is string-aware: a `{` or `}` inside a quoted value does not affect the depth, so `"title": "Braces } inside { a string"` parses correctly.

If the opening brace is never balanced, the file is treated as content with no frontmatter rather than raising a parse error. A page whose title unexpectedly falls back to its filename, with the JSON visible in the rendered body, is the symptom of a missing closing brace.

## Core fields

| Key | Type | Default | Description |
|-----|------|---------|-------------|
| `title` | string | inferred | Page title. When not set, Sarde uses the first `# H1` heading, then the filename. |
| `slug` | string | inferred | Short name of the page: the value of `:slug` in a collection's [`permalink`](/reference/configuration/content/#collections) pattern, and a name `prev`, `next` and `nav.yaml` `page` can use. Without a permalink pattern, the URL comes from the filename and `slug` does not change it. Inferred from the filename with date and numeric prefixes stripped; an `_index.md` or `index.md` uses its folder name. |
| `date` | date | inferred | Publication date. Inferred from a `YYYY-MM-DD` filename prefix or the file modification time. |
| `updated` | date | inferred | Last modification date. Inferred from the file's last git commit, or its modification time, per [`build.last_updated`](/reference/configuration/build-and-output/#last-updated-strategy). Set it explicitly when a commit date would misrepresent the change (a formatting sweep, for example). |
| `publish_date` | date | - | Future publication date. Pages with a future `publish_date` are excluded unless `build.future` is enabled. |
| `expiry_date` | date | - | Expiration date. Pages past this date are excluded unless `build.expired` is enabled. |
| `aliases` | list of string | `[]` | Alternative URL paths that redirect to this page. |
| `layout` | string | - | Page layout. `default`, `docs`, `splash`, `wide`, `full`, `centered`, `split`, `presentation`, or `labs`. |
| `type` | string | - | Content type identifier. |
| `template` | string | - | Template override for rendering this page. |

### Date values

The four date fields accept a plain `YYYY-MM-DD` date, a full RFC 3339 timestamp, or `YYYY-MM-DD HH:MM:SS`:

```yaml
date: 2026-07-24
updated: 2026-07-24T10:30:00Z
```

An empty value means "not set" and is treated exactly like omitting the key, so a cleared date field does not fail the build:

```yaml
publish_date: ""
```

A value that is neither empty nor a recognized date is an error, and the build reports the offending file and value.

## Meta fields

| Key | Type | Default | Description |
|-----|------|---------|-------------|
| `draft` | bool | `false` | Mark the page as a draft. Drafts are excluded from builds unless `build.drafts` is enabled. |
| `description` | string | inferred | Page description for meta tags and feeds. Auto-derived from the first prose paragraph (truncated to 160 characters) if not set; code fences, directive blocks (including nested ones), and lines that hold only images are skipped, and an image inside the paragraph is dropped. The paragraph is reduced to plain text: `**bold**` gives `bold`, `` `code` `` gives `code`, and a link keeps its text. An inferred description is used for meta tags, search, and listings, but is not shown under the page title. |
| `image` | string | - | Featured image path for social cards, Open Graph tags, blog covers, and list cards. A relative path, such as `cover.jpg`, is read from the page's folder. |
| `summary` | string | inferred | Page summary. Falls back to `description`, then to the first paragraph truncated to [`content.summary_length`](/reference/configuration/content/#content) words. |
| `render` | bool | - | Whether to render this page. Treated as `true` when unset. Set to `false` to process the page in the content pipeline without generating an output file. |
| `pagefind` | bool | - | Include this page in the search index. Treated as `true` when unset. |
| `search_weight` | number | `1` | How much the page counts in search results. Below `1` lists it lower, above `1` higher. Must be above `0`. See [Search](/guides/search/#ranking-a-page-lower-or-higher). |
| `keywords` | string[] | - | Words that search finds the page by and that its text does not have. They are not shown on the page. See [Search](/guides/search/#finding-a-page-by-words-it-does-not-contain). |
| `featured` | bool | `false` | List the post in the Featured section above the posts on the default blog list (the `blog/list` template). |
| `robots` | string | - | Value for the page's `<meta name="robots">` tag, e.g. `noindex` or `noindex,nofollow`. When unset, no robots meta is emitted, except on pagination pages beyond page 1, which default to `noindex,follow`. |
| `show_updated` | bool | - | Show the "last updated" date on this page. Set to `false` to hide it. This gates display only: the timestamp is still resolved, so sitemap `lastmod`, SEO `dateModified`, and feed timestamps stay correct. |
| `edit_url` | bool or string | - | Controls the "Edit this page" link. `false` hides it. `true` uses the site-wide [`site.edit_url`](/reference/configuration/site-and-branding/#site). A string provides a custom URL for this page. |

## Sidebar fields

Nested under the `sidebar` key.

| Key | Type | Default | Description |
|-----|------|---------|-------------|
| `order` | int | inferred | Sort order in the sidebar. Inferred from a numeric filename prefix (e.g., `03-setup.md` sets order to 3). Lower values appear first. |
| `label` | string | - | Override the display label in the sidebar. Defaults to the page title. |
| `hidden` | bool | `false` | Hide this page from the sidebar. The page is still accessible via its URL. |
| `badge` | string or object | - | Badge displayed next to the sidebar entry. In a section's `_index.md`, it shows on the section's group row. See [badge formats](#sidebar-badge) below. |
| `icon` | string | - | Icon displayed next to the sidebar entry. |
| `attrs` | map | - | Custom HTML attributes added to the sidebar link element. |

### Sidebar badge

The `sidebar.badge` field accepts two forms.

**String form** (defaults to the `default` variant):

```yaml
sidebar:
  badge: "New"
```

**Object form** (specify variant explicitly):

```yaml
sidebar:
  badge:
    text: "Deprecated"
    variant: danger
```

| Variant | Description |
|---------|-------------|
| `default` | Neutral styling. |
| `note` | Informational. |
| `tip` | Positive/helpful. |
| `success` | Success state. |
| `caution` | Warning state. |
| `danger` | Critical/breaking. |

Legacy color aliases are supported: `green` maps to `tip`, `amber` maps to `caution`, `red` maps to `danger`.

## Table of contents fields

Nested under the `toc` key. Accepts either a boolean or an object.

**Disable the TOC** for a single page:

```yaml
toc: false
```

**Configure per-page TOC levels:**

```yaml
toc:
  enabled: true
  min_level: 2
  max_level: 3
```

| Key | Type | Default | Description |
|-----|------|---------|-------------|
| `enabled` | bool | - | Show or hide the table of contents. Inherits from the site-level [`toc.enabled`](/reference/configuration/theme-and-appearance/#toc) setting. |
| `min_level` | int | - | Minimum heading level to include. Range: 1-6. Must be &le; `max_level`. |
| `max_level` | int | - | Maximum heading level to include. Range: 1-6. |

## Navigation fields

| Key | Type | Default | Description |
|-----|------|---------|-------------|
| `prev` | bool, string, or object | - | Override the previous page link. `false` hides it. A string specifies a page slug. An object provides a custom `link`, a site path or a full URL, and `label`. |
| `next` | bool, string, or object | - | Override the next page link. Same forms as `prev`. |

```yaml
prev: false
next:
  link: /docs/guides/code-blocks
  label: "Code Blocks"
```

Disable the previous link:

```yaml
prev: false
```

Link by slug:

```yaml
prev: "getting-started"
```

Custom link and label:

```yaml
next:
  link: /docs/guides/code-blocks
  label: "Code Blocks"
```

## Taxonomy fields

| Key | Type | Default | Description |
|-----|------|---------|-------------|
| `tags` | list of string | `[]` | Tags assigned to the page. |
| `categories` | list of string | `[]` | Categories assigned to the page. The default theme does not render category listing pages. |
| `show_tags` | bool | - | Show or hide taxonomy terms on this page. Inherits from the taxonomy configuration. |

```yaml
tags:
  - tutorial
  - deployment
categories:
  - guides
```

## Page-level fields

| Key | Type | Default | Description |
|-----|------|---------|-------------|
| `transparent` | bool | `false` | Mark this section as transparent. Transparent sections do not appear as a level in the sidebar tree; their children are promoted one level up. |
| `tabs` | bool | - | On a docs collection's root `_index.md`, `false` turns the [tab bar](/guides/tabbed-navigation/) off. `tabs: true` in `sarde.yaml` takes precedence. |
| `icon` | string | - | Lucide icon name for the tab tile, on the `_index.md` of a top-level section in a tabbed docs collection. Distinct from `sidebar.icon`, which controls the sidebar entry. |
| `head` | list | `[]` | Custom HTML tags injected into the page's `<head>`. |
| `banner` | object | - | Per-page announcement banner. See [`banner`](#banner) below. |
| `og_card` | object | - | Per-page social card overrides. See [`og_card`](#og-card) below. |
| `hero` | object | - | Hero section for splash layout pages. See [`hero`](#hero) below. |
| `cascade` | map | - | Arbitrary key-value pairs propagated to all descendant pages in the section tree. |
| `params` | map | - | Arbitrary user-defined data accessible in templates via `.Params`. |
| `learning_objectives` | list | `[]` | List of objectives rendered as a highlighted callout at the top of the page. Used by the [labs collection](/teaching/labs/). |

### `banner`

Per-page announcement banner displayed at the top of the content area.

| Key | Type | Default | Description |
|-----|------|---------|-------------|
| `content` | string | - | Banner message text. |
| `variant` | string | `"note"` | Banner style. `note`, `tip`, `caution`, or `danger`. |
| `icon` | string | - | Lucide icon name. Overrides the variant's default icon. |

```yaml
banner:
  content: "This page is under construction"
  variant: caution
  icon: construction
```

### `og_card`

Per-page overrides for the generated [social card](/plugins/social-cards#per-page-overrides). Scope is colors and toggles only; the card text always comes from the page's title and description. Empty fields fall back to the `social_cards` plugin config.

| Key | Type | Default | Description |
|-----|------|---------|-------------|
| `bg_color` | string | - | Card background as a hex color. |
| `accent_color` | string | - | Accent color for the strip and branding. |
| `accent_color_2` | string | - | Second accent color, turning the accent strip into a gradient. |
| `text_color` | string | - | Title and description color. |
| `hide_watermark` | bool | `false` | Hide the watermark on this page's card. |
| `hide_logo` | bool | `false` | Hide the logo mark on this page's card. |

```yaml
og_card:
  bg_color: "#0d1117"
  accent_color: "#58a6ff"
  hide_watermark: true
```

### `hero`

Hero section configuration for pages using the `splash` layout. The default theme does not render per-page hero frontmatter. Use `homepage.hero` in `sarde.yaml` to configure the homepage hero instead.

| Key | Type | Default | Description |
|-----|------|---------|-------------|
| `title` | string | - | Hero heading text. |
| `tagline` | string | - | Hero subheading text. |
| `image` | object | - | Hero image. Has `src`, `light`, `dark`, and `alt` fields. |
| `actions` | list | - | Call-to-action buttons. |

Each entry in `hero.actions`:

| Key | Type | Default | Description |
|-----|------|---------|-------------|
| `text` | string | - | Button label text. |
| `link` | string | - | Button URL. |
| `variant` | string | - | Button style variant. |
| `icon` | string | - | Icon displayed in the button. |
| `attrs` | map | - | Custom HTML attributes. Event handler attributes (`on*`) are stripped for security. |

```yaml
hero:
  title: Welcome
  tagline: A fast documentation site
  image:
    light: /images/hero-light.svg
    dark: /images/hero-dark.svg
    alt: "Illustration"
  actions:
    - text: Get Started
      link: /docs/start-here/getting-started
      variant: primary
```

### `head`

Each entry in the `head` list injects a tag into the page's `<head>` element.

| Key | Type | Default | Description |
|-----|------|---------|-------------|
| `tag` | string | - | HTML tag name. Allowed values: `meta`, `link`, `script`, `style`, `noscript`, `base`. |
| `attrs` | map | - | Tag attributes as key-value pairs. |
| `content` | string | - | Tag inner content. |

```yaml
head:
  - tag: meta
    attrs:
      name: robots
      content: noindex
```

### `cascade`

A map of values that every page below a section inherits. Add `cascade` to a section's `_index.md`. A page keeps any value it sets itself, and a nearer section's value wins over an outer section's.

```yaml title="content/courses/web/_index.md"
cascade:
  banner:
    content: This course runs in the fall term.
  params:
    author: Web Team
```

Each language and docs version inherits from its own `_index.md` files: `content/fr/courses/web/_index.md` cascades to the French pages, and a `v1/` folder's `_index.md` to the v1 pages. When a folder has no `_index.md` in a page's language, the page inherits the default language's cascade for that folder, from the same version. Versions never inherit from each other. `draft` is not inherited; set it on each page.

### `params`

A map of arbitrary user-defined data. Access values in templates via `.Params.key_name`. Unlike standard frontmatter fields, keys in `params` are not validated and do not produce unknown-key warnings.

```yaml
params:
  difficulty: intermediate
  estimated_time: 15
```

## Auto-inference rules

Sarde fills in missing frontmatter fields automatically. Frontmatter values always take priority. Inference only applies when a field is empty or unset.

| Field | Inference chain |
|-------|----------------|
| `title` | Frontmatter, then first `# H1` heading in content, then filename title-cased |
| `slug` | Frontmatter, then date-prefix remainder, then numeric-prefix remainder, then parent directory name (for `_index.md`), then filename slugified |
| `date` | Frontmatter, then `YYYY-MM-DD` filename prefix, then file modification time |
| `updated` | Frontmatter, then git commit date or file modification time (per [`build.last_updated`](/reference/configuration/build-and-output/#build) strategy) |
| `sidebar.order` | Frontmatter, then numeric filename prefix |
| `description` | Frontmatter, then first prose paragraph of content (as plain text, truncated to 160 characters; code fences, directive blocks, and image-only lines are skipped) |
| `summary` | Frontmatter, then `description`, then first prose paragraph (truncated to [`content.summary_length`](/reference/configuration/content/#content) words; same skipping) |

### Filename patterns

Sarde parses filenames to extract dates, ordering, and slugs.

**Date prefix** (`YYYY-MM-DD-slug.md`):

```
2024-03-15-hello-world.md
```

Infers `date: 2024-03-15` and `slug: hello-world`. The URL ends in `/hello-world/`.

**Numeric prefix** (`NN-slug.md` or `NN_slug.md`):

```
03-advanced-topics.md
```

Infers `sidebar.order: 3` and `slug: advanced-topics`.

**Combined date and numeric prefix**:

```
2024-01-15-01-intro.md
```

Infers `date: 2024-01-15`, `sidebar.order: 1`, and `slug: intro`.

A filename made only of characters outside the Latin alphabet, such as `日本語.md`, has no slug to strip down to. Its slug and URL segment use the first 8 hex characters of a hash of the name instead: `/blog/a1b2c3d4/`. For a readable URL, name the file in Latin characters, or set `slug` in frontmatter and give the collection a `permalink` pattern with `:slug`.

Two posts in one folder whose names differ only by the date, such as `2025-01-10-recap.md` and `2026-01-10-recap.md`, resolve to the same URL. The build warns about the collision and keeps the first. Rename one, or give the collection a `permalink` pattern with `:year`.

**Index files** (`_index.md` or `index.md`):

The slug is derived from the parent directory name. For example, `docs/_index.md` produces the slug `docs`.

### Derived page metadata

These values are computed from the page content and are available in templates. They are not frontmatter fields and cannot be set manually.

| Field | Description |
|-------|-------------|
| `word_count` | Number of words in the content. |
| `reading_time` | Estimated reading time in minutes (words / 200, minimum 1). |

## Per-collection schema

Define a frontmatter schema for a collection by creating a `config.yaml` file in the collection directory.

`content/docs/config.yaml`

```yaml
frontmatter_schema:
  fields:
    difficulty:
      type: enum
      label: Difficulty
      required: true
      options:
        - beginner
        - intermediate
        - advanced
    estimated_time:
      type: int
      label: "Estimated time (minutes)"
      min: 1
      max: 120
```

### `FieldDef` options

| Key | Type | Default | Description |
|-----|------|---------|-------------|
| `type` | string | - | Field type. `string`, `int`, `float`, `bool`, `date`, `list`, or `enum`. Aliases: `text`/`textarea`/`color`/`image`/`url` for string, `number` for int, `toggle` for bool, `tags` for list, `select`/`radio` for enum. |
| `label` | string | - | Display label for editor UI. |
| `required` | bool | `false` | Produce a validation error if this field is missing. |
| `default` | any | - | Default value applied when the field is absent from frontmatter. |
| `min` | float | - | Minimum numeric value. |
| `max` | float | - | Maximum numeric value. |
| `max_length` | int | - | Maximum string length (in bytes). |
| `options` | list of string | - | Valid values for `enum` type fields. |

Schema validation produces warnings. It never blocks the build.

## Validation

Sarde validates built-in frontmatter fields automatically, independent of per-collection schemas. Validation issues are reported as warnings.

| Rule | Severity |
|------|----------|
| `title` must not be empty after inference (frontmatter, first `# H1`, filename) | error |
| `toc.min_level` and `toc.max_level` must be 1-6 | warning |
| `toc.min_level` must be &le; `toc.max_level` | warning |
| `sidebar.order` must be &ge; 0 | warning |
| `sidebar.badge.variant` must be one of: `default`, `note`, `tip`, `success`, `caution`, `danger` | warning |
| `layout` must be one of: `default`, `docs`, `splash`, `wide`, `full`, `centered`, `split`, `presentation` | warning |
| `slug` cannot be whitespace-only | warning |
| `head[].tag` must be one of: `meta`, `link`, `script`, `style`, `noscript`, `base` | warning |
| Unknown frontmatter keys produce a warning | warning |

Keys inside `cascade`, `params`, custom schema fields, and configured taxonomy names are excluded from unknown-key detection.
