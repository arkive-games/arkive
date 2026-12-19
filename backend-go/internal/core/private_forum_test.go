package core_test

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"mime/multipart"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"runtime"
	"strconv"
	"testing"

	"github.com/arkive-games/arkive/backend-go/internal/core"
	"github.com/arkive-games/arkive/backend-go/internal/core/privatemedia"
	"github.com/arkive-games/arkive/backend-go/internal/core/screening"
	"github.com/arkive-games/arkive/backend-go/internal/platform/config"
)

type intakeTestStore struct {
	privatemedia.Store
	missing int
}

func (s *intakeTestStore) Read(ctx context.Context, r privatemedia.Ref) ([]byte, error) {
	if r.Position == s.missing {
		return nil, privatemedia.ErrUnavailable
	}
	return s.Store.Read(ctx, r)
}

func newIntakeTestStore(t *testing.T) *intakeTestStore {
	t.Helper()
	s := &intakeTestStore{Store: archiveFixture{}, missing: -1}
	if runtime.GOOS == "linux" {
		root := t.TempDir()
		if err := os.Chmod(root, 0700); err != nil {
			t.Fatal(err)
		}
		volume, err := privatemedia.Open(root)
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() {
			if err := volume.Close(); err != nil {
				t.Error(err)
			}
		})
		s.Store = volume
		t.Log("using an owner-only Linux private volume")
	} else {
		t.Log("using an isolated private store double")
	}
	return s
}

func completePostRequest(t *testing.T, h *harness, token string, count int, files ...[]byte) response {
	t.Helper()
	return submitPostForm(t, h, token, simplePost(), count, files...)
}

func submitPostForm(t *testing.T, h *harness, token string, fields map[string]any, count int, files ...[]byte) response {
	t.Helper()
	var b bytes.Buffer
	w := multipart.NewWriter(&b)
	post, _ := json.Marshal(fields)
	if err := w.WriteField("post", string(post)); err != nil {
		t.Fatal(err)
	}
	if err := w.WriteField("count", strconv.Itoa(count)); err != nil {
		t.Fatal(err)
	}
	for _, img := range files {
		f, e := w.CreateFormFile("files", "fixture.png")
		if e != nil {
			t.Fatal(e)
		}
		if _, e = f.Write(img); e != nil {
			t.Fatal(e)
		}
	}
	if err := w.Close(); err != nil {
		t.Fatal(err)
	}
	return h.doRaw("POST", "/forum/posts/submit", b.Bytes(), w.FormDataContentType(), withBearer(token))
}

func TestForumCompletePostIntake(t *testing.T) {
	store := newIntakeTestStore(t)
	var cfg config.Config
	h := newHarnessWith(t, func(c *config.Config) { c.ForumPostIntake = true; cfg = *c }, nil, core.WithPrivateMedia(store))
	admin := promoteToAdmin(t, h, "reviewer", "reviewer@example.test")
	player := h.registerAndLogin("poster", "poster@example.test", "synthetic-password")
	im := pngFixture(t, 64, 64, 1)
	if r := completePostRequest(t, h, player, 2, im); r.status != 422 {
		t.Fatalf("incomplete: %d %s", r.status, r.body)
	}
	r := completePostRequest(t, h, player, 2, im, pngFixture(t, 64, 64, 2))
	if r.status != 200 {
		t.Fatalf("complete intake: %d %s", r.status, r.body)
	}
	no := int64(r.data(t)["postNo"].(float64))
	postPath := fmt.Sprintf("/forum/posts/%d", no)
	var unit string
	var ids []string
	if err := h.pool.QueryRow(t.Context(), `SELECT m.unit_id::text,array_agg(f.id::text ORDER BY f.position) FROM core.forum_posts p JOIN core.community_media_manifests m ON m.source_id=p.id JOIN core.community_private_media f USING(unit_id,revision) WHERE p.post_no=$1 GROUP BY m.unit_id`, no).Scan(&unit, &ids); err != nil || len(ids) != 2 {
		t.Fatalf("final manifest: %v, %v", ids, err)
	}
	checkReads := func(want int) {
		t.Helper()
		if r := h.do("GET", postPath, nil); r.status != want {
			t.Fatalf("post: %d, want %d", r.status, want)
		}
		for _, id := range ids {
			r := h.do("GET", "/community/media/"+id, nil)
			if r.status != want || r.header.Get("Cache-Control") != "private, no-store" {
				t.Fatalf("image: %d, want %d", r.status, want)
			}
		}
	}
	checkReads(404)
	for _, id := range ids {
		path := "/moderation/units/" + unit + "/revisions/1/attachments/" + id
		for _, tt := range []struct {
			token string
			want  int
		}{{"", 401}, {player, 403}, {admin, 200}} {
			resp := h.do("GET", path, nil, withBearer(tt.token))
			if resp.status != tt.want || resp.header.Get("Cache-Control") != "private, no-store" {
				t.Fatalf("review attachment: %d want %d; cache %q", resp.status, tt.want, resp.header.Get("Cache-Control"))
			}
		}
	}
	cfg.ForumPostIntake = false
	h.router = mountHarnessRouter(t, core.New(core.WithBlobStore(h.blobs), core.WithMailer(h.mailer), core.WithPrivateMedia(store)), cfg, h.pool)
	if r := h.do("PATCH", postPath, map[string]any{"title": "Other title"}, withBearer(player)); r.status != 409 {
		t.Fatalf("legacy edit: %d", r.status)
	}
	approve := func() response {
		return h.do("POST", "/moderation/units/"+unit+"/decision", map[string]any{"expectedRevision": 1, "classification": "quality", "decision": "approve", "reason": "Reviewed both images", "evidence": "", "qualificationCredit": false}, withBearer(admin))
	}
	store.missing = 1
	if r := approve(); r.status != 503 {
		t.Fatalf("missing image: %d %s", r.status, r.body)
	}
	checkReads(404)
	store.missing = -1
	if r := approve(); r.status != 200 {
		t.Fatalf("complete approval: %d %s", r.status, r.body)
	}
	checkReads(200)
	detail := h.do("GET", postPath, nil).data(t)
	listed, ok := detail["images"].([]any)
	if !ok || len(listed) != len(ids) {
		t.Fatalf("published post images: %v", detail["images"])
	}
	for i, im := range listed {
		if im.(map[string]any)["url"] != apiPrefix+"/core/community/media/"+ids[i] {
			t.Fatal("incorrect public image order or route")
		}
	}
	if r := h.do("DELETE", postPath, nil, withBearer(player)); r.status != 200 {
		t.Fatalf("withdraw: %d %s", r.status, r.body)
	}
	checkReads(404)
}

func TestForumPostBrowser(t *testing.T) {
	if os.Getenv("ARKIVE_FORUM_POST_BROWSER") != "1" {
		t.Skip("requires an isolated local portal build and browser")
	}
	store := newIntakeTestStore(t)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			Request, Policy string
			Items           []screening.Item
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil || len(req.Items) < 4 {
			t.Error("invalid browser screening manifest")
			return
		}
		var results []map[string]any
		for i := range req.Items {
			if req.Items[0].Text == "Missing result" && i == len(req.Items)-1 {
				continue
			}
			verdict := "safe"
			if req.Items[0].Text != "All clear" && i == len(req.Items)-1 {
				verdict = "review"
			}
			results = append(results, map[string]any{"index": i, "verdict": verdict})
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"request": req.Request, "policy": req.Policy, "results": results})
	}))
	defer server.Close()
	h := newHarnessWith(t, func(c *config.Config) {
		c.ForumPostIntake = true
		c.ForumPostScreeningPort = server.Listener.Addr().(*net.TCPAddr).Port
	}, nil, core.WithPrivateMedia(store))
	admin := promoteToAdmin(t, h, "reviewer", "reviewer@example.test")
	player := h.registerAndLogin("poster", "poster@example.test", "synthetic-password")
	if _, err := h.pool.Exec(t.Context(), `UPDATE core.users SET is_verified=true,created_at=now()-interval '8 days' WHERE name='poster'`); err != nil {
		t.Fatal(err)
	}
	runPortalBrowser(t, h, admin, player, "moderation-post-smoke.mjs", "")
}
