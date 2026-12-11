package ro3_test

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/arkive-games/arkive/backend-go/internal/core"
	"github.com/arkive-games/arkive/backend-go/internal/module"
	"github.com/arkive-games/arkive/backend-go/internal/platform/api"
	"github.com/arkive-games/arkive/backend-go/internal/platform/config"
	"github.com/arkive-games/arkive/backend-go/internal/platform/db"
	"github.com/arkive-games/arkive/backend-go/internal/ro3"
)

const dsnEnv = "ARKIVE_TEST_POSTGRES_URL"

type harness struct {
	t      *testing.T
	router chi.Router
	pool   *pgxpool.Pool
}

func newHarness(t *testing.T) *harness {
	t.Helper()
	dsn := os.Getenv(dsnEnv)
	if dsn == "" {
		t.Skipf("%s is not set; skipping database-backed tests", dsnEnv)
	}
	dsn = ownDatabase(t, dsn)

	cfg := config.Config{
		Debug:    true,
		Server:   config.Server{APIPrefix: "/api/v1"},
		Postgres: config.Postgres{URL: dsn, MaxConns: 5},
		Auth: config.Auth{
			JWTSecret:           "ro3-integration-secret",
			JWTAudience:         "arkive:auth",
			TokenLifetime:       time.Hour,
			ResetTokenLifetime:  time.Hour,
			VerifyTokenLifetime: time.Hour,
			CookieName:          "arkive_auth",
			CookiePath:          "/",
			CookieSameSite:      "lax",
			AltchaHMACKey:       "ro3-integration-altcha",
			AltchaMaxNumber:     200,
			RegisterPerMinute:   1000,
			Argon2Memory:        8192,
			Argon2Iterations:    1,
			Argon2Parallelism:   1,
			Argon2SaltLength:    16,
			Argon2KeyLength:     32,
		},
	}

	ctx := context.Background()
	pool, err := db.Open(ctx, cfg.Postgres)
	if err != nil {
		t.Fatalf("open db: %v", err)
	}
	t.Cleanup(pool.Close)

	for _, schema := range []string{"ro3", "core"} {
		if _, err := pool.Exec(ctx, "DROP SCHEMA IF EXISTS "+schema+" CASCADE"); err != nil {
			t.Fatalf("drop %s schema: %v", schema, err)
		}
	}

	coreMod := core.New()
	ro3Mod := ro3.New()
	for _, m := range []module.Module{coreMod, ro3Mod} {
		if err := db.Migrate(ctx, pool, m.Schema(), m.Migrations()); err != nil {
			t.Fatalf("migrate %s: %v", m.Name(), err)
		}
	}

	api.InstallErrorModel()
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	deps := module.Deps{Config: cfg, Pool: pool, Logger: logger}
	r := chi.NewRouter()
	r.Route("/api/v1/core", func(sub chi.Router) {
		if err := coreMod.Mount(sub, deps); err != nil {
			t.Fatalf("mount core: %v", err)
		}
	})
	r.Route("/api/v1/ro3", func(sub chi.Router) {
		if err := ro3Mod.Mount(sub, deps); err != nil {
			t.Fatalf("mount ro3: %v", err)
		}
	})
	return &harness{t: t, router: r, pool: pool}
}

func ownDatabase(t *testing.T, dsn string) string {
	t.Helper()
	u, err := url.Parse(dsn)
	if err != nil {
		t.Fatalf("parse %s: %v", dsnEnv, err)
	}
	name := strings.TrimPrefix(u.Path, "/") + "_ro3"
	ctx := context.Background()
	admin, err := pgx.Connect(ctx, dsn)
	if err != nil {
		t.Fatalf("connect: %v", err)
	}
	defer admin.Close(ctx)
	var exists bool
	if err := admin.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM pg_database WHERE datname = $1)`, name).Scan(&exists); err != nil {
		t.Fatalf("look up test database: %v", err)
	}
	if !exists {
		if _, err := admin.Exec(ctx, "CREATE DATABASE "+pgx.Identifier{name}.Sanitize()); err != nil && !strings.Contains(err.Error(), "already exists") {
			t.Fatalf("create test database %s: %v", name, err)
		}
	}
	u.Path = "/" + name
	return u.String()
}

type resp struct {
	status int
	body   string
}

func (r resp) data(t *testing.T) map[string]any {
	t.Helper()
	var env struct {
		Data map[string]any `json:"data"`
	}
	if err := json.Unmarshal([]byte(r.body), &env); err != nil {
		t.Fatalf("unmarshal response (%d): %v\n%s", r.status, err, r.body)
	}
	return env.Data
}

func (h *harness) do(method, path string, body any, token string) resp {
	h.t.Helper()
	var buf bytes.Buffer
	if body != nil {
		if err := json.NewEncoder(&buf).Encode(body); err != nil {
			h.t.Fatalf("encode body: %v", err)
		}
	}
	req := httptest.NewRequest(method, path, &buf)
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	rec := httptest.NewRecorder()
	h.router.ServeHTTP(rec, req)
	return resp{status: rec.Code, body: rec.Body.String()}
}

func (h *harness) registerAndLogin(name, email string) string {
	h.t.Helper()
	ch := h.do(http.MethodGet, "/api/v1/core/auth/altcha", nil, "").data(h.t)
	salt := ch["salt"].(string)
	challenge := ch["challenge"].(string)
	maxNum := int(ch["maxnumber"].(float64))
	solution := -1
	for n := 0; n <= maxNum; n++ {
		sum := sha256.Sum256([]byte(salt + strconv.Itoa(n)))
		if hex.EncodeToString(sum[:]) == challenge {
			solution = n
			break
		}
	}
	payloadBytes, _ := json.Marshal(map[string]any{
		"algorithm": ch["algorithm"], "challenge": challenge, "number": solution,
		"salt": salt, "signature": ch["signature"],
	})
	reg := h.do(http.MethodPost, "/api/v1/core/auth/register", map[string]any{
		"name": name, "email": email, "password": "hunter2hunter2",
		"altcha": base64.StdEncoding.EncodeToString(payloadBytes),
	}, "")
	if reg.status != http.StatusCreated {
		h.t.Fatalf("register %s = %d: %s", name, reg.status, reg.body)
	}
	login := h.do(http.MethodPost, "/api/v1/core/auth/login", map[string]any{
		"email": email, "password": "hunter2hunter2",
	}, "")
	if login.status != http.StatusOK {
		h.t.Fatalf("login %s = %d: %s", name, login.status, login.body)
	}
	return login.data(h.t)["accessToken"].(string)
}

func samplePayload(title string, jobID, branchID int) map[string]any {
	return map[string]any{
		"schemaVersion": 2,
		"title":         title,
		"summary":       "Test summary for " + title,
		"jobId":         jobID,
		"branchId":      branchID,
		"rulesVariant":  "default",
		"attributes":    []int{99, 1, 1, 1, 1, 1},
		"skills":        []int{101},
		"equipment":     []any{},
		"cardSlots":     map[string]any{},
		"combat":        []int{},
		"assist":        []int{},
		"talents":       []int{},
		"souls":         []any{},
	}
}

func TestRO3CloudBuildsContractAndModerationFlow(t *testing.T) {
	h := newHarness(t)
	admin := h.registerAndLogin("ro3admin", "ro3admin@example.com")
	if r := h.do(http.MethodPost, "/api/v1/core/users/become-superuser", nil, admin); r.status != http.StatusOK {
		t.Fatalf("promote admin = %d: %s", r.status, r.body)
	}
	owner := h.registerAndLogin("builder", "builder@example.com")
	reader := h.registerAndLogin("reader", "reader@example.com")

	// Retry-safe private create deduplicates by requestId.
	createBody := map[string]any{"requestId": "req-create-1", "data": samplePayload("Knight Spear", 1400, 131)}
	first := h.do(http.MethodPost, "/api/v1/ro3/builds", createBody, owner)
	if first.status != http.StatusCreated {
		t.Fatalf("create build = %d: %s", first.status, first.body)
	}
	buildID := first.data(t)["id"].(string)
	retry := h.do(http.MethodPost, "/api/v1/ro3/builds", createBody, owner)
	if retry.status != http.StatusCreated || retry.data(t)["id"].(string) != buildID {
		t.Fatalf("retry create did not deduplicate: %d %s", retry.status, retry.body)
	}

	// Private build is invisible publicly and to other accounts.
	if r := h.do(http.MethodGet, "/api/v1/ro3/builds/"+buildID, nil, ""); r.status != http.StatusNotFound {
		t.Fatalf("private build public read = %d, want 404", r.status)
	}
	if r := h.do(http.MethodGet, "/api/v1/ro3/builds?collection=mine", nil, reader); len(r.data(t)["items"].([]any)) != 0 {
		t.Fatalf("reader mine should be empty")
	}

	// Revision-checked private update succeeds on revision 1 and conflicts on stale revision 1.
	upd := h.do(http.MethodPatch, "/api/v1/ro3/builds/"+buildID, map[string]any{
		"revision": 1, "data": samplePayload("Knight Spear v2", 1400, 131),
	}, owner)
	if upd.status != http.StatusOK || int(upd.data(t)["revision"].(float64)) != 2 {
		t.Fatalf("update build = %d: %s", upd.status, upd.body)
	}
	if stale := h.do(http.MethodPatch, "/api/v1/ro3/builds/"+buildID, map[string]any{
		"revision": 1, "data": samplePayload("Stale", 1400, 131),
	}, owner); stale.status != http.StatusConflict {
		t.Fatalf("stale update = %d, want 409", stale.status)
	}
	if other := h.do(http.MethodPatch, "/api/v1/ro3/builds/"+buildID, map[string]any{
		"revision": 2, "data": samplePayload("Hijack", 1400, 131),
	}, reader); other.status != http.StatusNotFound {
		t.Fatalf("non-owner update = %d, want 404", other.status)
	}

	// Untrusted new author publishes -> queued for moderation, NOT public yet!
	pubPending := h.do(http.MethodPost, "/api/v1/ro3/builds/"+buildID+"/publish", map[string]any{"revision": 2}, owner)
	if pubPending.status != http.StatusOK {
		t.Fatalf("queue publish = %d: %s", pubPending.status, pubPending.body)
	}
	if pubPending.data(t)["publicationState"] != "pending" || pubPending.data(t)["publishedRevision"] != nil {
		t.Fatalf("expected pending state with nil publishedRevision, got %s", pubPending.body)
	}
	if r := h.do(http.MethodGet, "/api/v1/ro3/builds/"+buildID, nil, ""); r.status != http.StatusNotFound {
		t.Fatalf("pending build leaked publicly: %d", r.status)
	}

	// Site admin approves the pending build unit in unified moderation -> becomes public!
	units := h.do(http.MethodGet, "/api/v1/core/moderation/units?type=build&game=ro3&state=pending", nil, admin)
	unitList := units.data(t)["results"].([]any)
	if len(unitList) != 1 {
		t.Fatalf("expected 1 pending ro3 build unit, got %d", len(unitList))
	}
	unit := unitList[0].(map[string]any)
	unitID := unit["id"].(string)
	unitRev := int64(unit["revision"].(float64))
	if r := h.do(http.MethodPost, "/api/v1/core/moderation/units/"+unitID+"/decision", map[string]any{
		"expectedRevision": unitRev, "decision": "approve", "classification": "quality",
		"qualificationCredit": false, "reason": "Verified build snapshot.", "evidence": "",
	}, admin); r.status != http.StatusOK {
		t.Fatalf("approve build unit = %d: %s", r.status, r.body)
	}

	// Now anonymous reader sees published snapshot (editable=false) and public list matches filters.
	pubGet := h.do(http.MethodGet, "/api/v1/ro3/builds/"+buildID, nil, "")
	if pubGet.status != http.StatusOK {
		t.Fatalf("public get after approval = %d: %s", pubGet.status, pubGet.body)
	}
	if pubGet.data(t)["editable"].(bool) {
		t.Fatal("getPublic must return editable=false")
	}
	if pubGet.data(t)["data"].(map[string]any)["title"] != "Knight Spear v2" {
		t.Fatalf("unexpected public title: %s", pubGet.body)
	}

	// Private edit to revision 3 does NOT mutate published snapshot.
	upd3 := h.do(http.MethodPatch, "/api/v1/ro3/builds/"+buildID, map[string]any{
		"revision": 2, "data": samplePayload("Private Draft v3", 1400, 131),
	}, owner)
	if upd3.status != http.StatusOK {
		t.Fatalf("private edit v3 = %d: %s", upd3.status, upd3.body)
	}
	pubAfterDraft := h.do(http.MethodGet, "/api/v1/ro3/builds/"+buildID, nil, reader)
	if pubAfterDraft.data(t)["data"].(map[string]any)["title"] != "Knight Spear v2" {
		t.Fatalf("private edit leaked into published snapshot: %s", pubAfterDraft.body)
	}
	if stalePub := h.do(http.MethodPost, "/api/v1/ro3/builds/"+buildID+"/publish", map[string]any{"revision": 2}, owner); stalePub.status != http.StatusConflict {
		t.Fatalf("stale publish revision = %d, want 409", stalePub.status)
	}

	// Reader favorites build (idempotent), isolated from owner's favorites.
	if r := h.do(http.MethodPut, "/api/v1/ro3/builds/"+buildID+"/favorite", nil, reader); r.status != http.StatusOK {
		t.Fatalf("favorite = %d: %s", r.status, r.body)
	}
	if r := h.do(http.MethodPut, "/api/v1/ro3/builds/"+buildID+"/favorite", nil, reader); r.status != http.StatusOK {
		t.Fatalf("idempotent favorite = %d: %s", r.status, r.body)
	}
	if favs := h.do(http.MethodGet, "/api/v1/ro3/builds?collection=favorites&root=1100&branch=131", nil, reader); len(favs.data(t)["items"].([]any)) != 1 {
		t.Fatalf("reader favorites = %s, want 1", favs.body)
	}
	if favs := h.do(http.MethodGet, "/api/v1/ro3/builds?collection=favorites", nil, owner); len(favs.data(t)["items"].([]any)) != 0 {
		t.Fatalf("owner favorites should be isolated: %s", favs.body)
	}

	// Promote owner to verified+trusted: publishing revision 3 updates snapshot immediately!
	me := h.do(http.MethodGet, "/api/v1/core/users/me", nil, owner).data(t)
	ownerID := me["id"].(string)
	if _, err := h.pool.Exec(context.Background(), `UPDATE core.users SET is_verified = true WHERE id = $1`, ownerID); err != nil {
		t.Fatalf("verify owner: %v", err)
	}
	if _, err := h.pool.Exec(context.Background(), `INSERT INTO core.moderation_trust (user_id, tier, qualifying_approvals, revision) VALUES ($1, 'trusted', 3, 1) ON CONFLICT (user_id) DO UPDATE SET tier = 'trusted'`, ownerID); err != nil {
		t.Fatalf("trust owner: %v", err)
	}
	pub3 := h.do(http.MethodPost, "/api/v1/ro3/builds/"+buildID+"/publish", map[string]any{"revision": 3}, owner)
	if pub3.status != http.StatusOK || pub3.data(t)["publicationState"] != "published" || int(pub3.data(t)["publishedRevision"].(float64)) != 3 {
		t.Fatalf("trusted publish = %d: %s", pub3.status, pub3.body)
	}
	if r := h.do(http.MethodGet, "/api/v1/ro3/builds/"+buildID, nil, ""); r.data(t)["data"].(map[string]any)["title"] != "Private Draft v3" {
		t.Fatalf("trusted publish did not advance snapshot: %s", r.body)
	}

	// Unpublish removes public visibility and drops from reader favorites.
	unpub := h.do(http.MethodPost, "/api/v1/ro3/builds/"+buildID+"/unpublish", map[string]any{"revision": 3}, owner)
	if unpub.status != http.StatusOK || unpub.data(t)["publishedRevision"] != nil {
		t.Fatalf("unpublish = %d: %s", unpub.status, unpub.body)
	}
	if r := h.do(http.MethodGet, "/api/v1/ro3/builds/"+buildID, nil, ""); r.status != http.StatusNotFound {
		t.Fatalf("unpublished build still readable: %d", r.status)
	}
	if favs := h.do(http.MethodGet, "/api/v1/ro3/builds?collection=favorites", nil, reader); len(favs.data(t)["items"].([]any)) != 0 {
		t.Fatalf("unpublished build still in favorites: %s", favs.body)
	}

	// Delete requires current revision (4 after unpublish) and removes record.
	if r := h.do(http.MethodDelete, fmt.Sprintf("/api/v1/ro3/builds/%s?revision=3", buildID), nil, owner); r.status != http.StatusConflict {
		t.Fatalf("stale delete = %d, want 409", r.status)
	}
	if r := h.do(http.MethodDelete, fmt.Sprintf("/api/v1/ro3/builds/%s?revision=4", buildID), nil, owner); r.status != http.StatusOK {
		t.Fatalf("delete = %d: %s", r.status, r.body)
	}
	if mine := h.do(http.MethodGet, "/api/v1/ro3/builds?collection=mine", nil, owner); len(mine.data(t)["items"].([]any)) != 0 {
		t.Fatalf("deleted build still in mine: %s", mine.body)
	}
}
