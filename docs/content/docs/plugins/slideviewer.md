---
title: SlideViewer
description: "Show pages with the presentation layout as interactive slide decks"
sidebar:
  order: 44
---

SlideViewer turns every page that uses the `presentation` layout into a full-screen slide deck with navigation, search, themes, bookmarks, and a laser pointer. Enabled by default, but its files are only loaded on presentation pages.

[Viewer Features](/teaching/viewer-features/) describes what readers can do in a deck. [Slides Collection](/teaching/slides-collection/) shows how to write one.

## Configuration

`sarde.yaml`
```yaml
plugins:
  config:
    slideviewer:
      always: false
```

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `always` | Boolean | `false` | Load the SlideViewer script and stylesheet on every page, regardless of layout. |

Set `always: true` when a custom template includes the viewer's markup on pages with another layout.

## Enabling on a site with its own plugin list

`plugins.enabled` replaces the default list. A site that sets it must name `slideviewer` for its decks to work:

```yaml
plugins:
  enabled:
    - search
    - seo
    - slideviewer
```

When a site has presentation pages and the plugin is missing from the list, the build reports a warning and the decks show as plain pages.

## How it works

A page gets the viewer when its resolved layout is `presentation`, which happens in any of these cases:

- The page is a deck in a [slides collection](/teaching/slides-collection/).
- The page sets `layout: presentation` in frontmatter.
- A section's `_index.md` sets it for its pages with `cascade: { layout: presentation }`.

The build writes one script and one stylesheet to `assets/vendor/slideviewer/`. Each file name contains a hash of the content, so browsers load the new files after a Sarde update changes them.

The viewer's buttons and dialogs come from the theme partial `slide-viewer-shell.html`, which a site can [override](/teaching/presentation-layout/#template-overrides). The script finds them by element ID, so keep the IDs in a custom version.

## Disabling SlideViewer

Add the plugin to `plugins.disabled`:

```yaml
plugins:
  disabled:
    - slideviewer
```

Presentation pages keep the presentation layout, without the site header and sidebar, and show their content as one readable page.

## Replacing the external plugin

SlideViewer was an external plugin in earlier versions of Sarde. A site that still has a `plugins/slideviewer/` folder gets a build warning, and Sarde uses the built-in viewer instead of that copy. Delete the folder to clear the warning. If the site sets `plugins.enabled`, also add `slideviewer` to that list. Settings under `plugins.config.slideviewer` keep working.
