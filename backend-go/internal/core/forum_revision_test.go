package core_test

import (
	"bytes"
	"encoding/json"
	"fmt"
	"mime/multipart"
	"strconv"
	"testing"

	"github.com/arkive-games/arkive/backend-go/internal/core"
	"github.com/arkive-games/arkive/backend-go/internal/core/forum"
	"github.com/arkive-games/arkive/backend-go/internal/platform/config"
)

func replaceForm(t *testing.T, h *harness, player, path string, edit forum.ReplaceInput, images ...[]byte) response {
	t.Helper()
	var b bytes.Buffer
	w := multipart.NewWriter(&b)
	jsonBody, err := json.Marshal(edit)
	if err != nil {
		t.Fatal(err)
	}
	if err = w.WriteField("post", string(jsonBody)); err != nil {
		t.Fatal(err)
	}
	if err = w.WriteField("count", strconv.Itoa(len(edit.Order))); err != nil {
		t.Fatal(err)
	}
	for _, im := range images {
		f, err := w.CreateFormFile("files", "sample.png")
		if err != nil {
			t.Fatal(err)
		}
		if _, err = f.Write(im); err != nil {
			t.Fatal(err)
		}
	}
	if err = w.Close(); err != nil {
		t.Fatal(err)
	}
	return h.doRaw("PUT", path, b.Bytes(), w.FormDataContentType(), withBearer(player))
}

func TestLegacyPostRevisionRequiresExplicitImageIntent(t *testing.T) {
	store := newIntakeTestStore(t)
	var cfg config.Config
	h := newHarnessWith(t, func(c *config.Config) { cfg = *c }, nil, core.WithPrivateMedia(store))
	author := h.registerAndLogin("author", "author@example.test", "synthetic-password")
	admin := promoteToAdmin(t, h, "reviewer", "reviewer@example.test")
	no := h.mustCreatePost(author, simplePost())
	twin := h.mustCreatePost(author, simplePost())
	im := pngOf(t, 72, 72)
	old := attachImage(t, h, author, no, 0, im)
	if old.status != 200 {
		t.Fatal(old.status)
	}
	shared := attachImage(t, h, author, twin, 0, im)
	if shared.status != 200 || shared.data(t)["url"] != old.data(t)["url"] {
		t.Fatal("shared fixture not confirmed")
	}
	mode := func(enabled bool) {
		cfg.ForumPostIntake = enabled
		h.router = mountHarnessRouter(t, core.New(core.WithBlobStore(h.blobs), core.WithMailer(h.mailer), core.WithPrivateMedia(store)), cfg, h.pool)
	}
	mode(true)
	path := fmt.Sprintf("/forum/posts/%d", no)
	head := h.do("GET", path+"/edit-revision", nil, withBearer(author)).data(t)
	if head["legacyImages"] != true {
		t.Fatal("missing legacy image prompt")
	}
	draft := forum.ReplaceInput{Revision: int64(head["revision"].(float64)), SourceStamp: head["sourceStamp"].(string), Title: "Updated title", Body: "Updated body", Order: []string{}}
	if r := replaceForm(t, h, author, path+"/edit-revision", draft); r.status != 409 {
		t.Fatalf("implicit removal %d", r.status)
	}
	draft.RemoveAll = true
	r := replaceForm(t, h, author, path+"/edit-revision", draft)
	if r.status != 200 {
		t.Fatalf("explicit removal %d %s", r.status, r.body)
	}
	if public := h.do("GET", path, nil).data(t); public["title"] != simplePost()["title"] || len(public["images"].([]any)) != 1 {
		t.Fatal("legacy snapshot changed before approval")
	}
	mode(false)
	if r := h.do("PATCH", path, map[string]any{"title": "Partial"}, withBearer(author)); r.status != 409 {
		t.Fatalf("unversioned rollback edit %d", r.status)
	}
	var unit string
	var rev int
	if err := h.pool.QueryRow(t.Context(), `SELECT u.id::text,u.revision FROM core.content_units u JOIN core.forum_posts p ON p.id=u.source_id WHERE p.post_no=$1 ORDER BY revision DESC LIMIT 1`, no).Scan(&unit, &rev); err != nil {
		t.Fatal(err)
	}
	r = h.do("POST", "/moderation/units/"+unit+"/decision", map[string]any{"expectedRevision": rev, "decision": "approve", "classification": "quality", "reason": "Reviewed text", "evidence": "", "qualificationCredit": false}, withBearer(admin))
	if r.status != 200 {
		t.Fatalf("rollback approval %d %s", r.status, r.body)
	}
	if public := h.do("GET", path, nil).data(t); public["title"] != draft.Title || len(public["images"].([]any)) != 0 {
		t.Fatal("legacy refs retained after approval")
	}
	other := h.do("GET", fmt.Sprintf("/forum/posts/%d", twin), nil).data(t)
	if other["images"].([]any)[0].(map[string]any)["url"] != old.data(t)["url"] {
		t.Fatal("shared legacy image disturbed")
	}
}

func TestForumPostRevisionSwitch(t *testing.T) {
	store := newIntakeTestStore(t)
	h := newHarnessWith(t, func(c *config.Config) { c.ForumPostIntake = true }, nil, core.WithPrivateMedia(store))
	reviewer := promoteToAdmin(t, h, "reviewer", "reviewer@example.test")
	author := h.registerAndLogin("author", "author@example.test", "synthetic-password")
	im0, im1, im2 := pngFixture(t, 64, 70, 1), pngFixture(t, 72, 80, 2), pngFixture(t, 80, 90, 3)
	post := completePostRequest(t, h, author, 2, im0, im1)
	if post.status != 200 {
		t.Fatalf("post: %d %s", post.status, post.body)
	}
	no := int64(post.data(t)["postNo"].(float64))
	path := fmt.Sprintf("/forum/posts/%d", no)
	unit := func(rev int) string {
		t.Helper()
		var id string
		if err := h.pool.QueryRow(t.Context(), `SELECT u.id::text FROM core.content_units u JOIN core.forum_posts p ON p.id=u.source_id WHERE p.post_no=$1 AND u.revision=$2`, no, rev).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	approve := func(id string, rev int) response {
		return h.do("POST", "/moderation/units/"+id+"/decision", map[string]any{"expectedRevision": rev, "decision": "approve", "classification": "quality", "reason": "Checked synthetic fixtures", "evidence": "", "qualificationCredit": false}, withBearer(reviewer))
	}
	if r := approve(unit(1), 1); r.status != 200 {
		t.Fatalf("initial approval: %d %s", r.status, r.body)
	}
	getEdit := func() forum.EditState {
		t.Helper()
		r := h.do("GET", path+"/edit-revision", nil, withBearer(author))
		if r.status != 200 || r.header.Get("Cache-Control") != "private, no-store" {
			t.Fatalf("load editor: %d %s", r.status, r.body)
		}
		var body struct{ Data forum.EditState }
		if err := json.Unmarshal(r.body, &body); err != nil {
			t.Fatal(err)
		}
		return body.Data
	}
	old := getEdit()
	if len(old.Images) != 2 {
		t.Fatal(old.Images)
	}
	draft := forum.ReplaceInput{Revision: old.Revision, SourceStamp: old.SourceStamp, Title: "New title", Body: "New body", Order: []string{old.Images[0].ID.String(), ""}}
	if r := replaceForm(t, h, author, path+"/edit-revision", draft, im2); r.status != 200 {
		t.Fatalf("replace: %d %s", r.status, r.body)
	}
	current := getEdit()
	if current.Revision != 2 || current.Title != "New title" || len(current.Images) != 2 {
		t.Fatalf("bad editor: %#v", current)
	}
	public := func(want string) {
		t.Helper()
		r := h.do("GET", path, nil)
		if r.status != 200 || r.data(t)["title"] != want {
			t.Fatalf("public post: %d %s", r.status, r.body)
		}
	}
	readable := func(e forum.EditState, want int) {
		t.Helper()
		for _, im := range e.Images {
			r := h.do("GET", "/community/media/"+im.ID.String(), nil)
			if r.status != want {
				t.Fatalf("media %s: %d want %d", im.ID, r.status, want)
			}
		}
	}
	public(old.Title)
	readable(old, 200)
	readable(current, 404)
	if r := replaceForm(t, h, author, path+"/edit-revision", draft, im2); r.status != 409 {
		t.Fatalf("stale edit %d", r.status)
	}
	store.missing = 1
	if r := approve(unit(2), 2); r.status != 503 {
		t.Fatalf("missing file: %d %s", r.status, r.body)
	}
	store.missing = -1
	public(old.Title)
	if r := approve(unit(2), 2); r.status != 200 {
		t.Fatalf("complete approval: %d %s", r.status, r.body)
	}
	public(current.Title)
	readable(old, 404)
	readable(current, 200)
	var credits int
	if err := h.pool.QueryRow(t.Context(), `SELECT count(*) FROM core.moderation_credits`).Scan(&credits); err != nil || credits != 0 {
		t.Fatalf("credit %d: %v", credits, err)
	}
}
