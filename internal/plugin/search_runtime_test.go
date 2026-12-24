package plugin

import (
	"os/exec"
	"testing"
)

// TestSearchRuntime runs the Node tests of the search files in search_assets
// (testdata/search): that the copies of the lantern-search library and its
// stemmer modules load, and that they answer the calls static-search.js
// makes. The library's own repository has the tests of its behavior in each
// language.
func TestSearchRuntime(t *testing.T) {
	node, err := exec.LookPath("node")
	if err != nil {
		t.Skip("node is not installed")
	}
	out, err := exec.Command(node, "--test", "testdata/search/runtime.test.mjs").CombinedOutput()
	if err != nil {
		t.Fatalf("node --test testdata/search/runtime.test.mjs: %v\n%s", err, out)
	}
}
