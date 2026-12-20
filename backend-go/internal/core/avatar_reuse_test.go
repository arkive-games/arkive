package core_test

import (
	"encoding/json"
	"fmt"
	"github.com/arkive-games/arkive/backend-go/internal/core/screening"
	"github.com/arkive-games/arkive/backend-go/internal/platform/config"
	"net"
	"net/http"
	"net/http/httptest"
	"net/http/httputil"
	"net/url"
	"os"
	"strconv"
	"sync/atomic"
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
	// Delay one actual receipt without changing its body, policy or verdict.
	target, _ := url.Parse(fmt.Sprintf("http://127.0.0.1:%d", port))
	proxy := httputil.NewSingleHostReverseProxy(target)
	var delay atomic.Bool
	arrived, release := make(chan struct{}), make(chan struct{})
	proxy.ModifyResponse = func(r *http.Response) error {
		if delay.Swap(false) {
			close(arrived)
			select {
			case <-release:
			case <-r.Request.Context().Done():
			}
		}
		return nil
	}
	gate := httptest.NewServer(proxy)
	defer gate.Close()
	h := newHarnessWith(t, func(c *config.Config) {
		c.AvatarTriage = true
		c.AvatarTriagePort = gate.Listener.Addr().(*net.TCPAddr).Port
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

	takedown := func() {
		t.Helper()
		r := h.do("DELETE", "/users/"+idOf(t, h, author)+"/avatar", nil, withBearer(admin))
		if r.status != 200 || !isPreset(avatarURLOf(t, r)) || !isPreset(public()) {
			t.Fatalf("administrator removal: %d %s", r.status, r.body)
		}
	}
	reset := func() {
		t.Helper()
		r := h.do("DELETE", "/users/me/avatar", nil, withBearer(author))
		if r.status != 200 || !isPreset(avatarURLOf(t, r)) {
			t.Fatal("voluntary reset failed")
		}
	}
	releaseAfterRemoval := func(image []byte) {
		t.Helper()
		blocked := h.uploadFileAs("/users/me/avatar", "removed.png", "", image, withBearer(author))
		if blocked.status != 403 || !isPreset(public()) {
			t.Fatalf("active takedown allowed resubmission: %d", blocked.status)
		}
		var disposition string
		if err := h.pool.QueryRow(ctx, `SELECT id FROM core.content_units WHERE source_id=$1 AND review_reason='admin_takedown' ORDER BY revision DESC LIMIT 1`, idOf(t, h, author)).Scan(&disposition); err != nil {
			t.Fatal(err)
		}
		r := h.do("POST", "/moderation/avatar-dispositions/"+disposition+"/release", map[string]string{"reason": "Independent reassessment of the exact image."}, withBearer(admin))
		if r.status != 200 {
			t.Fatalf("release: %d %s", r.status, r.body)
		}
	}
	grant := func(unit string, revoked, spent bool) {
		t.Helper()
		var matches bool
		if err := h.pool.QueryRow(ctx, `SELECT (revoked_at IS NOT NULL)=$2 AND (reused_unit IS NOT NULL)=$3 FROM core.avatar_approvals WHERE original_unit=$1`, unit, revoked, spent).Scan(&matches); err != nil || !matches {
			t.Fatalf("grant revoked=%v spent=%v: %v", revoked, spent, err)
		}
	}
	if upload(author, pic) == a {
		t.Fatal("new decision needed after revocation")
	}
	var peerUnit string
	var peerRev int
	if err := h.pool.QueryRow(ctx, `SELECT id,revision FROM core.content_units WHERE source_id=$1 AND state='pending' AND title='Public avatar update'`, idOf(t, h, peer)).Scan(&peerUnit, &peerRev); err != nil {
		t.Fatal(err)
	}
	if p := h.do("POST", "/moderation/units/"+peerUnit+"/decision", map[string]any{"expectedRevision": peerRev, "decision": "approve", "classification": "quality", "reason": "Independent peer review", "qualificationCredit": false, "evidence": ""}, withBearer(admin)); p.status != 200 {
		t.Fatal(p.status)
	}
	peerPublic := avatarURLOf(t, h.do("GET", "/users/me", nil, withBearer(peer)))
	direct := approve()
	takedown()
	grant(direct, true, false)
	grant(peerUnit, false, false)
	if avatarURLOf(t, h.do("GET", "/users/me", nil, withBearer(peer))) != peerPublic {
		t.Fatal("another account was affected")
	}
	releaseAfterRemoval(pic)
	if upload(author, pic) == a {
		t.Fatal("release did not recreate the old approval")
	}
	fresh := approve()
	grant(direct, true, false)
	grant(fresh, false, false)
	reset()
	grant(fresh, false, false)
	if upload(author, pic) != a {
		t.Fatal("voluntary reset revoked the independent grant")
	}
	grant(fresh, false, true)
	takedown()
	grant(fresh, true, true)
	releaseAfterRemoval(pic)
	if upload(author, pic) == a {
		t.Fatal("removed reused image did not stay manual")
	}
	count(`SELECT count(*) FROM core.moderation_decisions d JOIN core.users u ON u.id=d.actor_id
	WHERE d.decision='hide' AND u.name='reviewer' AND d.reason='Administrator removed the current avatar.'`, 2)

	// The older A grant is still valid when independently approved B is
	// removed. An already-running A selection must not overwrite that reset.
	oldA := approve()
	alt := pngFixture(t, 64, 64, 18)
	if upload(author, alt) != a {
		t.Fatal("new B must wait for human approval")
	}
	newB := approve()
	if public() == a {
		t.Fatal("B did not replace A")
	}
	delay.Store(true)
	late := make(chan response, 1)
	go func() { late <- h.uploadFileAs("/users/me/avatar", "late.png", "", pic, withBearer(author)) }()
	select {
	case <-arrived:
	case <-time.After(2 * time.Second):
		t.Fatal("receipt did not arrive")
	}
	takedown()
	close(release)
	if r := <-late; r.status != 200 || !isPreset(public()) {
		t.Fatal("late receipt changed the administrator reset")
	}
	grant(oldA, false, false)
	grant(newB, true, false)
	releaseAfterRemoval(alt)
	// Order the independent review ahead of a takedown that has already
	// taken its serializable snapshot. It must conflict, not remove new work.
	if upload(author, alt) == a || !isPreset(public()) {
		t.Fatal("revoked B did not stay pending")
	}
	ownerID := idOf(t, h, author)
	var pending string
	var revision int
	if err := h.pool.QueryRow(ctx, `SELECT id,revision FROM core.content_units WHERE source_id=$1 AND state='pending' AND title='Public avatar update'`, ownerID).Scan(&pending, &revision); err != nil {
		t.Fatal(err)
	}
	queue, err := h.pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer queue.Rollback(ctx)
	if _, err = queue.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended('users:'||$1::text,0))`, ownerID); err != nil {
		t.Fatal(err)
	}
	var holder int
	if err = queue.QueryRow(ctx, `SELECT pg_backend_pid()`).Scan(&holder); err != nil {
		t.Fatal(err)
	}
	waiters := func(n int) {
		t.Helper()
		end := time.Now().Add(3 * time.Second)
		for {
			var blocked int
			if err := h.pool.QueryRow(ctx, `SELECT count(*) FROM pg_stat_activity WHERE datname=current_database() AND $1::int=ANY(pg_blocking_pids(pid))`, holder).Scan(&blocked); err != nil {
				t.Fatal(err)
			}
			if blocked >= n {
				return
			}
			if time.Now().After(end) {
				t.Fatalf("only %d of %d requests queued", blocked, n)
			}
			time.Sleep(5 * time.Millisecond)
		}
	}
	decision, removal := make(chan response, 1), make(chan response, 1)
	go func() {
		decision <- h.do("POST", "/moderation/units/"+pending+"/decision", map[string]any{"expectedRevision": revision, "decision": "approve", "classification": "quality", "reason": "Independent review", "qualificationCredit": false, "evidence": ""}, withBearer(admin))
	}()
	waiters(1)
	go func() { removal <- h.do("DELETE", "/users/"+ownerID+"/avatar", nil, withBearer(admin)) }()
	waiters(2)
	if err = queue.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	if r := <-decision; r.status != 200 {
		t.Fatalf("independent decision: %d", r.status)
	}
	if r := <-removal; r.status != 409 {
		t.Fatalf("stale removal: %d %s", r.status, r.body)
	}
	grant(pending, false, false)
	if isPreset(public()) {
		t.Fatal("stale takedown cleared fresh approval")
	}
}
