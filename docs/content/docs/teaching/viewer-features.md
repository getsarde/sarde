---
title: Viewer Features
description: "Navigation, themes, search, bookmarks, laser pointer, and keyboard shortcuts"
sidebar:
  order: 4
---

The SlideViewer is the client-side runtime that turns rendered HTML into an interactive slide presentation. It is injected by the [`slideviewer` plugin](/plugins/slideviewer/) on pages with the `presentation` layout.

## Navigation

Navigate between slides using the toolbar buttons or keyboard:

| Action | Keyboard |
|--------|----------|
| Next slide | `Arrow Right`, `Page Down`, `Space`, `Enter` |
| Previous slide | `Arrow Left`, `Page Up`, `Backspace` |
| Slide overview (first slide) | `Home` |
| Last slide | `End` |
| Go to slide N | `G`, then type the number |

After you select a toolbar button, `Space` and `Enter` press that button again. Use the arrow keys or `Page Up` and `Page Down` to change slides from there.

Select the slide counter in the toolbar to type a slide number directly.

On a page in a right-to-left language, the deck runs right to left: `Arrow Left` moves forward and `Arrow Right` moves back.

## Slide overview

Press the grid button or `Home` to show a thumbnail overview of all slides. Click any thumbnail to jump to that slide.

## Table of contents

A collapsible sidebar on the left lists every slide by its first heading. The active slide is highlighted. Click any entry to jump to that slide.

The TOC updates automatically when switching between slide mode and reading mode.

## Search

Press `/` or `F` to open the search modal. Type a keyword to filter slides by content. Results show the slide number and a text snippet with the match highlighted.

The sidebar also has a quick-filter input that narrows the TOC entries.

## Reading mode

Toggle reading mode with the book icon in the toolbar. Reading mode replaces paginated slides with a single scrollable view of all content, similar to a normal documentation page. A progress bar tracks scroll position.

Reading mode keeps the TOC sidebar, themes, and search functional.

## Themes

Six color themes are available, each with light and dark variants:

| Theme | Key colors |
|-------|------------|
| Default | Neutral grays |
| Dracula | Purple/pink on dark |
| GitHub | Blue accents |
| Discord | Blurple/dark |
| One Dark | Atom editor palette |
| Ocean | Teal/sea green |

Press `T` to cycle through themes. The theme dropdown in the toolbar shows all options. A separate light/dark toggle switches the active theme's variant.

Theme and light/dark preferences are saved to `localStorage` and persist across sessions.

## Bookmarks

Press `B` to bookmark the current slide. A star icon appears on bookmarked slides in both the toolbar and the TOC sidebar. Press `Shift+B` to open the bookmarks panel, which lists all starred slides.

Bookmarks are stored per-URL in `localStorage` and persist across browser sessions.

## Font scaling

The `+`/`-` buttons in the toolbar adjust slide text from 60% to 500% of the base size. Double-click the `-` button to reset to 100%. The setting is saved to `localStorage`.

## Laser pointer

Press `L` to activate the laser pointer overlay. Draw annotations directly on slides:

| Tool | Description |
|------|-------------|
| Freehand | Draw with the cursor |
| Circle | Click and drag |
| Rectangle | Click and drag |
| Line | Click and drag |

While the laser pointer is active, press `S` to open its settings modal. Configure color, thickness, fade duration, and reverse-fade behavior. Settings are saved to `localStorage`.

## Fullscreen

Use the fullscreen button in the toolbar to enter or leave fullscreen mode. The viewer exits fullscreen when closing the presentation.

## Keyboard shortcuts

Press `?` to show the full keyboard shortcuts modal.

| Key | Action |
|-----|--------|
| `Arrow Left/Right` | Previous / Next slide (swapped in a right-to-left deck) |
| `Page Up/Down` | Previous / Next slide |
| `Space`, `Enter` | Next slide |
| `Backspace` | Previous slide |
| `Home` / `End` | Slide overview / Last slide |
| `G` | Go to slide number |
| `/`, `F` | Open search |
| `L` | Toggle laser pointer |
| `S` | Laser pointer settings, while the pointer is active |
| `B` | Toggle bookmark on current slide |
| `Shift+B` | Toggle bookmark panel |
| `T` | Cycle theme |
| `?` | Show keyboard shortcuts |
| `Escape` | Close viewer / Close open modal |

## Standalone vs modal mode

The viewer operates in two modes depending on context:

| | Standalone | Modal |
|---|-----------|-------|
| **Used in** | Slides collection pages, `layout: presentation` pages | Docs/courses pages with an optional "Start Slideshow" button |
| **Opens** | Automatically on page load | On button click |
| **Close behavior** | Navigates back to the gallery/section | Hides the overlay |
| **Fullscreen** | Manual (toolbar button) | Auto-requested on open |

Standalone mode reads `data-standalone="true"` and `data-exit-url` from the viewer container. These are set by the theme's presentation templates.
