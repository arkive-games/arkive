//go:build linux

package core_test

import (
	"context"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"net/http/httputil"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"sync/atomic"
	"syscall"
	"testing"
	"time"

	"github.com/arkive-games/arkive/backend-go/internal/core/screening"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
)

// The harness creates only disposable DB fixtures and login sessions. Every
// request below travels over HTTP to the shipping binary with config.Load.
func TestDeployedCommunityIntake(t *testing.T) {
	h := newHarness(t)
	author := h.registerAndLogin("runtimeauthor", "author@example.test", "synthetic-password")
	admin := promoteToAdmin(t, h, "runtimereviewer", "reviewer@example.test")
	ctx := t.Context()
	sql := func(q string, args ...any) {
		t.Helper()
		if _, err := h.pool.Exec(ctx, q, args...); err != nil {
			t.Fatal(err)
		}
	}
	sql("UPDATE core.users SET is_verified=true,created_at=now()-interval '8 days' WHERE name='runtimeauthor'")
	root := t.TempDir()
	if err := os.Chmod(root, 0700); err != nil {
		t.Fatal(err)
	}
	id := uuid.NewString()
	if err := os.WriteFile(filepath.Join(root, ".arkive-private-volume"), []byte(id), 0600); err != nil {
		t.Fatal(err)
	}
	sql("INSERT INTO core.community_volume_binding VALUES(true,$1)", id)
	bin := os.Getenv("ARKIVE_TEST_RELEASE_BINARY")
	if bin == "" {
		bin = filepath.Join(t.TempDir(), "arkive")
		build := exec.Command("go", "build", "-trimpath", "-o", bin, "github.com/arkive-games/arkive/backend-go/cmd/arkive")
		if out, e := build.CombinedOutput(); e != nil {
			t.Fatalf("release build: %v %s", e, out)
		}
	}
	var outage atomic.Bool
	mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if outage.Load() {
			w.WriteHeader(503)
			return
		}
		var in struct {
			Policy, Request string
			Items           []screening.Item
		}
		if json.NewDecoder(r.Body).Decode(&in) != nil || len(in.Items) == 0 {
			t.Error("invalid check")
			return
		}
		results := []map[string]any{}
		for i := range in.Items {
			results = append(results, map[string]any{"index": i, "verdict": "safe"})
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"policy": in.Policy, "request": in.Request, "results": results})
	}))
	defer mock.Close()
	port := strconv.Itoa(mock.Listener.Addr().(*net.TCPAddr).Port)
	var stop func()
	defer func() {
		if stop != nil {
			stop()
		}
	}()
	start := func(vars ...string) {
		t.Helper()
		if stop != nil {
			stop()
			stop = nil
		}
		l, e := net.Listen("tcp4", "127.0.0.1:0")
		if e != nil {
			t.Fatal(e)
		}
		addr := l.Addr().(*net.TCPAddr)
		l.Close()
		cmd := exec.Command(bin, "serve")
		cmd.Env = append([]string{"SERVER_HOST=127.0.0.1", "SERVER_PORT=" + strconv.Itoa(addr.Port), "ARKIVE_MODULES=core", "POSTGRES_URL=" + os.Getenv(dsnEnv),
			"JWT_SECRET_KEY=integration-test-secret", "ALTCHA_HMAC_KEY=integration-test-altcha-key", "S3_ENDPOINT=http://127.0.0.1:1", "S3_REGION=local", "S3_BUCKET=test", "S3_ACCESS_KEY_ID=synthetic", "S3_SECRET_ACCESS_KEY=synthetic-only", "DATA_BASE_URLS=aion2,palworld,pbz,glimmith,vrising,sts2,gmzz,silverpalace,petit-planet,ro3,oss", "AVATAR_UPLOADS_PER_MINUTE=100", "FORUM_POSTS_PER_MINUTE=100", "FORUM_COMMENTS_PER_MINUTE=100"}, vars...)
		if e = cmd.Start(); e != nil {
			t.Fatal(e)
		}
		exited := make(chan error, 1)
		go func() { exited <- cmd.Wait() }()
		stop = func() {
			_ = cmd.Process.Signal(syscall.SIGTERM)
			select {
			case <-exited:
			case <-time.After(8 * time.Second):
				_ = cmd.Process.Kill()
				<-exited
			}
		}
		origin := "http://" + addr.String()
		ready := false
		for deadline := time.Now().Add(10 * time.Second); time.Now().Before(deadline); {
			select {
			case e := <-exited:
				stop = nil
				t.Fatalf("release process exited before health check: %v", e)
			default:
			}
			res, e := http.Get(origin + "/healthz")
			if e == nil {
				res.Body.Close()
				if res.StatusCode == 200 {
					ready = true
					break
				}
			}
			time.Sleep(20 * time.Millisecond)
		}
		if !ready {
			t.Fatal("release process unavailable")
		}
		u, _ := url.Parse(origin)
		h.router = chi.NewRouter()
		h.router.Mount("/", httputil.NewSingleHostReverseProxy(u))
	}
	mode := func(path string, want bool) {
		t.Helper()
		r := h.do("GET", path, nil)
		if r.status != 200 || r.data(t)["enabled"] != want || r.header.Get("Cache-Control") != "private, no-store" {
			t.Fatalf("capability %s expected %t: %d", path, want, r.status)
		}
	}
	forumMode := "/forum/post-intake"
	mapMode := "/map-markers/comment-intake?game="
	img := pngOf(t, 64, 64)
	mapPath := "/map-markers/comments/with-images" + markerImageQuery
	start()
	mode(forumMode, false)
	for _, game := range []string{"glimmith", "aion2", "pbz", "vrising", "palworld"} {
		mode(mapMode+game, false)
	}
	if r := h.do("POST", "/forum/posts", simplePost(), withBearer(author)); r.status != 200 {
		t.Fatalf("legacy post: %d", r.status)
	}
	onForum := "MODERATION_FORUM_POST_INTAKE=true"
	onMap := "MODERATION_MARKER_COMMENT_INTAKE_GAMES=palworld,glimmith"
	mount := "ARKIVE_COMMUNITY_PRIVATE_ROOT=" + root
	start(onForum, "ARKIVE_COMMUNITY_PRIVATE_ROOT="+filepath.Join(root, "missing"))
	mode(forumMode, true)
	mode(mapMode+"palworld", false)
	if r := completePostRequest(t, h, author, 1, img); r.status != 503 {
		t.Fatalf("missing mount: %d", r.status)
	}
	if r := completePostRequest(t, h, author, 0); r.status != 200 {
		t.Fatalf("text without storage: %d", r.status)
	}
	if r := h.do("POST", "/forum/posts", simplePost(), withBearer(author)); r.status != 409 {
		t.Fatalf("legacy writer while enabled: %d", r.status)
	}
	start(onMap)
	mode(forumMode, false)
	mode(mapMode+"palworld", true)
	mode(mapMode+"pbz", false)
	if r := markerImageUpload(t, h, author, mapPath+"&expectedImages=1", "No volume", img); r.status != 503 {
		t.Fatalf("missing map mount: %d", r.status)
	}
	if r := markerImageUpload(t, h, author, mapPath, "Old incomplete client", img); r.status != 422 {
		t.Fatalf("legacy map upload: %d", r.status)
	}
	browser := os.Getenv("ARKIVE_FORUM_POST_BROWSER") == "1"
	if browser {
		start(onForum, onMap)
		runPortalBrowser(t, h, admin, author, "moderation-release-smoke.mjs", "missing")
	}
	start(onMap, onForum, mount, "MODERATION_FORUM_POST_SCREENING_PORT="+port, "MODERATION_MARKER_COMMENT_SCREENING_PORT="+port)
	p := completePostRequest(t, h, author, 1, img)
	if p.status != 200 {
		t.Fatal(p.status)
	}
	m := markerImageUpload(t, h, author, mapPath+"&expectedImages=1", "Release safe map", img)
	if m.status != 200 {
		t.Fatal(m.status)
	}
	var safe int
	if err := h.pool.QueryRow(ctx, "SELECT count(*) FROM core.community_screenings s JOIN core.content_units u ON u.id=s.unit_id WHERE s.outcome='safe' AND u.state='published'").Scan(&safe); err != nil || safe != 2 {
		t.Fatal("complete release admissions", safe, err)
	}
	if browser {
		runPortalBrowser(t, h, admin, author, "moderation-release-smoke.mjs", "enabled")
	}
	outage.Store(true)
	for _, text := range []string{"Manual after outage", "Expired after shutdown"} {
		if r := markerImageUpload(t, h, author, mapPath+"&expectedImages=1", text, img); r.status != 200 {
			t.Fatal(r.status)
		}
	}
	var queued, expired, public string
	for _, row := range []struct {
		text string
		dest *string
	}{{"Manual after outage", &queued}, {"Expired after shutdown", &expired}, {"Release safe map", &public}} {
		if err := h.pool.QueryRow(ctx, "SELECT f.id FROM core.community_private_media f JOIN core.content_units u ON u.id=f.unit_id WHERE u.body=$1", row.text).Scan(row.dest); err != nil {
			t.Fatal(err)
		}
	}
	if h.do("GET", "/community/media/"+queued, nil).status != 404 {
		t.Fatal("outage exposed image")
	}
	stop()
	stop = nil
	sql("UPDATE core.community_private_media SET first_uploaded_at=now()-interval '168 hours',collect_at=now() WHERE id=$1", expired)
	before, e := os.ReadDir(root)
	if e != nil {
		t.Fatal(e)
	}
	start(mount)
	mode(forumMode, false)
	mode(mapMode+"palworld", false)
	if h.do("GET", "/community/media/"+public, nil).status != 200 {
		t.Fatal("rollback hid published media")
	}
	var unit string
	if e = h.pool.QueryRow(ctx, "SELECT unit_id FROM core.community_private_media WHERE id=$1", queued).Scan(&unit); e != nil {
		t.Fatal(e)
	}
	d := h.do("POST", "/moderation/units/"+unit+"/decision", map[string]any{"expectedRevision": 1, "decision": "approve", "reason": "Reviewed synthetic attachment", "classification": "quality", "evidence": "", "qualificationCredit": false}, withBearer(admin))
	if d.status != 200 || h.do("GET", "/community/media/"+queued, nil).status != 200 {
		t.Fatalf("pending decision after rollback: %d", d.status)
	}
	if r := markerImageUpload(t, h, author, mapPath+"&mode=private&expectedImages=1", "Stale private mode", img); r.status != 409 {
		t.Fatal("private request downgraded", r.status)
	}
	deadline, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	for {
		after, e := os.ReadDir(root)
		if e == nil && len(after) == len(before)-1 {
			break
		}
		select {
		case <-deadline.Done():
			t.Fatal("core startup did not physically collect expired file")
		case <-time.After(10 * time.Millisecond):
		}
	}
	outage.Store(false)
	if browser {
		// A healthy checker must not publish maintenance edits after rollback.
		start(mount, "MODERATION_FORUM_POST_SCREENING_PORT="+port, "MODERATION_MARKER_COMMENT_SCREENING_PORT="+port)
		var postNo int64
		if err := h.pool.QueryRow(ctx, "SELECT post_no FROM core.forum_posts WHERE author_id=(SELECT id FROM core.users WHERE name='runtimeauthor') AND title='Release browser post'").Scan(&postNo); err != nil {
			t.Fatal("locate the browser-created post", err)
		}
		runPortalBrowser(t, h, admin, author, "moderation-maintenance-smoke.mjs", strconv.FormatInt(postNo, 10))
		offRouter, stopOff := h.router, stop
		stop = nil
		func() {
			defer stopOff()
			start(mount, onForum, onMap)
			onRouter := h.router
			var forumRead, mapRead atomic.Int32
			h.router = chi.NewRouter()
			h.router.Mount("/", http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if (r.URL.Path == "/api/v1/core/forum/post-intake" && forumRead.Add(1) == 1) ||
					(r.URL.Path == "/api/v1/core/map-markers/comment-intake" && mapRead.Add(1) == 1) {
					onRouter.ServeHTTP(w, r)
					return
				}
				offRouter.ServeHTTP(w, r)
			}))
			runPortalBrowser(t, h, admin, author, "moderation-mode-conflict.mjs", "mixed")
		}()
	}
	for _, game := range []string{"aion2", "palworld", "pbz", "vrising", "glimmith"} {
		start("MODERATION_MARKER_COMMENT_INTAKE_GAMES="+game, mount, "MODERATION_MARKER_COMMENT_SCREENING_PORT="+port)
		mode(forumMode, false)
		mode(mapMode+game, true)
		for _, other := range []string{"aion2", "palworld", "pbz", "vrising", "glimmith"} {
			if other != game {
				mode(mapMode+other, false)
			}
		}
		text := "Scoped release " + game
		r := markerImageUpload(t, h, author, "/map-markers/comments/with-images?map=release&marker=synthetic&mode=private&expectedImages=1&game="+game, text, img)
		if r.status != 200 {
			t.Fatalf("%s scoped upload: %d", game, r.status)
		}
		var visible bool
		if e = h.pool.QueryRow(ctx, "SELECT publication_status='published' FROM core.marker_comments WHERE game_key=$1 AND body=$2", game, text).Scan(&visible); e != nil || !visible {
			t.Fatalf("%s scoped publication: %v, %v", game, visible, e)
		}
	}
	t.Log(fmt.Sprintf("verified isolated release intake and rollback; %d files before startup collection", len(before)))
}
