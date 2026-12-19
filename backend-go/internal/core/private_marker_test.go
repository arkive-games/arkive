package core_test

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/arkive-games/arkive/backend-go/internal/core"
	"github.com/arkive-games/arkive/backend-go/internal/core/screening"
	"github.com/arkive-games/arkive/backend-go/internal/platform/blob"
	"github.com/arkive-games/arkive/backend-go/internal/platform/config"
)

func TestPrivateMarkerScreening(t *testing.T) {
	var calls atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			Request, Policy string
			Items           []screening.Item
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil || len(req.Items) != 3 || req.Items[0].Type != "text" || len(req.Items[1].Image) == 0 || len(req.Items[2].Image) == 0 || bytes.Equal(req.Items[1].Image, req.Items[2].Image) {
			t.Error("expected body and two distinct normalized images")
			return
		}
		calls.Add(1)
		results := []map[string]any{}
		for i := range req.Items {
			if i == 2 && req.Items[0].Text == "Incomplete" {
				continue
			}
			v := "safe"
			if i == 2 && req.Items[0].Text == "Risk" {
				v = "review"
			}
			results = append(results, map[string]any{"index": i, "verdict": v})
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"request": req.Request, "policy": req.Policy, "results": results})
	}))
	defer server.Close()
	h := newHarnessWith(t, func(c *config.Config) {
		c.MarkerCommentIntake = true
		c.MarkerCommentScreeningPort = server.Listener.Addr().(*net.TCPAddr).Port
	}, nil, core.WithPrivateMedia(newIntakeTestStore(t)))
	token := h.registerAndLogin("mapwriter", "writer@example.test", "synthetic-password")
	if _, err := h.pool.Exec(t.Context(), `UPDATE core.users SET is_verified=true,created_at=now()-interval '8 days' WHERE name='mapwriter'`); err != nil {
		t.Fatal(err)
	}
	for _, tt := range []struct {
		text, outcome, state string
		status               int
	}{{"Complete", "safe", "published", 200}, {"Incomplete", "incomplete", "pending", 404}, {"Risk", "review", "pending", 404}, {"https://example.invalid", "manual", "pending", 404}} {
		r := markerImageUpload(t, h, token, "/map-markers/comments/with-images"+markerImageQuery+"&expectedImages=2", tt.text, pngFixture(t, 64, 64, 1), pngFixture(t, 64, 64, 2))
		if r.status != 200 {
			t.Fatalf("upload: %s", r.body)
		}
		id := r.data(t)["comment"].(map[string]any)["id"]
		var state, outcome string
		var ids []string
		err := h.pool.QueryRow(t.Context(), `SELECT u.state,s.outcome,ARRAY(SELECT id::text FROM core.community_private_media WHERE unit_id=u.id AND revision=u.revision ORDER BY position) FROM core.content_units u JOIN core.community_screenings s ON s.unit_id=u.id AND s.revision=u.revision WHERE u.source_id=$1`, id).Scan(&state, &outcome, &ids)
		if err != nil || state != tt.state || outcome != tt.outcome || len(ids) != 2 {
			t.Fatalf("%s: state=%s outcome=%s: %v", tt.text, state, outcome, err)
		}
		for _, fid := range ids {
			if r := h.do("GET", "/community/media/"+fid, nil); r.status != tt.status {
				t.Fatalf("%s image: %d", tt.text, r.status)
			}
		}
	}
	if calls.Load() != 3 {
		t.Fatalf("screening calls: %d", calls.Load())
	}
}

func TestPrivateMarkerBrowser(t *testing.T) {
	if os.Getenv("ARKIVE_FORUM_POST_BROWSER") != "1" {
		t.Skip("requires an isolated built portal")
	}
	started, release := make(chan struct{}), make(chan struct{})
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			Request, Policy string
			Items           []screening.Item
		}
		if json.NewDecoder(r.Body).Decode(&req) != nil || len(req.Items) == 0 {
			t.Error("invalid test check")
			return
		}
		body := req.Items[0].Text
		if body == "Late reply" {
			close(started)
			select {
			case <-release:
			case <-r.Context().Done():
				return
			}
		}
		results := []map[string]any{}
		for i := range req.Items {
			if body == "Replacement parent" && i == 2 {
				continue
			}
			verdict := "review"
			if body == "Published reply" || body == "Reconfirmed reply" || body == "Late reply" || body == "Replacement after appeal" {
				verdict = "safe"
			}
			results = append(results, map[string]any{"index": i, "verdict": verdict})
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"request": req.Request, "policy": req.Policy, "results": results})
	}))
	defer server.Close()
	h := newHarnessWith(t, func(c *config.Config) {
		c.MarkerCommentIntake = true
		c.MarkerCommentScreeningPort = server.Listener.Addr().(*net.TCPAddr).Port
	}, nil, core.WithPrivateMedia(newIntakeTestStore(t)))
	author := h.registerAndLogin("mapplayer", "mapplayer@example.test", "synthetic-password")
	admin := promoteToAdmin(t, h, "mapreviewer", "mapreviewer@example.test")
	if _, err := h.pool.Exec(t.Context(), `UPDATE core.users SET is_verified=true,created_at=now()-interval '8 days' WHERE name='mapplayer'`); err != nil {
		t.Fatal(err)
	}
	h.router.Get("/api/fixture/check-started", func(w http.ResponseWriter, r *http.Request) {
		select {
		case <-started:
		case <-r.Context().Done():
		}
	})
	h.router.Post("/api/fixture/release", func(w http.ResponseWriter, r *http.Request) { close(release) })
	h.router.Post("/api/fixture/expire", func(w http.ResponseWriter, r *http.Request) {
		tag, err := h.pool.Exec(r.Context(), `UPDATE core.community_media_manifests m SET expires_at=now()-interval '1 second' FROM core.content_units u WHERE m.unit_id=u.id AND u.body='Expired reply' AND u.state='rejected' AND m.state='staged'`)
		if err != nil || tag.RowsAffected() != 1 {
			http.Error(w, "fixture expiration failed", 500)
		}
	})
	// Only the historical (pre-intake) row is seeded. All replacement
	// manifests, including the empty one, must originate in the player UI.
	const legacyKey = "markers/00000000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000002.png"
	legacy := pngOf(t, 48, 64)
	if err := h.blobs.Put(t.Context(), legacyKey, bytes.NewReader(legacy), int64(len(legacy)), blob.PutOptions{}); err != nil {
		t.Fatal(err)
	}
	h.router.Post("/api/fixture/historical", func(w http.ResponseWriter, r *http.Request) {
		tag, err := h.pool.Exec(r.Context(), `WITH c AS (INSERT INTO core.marker_comments(id,author_id,game_key,map_id,marker_id,body,publication_status)
		SELECT gen_random_uuid(),author_id,game_key,map_id,marker_id,'Historical comment','published' FROM core.marker_comments WHERE body='Replacement parent' RETURNING *)
		INSERT INTO core.marker_images(id,author_id,comment_id,game_key,map_id,marker_id,object_key,width,height,status,reviewed_by,reviewed_at)
		SELECT gen_random_uuid(),author_id,id,game_key,map_id,marker_id,$1,48,64,'published',author_id,now() FROM c`, legacyKey)
		if err != nil || tag.RowsAffected() != 1 {
			http.Error(w, "historical fixture failed", 500)
		}
	})
	runPortalBrowser(t, h, admin, author, "moderation-marker-smoke.mjs", "")
	if keys, err := h.blobs.List(t.Context(), legacyKey); err != nil || len(keys) != 1 || keys[0] != legacyKey {
		t.Fatal("historical blob was changed")
	}
	var published, penalties, overturned, credits int
	if err := h.pool.QueryRow(t.Context(), `SELECT (SELECT count(*) FROM core.content_units WHERE body IN ('Late reply','Stale appeal','Expired reply') AND state='published'),(SELECT count(*) FROM core.moderation_violations WHERE overturned_at IS NULL),(SELECT count(*) FROM core.moderation_violations WHERE overturned_at IS NOT NULL),(SELECT count(*) FROM core.moderation_credits c JOIN core.content_units u ON u.id=c.unit_id WHERE u.body!='Two synthetic marker attachments')`).Scan(&published, &penalties, &overturned, &credits); err != nil || published+penalties+credits != 0 || overturned != 2 {
		t.Fatalf("publication/penalty/corrections/credit=%d/%d/%d/%d: %v", published, penalties, overturned, credits, err)
	}
	var outcomes int
	if err := h.pool.QueryRow(t.Context(), `SELECT count(*) FROM core.content_units u JOIN core.community_screenings s ON s.unit_id=u.id WHERE (u.body IN ('Late reply','Replacement parent') AND s.outcome='incomplete') OR (u.body IN ('Replacement after appeal','Reconfirmed reply') AND s.outcome='safe')`).Scan(&outcomes); err != nil || outcomes != 4 {
		t.Fatalf("expected four final screening outcomes: %d %v", outcomes, err)
	}
}

func TestExpiredMarkerAppealCorrectsOnlyPenalty(t *testing.T) {
	h := newHarnessWith(t, func(c *config.Config) { c.MarkerCommentIntake = true }, nil, core.WithPrivateMedia(newIntakeTestStore(t)))
	player := h.registerAndLogin("mapwriter", "writer@example.test", "synthetic-password")
	admin := promoteToAdmin(t, h, "reviewer", "reviewer@example.test")
	r := markerImageUpload(t, h, player, "/map-markers/comments/with-images"+markerImageQuery+"&expectedImages=1", "Appeal fixture", pngOf(t, 88, 88))
	if r.status != 200 {
		t.Fatal(r.status)
	}
	var unit, file string
	var sevenDays bool
	if err := h.pool.QueryRow(t.Context(), `SELECT m.unit_id,f.id,m.expires_at BETWEEN now()+interval '7 days'-interval '10 seconds' AND now()+interval '7 days' FROM core.community_media_manifests m JOIN core.community_private_media f USING(unit_id,revision) WHERE source_id=$1`, r.data(t)["comment"].(map[string]any)["id"]).Scan(&unit, &file, &sevenDays); err != nil || !sevenDays {
		t.Fatalf("image deadline: %v %v", sevenDays, err)
	}
	r = h.do("POST", "/moderation/units/"+unit+"/decision", map[string]any{"expectedRevision": 1, "decision": "reject", "classification": "serious", "reason": "Synthetic rejection", "evidence": "Synthetic fixture", "qualificationCredit": false}, withBearer(admin))
	if r.status != 200 {
		t.Fatal(r.status)
	}
	r = h.do("POST", "/moderation/cases/appeals", map[string]any{"unitId": unit, "reason": "Synthetic correction"}, withBearer(player))
	if r.status != 201 {
		t.Fatal(r.status)
	}
	cid := r.data(t)["id"]
	var fourteenDays bool
	if err := h.pool.QueryRow(t.Context(), `SELECT c.appeal_deadline BETWEEN d.created_at+interval '14 days'-interval '1 second' AND d.created_at+interval '14 days'+interval '1 second' FROM core.moderation_cases c JOIN core.moderation_decisions d ON d.unit_id=c.unit_id AND d.decision='reject' WHERE c.id=$1`, cid).Scan(&fourteenDays); err != nil || !fourteenDays {
		t.Fatalf("appeal deadline: %v %v", fourteenDays, err)
	}
	if _, err := h.pool.Exec(t.Context(), `UPDATE core.community_media_manifests SET expires_at=now()-interval '1 day' WHERE unit_id=$1`, unit); err != nil {
		t.Fatal(err)
	}
	if _, err := h.pool.Exec(t.Context(), `UPDATE core.moderation_cases SET appeal_deadline=now()-interval '1 day' WHERE id=$1`, cid); err != nil {
		t.Fatal(err)
	}
	r = h.do("POST", "/moderation/cases/"+cid.(string)+"/decision", map[string]any{"expectedRevision": 1, "outcome": "overturned", "reason": "Synthetic correction", "reviewedContentRevision": 1}, withBearer(admin))
	if r.status != 200 || r.data(t)["state"] != "overturned" {
		t.Fatalf("appeal decision: %s", r.body)
	}
	var active, credits, restores int
	var notice string
	if err := h.pool.QueryRow(t.Context(), `SELECT (SELECT count(*) FROM core.moderation_violations WHERE unit_id=$1 AND overturned_at IS NULL),(SELECT count(*) FROM core.moderation_credits WHERE unit_id=$1),(SELECT count(*) FROM core.moderation_decisions WHERE unit_id=$1 AND decision='restore'),(SELECT body FROM core.notifications WHERE moderation_case_id=$2 ORDER BY created_at DESC LIMIT 1)`, unit, cid).Scan(&active, &credits, &restores, &notice); err != nil || active+credits+restores != 0 || !strings.Contains(notice, "expired") {
		t.Fatalf("correction: %d/%d/%d notice=%q err=%v", active, credits, restores, notice, err)
	}
	if h.do("GET", "/community/media/"+file, nil).status != 404 || h.do("GET", "/map-markers/comments"+markerImageQuery, nil).data(t)["count"] != float64(0) {
		t.Fatal("expired comment restored")
	}
}

func TestPrivateMarkerStoreRequiredOnlyForFiles(t *testing.T) {
	h := newHarnessWith(t, func(c *config.Config) { c.MarkerCommentIntake = true }, nil)
	player := h.registerAndLogin("mapwriter", "writer@example.test", "synthetic-password")
	r := markerImageUpload(t, h, player, "/map-markers/comments/with-images"+markerImageQuery+"&expectedImages=1", "Retain draft", pngOf(t, 88, 88))
	if r.status != 503 {
		t.Fatalf("unconfigured image upload: %d", r.status)
	}
	var total int
	if err := h.pool.QueryRow(t.Context(), `SELECT (SELECT count(*) FROM core.marker_images)+(SELECT count(*) FROM core.marker_comments)+(SELECT count(*) FROM core.content_units WHERE source_table='marker_comments')`).Scan(&total); err != nil || total != 0 {
		t.Fatalf("partial submission: %d %v", total, err)
	}
	r = h.do("POST", "/map-markers/comments", map[string]any{"game": "palworld", "map": "MainWorld", "marker": "chest-1", "body": "Text only"}, withBearer(player))
	if r.status != 201 && r.status != 200 {
		t.Fatalf("text without storage: %d %s", r.status, r.body)
	}
}

func TestPrivateMarkerSubmissionLifecycle(t *testing.T) {
	store := newIntakeTestStore(t)
	h := newHarnessWith(t, func(c *config.Config) { c.MarkerCommentIntake = true }, nil, core.WithPrivateMedia(store))
	author := h.registerAndLogin("mapauthor", "mapauthor@example.test", "synthetic-password")
	admin := promoteToAdmin(t, h, "mapreviewer", "mapreviewer@example.test")
	path := "/map-markers/comments/with-images" + markerImageQuery + "&expectedImages=2"
	if bad := markerImageUpload(t, h, author, path, "Partial", pngOf(t, 100, 64)); bad.status != 422 {
		t.Fatalf("incomplete upload: %d", bad.status)
	}
	r := markerImageUpload(t, h, author, path, "Synthetic marker comment", pngOf(t, 100, 64), pngOf(t, 64, 100))
	if r.status != 200 {
		t.Fatalf("upload: %d %s", r.status, r.body)
	}
	cid := r.data(t)["comment"].(map[string]any)["id"].(string)
	q := h.do("GET", "/moderation/units?state=pending", nil, withBearer(admin)).data(t)["results"].([]any)
	if len(q) != 1 {
		t.Fatalf("expected one review unit; got %d", len(q))
	}
	u := q[0].(map[string]any)
	if u["sourceTable"] != "marker_comments" {
		t.Fatal("wrong source")
	}
	media := u["candidate"].(map[string]any)["media"].([]any)
	if len(media) != 2 {
		t.Fatal("incomplete review manifest")
	}
	check := func(status, count int) {
		t.Helper()
		rows := h.do("GET", "/map-markers/comments"+markerImageQuery, nil).data(t)
		if rows["count"] != float64(count) {
			t.Fatalf("public count: %v", rows["count"])
		}
		if count != 0 {
			if len(rows["results"].([]any)[0].(map[string]any)["attachments"].([]any)) != 2 {
				t.Fatal("published list lacks the two images")
			}
		}
		for _, x := range media {
			id := x.(map[string]any)["id"].(string)
			res := h.do("GET", "/community/media/"+id, nil)
			if res.status != status || res.header.Get("Cache-Control") != "private, no-store" {
				t.Fatalf("image read: %d, want %d", res.status, status)
			}
		}
	}
	check(404, 0)
	for _, x := range media {
		path := fmt.Sprintf("/moderation/units/%s/revisions/1/attachments/%s", u["id"], x.(map[string]any)["id"])
		if res := h.do("GET", path, nil, withBearer(admin)); res.status != 200 || len(res.body) == 0 {
			t.Fatalf("moderator image: %d", res.status)
		}
	}
	approve := func() response {
		return h.do("POST", "/moderation/units/"+u["id"].(string)+"/decision", map[string]any{"expectedRevision": 1, "decision": "approve", "classification": "quality", "qualificationCredit": false, "reason": "Reviewed both synthetic images", "evidence": ""}, withBearer(admin))
	}
	store.missing = 1
	if r := approve(); r.status != 503 {
		t.Fatalf("missing image: %d %s", r.status, r.body)
	}
	store.missing = -1
	check(404, 0)
	if r := approve(); r.status != 200 {
		t.Fatalf("approve: %d %s", r.status, r.body)
	}
	check(200, 1)
	publicParent := h.do("GET", "/map-markers/comments"+markerImageQuery, nil).data(t)["results"].([]any)[0].(map[string]any)
	replyPath := fmt.Sprintf("%s&parentRevision=%.0f", path, publicParent["publicRevision"].(float64))
	child := markerImageSubmission(t, h, author, replyPath, "Attached reply", cid, pngOf(t, 75, 48), pngOf(t, 64, 52))
	if child.status != 200 {
		t.Fatalf("reply: %s", child.body)
	}
	q = h.do("GET", "/moderation/units?state=pending", nil, withBearer(admin)).data(t)["results"].([]any)
	if len(q) != 1 {
		t.Fatalf("pending reply count: %d", len(q))
	}
	u = q[0].(map[string]any)
	if r := approve(); r.status != 200 {
		t.Fatalf("approve reply: %s", r.body)
	}
	childMedia := u["candidate"].(map[string]any)["media"].([]any)
	childReads := func(status int) {
		t.Helper()
		list := h.do("GET", "/map-markers/comments/"+cid+"/replies", nil)
		if list.status != status {
			t.Fatalf("reply list: %d", list.status)
		}
		if status == 200 && list.data(t)["count"] != float64(1) {
			t.Fatal("missing published reply")
		}
		for _, entry := range childMedia {
			img := h.do("GET", "/community/media/"+entry.(map[string]any)["id"].(string), nil)
			if img.status != status {
				t.Fatalf("reply image: %d", img.status)
			}
		}
	}
	childReads(200)
	pending := markerImageSubmission(t, h, author, replyPath, "Awaiting parent review", cid, pngOf(t, 85, 64), pngOf(t, 64, 85))
	if pending.status != 200 {
		t.Fatal(pending.status)
	}
	var oldUnit, oldFile string
	if err := h.pool.QueryRow(t.Context(), `SELECT u.id,f.id FROM core.content_units u JOIN core.community_private_media f ON f.unit_id=u.id WHERE u.source_id=$1 LIMIT 1`, pending.data(t)["comment"].(map[string]any)["id"]).Scan(&oldUnit, &oldFile); err != nil {
		t.Fatal(err)
	}
	if _, err := h.pool.Exec(t.Context(), `UPDATE core.marker_comments SET body='New published parent' WHERE id=$1`, cid); err != nil {
		t.Fatal(err)
	}
	u = map[string]any{"id": oldUnit}
	if late := approve(); late.status != 409 {
		t.Fatalf("late reply approval: %d %s", late.status, late.body)
	}
	if h.do("GET", "/community/media/"+oldFile, nil).status != 404 {
		t.Fatal("stale reply image visible")
	}
	childReads(200)
	hidden := "/map-markers/comments/" + cid + "/hidden"
	if r := h.do("PUT", hidden, map[string]any{"reason": "Hide synthetic parent"}, withBearer(admin)); r.status != 200 {
		t.Fatal(r.status)
	}
	childReads(404)
	if r := h.do("DELETE", hidden, nil, withBearer(admin)); r.status != 200 {
		t.Fatal(r.status)
	}
	childReads(200)
	if r := h.do("DELETE", "/map-markers/comments/"+cid, nil, withBearer(author)); r.status != 200 {
		t.Fatal(r.status)
	}
	check(404, 0)
	childReads(404)
}
