package core_test

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/arkive-games/arkive/backend-go/internal/core"
	"github.com/arkive-games/arkive/backend-go/internal/platform/blob"
	"github.com/arkive-games/arkive/backend-go/internal/platform/config"
)

type directTestImages struct{ *blob.Memory }

type historicalImages struct {
	*blob.Memory
	offline bool
}

func (s *historicalImages) OpenObject(ctx context.Context, key string) (io.ReadCloser, error) {
	if s.offline {
		return nil, errors.New("synthetic storage interruption")
	}
	return s.Memory.OpenObject(ctx, key)
}

func (s *directTestImages) PublicURL(key string) string { return "/test-images/" + key }

func TestDirectAvatarFromNewAccounts(t *testing.T) {
	var calls atomic.Int64
	counter := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { calls.Add(1); http.Error(w, "unexpected", 500) }))
	defer counter.Close()
	h := newHarnessWith(t, func(c *config.Config) {
		c.AvatarPublicationMode = "direct"
		c.AvatarTriage = true
		c.AvatarTriagePort = counter.Listener.Addr().(*net.TCPAddr).Port
		c.AvatarApprovalReuse = true
	}, &directTestImages{blob.NewMemory()})
	owner := h.registerAndLogin("owner", "owner@example.test", "synthetic-password")
	peer := h.registerAndLogin("peer", "peer@example.test", "synthetic-password")
	admin := h.registerAndLogin("admin", "admin@example.test", "synthetic-password")
	h.promoteToSiteAdmin(admin)
	if os.Getenv("ARKIVE_AVATAR_BROWSER_TEST") == "1" || os.Getenv("ARKIVE_DIRECT_AVATAR_BROWSER") == "1" {
		player := h.registerAndLogin("browser", "browser@example.test", "synthetic-password")
		runPortalBrowser(t, h, admin, player, "avatar-direct-smoke.mjs", "direct")
	}
	ctx := t.Context()
	id := idOf(t, h, owner)
	pid := idOf(t, h, peer)
	pic := pngFixture(t, 64, 64, 71)
	put := func(who string, b []byte, status int) string {
		t.Helper()
		r := h.uploadFileAs("/users/me/avatar", "avatar.png", "", b, withBearer(who))
		if r.status != status {
			t.Fatalf("upload = %d want %d: %s", r.status, status, r.body)
		}
		if status != 200 {
			return ""
		}
		return avatarURLOf(t, r)
	}
	public := func(who string) string {
		t.Helper()
		var uid int64
		if err := h.pool.QueryRow(ctx, "SELECT uid FROM core.users WHERE id=$1", who).Scan(&uid); err != nil {
			t.Fatal(err)
		}
		r := h.do("GET", "/users/uid/"+fmt.Sprint(uid), nil)
		if r.status != 200 {
			t.Fatal(r.status)
		}
		return avatarURLOf(t, r)
	}
	count := func(q string, want int) {
		t.Helper()
		var n int
		if e := h.pool.QueryRow(ctx, q).Scan(&n); e != nil || n != want {
			t.Fatalf("%s: %d want %d %v", q, n, want, e)
		}
	}
	remove := func(who, query string) string {
		t.Helper()
		r := h.do("DELETE", "/users/"+who+"/avatar"+query, nil, withBearer(admin))
		if r.status != 200 {
			t.Fatalf("remove: %d %s", r.status, r.body)
		}
		var reset string
		if e := h.pool.QueryRow(ctx, "SELECT id FROM core.content_units WHERE source_id=$1 AND review_reason='admin_takedown' ORDER BY revision DESC LIMIT 1", who).Scan(&reset); e != nil {
			t.Fatal(e)
		}
		return reset
	}
	release := func(reset string) {
		t.Helper()
		r := h.do("POST", "/moderation/avatar-dispositions/"+reset+"/release", map[string]string{"reason": "Independent review rescinded this disposition."}, withBearer(admin))
		if r.status != 200 {
			t.Fatalf("release: %d %s", r.status, r.body)
		}
	}
	a := put(owner, pic, 200)
	if !ownsUpload(a) || public(id) != a {
		t.Fatal("fresh avatar not public")
	}
	count("SELECT count(*) FROM core.moderation_decisions", 0)
	count("SELECT count(*) FROM core.profile_screenings", 0)
	count("SELECT count(*) FROM core.content_units WHERE state='pending'", 0)
	var unit string
	if e := h.pool.QueryRow(ctx, "SELECT id FROM core.content_units WHERE source_id=$1", id).Scan(&unit); e != nil {
		t.Fatal(e)
	}
	if r := h.do("POST", "/moderation/cases/reports", map[string]any{"unitId": unit, "reason": "Synthetic open report"}, withBearer(peer)); r.status != 201 {
		t.Fatal(r.status)
	}
	if put(owner, pic, 200) != a {
		t.Fatal("an open report blocked the owner")
	}
	scoped := remove(id, "")
	put(owner, pic, 403)
	b := put(peer, pic, 200)
	if !ownsUpload(b) || b == a {
		t.Fatal("account-only scope leaked")
	}
	name := b[strings.LastIndexByte(b, '/')+1:]
	global := remove(pid, "?confirmedImage="+name)
	put(peer, pic, 403)
	release(scoped)
	put(owner, pic, 403)
	release(global)
	if put(owner, pic, 200) != a {
		t.Fatal("remaining disposition after release")
	}
	if r := h.do("PATCH", "/users/me", map[string]any{"name": "awaitsreview"}, withBearer(owner)); r.status != 200 || r.data(t)["name"] == "awaitsreview" {
		t.Fatal("name bypassed its own review")
	}
	if r := h.do("PUT", "/users/me/avatar/preset", map[string]any{"presetId": "male-map-scholar"}, withBearer(owner)); r.status != 200 || !strings.HasSuffix(public(id), "/male-map-scholar.png") {
		t.Fatal("preset not public")
	}
	if r := h.do("DELETE", "/users/me/avatar", nil, withBearer(owner)); r.status != 200 || !isPreset(public(id)) {
		t.Fatal("reset failed")
	}
	put(owner, []byte("invalid image"), 422)
	if _, e := h.pool.Exec(ctx, `INSERT INTO core.moderation_trust(user_id,tier,administrator_hold) VALUES($1,'restricted','Synthetic hold') ON CONFLICT(user_id) DO UPDATE SET tier='restricted',administrator_hold='Synthetic hold'`, id); e != nil {
		t.Fatal(e)
	}
	put(owner, pic, 403)
	count("SELECT count(*) FROM core.profile_screenings", 0)
	count("SELECT count(*) FROM core.moderation_credits", 0)
	if calls.Load() != 0 {
		t.Fatalf("direct submissions called the model %d times", calls.Load())
	}
}

func TestDirectAvatarSwitchWithPendingWork(t *testing.T) {
	var cfg config.Config
	store := blob.NewMemory()
	old := newHarnessWith(t, func(c *config.Config) { c.AvatarPublicationMode = "legacy"; cfg = *c }, store)
	cfg.AvatarPublicationMode = "direct"
	cur := *old
	cur.router = mountHarnessRouter(t, core.New(core.WithMailer(old.mailer), core.WithBlobStore(store)), cfg, old.pool)
	owner := old.registerAndLogin("switcher", "switcher@example.test", "synthetic-password")
	admin := old.registerAndLogin("reviewer", "reviewer@example.test", "synthetic-password")
	old.promoteToSiteAdmin(admin)
	a, b := pngFixture(t, 64, 64, 42), pngFixture(t, 64, 64, 43)
	put := func(h *harness, pic []byte, status int) string {
		t.Helper()
		r := h.uploadFileAs("/users/me/avatar", "switch.png", "", pic, withBearer(owner))
		if r.status != status {
			t.Fatalf("upload: %d want %d: %s", r.status, status, r.body)
		}
		if status == 200 {
			return avatarURLOf(t, r)
		}
		return ""
	}
	public := func() string { return avatarURLOf(t, cur.do("GET", "/users/me", nil, withBearer(owner))) }
	before := put(old, a, 200)
	if !isPreset(before) || public() != before {
		t.Fatal("switch released pending image")
	}
	var unit string
	var rev int
	if e := old.pool.QueryRow(t.Context(), `SELECT id,revision FROM core.content_units WHERE state='pending'`).Scan(&unit, &rev); e != nil {
		t.Fatal(e)
	}
	now := put(&cur, b, 200)
	if !ownsUpload(now) || public() != now {
		t.Fatal("replacement not public")
	}
	late := old.do("POST", "/moderation/units/"+unit+"/decision", map[string]any{"expectedRevision": rev, "decision": "approve", "classification": "quality", "qualificationCredit": false, "evidence": "", "reason": "Late synthetic receipt"}, withBearer(admin))
	if late.status != 409 || public() != now {
		t.Fatalf("stale decision: %d %s", late.status, late.body)
	}
	if put(old, a, 200) != now {
		t.Fatal("legacy fallback bypassed review")
	}
	store.FailPut = blob.ErrNotConfigured
	put(&cur, a, 503)
	store.FailPut = nil
	if public() != now {
		t.Fatal("failed store changed public image")
	}
	if r := cur.do("DELETE", "/users/"+idOf(t, &cur, owner)+"/avatar", nil, withBearer(admin)); r.status != 200 {
		t.Fatal(r.status)
	}
	put(old, b, 403)
	appeal := old.do("POST", "/moderation/cases/appeals", map[string]string{"unitId": lastDirectUnit(t, old), "reason": "Synthetic appeal"}, withBearer(owner))
	if appeal.status != 201 {
		t.Fatalf("appeal: %d %s", appeal.status, appeal.body)
	}
	other := put(&cur, a, 200)
	out := old.do("POST", "/moderation/cases/"+appeal.data(t)["id"].(string)+"/decision", map[string]any{"expectedRevision": 1, "outcome": "overturned", "reason": "Independent synthetic reassessment"}, withBearer(admin))
	if out.status != 200 || public() != other {
		t.Fatalf("appeal displaced later image: %d %s", out.status, out.body)
	}
	if put(&cur, b, 200) != now {
		t.Fatal("overturned decision still blocked")
	}
	if _, err := old.pool.Exec(t.Context(), `UPDATE core.users SET is_active=false WHERE id=$1`, idOf(t, &cur, owner)); err != nil {
		t.Fatal(err)
	}
	r := cur.uploadFileAs("/users/me/avatar", "inactive.png", "", a, withBearer(owner))
	if r.status != 400 || !strings.Contains(string(r.body), "UserInactiveError") {
		t.Fatalf("inactive account: %d", r.status)
	}
}

func lastDirectUnit(t *testing.T, h *harness) string {
	t.Helper()
	var id string
	if e := h.pool.QueryRow(t.Context(), `SELECT id FROM core.content_units WHERE review_reason='avatar_direct' AND state='hidden'`).Scan(&id); e != nil {
		t.Fatal(e)
	}
	return id
}

func TestDirectAvatarChangeLimit(t *testing.T) {
	h := newHarnessWith(t, func(c *config.Config) { c.AvatarPublicationMode = "direct"; c.S3.AvatarUploadsPerMinute = 1 }, nil)
	owner := h.registerAndLogin("limited", "limited@example.test", "synthetic-password")
	pic := pngFixture(t, 64, 64, 22)
	r := h.uploadFileAs("/users/me/avatar", "first.png", "", pic, withBearer(owner))
	if r.status != 200 || !ownsUpload(avatarURLOf(t, r)) {
		t.Fatalf("first avatar: %d", r.status)
	}
	if reset := h.do("DELETE", "/users/me/avatar", nil, withBearer(owner)); reset.status != 429 {
		t.Fatalf("rate-limited reset: %d", reset.status)
	}
	if avatarURLOf(t, h.do("GET", "/users/me", nil, withBearer(owner))) != avatarURLOf(t, r) {
		t.Fatal("rate-limited change affected public profile")
	}
}

func TestDirectAvatarRetainedLegacyRuling(t *testing.T) {
	var cfg config.Config
	st := &historicalImages{Memory: blob.NewMemory()}
	h := newHarnessWith(t, func(c *config.Config) { c.AvatarPublicationMode = "legacy"; cfg = *c }, st)
	cfg.AvatarPublicationMode = "direct"
	cur := *h
	cur.router = mountHarnessRouter(t, core.New(core.WithMailer(h.mailer), core.WithBlobStore(st)), cfg, h.pool)
	admin := h.registerAndLogin("reviewer", "reviewer@example.test", "synthetic-password")
	h.promoteToSiteAdmin(admin)
	pic := pngFixture(t, 64, 64, 35)
	for _, who := range []string{"retained", "missing"} {
		token := h.registerAndLogin(who, who+"@example.test", "synthetic-password")
		put := func(target *harness, code int) {
			t.Helper()
			r := target.uploadFileAs("/users/me/avatar", "legacy.png", "", pic, withBearer(token))
			if r.status != code {
				t.Fatalf("%s: %d want %d: %s", who, r.status, code, r.body)
			}
		}
		put(h, 200)
		var unit, key string
		var rev int
		if err := h.pool.QueryRow(t.Context(), `SELECT id,revision,fields->>'avatarKey' FROM core.content_units WHERE source_id=$1 AND state='pending'`, idOf(t, h, token)).Scan(&unit, &rev, &key); err != nil {
			t.Fatal(err)
		}
		r := h.do("POST", "/moderation/units/"+unit+"/decision", map[string]any{"expectedRevision": rev, "decision": "reject", "classification": "ordinary", "reason": "Rejected avatar revision", "evidence": "Synthetic image evidence", "qualificationCredit": false}, withBearer(admin))
		if r.status != 200 {
			t.Fatal(r.status)
		}
		if who == "retained" {
			st.offline = true
			put(&cur, 503)
			st.offline = false
			put(&cur, 403)
		} else {
			if err := st.Delete(t.Context(), key); err != nil {
				t.Fatal(err)
			}
			put(&cur, 200)
			put(&cur, 200)
		}
	}
}
