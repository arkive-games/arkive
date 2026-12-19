package core_test

import (
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/arkive-games/arkive/backend-go/internal/core"
	"github.com/arkive-games/arkive/backend-go/internal/core/forum"
	"github.com/arkive-games/arkive/backend-go/internal/core/screening"
	"github.com/arkive-games/arkive/backend-go/internal/platform/config"
)

func TestForumRevisionReceiptOrdering(t *testing.T) {
	for _, action := range []string{"replace", "reject", "withdraw"} {
		t.Run(action, func(t *testing.T) {
			started, release := make(chan struct{}), make(chan struct{})
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				var req struct {
					Request, Policy string
					Items           []screening.Item
				}
				if err := json.NewDecoder(r.Body).Decode(&req); err != nil || len(req.Items) != 3 {
					t.Error("invalid synthetic manifest")
					return
				}
				if req.Items[0].Text == "First edit" {
					close(started)
					select {
					case <-release:
					case <-r.Context().Done():
						return
					}
				}
				verdict := "safe"
				if req.Items[0].Text == "Second edit" {
					verdict = "review"
				}
				fmt.Fprintf(w, `{"request":%q,"policy":%q,"results":[{"index":0,"verdict":"safe"},{"index":1,"verdict":"safe"},{"index":2,"verdict":%q}]}`, req.Request, req.Policy, verdict)
			}))
			defer server.Close()
			h := newHarnessWith(t, func(c *config.Config) {
				c.ForumPostIntake = true
				c.ForumPostScreeningPort = server.Listener.Addr().(*net.TCPAddr).Port
			}, nil, core.WithPrivateMedia(newIntakeTestStore(t)))
			reviewer := promoteToAdmin(t, h, "reviewer", "reviewer@example.test")
			author := h.registerAndLogin("author", "author@example.test", "synthetic-password")
			if _, err := h.pool.Exec(t.Context(), `UPDATE core.users SET is_verified=true,created_at=now()-interval '8 days' WHERE name='author'`); err != nil {
				t.Fatal(err)
			}
			post := completePostRequest(t, h, author, 1, pngFixture(t, 64, 64, 1))
			if post.status != 200 {
				t.Fatal(post.status)
			}
			path := fmt.Sprintf("/forum/posts/%d", int64(post.data(t)["postNo"].(float64)))
			draft := func(title string) forum.ReplaceInput {
				head := h.do("GET", path+"/edit-revision", nil, withBearer(author)).data(t)
				return forum.ReplaceInput{Revision: int64(head["revision"].(float64)), SourceStamp: head["sourceStamp"].(string), Title: title, Body: "Revised body", Order: []string{""}}
			}
			a, im := draft("First edit"), pngFixture(t, 66, 66, 2)
			done := make(chan response, 1)
			go func() { done <- replaceForm(t, h, author, path+"/edit-revision", a, im) }()
			select {
			case <-started:
			case <-time.After(3 * time.Second):
				t.Fatal("first edit did not reach the local checker")
			}
			var unit, image string
			if err := h.pool.QueryRow(t.Context(), `SELECT u.id::text,f.id::text FROM core.content_units u JOIN core.community_private_media f ON f.unit_id=u.id WHERE u.revision=2`).Scan(&unit, &image); err != nil {
				t.Fatal(err)
			}
			var newerImage string
			switch action {
			case "replace":
				r := replaceForm(t, h, author, path+"/edit-revision", draft("Second edit"), pngFixture(t, 68, 68, 3))
				if r.status != 200 {
					t.Fatal(r.status)
				}
				newerImage = r.data(t)["images"].([]any)[0].(map[string]any)["id"].(string)
			case "reject":
				r := h.do("POST", "/moderation/units/"+unit+"/decision", map[string]any{"expectedRevision": 2, "decision": "reject", "classification": "quality", "evidence": "", "reason": "Reviewed edit", "qualificationCredit": false}, withBearer(reviewer))
				if r.status != 200 {
					t.Fatal(r.status)
				}
			case "withdraw":
				if r := h.do("DELETE", path, nil, withBearer(author)); r.status != 200 {
					t.Fatal(r.status)
				}
			}
			type totals struct{ Credits, Decisions, Notifications int }
			snapshot := func() totals {
				var n totals
				err := h.pool.QueryRow(t.Context(), `SELECT (SELECT count(*) FROM core.moderation_credits),(SELECT count(*) FROM core.moderation_decisions),(SELECT count(*) FROM core.notifications)`).Scan(&n.Credits, &n.Decisions, &n.Notifications)
				if err != nil {
					t.Fatal(err)
				}
				return n
			}
			before := snapshot()
			close(release)
			if r := <-done; r.status != 200 {
				t.Fatal(r.status)
			}
			var outcome string
			if err := h.pool.QueryRow(t.Context(), `SELECT outcome FROM core.community_screenings WHERE unit_id=$1 AND revision=2`, unit).Scan(&outcome); err != nil || outcome != "stale" {
				t.Fatalf("receipt=%s err=%v", outcome, err)
			}
			if after := snapshot(); after != before || after.Credits != 0 {
				t.Fatalf("receipt altered history: %#v -> %#v", before, after)
			}
			read := h.do("GET", path, nil)
			if action == "withdraw" {
				if read.status != 404 {
					t.Fatal(read.status)
				}
			} else if read.status != 200 || read.data(t)["title"] != simplePost()["title"] {
				t.Fatalf("old snapshot lost: %d", read.status)
			}
			for _, id := range []string{image, newerImage} {
				if id != "" && h.do("GET", "/community/media/"+id, nil).status != 404 {
					t.Fatal("unpublished revision image readable")
				}
			}
		})
	}
}
