package core_test

import (
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/arkive-games/arkive/backend-go/internal/core"
	"github.com/arkive-games/arkive/backend-go/internal/platform/config"
	"github.com/arkive-games/arkive/backend-go/internal/platform/db"
)

func TestProfileScreeningReceiptContract(t *testing.T) {
	const valid = `{"request":%q,"policy":%q,"results":[{"index":0,"verdict":"safe"}]}`
	cases := []struct{ old, new string }{
		{`"request"`, `"Request"`},
		{`"policy"`, `"POLICY"`},
		{`"results"`, `"resUlts"`},
		{`"results":`, `"results":[],"results":`},
		{`"index"`, `"Index"`},
		{`"verdict":"safe"`, `"Verdict":"review","verdict":"safe"`},
		{`"verdict":"safe"`, `"verdict":"safe","Verdict":"review"`},
		{`,"verdict":"safe"`, ``},
		{`"index":0,`, ``},
		{`"results":[{"index":0,"verdict":"safe"}]`, `"other":[]`},
		{`"index":0`, `"index":0,"extra":true`},
	}
	var template atomic.Value
	template.Store(valid)
	var calls atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var req struct{ Request, Policy string }
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			t.Error(err)
			return
		}
		calls.Add(1)
		fmt.Fprintf(w, template.Load().(string), req.Request, req.Policy)
	}))
	defer server.Close()
	h := newHarnessWith(t, func(c *config.Config) {
		c.ProfileScreening = true
		c.ProfileScreeningPort = server.Listener.Addr().(*net.TCPAddr).Port
	}, nil)
	a := h.registerAndLogin("author", "author@example.test", "synthetic-password")
	if _, err := h.pool.Exec(t.Context(), `UPDATE core.users SET is_verified=true,created_at=now()-interval '8 days' WHERE name='author'`); err != nil {
		t.Fatal(err)
	}
	check := func(name, wantPublic, wantState, wantOutcome string) {
		t.Helper()
		r := h.do("PATCH", "/users/me", map[string]any{"name": name}, withBearer(a))
		if r.status != 200 || r.data(t)["name"] != wantPublic {
			t.Fatalf("%s: unexpected profile response (%d)", name, r.status)
		}
		var public, state, outcome string
		err := h.pool.QueryRow(t.Context(), `SELECT u.name,c.state,s.outcome FROM core.content_units c
			JOIN core.users u ON u.id=c.author_id JOIN core.profile_screenings s ON (s.unit_id,s.revision)=(c.id,c.revision)
			WHERE c.fields->>'name'=$1`, name).Scan(&public, &state, &outcome)
		if err != nil || public != wantPublic || state != wantState || outcome != wantOutcome {
			t.Fatalf("%s: public=%s state=%s outcome=%s: %v", name, public, state, outcome, err)
		}
	}
	for i, tc := range cases {
		template.Store(strings.Replace(valid, tc.old, tc.new, 1))
		check(fmt.Sprintf("Candidate %d", i), "author", "pending", "incomplete")
	}
	template.Store(valid)
	check("Final candidate", "Final candidate", "published", "safe")
	if int(calls.Load()) != len(cases)+1 {
		t.Fatalf("calls=%d", calls.Load())
	}
}

func TestProfileScreeningOverload(t *testing.T) {
	var calls atomic.Int32
	started := make(chan struct{}, 3)
	release := make(chan struct{})
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		started <- struct{}{}
		select {
		case <-release:
		case <-r.Context().Done():
		}
		http.Error(w, "unavailable", http.StatusServiceUnavailable)
	}))
	defer server.Close()
	h := newHarnessWith(t, func(c *config.Config) {
		c.ProfileScreening = true
		c.ProfileScreeningPort = server.Listener.Addr().(*net.TCPAddr).Port
	}, nil)
	var tokens [3]string
	for i := range tokens {
		n := fmt.Sprintf("author%d", i)
		tokens[i] = h.registerAndLogin(n, n+"@example.test", "synthetic-password")
	}
	if _, err := h.pool.Exec(t.Context(), `UPDATE core.users SET is_verified=true,created_at=now()-interval '8 days'`); err != nil {
		t.Fatal(err)
	}
	edit := func(i int) response {
		return h.do("PATCH", "/users/me", map[string]any{"name": fmt.Sprintf("Candidate %d", i)}, withBearer(tokens[i]))
	}
	done := make(chan response, 2)
	for i := range 2 {
		go func() { done <- edit(i) }()
		select {
		case <-started:
		case <-time.After(4 * time.Second):
			t.Fatal("reserved slot never reached the service")
		}
	}
	for range 2 {
		r := edit(2)
		if r.status != 200 || r.data(t)["name"] != "author2" {
			t.Fatalf("overloaded edit: %d", r.status)
		}
	}
	var skipped int
	err := h.pool.QueryRow(t.Context(), `SELECT count(*) FROM core.profile_screenings s JOIN core.content_units c
		ON (s.unit_id,s.revision)=(c.id,c.revision) WHERE c.state='pending' AND c.fields->>'name'='Candidate 2' AND s.outcome='overloaded'`).Scan(&skipped)
	close(release)
	for range 2 {
		if r := <-done; r.status != 200 {
			t.Fatal(r.status)
		}
	}
	if err != nil || skipped != 1 || calls.Load() != 2 {
		t.Fatalf("before release: overloaded=%d; total calls=%d: %v", skipped, calls.Load(), err)
	}
	var pending, unavailable, total, records, credits, notices int
	err = h.pool.QueryRow(t.Context(), `SELECT count(*) FILTER (WHERE c.state='pending'), count(*) FILTER (WHERE s.outcome='unavailable'),
		count(*), count(s.unit_id), (SELECT count(*) FROM core.moderation_credits),
		(SELECT count(*) FROM core.notifications WHERE moderation_unit_id IS NOT NULL)
		FROM core.content_units c LEFT JOIN core.profile_screenings s ON (s.unit_id,s.revision)=(c.id,c.revision)`).Scan(&pending, &unavailable, &total, &records, &credits, &notices)
	if err != nil || pending != 3 || unavailable != 2 || total != 3 || records != 3 || credits != 0 || notices != 0 {
		t.Fatalf("pending=%d unavailable=%d total=%d records=%d credits=%d notices=%d: %v", pending, unavailable, total, records, credits, notices, err)
	}
}

func TestProfileScreeningSwitches(t *testing.T) {
	var cfg config.Config
	h := newHarnessWith(t, func(c *config.Config) { c.ProfileScreening = true; c.ProfileScreeningPort = 0; cfg = *c }, nil)
	a := h.registerAndLogin("author", "author@example.test", "synthetic-password")
	// Start with the audit schema used before the overload outcome was added.
	if err := db.MigrateDown(t.Context(), h.pool, h.mod.Schema(), h.mod.Migrations(), 20261219000003); err != nil {
		t.Fatal(err)
	}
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
	if err := db.Migrate(t.Context(), h.pool, h.mod.Schema(), h.mod.Migrations()); err != nil {
		t.Fatal(err)
	}
	var retained int
	if err := h.pool.QueryRow(t.Context(), `SELECT count(*) FROM core.profile_screenings s JOIN core.content_units c
		ON (s.unit_id,s.revision)=(c.id,c.revision) WHERE c.fields->>'name'='Held' AND s.outcome='unavailable'`).Scan(&retained); err != nil || retained != 1 {
		t.Fatalf("existing audit after upgrade: %d: %v", retained, err)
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
