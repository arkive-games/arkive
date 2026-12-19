package core_test

import (
	"fmt"
	"strings"
	"testing"

	"github.com/arkive-games/arkive/backend-go/internal/core"
	"github.com/arkive-games/arkive/backend-go/internal/core/forum"
	"github.com/arkive-games/arkive/backend-go/internal/platform/config"
)

func TestPrivateForumAppeal(t *testing.T) {
	for _, scenario := range []string{"complete", "expired", "missing", "withdrawn", "unseen"} {
		t.Run(scenario, func(t *testing.T) {
			store := newIntakeTestStore(t)
			h := newHarnessWith(t, func(c *config.Config) { c.ForumPostIntake = true }, nil, core.WithPrivateMedia(store))
			admin := promoteToAdmin(t, h, "reviewer", "reviewer@example.test")
			player := h.registerAndLogin("poster", "poster@example.test", "synthetic-password")
			r := completePostRequest(t, h, player, 2, pngFixture(t, 64, 64, 1), pngFixture(t, 64, 64, 2))
			if r.status != 200 {
				t.Fatalf("upload %d %s", r.status, r.body)
			}
			no := int64(r.data(t)["postNo"].(float64))
			var unit string
			if err := h.pool.QueryRow(t.Context(), `SELECT u.id::text FROM core.content_units u JOIN core.forum_posts p ON p.id=u.source_id WHERE p.post_no=$1`, no).Scan(&unit); err != nil {
				t.Fatal(err)
			}
			r = h.do("POST", "/moderation/units/"+unit+"/decision", map[string]any{"expectedRevision": 1, "decision": "reject", "classification": "serious", "qualificationCredit": false, "reason": "Synthetic review", "evidence": "Synthetic fixture"}, withBearer(admin))
			if r.status != 200 {
				t.Fatalf("reject %d %s", r.status, r.body)
			}
			r = h.do("POST", "/moderation/cases/appeals", map[string]any{"unitId": unit, "reason": "Synthetic correction"}, withBearer(player))
			if r.status != 201 {
				t.Fatalf("appeal %d %s", r.status, r.body)
			}
			id := r.data(t)["id"].(string)
			data := map[string]any{"expectedRevision": 1, "outcome": "overturned", "reason": "Incorrect penalty", "reviewedContentRevision": 1}
			switch scenario {
			case "expired":
				if _, err := h.pool.Exec(t.Context(), `UPDATE core.community_media_manifests SET expires_at=now()-interval '1 day' WHERE unit_id=$1`, unit); err != nil {
					t.Fatal(err)
				}
				if _, err := h.pool.Exec(t.Context(), `UPDATE core.moderation_cases SET appeal_deadline=now()-interval '1 day' WHERE id=$1`, id); err != nil {
					t.Fatal(err)
				}
			case "missing":
				store.missing = 1
			case "withdrawn":
				if r := h.do("DELETE", fmt.Sprintf("/forum/posts/%d", no), nil, withBearer(player)); r.status != 200 {
					t.Fatal(r.status)
				}
			case "unseen":
				delete(data, "reviewedContentRevision")
			}
			r = h.do("POST", "/moderation/cases/"+id+"/decision", data, withBearer(admin))
			if r.status != 200 || r.data(t)["state"] != "overturned" {
				t.Fatalf("resolution %d %s", r.status, r.body)
			}
			var active, credits, restores int
			var tier, notice string
			err := h.pool.QueryRow(t.Context(), `SELECT (SELECT count(*) FROM core.moderation_violations WHERE unit_id=$1 AND overturned_at IS NULL),(SELECT count(*) FROM core.moderation_credits WHERE unit_id=$1),(SELECT count(*) FROM core.moderation_decisions WHERE unit_id=$1 AND decision='restore'), (SELECT t.tier FROM core.moderation_trust t JOIN core.content_units u ON u.author_id=t.user_id WHERE u.id=$1),(SELECT body FROM core.notifications WHERE moderation_case_id=$2 ORDER BY created_at DESC LIMIT 1)`, unit, id).Scan(&active, &credits, &restores, &tier, &notice)
			if err != nil || active != 0 || credits != 0 || tier == "restricted" {
				t.Fatalf("penalty, credit, tier: %d %d %s %v", active, credits, tier, err)
			}
			want := 404
			if scenario == "complete" {
				want = 200
				if restores != 1 {
					t.Fatal("missing restoration audit")
				}
			} else if restores != 0 || !strings.Contains(notice, "not restored") {
				t.Fatalf("correction-only audit %d, notification %q", restores, notice)
			}
			if scenario == "expired" && !strings.Contains(notice, "expired") {
				t.Fatal("no re-upload notice")
			}
			if r := h.do("GET", fmt.Sprintf("/forum/posts/%d", no), nil); r.status != want {
				t.Fatalf("public post %d, want %d", r.status, want)
			}
			if scenario == "expired" {
				path := fmt.Sprintf("/forum/posts/%d", no)
				editable := h.do("GET", path+"/edit-revision", nil, withBearer(player)).data(t)
				replacement := forum.ReplaceInput{Revision: 1, SourceStamp: editable["sourceStamp"].(string), Title: "Replacement", Body: "New text", Order: []string{""}}
				r := replaceForm(t, h, player, path+"/edit-revision", replacement, pngFixture(t, 64, 64, 3))
				if r.status != 200 || r.data(t)["revision"] != float64(2) {
					t.Fatalf("re-upload: %d %s", r.status, r.body)
				}
				if r = h.do("GET", path, nil); r.status != 404 {
					t.Fatalf("re-upload exposed: %d", r.status)
				}
				var next string
				if err := h.pool.QueryRow(t.Context(), `SELECT n.id::text FROM core.content_units n JOIN core.content_units p ON p.source_id=n.source_id AND p.source_table=n.source_table WHERE p.id=$1 AND n.revision=2`, unit).Scan(&next); err != nil {
					t.Fatal(err)
				}
				r = h.do("POST", "/moderation/units/"+next+"/decision", map[string]any{"expectedRevision": 2, "decision": "approve", "classification": "quality", "reason": "Reviewed new upload", "qualificationCredit": false, "evidence": ""}, withBearer(admin))
				if r.status != 200 {
					t.Fatalf("re-upload approval: %d %s", r.status, r.body)
				}
				if r = h.do("GET", path, nil); r.status != 200 || r.data(t)["title"] != "Replacement" {
					t.Fatalf("approved revision: %d", r.status)
				}
				if err := h.pool.QueryRow(t.Context(), `SELECT (SELECT count(*) FROM core.moderation_violations WHERE overturned_at IS NULL),(SELECT count(*) FROM core.moderation_credits)`).Scan(&active, &credits); err != nil || active != 0 || credits != 0 {
					t.Fatalf("duplicate penalty or credit: %d %d %v", active, credits, err)
				}
			}
		})
	}
}
