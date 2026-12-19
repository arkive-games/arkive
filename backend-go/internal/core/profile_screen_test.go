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

func TestProfileScreeningSwitches(t *testing.T) {
	var cfg config.Config
	h := newHarnessWith(t, func(c *config.Config) { c.ProfileScreening = true; c.ProfileScreeningPort = 0; cfg = *c }, nil)
	a := h.registerAndLogin("author", "author@example.test", "synthetic-password")
	if _, err := h.pool.Exec(t.Context(), `UPDATE core.users SET is_verified=true,created_at=now()-interval '8 days' WHERE name='author'; INSERT INTO core.moderation_trust(user_id,tier) SELECT id,'trusted' FROM core.users WHERE name='author'`); err != nil {
		t.Fatal(err)
	}
	edit := func(name string) string {
		t.Helper()
		r := h.do("PATCH", "/users/me", map[string]any{"name": name}, withBearer(a))
		if r.status != 200 {
			t.Fatal(r.status)
		}
		return r.data(t)["name"].(string)
	}
	if edit("Held") != "author" {
		t.Fatal("missing service published a trusted edit")
	}
	if r := h.uploadFileAs("/users/me/avatar", "synthetic.png", "", pngFixture(t, 64, 64, 9), withBearer(a)); r.status != 200 || !isPreset(avatarURLOf(t, r)) {
		t.Fatal("missing service published an upload")
	}
	cfg.ProfileScreening = false
	h.router = mountHarnessRouter(t, core.New(core.WithBlobStore(h.blobs), core.WithMailer(h.mailer)), cfg, h.pool)
	if edit("Legacy publication") != "Legacy publication" {
		t.Fatal("disabled switch did not restore trusted policy")
	}
	cfg.ProfileScreening = true
	h.router = mountHarnessRouter(t, core.New(core.WithBlobStore(h.blobs), core.WithMailer(h.mailer)), cfg, h.pool)
	var queued, checks int
	if err := h.pool.QueryRow(t.Context(), `SELECT count(*),(SELECT count(*) FROM core.profile_screenings) FROM core.content_units WHERE state='pending' AND fields ? 'avatarKey'`).Scan(&queued, &checks); err != nil || queued != 1 || checks != 2 {
		t.Fatalf("queue %d screenings %d: %v", queued, checks, err)
	}
	if _, err := h.pool.Exec(t.Context(), `UPDATE core.moderation_trust SET tier='restricted',administrator_hold='Synthetic hold'`); err != nil {
		t.Fatal(err)
	}
	if edit("Restricted candidate") != "Legacy publication" {
		t.Fatal("restricted account published")
	}
	var manual int
	if err := h.pool.QueryRow(t.Context(), `SELECT count(*) FROM core.profile_screenings WHERE outcome='manual'`).Scan(&manual); err != nil || manual != 1 {
		t.Fatalf("manual %d: %v", manual, err)
	}
}

func TestProfileScreening(t *testing.T) {
	var mode atomic.Int32
	started, release := make(chan struct{}, 2), make(chan struct{}, 2)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			Request, Policy string
			Items           []struct {
				Type, Text string
				Image      []byte
			}
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil || len(req.Items) != 1 {
			t.Error("unexpected check request")
			return
		}
		verdict := "safe"
		switch mode.Load() {
		case 1:
			verdict = "unsafe"
		case 2:
			http.Error(w, "unavailable", 503)
			return
		case 3:
			started <- struct{}{}
			select {
			case <-release:
			case <-r.Context().Done():
				return
			}
		case 4:
			<-r.Context().Done()
			return
		}
		if req.Items[0].Type != "text" && len(req.Items[0].Image) == 0 {
			t.Error("missing normalized image")
		}
		fmt.Fprintf(w, `{"request":%q,"policy":%q,"results":[{"index":0,"verdict":%q}]}`, req.Request, req.Policy, verdict)
	}))
	defer server.Close()
	h := newHarnessWith(t, func(c *config.Config) {
		c.ProfileScreening = true
		c.ProfileScreeningPort = server.Listener.Addr().(*net.TCPAddr).Port
	}, nil)
	admin := h.registerAndLogin("reviewer", "reviewer@example.test", "synthetic-password")
	h.promoteToSiteAdmin(admin)
	author := h.registerAndLogin("author", "author@example.test", "synthetic-password")
	if _, err := h.pool.Exec(t.Context(), `UPDATE core.users SET is_verified=true,created_at=now()-interval '8 days' WHERE name='author'`); err != nil {
		t.Fatal(err)
	}
	name := func(v string) response {
		return h.do("PATCH", "/users/me", map[string]any{"name": v}, withBearer(author))
	}
	public := func() string { return h.do("GET", "/users/me", nil, withBearer(author)).data(t)["name"].(string) }
	if r := name("Harbor"); r.status != 200 || public() != "Harbor" {
		t.Fatalf("safe name: %d", r.status)
	}
	if r := h.uploadFileAs("/users/me/avatar", "fixture.png", "", pngFixture(t, 64, 64, 17), withBearer(author)); r.status != 200 || isPreset(avatarURLOf(t, r)) {
		t.Fatalf("safe upload: %d", r.status)
	}
	mode.Store(1)
	if r := name("Review fixture"); r.status != 200 || public() != "Harbor" {
		t.Fatal("unsafe content released")
	}
	if r := name("Review fixture"); r.status != 200 {
		t.Fatal(r.status)
	}
	var notices int
	if err := h.pool.QueryRow(t.Context(), `SELECT count(*) FROM core.notifications WHERE moderation_unit_id IS NOT NULL`).Scan(&notices); err != nil || notices != 1 {
		t.Fatalf("notices %d: %v", notices, err)
	}
	for _, tc := range []struct {
		mode int32
		name string
	}{{2, "Failure fixture"}, {4, "Timeout fixture"}} {
		mode.Store(tc.mode)
		if r := name(tc.name); r.status != 200 || public() != "Harbor" {
			t.Fatal("failed check published")
		}
	}
	mode.Store(3)
	done := make(chan response, 1)
	go func() { done <- name("Stale fixture") }()
	select {
	case <-started:
	case <-time.After(4 * time.Second):
		t.Fatal("check did not start")
	}
	mode.Store(0)
	if r := name("Latest fixture"); r.status != 200 {
		t.Fatal(r.status)
	}
	release <- struct{}{}
	if r := <-done; r.status != 200 || public() != "Latest fixture" {
		t.Fatal("stale result won")
	}
	mode.Store(3)
	go func() { done <- name("Human review") }()
	select {
	case <-started:
	case <-time.After(4 * time.Second):
		t.Fatal("check did not start")
	}
	var id string
	var rev int
	if err := h.pool.QueryRow(t.Context(), `SELECT id::text,revision FROM core.content_units WHERE state='pending' AND fields->>'name'='Human review'`).Scan(&id, &rev); err != nil {
		t.Fatal(err)
	}
	r := h.do("POST", "/moderation/units/"+id+"/decision", map[string]any{"decision": "reject", "expectedRevision": rev, "classification": "quality", "qualificationCredit": false, "reason": "Manual synthetic review", "evidence": ""}, withBearer(admin))
	release <- struct{}{}
	if a := <-done; a.status != 200 || r.status != 200 || public() != "Latest fixture" {
		t.Fatalf("manual decision replaced: %d %d", a.status, r.status)
	}
	var safe, credits int
	if err := h.pool.QueryRow(t.Context(), `SELECT count(*) FILTER(WHERE outcome='safe'),(SELECT count(*) FROM core.moderation_credits) FROM core.profile_screenings`).Scan(&safe, &credits); err != nil || safe != 3 || credits != 0 {
		t.Fatalf("safe %d credits %d: %v", safe, credits, err)
	}
}
