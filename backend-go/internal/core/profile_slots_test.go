package core_test

import (
	"testing"

	"github.com/arkive-games/arkive/backend-go/internal/core"
	"github.com/arkive-games/arkive/backend-go/internal/platform/config"
)

func TestProfileSlotsFlagRollback(t *testing.T) {
	var cfg config.Config
	h := newHarnessWith(t, func(c *config.Config) { c.BuiltinAvatarPublication = true; cfg = *c }, nil)
	admin := h.registerAndLogin("reviewer", "reviewer@example.test", "synthetic-password")
	h.promoteToSiteAdmin(admin)
	author := h.registerAndLogin("author", "author@example.test", "synthetic-password")
	if _, err := h.pool.Exec(t.Context(), `UPDATE core.users SET is_verified=true WHERE name='author'; INSERT INTO core.moderation_trust(user_id,tier) SELECT id,'trusted' FROM core.users WHERE name='author'`); err != nil {
		t.Fatal(err)
	}
	preset := func(key string) response {
		return h.do("PUT", "/users/me/avatar/preset", map[string]any{"presetId": key}, withBearer(author))
	}
	name := func(value string) response {
		return h.do("PATCH", "/users/me", map[string]any{"name": value}, withBearer(author))
	}
	if preset("male-map-scholar").status != 200 || name("Queued name").status != 200 {
		t.Fatal("flag-on submission failed")
	}
	var old string
	var rev int
	if err := h.pool.QueryRow(t.Context(), `SELECT id::text,revision FROM core.content_units WHERE state='pending'`).Scan(&old, &rev); err != nil {
		t.Fatal(err)
	}
	cfg.BuiltinAvatarPublication = false
	h.router = mountHarnessRouter(t, core.New(core.WithBlobStore(h.blobs), core.WithMailer(h.mailer)), cfg, h.pool)
	if r := name("Final name"); r.status != 200 || r.data(t)["name"] != "Final name" {
		t.Fatalf("flag-off trusted name %d", r.status)
	}
	if r := preset("male-sunlit-scout"); r.status != 200 {
		t.Fatalf("flag-off trusted preset %d", r.status)
	}
	r := h.do("POST", "/moderation/units/"+old+"/decision", map[string]any{"expectedRevision": rev, "classification": "quality", "decision": "approve", "reason": "Synthetic review", "evidence": "", "qualificationCredit": false}, withBearer(admin))
	if r.status != 409 {
		t.Fatalf("stale rollback decision %d", r.status)
	}
	var builtins, trusted, withdrawn, credits int
	if err := h.pool.QueryRow(t.Context(), `SELECT count(*) FILTER(WHERE review_reason='builtin_avatar'),count(*) FILTER(WHERE review_reason='trusted' AND state='published'),count(*) FILTER(WHERE state='withdrawn'),(SELECT count(*) FROM core.moderation_credits) FROM core.content_units`).Scan(&builtins, &trusted, &withdrawn, &credits); err != nil || builtins != 1 || trusted != 2 || withdrawn != 1 || credits != 0 {
		t.Fatalf("rollback history %d %d %d %d: %v", builtins, trusted, withdrawn, credits, err)
	}
}

func TestLegacyDuplicateProfileDecision(t *testing.T) {
	h := newHarness(t)
	admin := h.registerAndLogin("reviewer", "reviewer@example.test", "synthetic-password")
	h.promoteToSiteAdmin(admin)
	author := h.registerAndLogin("author", "author@example.test", "synthetic-password")
	if r := h.do("PATCH", "/users/me", map[string]any{"name": "Older name"}, withBearer(author)); r.status != 200 {
		t.Fatal(r.status)
	}
	var old, latest string
	var rev int
	if err := h.pool.QueryRow(t.Context(), `SELECT id::text,revision FROM core.content_units WHERE state='pending'`).Scan(&old, &rev); err != nil {
		t.Fatal(err)
	}
	if err := h.pool.QueryRow(t.Context(), `INSERT INTO core.content_units(id,author_id,content_type,source_table,source_id,revision,review_reason,title,fields,previous_public,policy_version)
	SELECT gen_random_uuid(),author_id,content_type,source_table,source_id,revision+1,review_reason,title,'{"name":"Latest name"}'::jsonb,previous_public,policy_version FROM core.content_units WHERE id=$1 RETURNING id::text`, old).Scan(&latest); err != nil {
		t.Fatal(err)
	}
	approve := func(id string, revision int) int {
		return h.do("POST", "/moderation/units/"+id+"/decision", map[string]any{"expectedRevision": revision, "classification": "quality", "decision": "approve", "reason": "Synthetic review", "evidence": "", "qualificationCredit": false}, withBearer(admin)).status
	}
	if approve(old, rev) != 409 {
		t.Fatal("older stored duplicate was actionable")
	}
	start := make(chan struct{})
	result := make(chan int, 1)
	go func() { <-start; result <- approve(latest, rev+1) }()
	close(start)
	r := h.do("PATCH", "/users/me", map[string]any{"name": "Final name"}, withBearer(author))
	status := <-result
	if r.status != 200 || (status != 409 && status != 200) {
		t.Fatalf("race submit %d decision %d", r.status, status)
	}
	if approve(old, rev) != 409 || approve(latest, rev+1) != 409 {
		t.Fatal("stale retry became actionable")
	}
	var id string
	var current int
	if err := h.pool.QueryRow(t.Context(), `SELECT id::text,revision FROM core.content_units WHERE state='pending' AND fields->>'name'='Final name'`).Scan(&id, &current); err != nil {
		t.Fatal(err)
	}
	if approve(id, current) != 200 || h.do("GET", "/users/me", nil, withBearer(author)).data(t)["name"] != "Final name" {
		t.Fatal("latest name did not win")
	}
	var pending, credits int
	if err := h.pool.QueryRow(t.Context(), `SELECT count(*) FILTER(WHERE state='pending'),(SELECT count(*) FROM core.moderation_credits) FROM core.content_units`).Scan(&pending, &credits); err != nil || pending != 0 || credits != 0 {
		t.Fatalf("pending %d credits %d: %v", pending, credits, err)
	}
}

func TestRestrictedProfileFieldSlots(t *testing.T) {
	for _, enabled := range []bool{true, false} {
		h := newHarnessWith(t, func(c *config.Config) { c.BuiltinAvatarPublication = enabled }, nil)
		author := h.registerAndLogin("author", "author@example.test", "synthetic-password")
		admin := h.registerAndLogin("reviewer", "reviewer@example.test", "synthetic-password")
		h.promoteToSiteAdmin(admin)
		if _, err := h.pool.Exec(t.Context(), `INSERT INTO core.moderation_trust(user_id,tier,administrator_hold) SELECT id,'restricted','Synthetic hold' FROM core.users WHERE name='author'`); err != nil {
			t.Fatal(err)
		}
		submit := func(field, value string) {
			t.Helper()
			method, path, key := "PATCH", "/users/me", "name"
			if field == "avatarKey" {
				method, path, key = "PUT", "/users/me/avatar/preset", "presetId"
			}
			if r := h.do(method, path, map[string]any{key: value}, withBearer(author)); r.status != 200 {
				t.Fatalf("submit %s: %d", field, r.status)
			}
		}
		type version struct {
			id       string
			revision int
		}
		pending := func(field string) version {
			t.Helper()
			var v version
			if err := h.pool.QueryRow(t.Context(), `SELECT id::text,revision FROM core.content_units WHERE state='pending' AND fields ? $1 ORDER BY revision DESC LIMIT 1`, field).Scan(&v.id, &v.revision); err != nil {
				t.Fatal(err)
			}
			return v
		}
		approve := func(v version, want int) {
			t.Helper()
			r := h.do("POST", "/moderation/units/"+v.id+"/decision", map[string]any{"expectedRevision": v.revision, "decision": "approve", "classification": "quality", "reason": "Synthetic review", "evidence": "", "qualificationCredit": false}, withBearer(admin))
			if r.status != want {
				t.Fatalf("decision revision %d: got %d want %d", v.revision, r.status, want)
			}
		}
		submit("name", "First name")
		firstName := pending("name")
		submit("avatarKey", "male-map-scholar")
		firstAvatar := pending("avatarKey")
		submit("name", "Second name")
		var names, avatars int
		if err := h.pool.QueryRow(t.Context(), `SELECT count(*) FILTER(WHERE fields ? 'name'),count(*) FILTER(WHERE fields ? 'avatarKey') FROM core.content_units WHERE state='pending'`).Scan(&names, &avatars); err != nil || names != 1 || avatars != 1 {
			t.Fatalf("flag=%t pending names=%d avatars=%d: %v", enabled, names, avatars, err)
		}
		secondName := pending("name")
		submit("avatarKey", "male-sunlit-scout")
		approve(pending("avatarKey"), 200)
		approve(secondName, 200)
		approve(firstName, 409)
		approve(firstAvatar, 409)
		var name, key string
		var decisions, credits int
		if err := h.pool.QueryRow(t.Context(), `SELECT name,avatar_key,(SELECT count(*) FROM core.moderation_decisions),(SELECT count(*) FROM core.moderation_credits) FROM core.users WHERE name='Second name'`).Scan(&name, &key, &decisions, &credits); err != nil || key != "avatars/presets/male-sunlit-scout.png" || decisions != 2 || credits != 0 {
			t.Fatalf("public key %s, decisions %d, credits %d: %v", key, decisions, credits, err)
		}
	}
}

func TestProfileAppealFollowsItsOwnField(t *testing.T) {
	for _, newerName := range []bool{false, true} {
		h := newHarnessWith(t, func(c *config.Config) { c.BuiltinAvatarPublication = true }, nil)
		admin := h.registerAndLogin("reviewer", "reviewer@example.test", "synthetic-password")
		h.promoteToSiteAdmin(admin)
		author := h.registerAndLogin("author", "author@example.test", "synthetic-password")
		name := func(value string) {
			t.Helper()
			if r := h.do("PATCH", "/users/me", map[string]any{"name": value}, withBearer(author)); r.status != 200 {
				t.Fatal(r.status)
			}
		}
		name("Appealed name")
		var unit string
		var rev int
		if err := h.pool.QueryRow(t.Context(), `SELECT id::text,revision FROM core.content_units WHERE state='pending'`).Scan(&unit, &rev); err != nil {
			t.Fatal(err)
		}
		r := h.do("POST", "/moderation/units/"+unit+"/decision", map[string]any{"expectedRevision": rev, "decision": "reject", "classification": "ordinary", "reason": "Synthetic review", "qualificationCredit": false, "evidence": "Synthetic evidence"}, withBearer(admin))
		if r.status != 200 {
			t.Fatal(r.status)
		}
		r = h.do("POST", "/moderation/cases/appeals", map[string]any{"unitId": unit, "reason": "Synthetic appeal"}, withBearer(author))
		if r.status != 201 {
			t.Fatal(r.status)
		}
		appeal := r.data(t)["id"].(string)
		if r = h.do("PUT", "/users/me/avatar/preset", map[string]any{"presetId": "male-map-scholar"}, withBearer(author)); r.status != 200 {
			t.Fatal(r.status)
		}
		want := "Appealed name"
		if newerName {
			name("Later candidate")
			want = "author"
		}
		r = h.do("POST", "/moderation/cases/"+appeal+"/decision", map[string]any{"expectedRevision": 1, "outcome": "overturned", "reason": "Synthetic correction"}, withBearer(admin))
		if r.status != 200 || h.do("GET", "/users/me", nil, withBearer(author)).data(t)["name"] != want {
			t.Fatalf("newer name %t: appeal %d public name did not match", newerName, r.status)
		}
	}
}
