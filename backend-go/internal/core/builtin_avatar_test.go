package core_test

import (
	"context"
	"fmt"
	"strings"
	"testing"

	"github.com/arkive-games/arkive/backend-go/internal/platform/config"
)

func TestBuiltinAvatarPublication(t *testing.T) {
	h := newHarnessWith(t, func(c *config.Config) { c.BuiltinAvatarPublication = true }, nil)
	ctx := context.Background()
	admin := h.registerAndLogin("reviewer", "reviewer@example.test", "synthetic-password")
	h.promoteToSiteAdmin(admin)
	author := h.registerAndLogin("uploader", "uploader@example.test", "synthetic-password")
	preset := func(body map[string]any) response {
		return h.do("PUT", "/users/me/avatar/preset", body, withBearer(author))
	}
	reset := func() response { return h.do("DELETE", "/users/me/avatar", nil, withBearer(author)) }
	if r := preset(map[string]any{"presetId": "male-map-scholar", "name": "Ignored field"}); r.status != 422 {
		t.Fatalf("mixed payload %d", r.status)
	}
	if r := preset(map[string]any{"presetId": "unlisted"}); r.status != 422 {
		t.Fatalf("unlisted preset %d", r.status)
	}
	if r := h.uploadFileAs("/users/me/avatar", "synthetic.png", "", pngFixture(t, 64, 64, 13), withBearer(author)); r.status != 200 {
		t.Fatalf("upload %d", r.status)
	}
	var unit string
	var revision int
	if err := h.pool.QueryRow(ctx, `SELECT id::text,revision FROM core.content_units WHERE state='pending'`).Scan(&unit, &revision); err != nil {
		t.Fatal(err)
	}
	r := preset(map[string]any{"presetId": "male-map-scholar"})
	if r.status != 200 || !strings.HasSuffix(avatarURLOf(t, r), "/male-map-scholar.png") {
		t.Fatalf("preset not applied: %d %s", r.status, r.body)
	}
	r = h.do("POST", fmt.Sprintf("/moderation/units/%s/decision", unit), map[string]any{"expectedRevision": revision, "decision": "approve", "classification": "quality", "qualificationCredit": false, "reason": "Synthetic review", "evidence": ""}, withBearer(admin))
	if r.status != 409 {
		t.Fatalf("stale decision %d", r.status)
	}
	if r = reset(); r.status != 200 || !isPreset(avatarURLOf(t, r)) {
		t.Fatalf("reset %d", r.status)
	}
	var published, withdrawn, credits int
	if err := h.pool.QueryRow(ctx, `SELECT count(*) FILTER(WHERE state='published' AND review_reason='builtin_avatar'),count(*) FILTER(WHERE state='withdrawn'),(SELECT count(*) FROM core.moderation_credits) FROM core.content_units`).Scan(&published, &withdrawn, &credits); err != nil {
		t.Fatal(err)
	}
	if published != 2 || withdrawn != 1 || credits != 0 {
		t.Fatalf("published %d withdrawn %d credits %d", published, withdrawn, credits)
	}
	if _, err := h.pool.Exec(ctx, `INSERT INTO core.moderation_trust(user_id,tier,administrator_hold) SELECT id,'restricted','Synthetic hold' FROM core.users WHERE name='uploader' ON CONFLICT(user_id) DO UPDATE SET tier='restricted',administrator_hold='Synthetic hold'`); err != nil {
		t.Fatal(err)
	}
	r = preset(map[string]any{"presetId": "male-map-scholar"})
	if r.status != 200 {
		t.Fatalf("restricted submission %d", r.status)
	}
	var pending int
	if err := h.pool.QueryRow(ctx, `SELECT count(*) FROM core.content_units WHERE state='pending' AND review_reason='restricted'`).Scan(&pending); err != nil || pending != 1 {
		t.Fatalf("restricted queue %d: %v", pending, err)
	}
	if r = reset(); r.status != 200 {
		t.Fatalf("restricted reset %d", r.status)
	}
	if err := h.pool.QueryRow(ctx, `SELECT count(*) FROM core.content_units WHERE state='pending' AND fields->>'avatarKey'='' AND review_reason='restricted'`).Scan(&pending); err != nil || pending != 1 {
		t.Fatalf("restricted reset did not supersede the pending preset: %d, %v", pending, err)
	}
	if _, err := h.pool.Exec(ctx, `UPDATE core.users SET is_active=false WHERE name='uploader'`); err != nil {
		t.Fatal(err)
	}
	r = reset()
	if r.status != 400 || r.errorCode(t) != "UserInactiveError" {
		t.Fatalf("inactive reset %d %s", r.status, r.body)
	}
}

func TestBuiltinAvatarPreservesOtherProfileFields(t *testing.T) {
	h := newHarnessWith(t, func(c *config.Config) { c.BuiltinAvatarPublication = true }, nil)
	ctx := context.Background()
	token := h.registerAndLogin("trusted", "trusted@example.test", "synthetic-password")
	if _, err := h.pool.Exec(ctx, `UPDATE core.users SET is_verified=true WHERE name='trusted';
		INSERT INTO core.moderation_trust(user_id,tier) SELECT id,'trusted' FROM core.users WHERE name='trusted'`); err != nil {
		t.Fatal(err)
	}
	r := h.uploadFileAs("/users/me/avatar", "synthetic.png", "", pngFixture(t, 64, 64, 27), withBearer(token))
	if r.status != 200 || !isPreset(avatarURLOf(t, r)) {
		t.Fatal("trusted upload changed the public avatar")
	}
	preset := func() response {
		return h.do("PUT", "/users/me/avatar/preset", map[string]any{"presetId": "male-map-scholar"}, withBearer(token))
	}
	if _, err := h.pool.Exec(ctx, `UPDATE core.content_units SET fields=fields || '{"name":"mixed"}'::jsonb WHERE state='pending' AND review_reason='queued'`); err != nil {
		t.Fatal(err)
	}
	if r = preset(); r.status != 409 {
		t.Fatalf("mixed candidate returned %d", r.status)
	}
	if r = h.do("PATCH", "/users/me", map[string]any{"name": "new nickname"}, withBearer(token)); r.status != 409 {
		t.Fatalf("mixed nickname candidate returned %d", r.status)
	}
	if tag, err := h.pool.Exec(ctx, `UPDATE core.content_units SET fields=fields-'name' WHERE state='pending' AND fields->>'name'='mixed' AND fields ? 'avatarKey'`); err != nil || tag.RowsAffected() != 1 {
		t.Fatalf("mixed profile history was not preserved: %v", err)
	}
	r = h.do("PATCH", "/users/me", map[string]any{"name": "new nickname"}, withBearer(token))
	if r.status != 200 || r.data(t)["name"] != "trusted" {
		t.Fatal("trusted nickname edit changed public profile")
	}
	for range 2 {
		if r = preset(); r.status != 200 || !strings.HasSuffix(avatarURLOf(t, r), "/male-map-scholar.png") {
			t.Fatal("preset not applied alongside nickname edit")
		}
	}
	var names, choices int
	if err := h.pool.QueryRow(ctx, `SELECT count(*) FILTER(WHERE state='pending' AND fields->>'name'='new nickname'),count(*) FILTER(WHERE state='published' AND review_reason='builtin_avatar') FROM core.content_units`).Scan(&names, &choices); err != nil || names != 1 || choices != 1 {
		t.Fatalf("pending names %d, published choices %d: %v", names, choices, err)
	}
}

func TestBuiltinAvatarSurvivesOlderAppeal(t *testing.T) {
	h := newHarnessWith(t, func(c *config.Config) { c.BuiltinAvatarPublication = true }, nil)
	admin := h.registerAndLogin("reviewer", "reviewer@example.test", "synthetic-password")
	h.promoteToSiteAdmin(admin)
	author := h.registerAndLogin("author", "author@example.test", "synthetic-password")
	r := h.uploadFileAs("/users/me/avatar", "synthetic.png", "", pngFixture(t, 64, 64, 34), withBearer(author))
	if r.status != 200 {
		t.Fatalf("upload returned %d", r.status)
	}
	var id string
	var rev int
	if err := h.pool.QueryRow(t.Context(), `SELECT id::text,revision FROM core.content_units WHERE state='pending'`).Scan(&id, &rev); err != nil {
		t.Fatal(err)
	}
	r = h.do("POST", "/moderation/units/"+id+"/decision", map[string]any{"expectedRevision": rev, "decision": "reject", "classification": "ordinary", "reason": "Synthetic review", "evidence": "Synthetic evidence", "qualificationCredit": false}, withBearer(admin))
	if r.status != 200 {
		t.Fatalf("reject returned %d", r.status)
	}
	r = h.do("POST", "/moderation/cases/appeals", map[string]any{"unitId": id, "reason": "Request a second review"}, withBearer(author))
	if r.status != 201 {
		t.Fatalf("appeal returned %d", r.status)
	}
	appeal := r.data(t)["id"].(string)
	r = h.do("PUT", "/users/me/avatar/preset", map[string]any{"presetId": "male-map-scholar"}, withBearer(author))
	if r.status != 200 {
		t.Fatalf("preset returned %d", r.status)
	}
	r = h.do("POST", "/moderation/cases/"+appeal+"/decision", map[string]any{"expectedRevision": 1, "outcome": "overturned", "reason": "Synthetic evidence corrected"}, withBearer(admin))
	if r.status != 200 || !strings.HasSuffix(avatarURLOf(t, h.do("GET", "/users/me", nil, withBearer(author))), "/male-map-scholar.png") {
		t.Fatalf("older appeal replaced the public choice or failed: %d", r.status)
	}
	var state string
	var overturned bool
	if err := h.pool.QueryRow(t.Context(), `SELECT c.state,v.overturned_at IS NOT NULL FROM core.content_units c JOIN core.moderation_violations v ON v.unit_id=c.id WHERE c.id=$1`, id).Scan(&state, &overturned); err != nil || state != "withdrawn" || !overturned {
		t.Fatalf("appeal result %s, penalty overturned %t: %v", state, overturned, err)
	}
}
