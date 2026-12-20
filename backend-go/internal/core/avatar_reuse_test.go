package core_test

import (
	"encoding/json"
	"fmt"
	"github.com/arkive-games/arkive/backend-go/internal/core/screening"
	"github.com/arkive-games/arkive/backend-go/internal/platform/config"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"strconv"
	"testing"
	"time"
)

// CI can run against the installed CPU worker. The default fixture exercises
// the same narrow receipt, not image recognition or classification accuracy.
func TestAvatarApprovalReuse(t *testing.T) {
	port, err := strconv.Atoi(os.Getenv("ARKIVE_TEST_AVATAR_TRIAGE_PORT"))
	if os.Getenv("ARKIVE_TEST_AVATAR_TRIAGE_PORT") == "" {
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			var req struct {
				Request, Policy string
				Items           []screening.Item
			}
			if json.NewDecoder(r.Body).Decode(&req) != nil || req.Policy != screening.AvatarTriagePolicy || len(req.Items) != 1 || len(req.Items[0].Image) == 0 {
				t.Error("wrong image request")
				return
			}
			fmt.Fprintf(w, `{"request":%q,"policy":%q,"results":[{"index":0,"verdict":"match_only"}]}`, req.Request, req.Policy)
		}))
		defer srv.Close()
		port = srv.Listener.Addr().(*net.TCPAddr).Port
	} else if err != nil || port < 1 || port > 65535 {
		t.Fatal("invalid test port")
	}
	h := newHarnessWith(t, func(c *config.Config) {
		c.AvatarTriage = true
		c.AvatarTriagePort = port
		c.AvatarApprovalReuse = true
		c.BuiltinAvatarPublication = true
	}, nil)
	ctx := t.Context()
	admin := h.registerAndLogin("reviewer", "reviewer@example.test", "synthetic-password")
	h.promoteToSiteAdmin(admin)
	author := h.registerAndLogin("author", "author@example.test", "synthetic-password")
	peer := h.registerAndLogin("peer", "peer@example.test", "synthetic-password")
	if _, e := h.pool.Exec(ctx, `UPDATE core.users SET is_verified=true,created_at=now()-interval '8 days' WHERE name IN ('author','peer')`); e != nil {
		t.Fatal(e)
	}
	pic := pngFixture(t, 64, 64, 17)
	upload := func(who string, data []byte) string {
		t.Helper()
		r := h.uploadFileAs("/users/me/avatar", "test.png", "", data, withBearer(who))
		if r.status != 200 {
			t.Fatalf("upload %d %s", r.status, r.body)
		}
		return avatarURLOf(t, r)
	}
	public := func() string { return avatarURLOf(t, h.do("GET", "/users/me", nil, withBearer(author))) }
	count := func(q string, want int) {
		t.Helper()
		var n int
		if e := h.pool.QueryRow(ctx, q).Scan(&n); e != nil || n != want {
			t.Fatalf("%s = %d, want %d: %v", q, n, want, e)
		}
	}
	approve := func() string {
		t.Helper()
		var id string
		var rev int
		if e := h.pool.QueryRow(ctx, `SELECT c.id,c.revision FROM core.content_units c JOIN core.users u ON u.id=c.author_id WHERE c.state='pending' AND u.name='author' AND c.title='Public avatar update'`).Scan(&id, &rev); e != nil {
			t.Fatal(e)
		}
		r := h.do("POST", "/moderation/units/"+id+"/decision", map[string]any{"expectedRevision": rev, "decision": "approve", "classification": "quality", "qualificationCredit": false, "reason": "Inspected synthetic image", "evidence": ""}, withBearer(admin))
		if r.status != 200 {
			t.Fatalf("approve %d %s", r.status, r.body)
		}
		return id
	}
	preset := func() string {
		t.Helper()
		r := h.do("PUT", "/users/me/avatar/preset", map[string]any{"presetId": "male-map-scholar"}, withBearer(author))
		if r.status != 200 {
			t.Fatal(r.status)
		}
		return avatarURLOf(t, r)
	}
	report := func(id, who string) string {
		t.Helper()
		r := h.do("POST", "/moderation/cases/reports", map[string]any{"unitId": id, "reason": "Synthetic report"}, withBearer(who))
		if r.status != 201 {
			t.Fatalf("report %d %s", r.status, r.body)
		}
		return r.data(t)["id"].(string)
	}
	resolve := func(id, outcome string) {
		t.Helper()
		r := h.do("POST", "/moderation/cases/"+id+"/decision", map[string]any{"expectedRevision": 1, "outcome": outcome, "reason": "Synthetic resolution"}, withBearer(admin))
		if r.status != 200 {
			t.Fatalf("resolve %d %s", r.status, r.body)
		}
	}
	before := public()
	if upload(author, pic) != before {
		t.Fatal("first image was not held")
	}
	origin := approve()
	a := public()
	if a == before || upload(author, pic) != a {
		t.Fatal("approved image not public")
	}
	count("SELECT count(*) FROM core.avatar_approvals WHERE reused_unit IS NOT NULL", 0)
	if !isPreset(upload(peer, pic)) {
		t.Fatal("other account inherited approval")
	}
	b := preset()
	if a == b || !isPreset(b) {
		t.Fatal("preset did not replace upload")
	}
	// Hold a real uncommitted report insert across the screening transaction.
	// Do not release until PostgreSQL confirms the competing writer is blocked.
	tx, e := h.pool.Begin(ctx)
	if e != nil {
		t.Fatal(e)
	}
	defer tx.Rollback(ctx)
	var first string
	var pid int
	if e = tx.QueryRow(ctx, `INSERT INTO core.moderation_cases(id,kind,unit_id,reporter_id,state,revision,reason,evidence)
	SELECT gen_random_uuid(),'reports',$1,id,'open',1,'Synthetic overlap','' FROM core.users WHERE name='peer' RETURNING id,pg_backend_pid()`, origin).Scan(&first, &pid); e != nil {
		t.Fatal(e)
	}
	finished := make(chan response, 1)
	go func() { finished <- h.uploadFileAs("/users/me/avatar", "overlap.png", "", pic, withBearer(author)) }()
	deadline := time.Now().Add(3 * time.Second)
	for {
		var blocked bool
		if e = h.pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE datname=current_database() AND $1::int=ANY(pg_blocking_pids(pid)))`, pid).Scan(&blocked); e != nil {
			t.Fatal(e)
		}
		if blocked {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("reuse did not contend on report fence")
		}
		time.Sleep(5 * time.Millisecond)
	}
	if e = tx.Commit(ctx); e != nil {
		t.Fatal(e)
	}
	res := <-finished
	if res.status != 200 || avatarURLOf(t, res) != b {
		t.Fatal("concurrent report allowed reuse")
	}
	second := report(origin, admin)
	if upload(author, pic) != b {
		t.Fatal("pending report allowed reuse")
	}
	resolve(first, "dismissed")
	if upload(author, pic) != b {
		t.Fatal("second pending report ignored")
	}
	resolve(second, "dismissed")
	if upload(author, pic) != a || public() != a {
		t.Fatal("exact approved image did not replace preset after dismissal")
	}
	count("SELECT count(*) FROM core.avatar_approvals WHERE reused_unit IS NOT NULL", 1)
	count("SELECT count(*) FROM core.moderation_decisions", 1)
	count("SELECT count(*) FROM core.moderation_credits", 0)
	var reused string
	if e := h.pool.QueryRow(ctx, "SELECT reused_unit FROM core.avatar_approvals").Scan(&reused); e != nil {
		t.Fatal(e)
	}
	r := report(reused, peer)
	if public() != a {
		t.Fatal("unresolved report removed current image")
	}
	resolve(r, "upheld")
	if public() == a {
		t.Fatal("upheld report did not remove dependent current image")
	}
	if upload(author, pic) == a {
		t.Fatal("spent or revoked approval reused")
	}
	independent := approve()
	if independent == origin || public() != a {
		t.Fatal("independent approval did not publish")
	}
	resolve(report(origin, admin), "upheld")
	if public() != a {
		t.Fatal("old report removed independently approved identical image")
	}
	b = preset()
	if _, e := h.pool.Exec(ctx, `UPDATE core.moderation_decisions SET created_at=now()-interval '24 hours' WHERE unit_id=$1`, independent); e != nil {
		t.Fatal(e)
	}
	if upload(author, pic) != b {
		t.Fatal("expired approval reused")
	}
	approve()
	// This old approval is expired but not yet revoked. Its first revocation
	// must not detach the new independent decision for identical bytes.
	resolve(report(independent, peer), "upheld")
	if public() != a {
		t.Fatal("first revocation of old grant cleared independent image")
	}
	b = preset()
	if upload(author, pngFixture(t, 64, 64, 18)) != b {
		t.Fatal("different bytes inherited approval")
	}
	// Selecting the preset again withdraws the unrelated pending candidate.
	preset()
	if upload(author, pic) != a {
		t.Fatal("fresh independent approval not reusable")
	}
	b = preset()
	if upload(author, pic) != b {
		t.Fatal("second reuse renewed the original grant")
	}
	latest := approve()
	resolve(report(latest, peer), "upheld")
	if public() == a {
		t.Fatal("upheld original report did not clear its own avatar")
	}
}
