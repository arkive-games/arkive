//go:build linux

package core_test

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/arkive-games/arkive/backend-go/internal/core"
	"github.com/arkive-games/arkive/backend-go/internal/core/forum"
	"github.com/arkive-games/arkive/backend-go/internal/core/privatemedia"
	"github.com/arkive-games/arkive/backend-go/internal/core/uploads"
	"github.com/arkive-games/arkive/backend-go/internal/platform/config"
	"github.com/google/uuid"
)

type discardHook struct {
	privatemedia.Store
	hook func(context.Context, privatemedia.Ref) error
}

type pausePut struct {
	privatemedia.Store
	reached chan struct{}
	resume  chan struct{}
}

func (p pausePut) Put(ctx context.Context, r privatemedia.Ref, b []byte) error {
	if r.Revision == 2 && r.Position == 0 {
		close(p.reached)
		select {
		case <-p.resume:
		case <-ctx.Done():
			return ctx.Err()
		}
	}
	return p.Store.Put(ctx, r, b)
}

func TestPrivateRetentionDuringEdit(t *testing.T) {
	root := t.TempDir()
	if err := os.Chmod(root, 0700); err != nil {
		t.Fatal(err)
	}
	v, err := privatemedia.Open(root)
	if err != nil {
		t.Fatal(err)
	}
	defer v.Close()
	store := pausePut{v, make(chan struct{}), make(chan struct{})}
	h := newHarnessWith(t, func(c *config.Config) { c.ForumPostIntake = true }, nil, core.WithPrivateMedia(store))
	author := h.registerAndLogin("author", "author@example.test", "synthetic-password")
	png := pngOf(t, 64, 64)
	post := completePostRequest(t, h, author, 1, png)
	if post.status != 200 {
		t.Fatal(post.status)
	}
	path := fmt.Sprintf("/forum/posts/%.0f/edit-revision", post.data(t)["postNo"].(float64))
	head := h.do("GET", path, nil, withBearer(author)).data(t)
	id := head["images"].([]any)[0].(map[string]any)["id"].(string)
	edit := forum.ReplaceInput{Revision: 1, SourceStamp: head["sourceStamp"].(string), Title: "Held edit", Body: "New draft", Order: []string{id, ""}}
	ctx := t.Context()
	if _, err = h.pool.Exec(ctx, `UPDATE core.community_private_media SET first_uploaded_at=now()-interval '168 hours'+interval '1 second', collect_at=now()+interval '1 second' WHERE id=$1`, id); err != nil {
		t.Fatal(err)
	}
	result := make(chan response, 1)
	go func() { result <- replaceForm(t, h, author, path, edit, png) }()
	select {
	case <-store.reached:
	case <-time.After(3 * time.Second):
		close(store.resume)
		t.Fatal("edit did not reach private intake")
	}
	time.Sleep(time.Second)
	a := privatemedia.Archive{Pool: h.pool, Store: v}
	claimed, e := a.ExpireOne(ctx)
	close(store.resume)
	if r := <-result; r.status != 503 || e != nil || claimed {
		t.Fatalf("edit crossed deadline: %d, cleanup=%v %v", r.status, claimed, e)
	}
	files := func() int {
		items, e := os.ReadDir(root)
		if e != nil {
			t.Fatal(e)
		}
		return len(items)
	}
	if files() != 3 {
		t.Fatalf("expected original and two uncommitted lease files, got %d", files())
	}
	if ok, e := a.ExpireOne(ctx); !ok || e != nil || files() != 2 {
		t.Fatal("original was not reclaimed after edit rolled back", ok, e)
	}
	var leased int
	if err = h.pool.QueryRow(ctx, "SELECT count(*) FROM core.community_media_write_leases").Scan(&leased); err != nil || leased != 2 {
		t.Fatal("missing write journals")
	}
	if _, err = h.pool.Exec(ctx, `UPDATE core.community_media_write_leases SET first_uploaded_at=now()-interval '168 hours',collect_at=now(),expires_at=now()`); err != nil {
		t.Fatal(err)
	}
	for range 2 {
		if ok, e := a.ExpireOne(ctx); !ok || e != nil {
			t.Fatal("orphan collection", ok, e)
		}
	}
	if files() != 0 {
		t.Fatal("orphan data on disk")
	}
}
func (s discardHook) Discard(ctx context.Context, ref privatemedia.Ref) error {
	return s.hook(ctx, ref)
}

type batchReport chan struct{}

func (b batchReport) Write(p []byte) (int, error) {
	select {
	case b <- struct{}{}:
	default:
	}
	return len(p), nil
}

func TestPrivateRetentionBoundedRecovery(t *testing.T) {
	root := t.TempDir()
	if e := os.Chmod(root, 0700); e != nil {
		t.Fatal(e)
	}
	v, e := privatemedia.Open(root)
	if e != nil {
		t.Fatal(e)
	}
	defer v.Close()
	h := newHarness(t)
	a := privatemedia.Archive{Store: v, Pool: h.pool}
	ctx := t.Context()
	im, e := uploads.PrepareCommunityImage(bytes.NewReader(pngOf(t, 64, 64)))
	if e != nil {
		t.Fatal(e)
	}
	for range 17 {
		refs, e := a.LeaseReplacement(ctx, uuid.New(), uuid.New(), 1, []uploads.Prepared{im})
		if e != nil {
			t.Fatal(e)
		}
		if e = v.Put(ctx, refs[0], im.Bytes); e != nil {
			t.Fatal(e)
		}
	}
	sql := func(q string) {
		t.Helper()
		if _, e := h.pool.Exec(ctx, q); e != nil {
			t.Fatal(e)
		}
	}
	sql(`UPDATE core.community_media_write_leases SET first_uploaded_at=now()-interval '168 hours',collect_at=now(),expires_at=now()`)
	report := make(batchReport, 1)
	job, stop := context.WithCancel(ctx)
	done := make(chan struct{})
	go func() { defer close(done); a.RunMaintenance(job, slog.New(slog.NewTextHandler(report, nil))) }()
	select {
	case <-report:
	case <-time.After(5 * time.Second):
		stop()
		<-done
		t.Fatal("no maintenance report")
	}
	stop()
	<-done
	if files, e := os.ReadDir(root); e != nil || len(files) != 1 {
		t.Fatalf("batch not limited to 16: %d, %v", len(files), e)
	}
	a.Store = discardHook{v, func(context.Context, privatemedia.Ref) error { return privatemedia.ErrUnavailable }}
	for i := 1; i <= 8; i++ {
		ok, e := a.ExpireOne(ctx)
		if !ok || e != nil {
			t.Fatal(ok, e)
		}
		var n int
		var scheduled bool
		if e = h.pool.QueryRow(ctx, `SELECT cleanup_failures,collect_at IS NOT NULL FROM core.community_media_write_leases`).Scan(&n, &scheduled); e != nil || n != i || scheduled != (i < 8) {
			t.Fatal("retry schedule", n, scheduled, e)
		}
		if i < 8 {
			sql("UPDATE core.community_media_write_leases SET collect_at=now()")
		}
	}
	if ok, e := a.ExpireOne(ctx); ok || e != nil {
		t.Fatal("parked lease was retried")
	}
	a.Store = v
	sql(`UPDATE core.community_media_write_leases SET collect_at=now(),cleanup_failures=0 WHERE cleanup_failures=8`)
	if ok, e := a.ExpireOne(ctx); !ok || e != nil {
		t.Fatal("recovery", ok, e)
	}
	if files, e := os.ReadDir(root); e != nil || len(files) != 0 {
		t.Fatal("physical retry failed")
	}
}

func TestPrivateRetentionVolume(t *testing.T) {
	root := t.TempDir()
	if err := os.Chmod(root, 0700); err != nil {
		t.Fatal(err)
	}
	v, err := privatemedia.Open(root)
	if err != nil {
		t.Fatal(err)
	}
	defer v.Close()
	h := newHarnessWith(t, func(c *config.Config) { c.ForumPostIntake = true; c.MarkerCommentIntake = true }, nil, core.WithPrivateMedia(v))
	ctx := t.Context()
	exec := func(q string, args ...any) {
		t.Helper()
		if _, e := h.pool.Exec(ctx, q, args...); e != nil {
			t.Fatal(e)
		}
	}
	sentinel := uuid.NewString()
	if err = os.WriteFile(filepath.Join(root, ".arkive-private-volume"), []byte(sentinel), 0600); err != nil {
		t.Fatal(err)
	}
	exec("INSERT INTO core.community_volume_binding VALUES(true,$1)", uuid.New())
	if w, e := privatemedia.OpenRegistered(ctx, root, h.pool); e == nil {
		w.Close()
		t.Fatal("accepted wrong volume")
	}
	exec("UPDATE core.community_volume_binding SET volume_id=$1", sentinel)
	ordinary := filepath.Join(root, "unrelated.keep")
	if err = os.WriteFile(ordinary, []byte("not a managed object"), 0600); err != nil {
		t.Fatal(err)
	}
	count := func(want int) {
		t.Helper()
		es, e := os.ReadDir(root)
		if e != nil || len(es) != want+2 {
			t.Fatalf("disk objects: got %d want %d: %v", len(es)-2, want, e)
		}
	}
	author := h.registerAndLogin("author", "author@example.test", "synthetic-password")
	admin := promoteToAdmin(t, h, "admin", "admin@example.test")
	a := &privatemedia.Archive{Pool: h.pool, Store: v}
	run := func(want bool) {
		t.Helper()
		ok, e := a.ExpireOne(ctx)
		if e != nil || ok != want {
			t.Fatalf("collector: %v %v, want %v", ok, e, want)
		}
	}
	approve := func(id uuid.UUID, rev int) response {
		return h.do("POST", "/moderation/units/"+id.String()+"/decision", map[string]any{"expectedRevision": rev, "decision": "approve", "classification": "quality", "reason": "Verified synthetic images", "evidence": "", "qualificationCredit": false}, withBearer(admin))
	}
	type slot struct{ unit, id uuid.UUID }
	find := func(table string, rev, pos int) slot {
		t.Helper()
		var s slot
		e := h.pool.QueryRow(ctx, `SELECT f.unit_id,f.id FROM core.community_private_media f JOIN core.content_units u ON u.id=f.unit_id WHERE u.source_table=$1 AND f.revision=$2 AND f.position=$3`, table, rev, pos).Scan(&s.unit, &s.id)
		if e != nil {
			t.Fatal(e)
		}
		return s
	}
	age := func(id uuid.UUID, delta time.Duration) {
		t.Helper()
		exec(`UPDATE core.community_private_media SET first_uploaded_at=now()-interval '168 hours'+($2*interval '1 millisecond'),collect_at=now()+($2*interval '1 millisecond') WHERE id=$1`, id, delta.Milliseconds())
	}
	im := pngOf(t, 64, 64)
	r := markerImageUpload(t, h, author, "/map-markers/comments/with-images"+markerImageQuery+"&expectedImages=2", "Two map images", im, pngOf(t, 48, 64))
	if r.status != 200 {
		t.Fatal(r.status)
	}
	m0, m1 := find("marker_comments", 1, 0), find("marker_comments", 1, 1)
	review := func(s slot) int {
		return h.do("GET", fmt.Sprintf("/moderation/units/%s/revisions/1/attachments/%s", s.unit, s.id), nil, withBearer(admin)).status
	}
	age(m0.id, time.Minute)
	run(false)
	count(2)
	if review(m0) != 200 {
		t.Fatal("file inaccessible before deadline")
	}
	age(m0.id, 0)
	if review(m0) != 404 || review(m1) != 200 || approve(m0.unit, 1).status != 503 {
		t.Fatal("expiry boundary did not isolate expired slot")
	}
	runCtx, cancel := context.WithCancel(ctx)
	entered, release := make(chan struct{}), make(chan struct{})
	crash := &privatemedia.Archive{Pool: h.pool, Store: discardHook{v, func(c context.Context, r privatemedia.Ref) error {
		close(entered)
		<-release
		if e := v.Discard(c, r); e != nil {
			return e
		}
		cancel()
		return nil
	}}}
	done := make(chan error, 1)
	go func() { _, e := crash.ExpireOne(runCtx); done <- e }()
	select {
	case <-entered:
	case <-time.After(2 * time.Second):
		close(release)
		cancel()
		t.Fatal("worker did not acquire object")
	}
	ok, e := a.ExpireOne(ctx)
	decision := make(chan response, 1)
	go func() { decision <- approve(m0.unit, 1) }()
	close(release)
	if e != nil || ok || <-done == nil || (<-decision).status != 503 {
		t.Fatal("concurrent claim or approval")
	}
	count(1)
	reopened, e := privatemedia.OpenRegistered(ctx, root, h.pool)
	if e != nil {
		t.Fatal(e)
	}
	defer reopened.Close()
	a.Store = reopened
	// Startup catch-up, without any intake or screening option.
	workerCtx, stop := context.WithCancel(ctx)
	finished := make(chan struct{})
	go func() {
		defer close(finished)
		a.RunMaintenance(workerCtx, slog.New(slog.NewTextHandler(io.Discard, nil)))
	}()
	deadline := time.Now().Add(3 * time.Second)
	var ack bool
	for time.Now().Before(deadline) {
		e = h.pool.QueryRow(ctx, "SELECT removed_at IS NOT NULL FROM core.community_private_media WHERE id=$1", m0.id).Scan(&ack)
		if e != nil || ack {
			break
		}
		time.Sleep(5 * time.Millisecond)
	}
	stop()
	<-finished
	if e != nil || !ack || review(m1) != 200 {
		t.Fatal("startup did not recover the missing acknowledgement")
	}
	run(false)
	count(1)

	post := completePostRequest(t, h, author, 1, im)
	if post.status != 200 {
		t.Fatal(post.status)
	}
	p := find("forum_posts", 1, 0)
	age(p.id, time.Hour)
	if r := approve(p.unit, 1); r.status != 200 {
		t.Fatal(r.status, string(r.body))
	}
	path := fmt.Sprintf("/forum/posts/%.0f/edit-revision", post.data(t)["postNo"].(float64))
	head := h.do("GET", path, nil, withBearer(author)).data(t)
	edit := forum.ReplaceInput{Revision: 1, SourceStamp: head["sourceStamp"].(string), Title: "Replacement", Body: "Synthetic revision", Order: []string{p.id.String(), ""}}
	if r := replaceForm(t, h, author, path, edit, pngOf(t, 72, 60)); r.status != 200 {
		t.Fatal(r.status, string(r.body))
	}
	new0, new1 := find("forum_posts", 2, 0), find("forum_posts", 2, 1)
	var distinct bool
	e = h.pool.QueryRow(ctx, `SELECT a.first_uploaded_at=b.first_uploaded_at AND c.first_uploaded_at>b.first_uploaded_at+interval '6 days'
	FROM core.community_private_media a,core.community_private_media b,core.community_private_media c WHERE a.id=$1 AND b.id=$2 AND c.id=$3`, p.id, new0.id, new1.id).Scan(&distinct)
	if e != nil || !distinct {
		t.Fatal("retained clock reset or new file aged early", e)
	}
	if r := approve(new0.unit, 2); r.status != 200 {
		t.Fatal(r.status)
	}
	run(false)
	count(4)
	age(p.id, 0)
	// Fail before unlink; retry must be durable and not spin on this row.
	a.Store = discardHook{v, func(context.Context, privatemedia.Ref) error { return errors.New("synthetic failure") }}
	run(true)
	run(false)
	count(4)
	var deferred bool
	if e = h.pool.QueryRow(ctx, "SELECT cleanup_failures=1 AND collect_at>now() FROM core.community_private_media WHERE id=$1", p.id).Scan(&deferred); e != nil || !deferred {
		t.Fatal("retry was not deferred")
	}
	a.Store = reopened
	exec("UPDATE core.community_private_media SET collect_at=now() WHERE id=$1", p.id)
	run(true)
	run(false)
	count(3)
	for _, s := range []slot{new0, new1} {
		if h.do("GET", "/community/media/"+s.id.String(), nil).status != 200 {
			t.Fatal("current public object removed")
		}
	}
	// Old deadline, unknown first upload: never use guessed provenance.
	exec("UPDATE core.community_private_media SET collect_at=now(), first_uploaded_at=NULL WHERE id=$1", m1.id)
	run(true)
	run(false)
	count(3)
	if b, e := os.ReadFile(ordinary); e != nil || !bytes.Equal(b, []byte("not a managed object")) {
		t.Fatal("unrelated file changed")
	}
}
