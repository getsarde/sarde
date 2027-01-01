package build

import (
	"strings"
	"testing"

	"github.com/getsarde/sarde/internal/config"
)

// TestBuild_SearchCredit: the browser is told to leave the name of the search
// library out of the modal only when search.credit is false. The text around
// the name is sent with the other strings.
func TestBuild_SearchCredit(t *testing.T) {
	off := false
	for name, credit := range map[string]*bool{"default": nil, "off": &off} {
		t.Run(name, func(t *testing.T) {
			cfg := config.Defaults()
			cfg.Plugins.Enabled = []string{"search"}
			if credit != nil {
				cfg.Search.Credit = credit
			}
			_, homeHTML, _ := buildSearchSite(t, cfg)

			if got, want := strings.Contains(homeHTML, `"credit":false`), credit != nil; got != want {
				t.Errorf("the config for the browser turns the name off: %v, want %v", got, want)
			}
			if !strings.Contains(homeHTML, `"searchBy":"Search by {name}"`) {
				t.Error("the text around the name is not sent")
			}
		})
	}
}
