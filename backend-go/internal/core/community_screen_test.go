package core_test

import (
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"

	"github.com/arkive-games/arkive/backend-go/internal/core"
	"github.com/arkive-games/arkive/backend-go/internal/platform/config"
)

func TestForumCommentScreening(t *testing.T) {
	var calls atomic.Int32
	started, release := make(chan struct{}, 1), make(chan struct{})
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var request struct {
			Request, Policy string
			Items           []struct{ Text, Type string }
		}
		if json.NewDecoder(r.Body).Decode(&request) != nil || len(request.Items) != 1 || request.Items[0].Type != "text" {
			t.Error("unexpected manifest")
			return
		}
		calls.Add(1)
		verdict := "safe"
		switch request.Items[0].Text {
		case "Manual fixture":
			verdict = "review"
		case "Delayed fixture":
			started <- struct{}{}
			select {
			case <-release:
			case <-r.Context().Done():
				return
			}
		case "Unavailable fixture":
			http.Error(w, "unavailable", 503)
			return
		}
		fmt.Fprintf(w, `{"request":%q,"policy":%q,"results":[{"index":0,"verdict":%q}]}`, request.Request, request.Policy, verdict)
	}))
	defer server.Close()
	var cfg config.Config
	h := newHarnessWith(t, func(c *config.Config) {
		c.ForumCommentScreening = true
		c.ForumCommentScreeningPort = server.Listener.Addr().(*net.TCPAddr).Port
		cfg = *c
	}, nil)
	a := h.registerAndLogin("author", "author@example.test", "synthetic-password")
	post := h.mustCreatePost(a, simplePost())
	if _, err := h.pool.Exec(t.Context(), `UPDATE core.users SET is_verified=true,created_at=now()-interval '8 days' WHERE name='author'`); err != nil {
		t.Fatal(err)
	}
	root := h.mustComment(a, post, "Public fixture", nil)
	id := root["id"].(string)
	checkBody := func(want string) {
		t.Helper()
		list := h.comments(post)
		if len(list) == 0 || list[0].(map[string]any)["body"] != want {
			t.Fatalf("public thread: %#v", list)
		}
	}
	checkBody("Public fixture")
	h.mustComment(a, post, "Reply fixture", id)
	if list := h.comments(post); len(list) != 2 {
		t.Fatalf("safe reply missing: %#v", list)
	}
	edit := func(body string) response {
		return h.do("PATCH", "/forum/comments/"+id, map[string]any{"body": body}, withBearer(a))
	}
	for _, body := range []string{"Manual fixture", "Manual fixture", "https://invalid.example", "Unavailable fixture"} {
		if r := edit(body); r.status != 200 {
			t.Fatalf("edit: %d %s", r.status, r.body)
		}
		checkBody("Public fixture")
	}
	delayed := make(chan response, 1)
	go func() { delayed <- edit("Delayed fixture") }()
	select {
	case <-started:
	case <-time.After(3 * time.Second):
		t.Fatal("check did not start")
	}
	if r := edit("Latest fixture"); r.status != 200 {
		t.Fatalf("edit: %d %s", r.status, r.body)
	}
	close(release)
	if r := <-delayed; r.status != 200 {
		t.Fatal(r.status)
	}
	checkBody("Latest fixture")
	var safe, manual, review, stale, unavailable, credits int
	err := h.pool.QueryRow(t.Context(), `SELECT count(*) FILTER(WHERE outcome='safe'),count(*) FILTER(WHERE outcome='manual'),count(*) FILTER(WHERE outcome='review'),count(*) FILTER(WHERE outcome='stale'),count(*) FILTER(WHERE outcome='unavailable'),(SELECT count(*) FROM core.moderation_credits) FROM core.community_screenings`).Scan(&safe, &manual, &review, &stale, &unavailable, &credits)
	if err != nil || safe != 3 || manual != 1 || review != 1 || stale != 1 || unavailable != 1 || credits != 0 || calls.Load() != 6 {
		t.Fatalf("safe=%d manual=%d review=%d stale=%d unavailable=%d credits=%d calls=%d: %v", safe, manual, review, stale, unavailable, credits, calls.Load(), err)
	}
	cfg.ForumCommentScreening = false
	h.router = mountHarnessRouter(t, core.New(core.WithBlobStore(h.blobs), core.WithMailer(h.mailer)), cfg, h.pool)
	if r := edit("Legacy fixture"); r.status != 200 {
		t.Fatal(r.status)
	}
	checkBody("Legacy fixture")
	cfg.ForumCommentScreening = true
	h.router = mountHarnessRouter(t, core.New(core.WithBlobStore(h.blobs), core.WithMailer(h.mailer)), cfg, h.pool)
	if r := edit("Unavailable fixture"); r.status != 200 {
		t.Fatal(r.status)
	}
	checkBody("Legacy fixture")
}
