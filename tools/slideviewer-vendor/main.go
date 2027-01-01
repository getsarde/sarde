// Command slideviewer-vendor copies the SlideViewer bundle from a checkout of
// the slide-viewer repo into the slideviewer plugin, and records the version
// it was copied from.
//
// Build the bundle in the slide-viewer repo first (node build/bundle.mjs),
// then run from the Sarde repo root:
//
//	go run ./tools/slideviewer-vendor [-from ../slide-viewer]
package main

import (
	"flag"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
)

const pluginDir = "internal/plugin/slideviewer"

func main() {
	from := flag.String("from", filepath.Join("..", "slide-viewer"), "path to the slide-viewer checkout")
	flag.Parse()
	if err := run(*from); err != nil {
		fmt.Fprintln(os.Stderr, "slideviewer-vendor:", err)
		os.Exit(1)
	}
}

func run(from string) error {
	if _, err := os.Stat(pluginDir); err != nil {
		return fmt.Errorf("run from the Sarde repo root: %w", err)
	}
	// A tag when the checkout is on one, else the nearest tag and the commit.
	// "-dirty" marks a bundle that no commit of the repo has.
	out, err := exec.Command("git", "-C", from, "describe", "--tags", "--always", "--dirty").Output()
	if err != nil {
		return fmt.Errorf("reading the version of %s: %w", from, err)
	}
	version := strings.TrimSpace(string(out))

	for _, name := range []string{"slideviewer.js", "slideviewer.css"} {
		data, err := os.ReadFile(filepath.Join(from, "dist", name))
		if err != nil {
			return err
		}
		if err := os.WriteFile(filepath.Join(pluginDir, "assets", name), data, 0o644); err != nil {
			return err
		}
	}
	if err := os.WriteFile(filepath.Join(pluginDir, "VERSION"), []byte(version+"\n"), 0o644); err != nil {
		return err
	}
	fmt.Println("copied SlideViewer", version)
	return nil
}
