package screening

import (
	"context"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestEveryInputNeedsAnExplicitVerdict(t *testing.T) {
	items := []Item{{Type: "text", Text: "Synthetic"}, {Type: "image/png", Image: []byte{1}}, {Type: "image/jpeg", Image: []byte{2}}}
	for _, tc := range []struct{ name, results, want string }{
		{"all safe", `[{"index":2,"verdict":"safe"},{"index":0,"verdict":"safe"},{"index":1,"verdict":"safe"}]`, "safe"},
		{"one unsafe", `[{"index":0,"verdict":"safe"},{"index":1,"verdict":"safe"},{"index":2,"verdict":"unsafe"}]`, "review"},
		{"one missing", `[{"index":1,"verdict":"safe"},{"index":0,"verdict":"safe"}]`, "incomplete"},
		{"duplicate index", `[{"index":0,"verdict":"safe"},{"index":1,"verdict":"safe"},{"index":1,"verdict":"safe"}]`, "incomplete"},
		{"duplicate verdict", `[{"index":0,"verdict":"unsafe","verdict":"safe"},{"index":1,"verdict":"safe"},{"index":2,"verdict":"safe"}]`, "incomplete"},
		{"trailing JSON", `[]}{}`, "incomplete"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				var in request
				if json.NewDecoder(r.Body).Decode(&in) != nil || len(in.Items) != 3 || in.Policy != Policy || r.URL.Path != "/v1/screen" || r.Header.Get("Cache-Control") != "no-store" {
					t.Error("unexpected request")
					return
				}
				fmt.Fprintf(w, `{"request":%q,"policy":%q,"results":%s}`, in.Request, Policy, tc.results)
			}))
			defer s.Close()
			if got := New(s.Listener.Addr().(*net.TCPAddr).Port).Check(context.Background(), items); got != tc.want {
				t.Fatalf("got %s want %s", got, tc.want)
			}
		})
	}
}

func TestMalformedReceiptsCannotPublish(t *testing.T) {
	for _, body := range []string{`{"request":"stale","policy":"x","results":[{"index":0,"verdict":"safe"}]}`, strings.Repeat("x", 8193), `null`} {
		s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { fmt.Fprint(w, body) }))
		got := New(s.Listener.Addr().(*net.TCPAddr).Port).Check(context.Background(), []Item{{Type: "text", Text: "Synthetic"}})
		s.Close()
		if got != "incomplete" {
			t.Fatal(got)
		}
	}
}
