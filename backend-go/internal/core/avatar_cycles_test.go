package core_test

import (
	"context"
	"os"
	"strings"
	"sync"
	"testing"
)

func TestAvatarConcurrentSubmissions(t *testing.T) {
	h := newHarness(t)
	author := h.registerAndLogin("uploader", "uploader@example.test", "synthetic-password")
	const n = 8
	var group sync.WaitGroup
	start := make(chan struct{})
	for i := range n {
		group.Add(1)
		go func() {
			defer group.Done()
			<-start
			r := h.uploadFileAs("/users/me/avatar", "synthetic.png", "", pngFixture(t, 64, 64, i+1), withBearer(author))
			if r.status != 200 {
				t.Errorf("concurrent upload returned %d", r.status)
			}
		}()
	}
	close(start)
	group.Wait()
	var count, rev int
	if err := h.pool.QueryRow(context.Background(), `SELECT count(*),max(revision) FROM core.content_units WHERE state='pending'`).Scan(&count, &rev); err != nil {
		t.Fatal(err)
	}
	if count != 1 || rev != n+1 {
		t.Fatalf("count %d, revision %d", count, rev)
	}
}

func TestAvatarDecisionCycles(t *testing.T) {
	browser := os.Getenv("ARKIVE_AVATAR_BROWSER_TEST") == "1"
	legacy := os.Getenv("ARKIVE_AVATAR_LEGACY_TEST") == "1"
	if legacy && !browser {
		t.Fatal("legacy compatibility requires the loopback browser build")
	}
	steps := []string{"custom-reject", "custom-approve", "preset-reject", "preset-approve", "reset-reject", "reset-approve"}
	h := newHarness(t)
	setup := func() (string, string) {
		admin := h.registerAndLogin("reviewer", "reviewer@example.test", "synthetic-password")
		h.promoteToSiteAdmin(admin)
		return admin, h.registerAndLogin("uploader", "uploader@example.test", "synthetic-password")
	}
	admin, author := setup()
	ctx := context.Background()
	priorRev := 0
	for i, step := range steps {
		if legacy && i > 0 {
			h = newHarness(t)
			admin, author = setup()
			priorRev = 0
		}
		kind, decision, _ := strings.Cut(step, "-")
		if legacy && kind == "reset" {
			// Old Go cannot allocate another cycle reliably. Seed only the public baseline.
			if _, err := h.pool.Exec(ctx, `UPDATE core.users SET avatar_key='avatars/presets/male-map-scholar.png' WHERE name='uploader'`); err != nil {
				t.Fatal(err)
			}
		}
		readPublic := func() string { r := h.do("GET", "/users/me", nil, withBearer(author)); return avatarURLOf(t, r) }
		before := readPublic()
		var r response
		switch kind {
		case "custom":
			r = h.uploadFileAs("/users/me/avatar", "synthetic.png", "", pngFixture(t, 64, 64, i+1), withBearer(author))
		case "preset":
			r = h.do("PUT", "/users/me/avatar/preset", map[string]any{"presetId": "male-sunlit-scout"}, withBearer(author))
		case "reset":
			r = h.do("DELETE", "/users/me/avatar", nil, withBearer(author))
		}
		if r.status != 200 || readPublic() != before {
			t.Fatalf("%s: submission %d or changed public image", step, r.status)
		}
		var id, key string
		var rev int
		if err := h.pool.QueryRow(ctx, `SELECT id::text,revision,fields->>'avatarKey' FROM core.content_units WHERE state='pending'`).Scan(&id, &rev, &key); err != nil {
			t.Fatal(err)
		}
		if rev <= priorRev {
			t.Fatalf("%s reused revision %d", step, rev)
		}
		priorRev = rev
		if browser {
			scenario := step
			if legacy {
				scenario = "legacy-" + step
			}
			runAvatarBrowser(t, h, admin, author, scenario)
		} else {
			payload := map[string]any{
				"decision": decision, "expectedRevision": rev, "classification": "quality",
				"qualificationCredit": false, "reason": "Reviewer inspected " + step, "evidence": "",
			}
			receipt := h.do("POST", "/moderation/units/"+id+"/decision", payload, withBearer(admin))
			if receipt.status != 200 || receipt.errorCode(t) != "Success" {
				t.Fatalf("%s: decision returned %d: %s", step, receipt.status, receipt.body)
			}
		}
		if legacy && step == "custom-approve" {
			var pending int
			if err := h.pool.QueryRow(ctx, `SELECT count(*) FROM core.content_units WHERE id=$1 AND state='pending'`, id).Scan(&pending); err != nil || pending != 1 || readPublic() != before {
				t.Fatal("old Go did not fail closed")
			}
			continue
		}
		var state, reason string
		var past int
		if err := h.pool.QueryRow(ctx, `SELECT c.state,d.reason FROM core.content_units c JOIN core.moderation_decisions d ON d.unit_id=c.id AND d.expected_revision=c.revision WHERE c.id=$1 AND c.revision=$2 AND NOT d.qualification_credit`, id, rev).Scan(&state, &reason); err != nil {
			t.Fatal(err)
		}
		if err := h.pool.QueryRow(ctx, `SELECT count(*) FROM core.content_units WHERE state IN ('published','rejected')`).Scan(&past); err != nil {
			t.Fatal(err)
		}
		wantPast := i + 1
		if legacy {
			wantPast = 1
		}
		wantReason := "Reviewer inspected " + step
		if browser && step == "custom-approve" {
			wantReason = "The avatar meets the guidelines. Profile changes do not earn contribution credit."
		}
		if browser && step == "reset-approve" {
			wantReason = "Restoring the default avatar is appropriate. Profile changes do not earn contribution credit."
		}
		if past != wantPast || reason != wantReason {
			t.Fatalf("%s audit history count %d, reason %q", step, past, reason)
		}
		after := readPublic()
		history := h.do("GET", "/moderation/units?type=profile&state="+state, nil, withBearer(admin))
		if history.status != 200 || !strings.Contains(string(history.body), id) || (!legacy && kind == "custom" && strings.Contains(string(history.body), key)) {
			t.Fatalf("%s: history response missing the decision or exposed the candidate key", step)
		}
		if decision == "approve" {
			if state != "published" || after == before || (kind == "reset" && !isPreset(after)) || (kind != "reset" && !strings.HasSuffix(after, "/"+key)) {
				t.Fatalf("%s public or queue state mismatch", step)
			}
		} else if state != "rejected" || after != before {
			t.Fatalf("%s public or queue state mismatch", step)
		}
		t.Logf("%s: revision=%d state=%s retained=%d", step, rev, state, past)
	}
}
