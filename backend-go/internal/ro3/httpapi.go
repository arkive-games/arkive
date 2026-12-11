package ro3

import (
	"context"
	"net/http"
	"time"

	"github.com/danielgtaylor/huma/v2"
	"github.com/google/uuid"

	"github.com/arkive-games/arkive/backend-go/internal/core/auth"
	"github.com/arkive-games/arkive/backend-go/internal/platform/api"
	"github.com/arkive-games/arkive/backend-go/internal/platform/apierr"
	"github.com/arkive-games/arkive/backend-go/internal/platform/ratelimit"
	"github.com/arkive-games/arkive/backend-go/internal/ro3/builds"
)

var writeRule = ratelimit.Rule{Limit: 120, Window: time.Minute}

type handlers struct {
	builds *builds.Service
	limits ratelimit.Limiter
}

type listBuildsInput struct {
	Collection string `query:"collection" default:"public" enum:"public,mine,favorites"`
	Search     string `query:"search" default:"" maxLength:"120"`
	Root       int    `query:"root" default:"0" minimum:"0"`
	Branch     int    `query:"branch" default:"0" minimum:"0"`
	Page       int    `query:"page" default:"1" minimum:"1"`
	PageSize   int    `query:"pageSize" default:"20" minimum:"1" maximum:"50"`
}

type buildIDInput struct {
	ID string `path:"id" doc:"The build's opaque public id"`
}

type createBuildInput struct {
	Body struct {
		RequestID string         `json:"requestId" minLength:"1" maxLength:"128"`
		Data      map[string]any `json:"data"`
	}
}

type updateBuildInput struct {
	ID   string `path:"id"`
	Body struct {
		Revision int64          `json:"revision" minimum:"1"`
		Data     map[string]any `json:"data"`
	}
}

type revisionBuildInput struct {
	ID   string `path:"id"`
	Body struct {
		Revision int64 `json:"revision" minimum:"1"`
	}
}

type deleteBuildInput struct {
	ID       string `path:"id"`
	Revision int64  `query:"revision" minimum:"1"`
}

func (h *handlers) writer(ctx context.Context) (auth.Principal, error) {
	principal, err := auth.RequireUser(ctx)
	if err != nil {
		return principal, err
	}
	if !h.limits.Allow(ctx, ratelimit.Key("ro3-builds", "user", principal.ID.String()), writeRule).Allowed {
		return principal, apierr.New(apierr.RateLimitExceeded, "too many build changes; please wait a minute")
	}
	return principal, nil
}

func optionalViewer(ctx context.Context) *uuid.UUID {
	if p, ok := auth.PrincipalFrom(ctx); ok && p.IsActive {
		id := p.ID
		return &id
	}
	return nil
}

func (h *handlers) register(a huma.API) {
	tags := []string{"builds"}

	huma.Register(a, huma.Operation{
		OperationID: "listRO3Builds",
		Method:      http.MethodGet,
		Path:        "/builds",
		Summary:     "List public, owned, or favorited RO3 builds",
		Tags:        tags,
		Errors:      []int{http.StatusUnauthorized, http.StatusUnprocessableEntity},
	}, func(ctx context.Context, in *listBuildsInput) (*api.Response[builds.Page], error) {
		page, err := h.builds.List(ctx, optionalViewer(ctx), builds.ListQuery{
			Collection: in.Collection,
			Search:     in.Search,
			Root:       in.Root,
			Branch:     in.Branch,
			Page:       in.Page,
			PageSize:   in.PageSize,
		})
		if err != nil {
			return nil, err
		}
		return api.OK(page), nil
	})

	huma.Register(a, huma.Operation{
		OperationID: "getPublicRO3Build",
		Method:      http.MethodGet,
		Path:        "/builds/{id}",
		Summary:     "Read a published RO3 build snapshot",
		Description: "Returns only the published snapshot, never a private draft, with editable=false even for its owner.",
		Tags:        tags,
		Errors:      []int{http.StatusNotFound},
	}, func(ctx context.Context, in *buildIDInput) (*api.Response[builds.CloudBuild], error) {
		b, err := h.builds.GetPublic(ctx, optionalViewer(ctx), in.ID)
		if err != nil {
			return nil, err
		}
		return api.OK(b), nil
	})

	huma.Register(a, huma.Operation{
		OperationID:   "createRO3Build",
		Method:        http.MethodPost,
		Path:          "/builds",
		Summary:       "Create a private RO3 build draft (retry-safe)",
		Tags:          tags,
		DefaultStatus: http.StatusCreated,
		Errors:        []int{http.StatusUnauthorized, http.StatusConflict, http.StatusRequestEntityTooLarge, http.StatusUnprocessableEntity, http.StatusTooManyRequests},
	}, func(ctx context.Context, in *createBuildInput) (*api.Response[builds.CloudBuild], error) {
		p, err := h.writer(ctx)
		if err != nil {
			return nil, err
		}
		b, err := h.builds.Create(ctx, p.ID, in.Body.RequestID, in.Body.Data)
		if err != nil {
			return nil, err
		}
		return api.OK(b), nil
	})

	huma.Register(a, huma.Operation{
		OperationID: "updateRO3Build",
		Method:      http.MethodPatch,
		Path:        "/builds/{id}",
		Summary:     "Save a revision-checked private RO3 build draft",
		Tags:        tags,
		Errors:      []int{http.StatusUnauthorized, http.StatusNotFound, http.StatusConflict, http.StatusRequestEntityTooLarge, http.StatusUnprocessableEntity, http.StatusTooManyRequests},
	}, func(ctx context.Context, in *updateBuildInput) (*api.Response[builds.CloudBuild], error) {
		p, err := h.writer(ctx)
		if err != nil {
			return nil, err
		}
		b, err := h.builds.Update(ctx, p.ID, in.ID, in.Body.Revision, in.Body.Data)
		if err != nil {
			return nil, err
		}
		return api.OK(b), nil
	})

	huma.Register(a, huma.Operation{
		OperationID: "publishRO3Build",
		Method:      http.MethodPost,
		Path:        "/builds/{id}/publish",
		Summary:     "Publish or submit an RO3 build revision under the content moderation policy",
		Tags:        tags,
		Errors:      []int{http.StatusUnauthorized, http.StatusNotFound, http.StatusConflict, http.StatusUnprocessableEntity, http.StatusTooManyRequests},
	}, func(ctx context.Context, in *revisionBuildInput) (*api.Response[builds.CloudBuild], error) {
		p, err := h.writer(ctx)
		if err != nil {
			return nil, err
		}
		b, err := h.builds.Publish(ctx, p.ID, in.ID, in.Body.Revision)
		if err != nil {
			return nil, err
		}
		return api.OK(b), nil
	})

	huma.Register(a, huma.Operation{
		OperationID: "unpublishRO3Build",
		Method:      http.MethodPost,
		Path:        "/builds/{id}/unpublish",
		Summary:     "Withdraw public visibility of an RO3 build",
		Tags:        tags,
		Errors:      []int{http.StatusUnauthorized, http.StatusNotFound, http.StatusConflict, http.StatusUnprocessableEntity, http.StatusTooManyRequests},
	}, func(ctx context.Context, in *revisionBuildInput) (*api.Response[builds.CloudBuild], error) {
		p, err := h.writer(ctx)
		if err != nil {
			return nil, err
		}
		b, err := h.builds.Unpublish(ctx, p.ID, in.ID, in.Body.Revision)
		if err != nil {
			return nil, err
		}
		return api.OK(b), nil
	})

	huma.Register(a, huma.Operation{
		OperationID: "deleteRO3Build",
		Method:      http.MethodDelete,
		Path:        "/builds/{id}",
		Summary:     "Delete an owned RO3 build and its public snapshot and bookmarks",
		Tags:        tags,
		Errors:      []int{http.StatusUnauthorized, http.StatusNotFound, http.StatusConflict, http.StatusTooManyRequests},
	}, func(ctx context.Context, in *deleteBuildInput) (*api.Response[api.Empty], error) {
		p, err := h.writer(ctx)
		if err != nil {
			return nil, err
		}
		if err := h.builds.Delete(ctx, p.ID, in.ID, in.Revision); err != nil {
			return nil, err
		}
		return api.OKEmpty(), nil
	})

	huma.Register(a, huma.Operation{
		OperationID: "favoriteRO3Build",
		Method:      http.MethodPut,
		Path:        "/builds/{id}/favorite",
		Summary:     "Bookmark a published RO3 build",
		Tags:        tags,
		Errors:      []int{http.StatusUnauthorized, http.StatusNotFound, http.StatusTooManyRequests},
	}, func(ctx context.Context, in *buildIDInput) (*api.Response[api.Empty], error) {
		p, err := h.writer(ctx)
		if err != nil {
			return nil, err
		}
		if err := h.builds.SetFavorite(ctx, p.ID, in.ID, true); err != nil {
			return nil, err
		}
		return api.OKEmpty(), nil
	})

	huma.Register(a, huma.Operation{
		OperationID: "unfavoriteRO3Build",
		Method:      http.MethodDelete,
		Path:        "/builds/{id}/favorite",
		Summary:     "Remove an RO3 build bookmark",
		Tags:        tags,
		Errors:      []int{http.StatusUnauthorized, http.StatusNotFound, http.StatusTooManyRequests},
	}, func(ctx context.Context, in *buildIDInput) (*api.Response[api.Empty], error) {
		p, err := h.writer(ctx)
		if err != nil {
			return nil, err
		}
		if err := h.builds.SetFavorite(ctx, p.ID, in.ID, false); err != nil {
			return nil, err
		}
		return api.OKEmpty(), nil
	})
}
