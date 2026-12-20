package core_test

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

func TestPendingAvatarPreview(t *testing.T) {
	h := newHarness(t)
	admin := h.registerAndLogin("reviewer", "reviewer@example.test", "synthetic-password")
	h.promoteToSiteAdmin(admin)
	author := h.registerAndLogin("uploader", "uploader@example.test", "synthetic-password")
	mod := h.registerAndLogin("moderator", "moderator@example.test", "synthetic-password")
	if h.grantRole(admin, "palworld", h.uidOf(mod), "game_moderator").status != 200 {
		t.Fatal("moderator setup")
	}
	mem := memoryStore(t, h)
	upload := func(token string, seed int) {
		t.Helper()
		r := h.uploadFileAs("/users/me/avatar", "synthetic.png", "", pngFixture(t, 64, 64, seed), withBearer(token))
		if r.status != 200 || !isPreset(avatarURLOf(t, r)) {
			t.Fatalf("upload status %d or public avatar changed", r.status)
		}
	}
	upload(author, 9)
	var id, key string
	var revision int
	ctx := context.Background()
	// This is the historical persisted record format, not a seeded preview URL.
	if err := h.pool.QueryRow(ctx, `SELECT id::text,revision,fields->>'avatarKey' FROM core.content_units WHERE title='Public avatar update' AND media='[]'::jsonb`).Scan(&id, &revision, &key); err != nil {
		t.Fatal(err)
	}
	path := func(rev int) string { return fmt.Sprintf("/moderation/units/%s/revisions/%d/avatar", id, rev) }
	peek := func(route, token string, want int) response {
		t.Helper()
		var opts []requestOption
		if token != "" {
			opts = append(opts, withBearer(token))
		}
		r := h.do("GET", route, nil, opts...)
		if r.status != want || r.header.Get("Cache-Control") != "private, no-store" {
			t.Fatalf("preview: got %d want %d, cache %q", r.status, want, r.header.Get("Cache-Control"))
		}
		return r
	}
	peek(path(revision), "", 401)
	peek(path(revision), author, 403)
	peek(path(revision), mod, 403)
	q := h.do("GET", "/moderation/units?type=profile", nil, withBearer(admin))
	if q.status != 200 || bytes.Contains(q.body, []byte(key)) || !bytes.Contains(q.body, []byte("privateAvatar")) {
		t.Fatal("candidate key leaked or protected preview marker missing")
	}
	r := peek(path(revision), admin, 200)
	obj, _ := mem.Get(key)
	if !bytes.Equal(obj.Body, r.body) || r.header.Get("Content-Type") != "image/png" {
		t.Fatal("preview differs from normalized upload")
	}
	if os.Getenv("ARKIVE_AVATAR_BROWSER_TEST") == "1" {
		runAvatarBrowser(t, h, admin, author, "ready")
		runAvatarBrowser(t, h, admin, author, "retry")
	}
	upload(author, 10)
	peek(path(revision), admin, 404)
	stale := h.do("POST", fmt.Sprintf("/moderation/units/%s/decision", id), map[string]any{
		"decision": "approve", "expectedRevision": revision, "classification": "quality", "reason": "Reviewed the earlier synthetic image", "qualificationCredit": false, "evidence": "",
	}, withBearer(admin))
	if stale.status != 409 {
		t.Fatalf("stale approval: %d", stale.status)
	}
	revision++
	next := peek(path(revision), admin, 200)
	if bytes.Equal(r.body, next.body) {
		t.Fatal("previous revision returned")
	}
	var current string
	if err := h.pool.QueryRow(ctx, `SELECT fields->>'avatarKey' FROM core.content_units WHERE id=$1`, id).Scan(&current); err != nil {
		t.Fatal(err)
	}
	upload(mod, 11)
	var other string
	if err := h.pool.QueryRow(ctx, `SELECT fields->>'avatarKey' FROM core.content_units WHERE id<>$1 AND title='Public avatar update'`, id).Scan(&other); err != nil {
		t.Fatal(err)
	}
	setKey := func(k string) {
		t.Helper()
		if _, err := h.pool.Exec(ctx, `UPDATE core.content_units SET fields=jsonb_build_object('avatarKey',$2::text) WHERE id=$1`, id, k); err != nil {
			t.Fatal(err)
		}
	}
	setKey(other)
	peek(path(revision), admin, 404)
	setKey(current)
	if err := mem.Delete(ctx, current); err != nil {
		t.Fatal(err)
	}
	peek(path(revision), admin, 404)
	res := h.do("POST", fmt.Sprintf("/moderation/units/%s/decision", id), map[string]any{
		"decision": "approve", "expectedRevision": revision, "classification": "quality", "reason": "Synthetic verification", "qualificationCredit": false, "evidence": "",
	}, withBearer(admin))
	if res.status != 404 {
		t.Fatalf("approval with vanished candidate: %d %s", res.status, res.body)
	}
	if os.Getenv("ARKIVE_AVATAR_BROWSER_TEST") == "1" {
		runAvatarBrowser(t, h, admin, author, "missing")
	}
}

// Optional full-stack smoke: real auth and upload handlers plus the unmodified
// portal build. Bind exclusively to loopback and never accept an external origin.
func runAvatarBrowser(t *testing.T, h *harness, admin, author, scenario string) {
	runPortalBrowser(t, h, admin, author, "moderation-avatar-smoke.mjs", scenario)
}

func runPortalBrowser(t *testing.T, h *harness, admin, author, script, scenario string) {
	t.Helper()
	frontend, err := filepath.Abs("../../../frontend")
	if err != nil {
		t.Fatal(err)
	}
	if override := os.Getenv("ARKIVE_AVATAR_TEST_FRONTEND"); override != "" {
		frontend = override
	}
	dist := filepath.Join(frontend, "apps", "meta", "dist")
	if _, err := os.Stat(filepath.Join(dist, "index.html")); err != nil {
		t.Fatal("build meta with VITE_API_BASE_URL=.")
	}
	listener, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	mux := http.NewServeMux()
	mux.Handle("/api/", h.router)
	if images, ok := h.blobs.(*directTestImages); ok {
		mux.HandleFunc("/test-images/avatars/u/", func(w http.ResponseWriter, r *http.Request) {
			obj, found := images.Get(strings.TrimPrefix(r.URL.Path, "/test-images/"))
			if !found {
				http.NotFound(w, r)
				return
			}
			w.Header().Set("Content-Type", obj.ContentType)
			w.Write(obj.Body)
		})
	}
	mux.Handle("/", http.FileServer(http.Dir(dist)))
	server := &http.Server{Handler: mux}
	go server.Serve(listener)
	defer server.Close()
	cmd := exec.Command("node", filepath.Join(frontend, "scripts", script), scenario)
	cmd.Env = append(os.Environ(), "ARKIVE_BROWSER_ORIGIN=http://"+listener.Addr().String())
	session, err := json.Marshal([]string{admin, author})
	if err != nil {
		t.Fatal(err)
	}
	cmd.Stdin = strings.NewReader(string(session))
	if output, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("browser smoke: %v: %s", err, output)
	}
}
