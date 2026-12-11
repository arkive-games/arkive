// Package ro3 is the Ragnarok Online 3 module: cloud-saved builds with private
// drafts, moderated public snapshots, and bookmarks.
package ro3

import (
	"embed"
	"fmt"
	"io/fs"
	"log/slog"

	"github.com/danielgtaylor/huma/v2"
	"github.com/danielgtaylor/huma/v2/adapters/humachi"
	"github.com/go-chi/chi/v5"
	"github.com/redis/go-redis/v9"

	"github.com/arkive-games/arkive/backend-go/internal/core"
	"github.com/arkive-games/arkive/backend-go/internal/core/policy"
	"github.com/arkive-games/arkive/backend-go/internal/module"
	"github.com/arkive-games/arkive/backend-go/internal/platform/ratelimit"
	"github.com/arkive-games/arkive/backend-go/internal/ro3/builds"
)

//go:embed all:migrations
var migrationsFS embed.FS

// Module is the ro3 module.
type Module struct{}

// New builds the module.
func New() *Module { return &Module{} }

// Name identifies the module in configuration and in the URL.
func (m *Module) Name() string { return "ro3" }

// Schema is the only Postgres schema this module writes.
func (m *Module) Schema() string { return "ro3" }

// Migrations returns this module's own migration stream.
func (m *Module) Migrations() fs.FS {
	sub, err := fs.Sub(migrationsFS, "migrations")
	if err != nil {
		panic(fmt.Sprintf("ro3 migrations are not embedded: %v", err))
	}
	return sub
}

// Mount attaches the module's routes and its OpenAPI document.
func (m *Module) Mount(r chi.Router, d module.Deps) error {
	r.Use(core.Identity(d))
	policy.RegisterToolOutputHandler("ro3", builds.ApplyModerationDecisionTx)

	var limits ratelimit.Limiter = ratelimit.NewMemory()
	if addr := d.Config.Redis.Addr; addr != "" {
		rdb := redis.NewClient(&redis.Options{Addr: addr, Password: d.Config.Redis.Password, DB: d.Config.Redis.DB})
		limits = ratelimit.NewRedis(rdb, ratelimit.NewMemory(), d.Logger)
		d.Logger.Info("ro3: using redis for rate limits", slog.String("addr", addr))
	}

	cfg := huma.DefaultConfig("Arkive Ragnarok Online 3 API", "1.0.0")
	cfg.Info.Description = "Cloud-saved builds and bookmarks for the Ragnarok Online 3 site."
	cfg.OpenAPIPath = "/openapi"
	cfg.DocsPath = "/docs"
	cfg.SchemasPath = ""
	cfg.CreateHooks = nil

	a := humachi.New(r, cfg)
	var policySvc *policy.Service
	if d.Pool != nil {
		policySvc = policy.NewService(d.Pool)
	}
	h := &handlers{builds: builds.NewService(d.Pool, policySvc), limits: limits}
	h.register(a)
	return nil
}

var _ module.Module = (*Module)(nil)
