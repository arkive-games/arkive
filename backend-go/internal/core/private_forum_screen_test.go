package core_test

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"

	"github.com/arkive-games/arkive/backend-go/internal/core"
	"github.com/arkive-games/arkive/backend-go/internal/core/screening"
	"github.com/arkive-games/arkive/backend-go/internal/platform/config"
)

func TestCompletePostScreensTheSubmittedRevision(t *testing.T) {
	var calls atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			Request, Policy string
			Items           []screening.Item
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil || len(req.Items) != 6 {
			t.Error("incomplete screening request")
			return
		}
		calls.Add(1)
		items := req.Items
		if items[1].Text != "A body" || items[2].Text != "Tag" || items[3].Text != "discussion" ||
			len(items[4].Image) == 0 || len(items[5].Image) == 0 || bytes.Equal(items[4].Image, items[5].Image) {
			t.Error("screen did not receive the complete submitted fields and distinct normalized images")
		}
		results := make([]map[string]any, 0, len(items))
		for i := range items {
			if items[0].Text == "Incomplete" && i == 5 {
				continue
			}
			verdict := "safe"
			if items[0].Text == "Risk" && i == 5 {
				verdict = "review"
			}
			results = append(results, map[string]any{"index": i, "verdict": verdict})
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"request": req.Request, "policy": req.Policy, "results": results})
	}))
	defer server.Close()
	store := newIntakeTestStore(t)
	h := newHarnessWith(t, func(c *config.Config) {
		c.ForumPostIntake = true
		c.ForumPostScreeningPort = server.Listener.Addr().(*net.TCPAddr).Port
	}, nil, core.WithPrivateMedia(store))
	player := h.registerAndLogin("poster", "poster@example.test", "synthetic-password")
	if _, err := h.pool.Exec(t.Context(), `UPDATE core.users SET is_verified=true,created_at=now()-interval '8 days' WHERE name='poster'`); err != nil {
		t.Fatal(err)
	}
	im0, im1 := pngFixture(t, 64, 64, 1), pngFixture(t, 64, 64, 2)
	for _, tt := range []struct {
		title, body, outcome, state string
		want                        int
	}{
		{"Complete", "A body", "safe", "published", 200},
		{"Risk", "A body", "review", "pending", 404},
		{"Incomplete", "A body", "incomplete", "pending", 404},
		{"Link", "https://example.invalid", "manual", "pending", 404},
	} {
		post := simplePost()
		post["title"], post["body"], post["tags"], post["topic"] = tt.title, tt.body, []string{"Tag"}, "discussion"
		r := submitPostForm(t, h, player, post, 2, im0, im1)
		if r.status != 200 {
			t.Fatalf("%s submission: %d %s", tt.title, r.status, r.body)
		}
		no := int64(r.data(t)["postNo"].(float64))
		var state, outcome string
		var ids []string
		err := h.pool.QueryRow(t.Context(), `SELECT u.state,s.outcome,array_agg(f.id::text ORDER BY f.position) FROM core.content_units u JOIN core.community_screenings s ON s.unit_id=u.id AND s.revision=u.revision JOIN core.community_private_media f ON f.unit_id=u.id AND f.revision=u.revision JOIN core.forum_posts p ON p.id=u.source_id WHERE p.post_no=$1 GROUP BY u.state,s.outcome`, no).Scan(&state, &outcome, &ids)
		if err != nil || state != tt.state || outcome != tt.outcome || len(ids) != 2 {
			t.Fatalf("%s: state=%s outcome=%s attachments=%d: %v", tt.title, state, outcome, len(ids), err)
		}
		read := h.do("GET", fmt.Sprintf("/forum/posts/%d", no), nil)
		if read.status != tt.want || (tt.want == 200 && (read.data(t)["title"] != tt.title || read.data(t)["body"] != tt.body)) {
			t.Fatalf("%s public post: %d", tt.title, read.status)
		}
		for _, id := range ids {
			if read := h.do("GET", "/community/media/"+id, nil); read.status != tt.want {
				t.Fatalf("%s public image: %d", tt.title, read.status)
			}
		}
	}
	var credit int
	if err := h.pool.QueryRow(t.Context(), `SELECT count(*) FROM core.moderation_credits`).Scan(&credit); err != nil || credit != 0 || calls.Load() != 3 {
		t.Fatalf("credit=%d calls=%d err=%v", credit, calls.Load(), err)
	}
}

func TestCompletePostLateReceiptAndOverload(t *testing.T) {
	started := make(chan struct{}, 2)
	release := make(chan struct{})
	var calls atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			Request, Policy string
			Items           []screening.Item
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil || len(req.Items) != 3 {
			t.Error("wrong multipart screening manifest")
			return
		}
		calls.Add(1)
		started <- struct{}{}
		select {
		case <-release:
		case <-r.Context().Done():
			return
		}
		fmt.Fprintf(w, `{"request":%q,"policy":%q,"results":[{"index":0,"verdict":"safe"},{"index":1,"verdict":"safe"},{"index":2,"verdict":"safe"}]}`, req.Request, req.Policy)
	}))
	defer server.Close()
	store := newIntakeTestStore(t)
	h := newHarnessWith(t, func(c *config.Config) {
		c.ForumPostIntake = true
		c.ForumPostScreeningPort = server.Listener.Addr().(*net.TCPAddr).Port
	}, nil, core.WithPrivateMedia(store))
	admin := promoteToAdmin(t, h, "reviewer", "reviewer@example.test")
	var tokens []string
	for _, name := range []string{"first", "second", "third"} {
		tokens = append(tokens, h.registerAndLogin(name, name+"@example.test", "synthetic-password"))
	}
	if _, err := h.pool.Exec(t.Context(), `UPDATE core.users SET is_verified=true,created_at=now()-interval '8 days' WHERE name IN ('first','second','third')`); err != nil {
		t.Fatal(err)
	}
	im := pngFixture(t, 64, 64, 1)
	results := make(chan response, 2)
	for _, tok := range tokens[:2] {
		go func() { results <- completePostRequest(t, h, tok, 1, im) }()
		select {
		case <-started:
		case <-time.After(3 * time.Second):
			t.Fatal("screen did not start")
		}
	}
	r := completePostRequest(t, h, tokens[2], 1, im)
	if r.status != 200 {
		t.Fatalf("third completed intake: %d %s", r.status, r.body)
	}
	var unit string
	if err := h.pool.QueryRow(t.Context(), `SELECT u.id::text FROM core.content_units u JOIN core.users a ON a.id=u.author_id WHERE a.name='first'`).Scan(&unit); err != nil {
		t.Fatal(err)
	}
	if r := h.do("POST", "/moderation/units/"+unit+"/decision", map[string]any{"expectedRevision": 1, "classification": "quality", "decision": "reject", "reason": "Synthetic manual decision", "evidence": "Synthetic fixture", "qualificationCredit": false}, withBearer(admin)); r.status != 200 {
		t.Fatalf("manual decision: %d %s", r.status, r.body)
	}
	close(release)
	for range 2 {
		if r := <-results; r.status != 200 {
			t.Fatalf("delayed submission: %d %s", r.status, r.body)
		}
	}
	for _, tt := range []struct{ name, state, outcome string }{{"first", "rejected", "stale"}, {"second", "published", "safe"}, {"third", "pending", "overloaded"}} {
		var state, outcome string
		err := h.pool.QueryRow(t.Context(), `SELECT p.publication_status,s.outcome FROM core.community_screenings s JOIN core.content_units u ON u.id=s.unit_id AND u.revision=s.revision JOIN core.forum_posts p ON p.id=u.source_id JOIN core.users a ON a.id=u.author_id WHERE a.name=$1`, tt.name).Scan(&state, &outcome)
		if err != nil || state != tt.state || outcome != tt.outcome {
			t.Fatalf("%s: state=%s outcome=%s err=%v", tt.name, state, outcome, err)
		}
	}
	if calls.Load() != 2 {
		t.Fatalf("calls=%d", calls.Load())
	}
}
