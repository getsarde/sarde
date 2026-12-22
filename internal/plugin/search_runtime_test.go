package plugin

import (
	"os/exec"
	"testing"
)

// TestSearchRuntime runs the Node tests of the search runtime's tokenizer and
// ranking (testdata/search). The runtime is browser JavaScript with no Go
// counterpart, so this is where its behavior in each language is checked.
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
