package httpapi

import (
	"context"
	"github.com/arkive-games/arkive/backend-go/internal/core/auth"
	"github.com/arkive-games/arkive/backend-go/internal/core/coredb"
	"github.com/arkive-games/arkive/backend-go/internal/platform/api"
	"github.com/arkive-games/arkive/backend-go/internal/platform/apierr"
	"github.com/arkive-games/arkive/backend-go/internal/platform/ratelimit"
	"github.com/danielgtaylor/huma/v2"
	"time"
)

type ProgressMap struct {
	Game GameKey `path:"game"`
	Map  string  `path:"map" minLength:"1" maxLength:"128"`
}
type progressChange struct {
	ProgressMap
	Body struct {
		Marker    string `json:"marker" minLength:"1" maxLength:"256"`
		Completed bool   `json:"completed"`
	}
}
type MarkerProgressState struct {
	Completed []string `json:"completed"`
}

func (h *Handlers) RegisterProgressRoutes(a huma.API, q *coredb.Queries) {
	op := func(id, method, title string) huma.Operation {
		return huma.Operation{OperationID: id, Method: method, Summary: title, Path: "/map-progress/{game}/{map}", Tags: []string{"progress"}, Middlewares: huma.Middlewares{func(ctx huma.Context, next func(huma.Context)) {
			ctx.SetHeader("Cache-Control", "private, no-store")
			next(ctx)
		}}}
	}
	huma.Register(a, op("getMapProgress", "GET", "Read your map completions"), func(ctx context.Context, in *ProgressMap) (*api.Response[MarkerProgressState], error) {
		p, e := auth.RequireUser(ctx)
		if e != nil {
			return nil, e
		}
		ids, e := q.ListMarkerProgress(ctx, coredb.ListMarkerProgressParams{UserID: p.ID, Game: string(in.Game), MapKey: in.Map})
		if e != nil {
			return nil, e
		}
		if ids == nil {
			ids = []string{}
		}
		return api.OK(MarkerProgressState{ids}), nil
	})
	writer := func(ctx context.Context) (auth.Principal, error) {
		p, e := auth.RequireUser(ctx)
		if e != nil {
			return p, e
		}
		if !h.limits.Allow(ctx, ratelimit.Key("progress", "user", p.ID.String()), ratelimit.Rule{Limit: 180, Window: time.Minute}).Allowed {
			return p, apierr.New(apierr.RateLimitExceeded, "please retry shortly")
		}
		return p, nil
	}
	huma.Register(a, op("setMapMarkerProgress", "PUT", "Set one marker without replacing other completions"), func(ctx context.Context, in *progressChange) (*api.Response[api.Empty], error) {
		p, e := writer(ctx)
		if e != nil {
			return nil, e
		}
		arg := coredb.MarkProgressParams{UserID: p.ID, Game: string(in.Game), MapKey: in.Map, MarkerID: in.Body.Marker}
		if in.Body.Completed {
			e = q.MarkProgress(ctx, arg)
		} else {
			e = q.UnmarkProgress(ctx, coredb.UnmarkProgressParams(arg))
		}
		if e != nil {
			return nil, e
		}
		return api.OKEmpty(), nil
	})
	huma.Register(a, op("clearMapProgress", "DELETE", "Clear your completions on one map"), func(ctx context.Context, in *ProgressMap) (*api.Response[api.Empty], error) {
		p, e := writer(ctx)
		if e != nil {
			return nil, e
		}
		e = q.ClearMapProgress(ctx, coredb.ClearMapProgressParams{UserID: p.ID, Game: string(in.Game), MapKey: in.Map})
		if e != nil {
			return nil, e
		}
		return api.OKEmpty(), nil
	})
}
