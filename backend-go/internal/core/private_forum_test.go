package core_test

import (
	"bytes"
	"encoding/json"
	"fmt"
	"mime/multipart"
	"strconv"
	"testing"

	"github.com/arkive-games/arkive/backend-go/internal/core"
	"github.com/arkive-games/arkive/backend-go/internal/platform/config"
)

func completePostRequest(t *testing.T, h *harness, token string, count int, files ...[]byte) response {
	t.Helper()
	var b bytes.Buffer
	w := multipart.NewWriter(&b)
	post, _ := json.Marshal(simplePost())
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
	store := archiveFixture{}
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
	cfg.ForumPostIntake = false
	h.router = mountHarnessRouter(t, core.New(core.WithBlobStore(h.blobs), core.WithMailer(h.mailer), core.WithPrivateMedia(store)), cfg, h.pool)
	if r := h.do("PATCH", postPath, map[string]any{"title": "Other title"}, withBearer(player)); r.status != 409 {
		t.Fatalf("legacy edit: %d", r.status)
	}
	approve := func() response {
		return h.do("POST", "/moderation/units/"+unit+"/decision", map[string]any{"expectedRevision": 1, "classification": "quality", "decision": "approve", "reason": "Reviewed both images", "evidence": "", "qualificationCredit": false}, withBearer(admin))
	}
	for ref, b := range store {
		delete(store, ref)
		if r := approve(); r.status != 503 {
			t.Fatalf("missing image: %d %s", r.status, r.body)
		}
		checkReads(404)
		store[ref] = b
		break
	}
	if r := approve(); r.status != 200 {
		t.Fatalf("complete approval: %d %s", r.status, r.body)
	}
	checkReads(200)
	if r := h.do("DELETE", postPath, nil, withBearer(player)); r.status != 200 {
		t.Fatalf("withdraw: %d %s", r.status, r.body)
	}
	checkReads(404)
}
