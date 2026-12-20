package core_test

import (
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"strconv"
	"testing"

	"github.com/arkive-games/arkive/backend-go/internal/core/screening"
	"github.com/arkive-games/arkive/backend-go/internal/platform/config"
)

func TestAvatarOnlyTriageUnavailable(t *testing.T) {
	h := newHarnessWith(t, func(c *config.Config) { c.AvatarTriage = true; c.AvatarTriagePort = 0 }, nil)
	author := h.registerAndLogin("author", "author@example.test", "synthetic-password")
	if _, err := h.pool.Exec(t.Context(), `UPDATE core.users SET is_verified=true,created_at=now()-interval '8 days' WHERE name='author'; INSERT INTO core.moderation_trust(user_id,tier) SELECT id,'trusted' FROM core.users WHERE name='author'`); err != nil {
		t.Fatal(err)
	}
	old := avatarURLOf(t, h.do("GET", "/users/me", nil, withBearer(author)))
	r := h.uploadFileAs("/users/me/avatar", "synthetic.png", "", pngFixture(t, 64, 64, 23), withBearer(author))
	if r.status != 200 || avatarURLOf(t, r) != old {
		t.Fatal("unavailable model changed public avatar")
	}
	var count int
	if err := h.pool.QueryRow(t.Context(), `SELECT count(*) FROM core.content_units c JOIN core.profile_screenings s ON (c.id,c.revision)=(s.unit_id,s.revision) WHERE c.state='pending' AND s.outcome='unavailable' AND s.policy_version=$1`, screening.AvatarTriagePolicy).Scan(&count); err != nil || count != 1 {
		t.Fatalf("missing outage audit: %d %v", count, err)
	}
}

func TestAvatarOnlyTriage(t *testing.T) {
	// Default fixture deliberately lies about coverage. Both the real partial
	// model and a false safe response must leave the public profile unchanged.
	port := 0
	if raw := os.Getenv("ARKIVE_TEST_AVATAR_TRIAGE_PORT"); raw != "" {
		var err error
		port, err = strconv.Atoi(raw)
		if err != nil || port < 1 || port > 65535 {
			t.Fatal("invalid test port")
		}
	} else {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			var req struct {
				Request, Policy string
				Items           []screening.Item
			}
			if json.NewDecoder(r.Body).Decode(&req) != nil || req.Policy != screening.AvatarTriagePolicy || len(req.Items) != 1 || len(req.Items[0].Image) == 0 {
				t.Error("wrong triage input")
				return
			}
			fmt.Fprintf(w, `{"request":%q,"policy":%q,"results":[{"index":0,"verdict":"safe"}]}`, req.Request, req.Policy)
		}))
		defer server.Close()
		port = server.Listener.Addr().(*net.TCPAddr).Port
	}
	h := newHarnessWith(t, func(c *config.Config) { c.AvatarTriage = true; c.AvatarTriagePort = port }, nil)
	author := h.registerAndLogin("author", "author@example.test", "synthetic-password")
	admin := h.registerAndLogin("reviewer", "reviewer@example.test", "synthetic-password")
	h.promoteToSiteAdmin(admin)
	if _, err := h.pool.Exec(t.Context(), `UPDATE core.users SET is_verified=true,created_at=now()-interval '8 days' WHERE name='author'`); err != nil {
		t.Fatal(err)
	}
	old := avatarURLOf(t, h.do("GET", "/users/me", nil, withBearer(author)))
	r := h.uploadFileAs("/users/me/avatar", "synthetic.png", "", pngFixture(t, 64, 64, 17), withBearer(author))
	if r.status != 200 || avatarURLOf(t, r) != old {
		t.Fatal("partial check changed public avatar")
	}
	if r = h.do("PATCH", "/users/me", map[string]any{"name": "New author"}, withBearer(author)); r.status != 200 {
		t.Fatal(r.status)
	}
	var id, outcome string
	var rev, count int
	if err := h.pool.QueryRow(t.Context(), `SELECT c.id::text,c.revision,s.outcome FROM core.content_units c JOIN core.profile_screenings s ON (c.id,c.revision)=(s.unit_id,s.revision) WHERE c.title='Public avatar update' AND c.state='pending' AND s.policy_version=$1`, screening.AvatarTriagePolicy).Scan(&id, &rev, &outcome); err != nil {
		t.Fatal(err)
	}
	if outcome != "incomplete" && outcome != "review" {
		t.Fatalf("model did not check this image: %s", outcome)
	}
	if err := h.pool.QueryRow(t.Context(), `SELECT count(*) FROM core.profile_screenings`).Scan(&count); err != nil || count != 1 {
		t.Fatalf("non-avatar checked: %d %v", count, err)
	}
	if r = h.do("POST", "/moderation/units/"+id+"/decision", map[string]any{"expectedRevision": rev, "decision": "approve", "classification": "quality", "qualificationCredit": false, "reason": "Inspected synthetic image", "evidence": ""}, withBearer(admin)); r.status != 200 {
		t.Fatal(r.status)
	}
	if avatarURLOf(t, h.do("GET", "/users/me", nil, withBearer(author))) == old {
		t.Fatal("manual approval did not switch avatar")
	}
	current := avatarURLOf(t, h.do("GET", "/users/me", nil, withBearer(author)))
	if _, err := h.pool.Exec(t.Context(), `INSERT INTO core.moderation_trust(user_id,tier,administrator_hold) SELECT id,'restricted','Synthetic restriction' FROM core.users WHERE name='author' ON CONFLICT(user_id) DO UPDATE SET tier='restricted',administrator_hold='Synthetic restriction'`); err != nil {
		t.Fatal(err)
	}
	r = h.uploadFileAs("/users/me/avatar", "restricted.png", "", pngFixture(t, 64, 64, 19), withBearer(author))
	if r.status != 200 || avatarURLOf(t, r) != current {
		t.Fatal("restricted upload changed the public avatar")
	}
	if err := h.pool.QueryRow(t.Context(), `SELECT count(*) FROM core.content_units c JOIN core.profile_screenings s ON (c.id,c.revision)=(s.unit_id,s.revision) WHERE c.state='pending' AND s.outcome='manual' AND s.policy_version=$1`, screening.AvatarTriagePolicy).Scan(&count); err != nil || count != 1 {
		t.Fatalf("restricted upload did not take manual path: %d %v", count, err)
	}
}
