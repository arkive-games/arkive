package core_test

import (
	"testing"

	"github.com/arkive-games/arkive/backend-go/internal/core"
	"github.com/arkive-games/arkive/backend-go/internal/platform/config"
)

func TestMatchingPublicProfileIntent(t *testing.T) {
	for _, tc := range []struct {
		scenario, field             string
		restricted, reject, builtin bool
	}{
		{"trusted rollback reset", "reset", false, false, false},
		{"trusted rollback reset with appeal", "reset", false, true, false},
		{"trusted rollback preset", "preset", false, false, false},
		{"trusted rollback nickname", "name", false, false, false},
		{"restricted reset with appeal", "reset", true, true, true},
		{"restricted rollback reset", "reset", true, false, false},
		{"restricted nickname", "name", true, false, true},
	} {
		t.Run(tc.scenario, func(t *testing.T) {
			var cfg config.Config
			h := newHarnessWith(t, func(c *config.Config) { c.BuiltinAvatarPublication = true; cfg = *c }, nil)
			admin := h.registerAndLogin("reviewer", "reviewer@example.test", "synthetic-password")
			h.promoteToSiteAdmin(admin)
			token := h.registerAndLogin("author", "author@example.test", "synthetic-password")
			if _, err := h.pool.Exec(t.Context(), `UPDATE core.users SET is_verified=true WHERE name='author'; INSERT INTO core.moderation_trust(user_id,tier) SELECT id,'trusted' FROM core.users WHERE name='author'`); err != nil {
				t.Fatal(err)
			}
			name := func(n string) response {
				return h.do("PATCH", "/users/me", map[string]any{"name": n}, withBearer(token))
			}
			preset := func() response {
				return h.do("PUT", "/users/me/avatar/preset", map[string]any{"presetId": "male-map-scholar"}, withBearer(token))
			}
			reset := func() response { return h.do("DELETE", "/users/me/avatar", nil, withBearer(token)) }
			if tc.field == "preset" && preset().status != 200 {
				t.Fatal("preset baseline failed")
			}
			if tc.restricted {
				if _, err := h.pool.Exec(t.Context(), `UPDATE core.moderation_trust SET tier='restricted',administrator_hold='Synthetic hold'`); err != nil {
					t.Fatal(err)
				}
			}
			baseline := avatarURLOf(t, h.do("GET", "/users/me", nil, withBearer(token)))
			intent := reset
			field := "avatarKey"
			if tc.field == "name" {
				field = "name"
				intent = func() response { return name("author") }
			} else if tc.field == "preset" {
				intent = preset
			}
			count := func(query string) int {
				t.Helper()
				var n int
				if err := h.pool.QueryRow(t.Context(), query).Scan(&n); err != nil {
					t.Fatal(err)
				}
				return n
			}
			initial := count("SELECT count(*) FROM core.content_units")
			if intent().status != 200 || count("SELECT count(*) FROM core.content_units") != initial {
				t.Fatal("uncontested intent was not idempotent")
			}
			upload := func() response {
				return h.uploadFileAs("/users/me/avatar", "synthetic.png", "", pngFixture(t, 64, 64, 23), withBearer(token))
			}
			if upload().status != 200 || name("Pending name").status != 200 {
				t.Fatal("pending setup failed")
			}
			var id string
			var rev int
			if err := h.pool.QueryRow(t.Context(), `SELECT id::text,revision FROM core.content_units WHERE state='pending' AND fields ? $1`, field).Scan(&id, &rev); err != nil {
				t.Fatal(err)
			}
			decision := func(action string) response {
				return h.do("POST", "/moderation/units/"+id+"/decision", map[string]any{"decision": action, "expectedRevision": rev, "classification": "quality", "qualificationCredit": false, "reason": "Synthetic review", "evidence": ""}, withBearer(admin))
			}
			var appeal string
			if tc.reject {
				if decision("reject").status != 200 {
					t.Fatal("rejection failed")
				}
				r := h.do("POST", "/moderation/cases/appeals", map[string]any{"unitId": id, "reason": "Synthetic appeal"}, withBearer(token))
				if r.status != 201 {
					t.Fatal(r.status)
				}
				appeal = r.data(t)["id"].(string)
			}
			cfg.BuiltinAvatarPublication = tc.builtin
			h.router = mountHarnessRouter(t, core.New(core.WithBlobStore(h.blobs), core.WithMailer(h.mailer)), cfg, h.pool)
			if r := intent(); r.status != 200 {
				t.Fatalf("intent %d", r.status)
			}
			after := count("SELECT count(*) FROM core.content_units")
			lastRevision := count("SELECT max(revision) FROM core.content_units")
			done := make(chan int, 4)
			for range 4 {
				go func() { done <- intent().status }()
			}
			for range 4 {
				if status := <-done; status != 200 {
					t.Fatalf("repeated intent %d", status)
				}
			}
			if count("SELECT count(*) FROM core.content_units") != after || count("SELECT max(revision) FROM core.content_units") != lastRevision || decision("approve").status != 409 {
				t.Fatal("repeat changed history or stale decision succeeded")
			}
			if appeal != "" {
				r := h.do("POST", "/moderation/cases/"+appeal+"/decision", map[string]any{"expectedRevision": 1, "outcome": "overturned", "reason": "Synthetic correction"}, withBearer(admin))
				if r.status != 200 {
					t.Fatal(r.status)
				}
			}
			var same, other int
			if err := h.pool.QueryRow(t.Context(), `SELECT count(*) FILTER(WHERE fields ? $1),count(*) FILTER(WHERE NOT fields ? $1) FROM core.content_units WHERE state='pending'`, field).Scan(&same, &other); err != nil {
				t.Fatal(err)
			}
			want := 0
			if tc.restricted {
				want = 1
			}
			public := h.do("GET", "/users/me", nil, withBearer(token))
			if same != want || other != 1 || avatarURLOf(t, public) != baseline || public.data(t)["name"] != "author" || count("SELECT count(*) FROM core.moderation_credits") != 0 {
				t.Fatalf("pending %d/%d; expected %d/1 or public value or credits changed", same, other, want)
			}
			if tc.scenario == "trusted rollback reset" {
				if _, err := h.pool.Exec(t.Context(), `UPDATE core.content_units SET fields=fields || '{"avatarKey":""}'::jsonb WHERE state='pending' AND fields ? 'name'`); err != nil {
					t.Fatal(err)
				}
				if intent().status != 409 || name("author").status != 409 || count("SELECT count(*) FROM core.content_units") != after || count("SELECT max(revision) FROM core.content_units") != lastRevision {
					t.Fatal("ambiguous same-value intent did not roll back")
				}
				if _, err := h.pool.Exec(t.Context(), `UPDATE core.users SET is_active=false WHERE name='author'`); err != nil {
					t.Fatal(err)
				}
				if r := reset(); r.status != 400 || r.errorCode(t) != "UserInactiveError" {
					t.Fatal("inactive reset was not refused")
				}
			}
		})
	}
}
