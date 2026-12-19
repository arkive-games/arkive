package httpapi

import (
	"context"
	"net/http"

	"github.com/danielgtaylor/huma/v2"
	"github.com/google/uuid"

	"github.com/arkive-games/arkive/backend-go/internal/core/auth"
	"github.com/arkive-games/arkive/backend-go/internal/core/policy"
	"github.com/arkive-games/arkive/backend-go/internal/core/roles"
	"github.com/arkive-games/arkive/backend-go/internal/platform/api"
	"github.com/arkive-games/arkive/backend-go/internal/platform/apierr"
)

type moderationUnitsInput struct {
	ContentType string `query:"type" default:"" enum:",map,forum,profile,build"`
	Game        string `query:"game" default:""`
	State       string `query:"state" default:"pending" enum:"all,pending,published,rejected,hidden,withdrawn,deleted"`
	Page        int    `query:"page" default:"1" minimum:"1"`
	PageSize    int    `query:"pageSize" default:"20" minimum:"1" maximum:"100"`
}

type moderationDecisionInput struct {
	ID   uuid.UUID `path:"id"`
	Body struct {
		ExpectedRevision    int64  `json:"expectedRevision" minimum:"1"`
		Decision            string `json:"decision" enum:"approve,reject"`
		Classification      string `json:"classification" enum:"quality,ordinary,serious"`
		QualificationCredit bool   `json:"qualificationCredit"`
		Reason              string `json:"reason" maxLength:"4000"`
		Evidence            string `json:"evidence" maxLength:"10000"`
	}
}

type moderationCasesInput struct {
	Kind        string `query:"kind" default:"reports" enum:"reports,appeals"`
	CaseState   string `query:"caseState" default:"open" enum:"open,closed"`
	ContentType string `query:"type" default:"" enum:",map,forum,profile,build"`
	Game        string `query:"game" default:""`
	Page        int    `query:"page" default:"1" minimum:"1"`
	PageSize    int    `query:"pageSize" default:"20" minimum:"1" maximum:"100"`
}

type createModerationReportInput struct {
	Body struct {
		UnitID   uuid.UUID `json:"unitId"`
		Reason   string    `json:"reason" minLength:"1" maxLength:"4000"`
		Evidence string    `json:"evidence,omitempty" maxLength:"10000"`
	}
}

type createModerationAppealInput struct {
	Body struct {
		UnitID     uuid.UUID  `json:"unitId"`
		DecisionID *uuid.UUID `json:"decisionId,omitempty"`
		Reason     string     `json:"reason" minLength:"1" maxLength:"4000"`
		Evidence   string     `json:"evidence,omitempty" maxLength:"10000"`
	}
}

type moderationCaseDecisionInput struct {
	ID   uuid.UUID `path:"id"`
	Body struct {
		ExpectedRevision        int64  `json:"expectedRevision" minimum:"1"`
		Outcome                 string `json:"outcome" enum:"upheld,dismissed,overturned"`
		Reason                  string `json:"reason" minLength:"1" maxLength:"4000"`
		ReviewedContentRevision *int64 `json:"reviewedContentRevision,omitempty" minimum:"1" doc:"Exact private content revision whose complete attachments the reviewer inspected. Omitting this never restores private content."`
	}
}

type moderationTrustListInput struct {
	Page     int `query:"page" default:"1" minimum:"1"`
	PageSize int `query:"pageSize" default:"20" minimum:"1" maximum:"100"`
}

type moderationTrustDecisionInput struct {
	ID   uuid.UUID `path:"id"`
	Body struct {
		ExpectedRevision int64  `json:"expectedRevision" minimum:"1"`
		Action           string `json:"action" enum:"grant,restrict,restore"`
		Reason           string `json:"reason" minLength:"1" maxLength:"4000"`
	}
}

type ownModerationDecisionsInput struct {
	Page     int `query:"page" default:"1" minimum:"1"`
	PageSize int `query:"pageSize" default:"20" minimum:"1" maximum:"100"`
}

// RegisterPolicyRoutes exposes the server-owned publication contract, unified
// report/appeal cases, site-administrator trust governance, and author private
// decision history.
func (h *Handlers) RegisterPolicyRoutes(a huma.API) {
	type avatarInput struct {
		ID       uuid.UUID `path:"id"`
		Revision int64     `path:"revision" minimum:"1"`
	}
	type avatarOutput struct {
		ContentType string `header:"Content-Type"`
		Body        []byte
	}
	images := map[string]*huma.MediaType{}
	for _, mime := range []string{"image/png", "image/jpeg", "image/webp", "image/gif"} {
		images[mime] = &huma.MediaType{Schema: &huma.Schema{Type: "string", Format: "binary"}}
	}
	type attachmentInput struct {
		ID       uuid.UUID `path:"id"`
		Revision int64     `path:"revision" minimum:"1"`
		File     uuid.UUID `path:"file"`
	}
	huma.Register(a, huma.Operation{OperationID: "getModerationAttachment", Method: http.MethodGet, Path: "/moderation/units/{id}/revisions/{revision}/attachments/{file}",
		Responses: map[string]*huma.Response{"200": {Content: images}}, Summary: "Read one attachment on an exact review revision", Tags: []string{"moderation"}, Errors: []int{401, 403, 404, 503},
		Middlewares: huma.Middlewares{func(c huma.Context, next func(huma.Context)) {
			c.SetHeader("Cache-Control", "private, no-store")
			c.SetHeader("X-Content-Type-Options", "nosniff")
			c.SetHeader("Referrer-Policy", "no-referrer")
			next(c)
		}},
	}, func(ctx context.Context, in *attachmentInput) (*avatarOutput, error) {
		p, err := auth.RequireUser(ctx)
		if err != nil {
			return nil, err
		}
		if !p.IsSuperuser {
			games, err := h.roles.GamesFor(ctx, p, roles.HideContent)
			if err != nil {
				return nil, err
			}
			allowed, err := h.policy.CanReviewUnit(ctx, in.ID, games)
			if err != nil {
				return nil, err
			}
			if !allowed {
				return nil, apierr.New(apierr.Forbidden, "moderator access required")
			}
		}
		b, mime, err := h.policy.ReviewAttachment(ctx, in.ID, in.Revision, in.File)
		if err != nil {
			return nil, err
		}
		return &avatarOutput{ContentType: mime, Body: b}, nil
	})
	huma.Register(a, huma.Operation{
		OperationID: "getModerationAvatarPreview", Method: http.MethodGet, Path: "/moderation/units/{id}/revisions/{revision}/avatar",
		Responses: map[string]*huma.Response{"200": {Content: images}},
		Summary:   "Read the pending avatar for an exact revision as a site administrator", Tags: []string{"moderation"}, Errors: []int{401, 403, 404, 422, 503},
		Middlewares: huma.Middlewares{func(ctx huma.Context, next func(huma.Context)) {
			ctx.SetHeader("Cache-Control", "private, no-store")
			ctx.SetHeader("X-Content-Type-Options", "nosniff")
			ctx.SetHeader("Referrer-Policy", "no-referrer")
			next(ctx)
		}},
	}, func(ctx context.Context, in *avatarInput) (*avatarOutput, error) {
		if _, err := auth.RequireSuperuser(ctx); err != nil {
			return nil, err
		}
		data, mime, err := h.users.ReviewAvatar(ctx, in.ID, in.Revision)
		if err != nil {
			return nil, err
		}
		return &avatarOutput{ContentType: mime, Body: data}, nil
	})
	huma.Register(a, huma.Operation{
		OperationID: "listModerationUnits", Method: http.MethodGet, Path: "/moderation/units",
		Summary: "List complete content submissions awaiting moderation", Tags: []string{"moderation"},
		Errors: []int{http.StatusUnauthorized, http.StatusForbidden},
	}, func(ctx context.Context, in *moderationUnitsInput) (*api.Response[api.List[policy.Unit]], error) {
		p, err := auth.RequireUser(ctx)
		if err != nil {
			return nil, err
		}
		games, err := h.roles.GamesFor(ctx, p, roles.HideContent)
		if err != nil {
			return nil, err
		}
		if !p.IsSuperuser && len(games) == 0 {
			return nil, apierr.New(apierr.Forbidden, "you do not moderate any game")
		}
		if p.IsSuperuser {
			games = nil
		}
		result, err := h.policy.ListUnits(ctx, policy.ListFilter{ContentType: in.ContentType, Game: in.Game, State: in.State, Page: in.Page, PageSize: in.PageSize}, games, p.ID)
		if err != nil {
			return nil, err
		}
		return api.OKList(result.Units, result.Count), nil
	})

	huma.Register(a, huma.Operation{
		OperationID: "decideModerationUnit", Method: http.MethodPost, Path: "/moderation/units/{id}/decision",
		Summary: "Approve or reject a complete content submission", Tags: []string{"moderation"},
		Errors: []int{http.StatusUnauthorized, http.StatusForbidden, http.StatusConflict, http.StatusUnprocessableEntity},
	}, func(ctx context.Context, in *moderationDecisionInput) (*api.Response[api.Empty], error) {
		p, err := auth.RequireUser(ctx)
		if err != nil {
			return nil, err
		}
		if !p.IsSuperuser {
			games, scopeErr := h.roles.GamesFor(ctx, p, roles.HideContent)
			if scopeErr != nil {
				return nil, scopeErr
			}
			if len(games) == 0 {
				return nil, apierr.New(apierr.Forbidden, "you do not moderate any game")
			}
			allowed, scopeErr := h.policy.CanReviewUnit(ctx, in.ID, games)
			if scopeErr != nil {
				return nil, scopeErr
			}
			if !allowed {
				return nil, apierr.New(apierr.Forbidden, "you do not moderate this game's content")
			}
		}
		if err := h.policy.DecideUnit(ctx, p, in.ID, in.Body.ExpectedRevision, in.Body.Decision, in.Body.Classification, in.Body.Reason, in.Body.Evidence, in.Body.QualificationCredit); err != nil {
			return nil, err
		}
		return api.OKEmpty(), nil
	})

	huma.Register(a, huma.Operation{
		OperationID: "createModerationReport", Method: http.MethodPost, Path: "/moderation/cases/reports",
		Summary: "File a unified moderation report against a published content unit", Tags: []string{"moderation"},
		DefaultStatus: http.StatusCreated,
		Errors:        []int{http.StatusUnauthorized, http.StatusNotFound, http.StatusUnprocessableEntity},
	}, func(ctx context.Context, in *createModerationReportInput) (*api.Response[policy.Case], error) {
		p, err := auth.RequireUser(ctx)
		if err != nil {
			return nil, err
		}
		c, err := h.policy.CreateReport(ctx, p, in.Body.UnitID, in.Body.Reason, in.Body.Evidence)
		if err != nil {
			return nil, err
		}
		return api.OK(c), nil
	})

	huma.Register(a, huma.Operation{
		OperationID: "createModerationAppeal", Method: http.MethodPost, Path: "/moderation/cases/appeals",
		Summary: "Appeal a moderation rejection or removal within the appeal window", Tags: []string{"moderation"},
		DefaultStatus: http.StatusCreated,
		Errors:        []int{http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusConflict, http.StatusUnprocessableEntity},
	}, func(ctx context.Context, in *createModerationAppealInput) (*api.Response[policy.Case], error) {
		p, err := auth.RequireUser(ctx)
		if err != nil {
			return nil, err
		}
		c, err := h.policy.CreateAppeal(ctx, p, in.Body.UnitID, in.Body.DecisionID, in.Body.Reason, in.Body.Evidence)
		if err != nil {
			return nil, err
		}
		return api.OK(c), nil
	})

	huma.Register(a, huma.Operation{
		OperationID: "listModerationCases", Method: http.MethodGet, Path: "/moderation/cases",
		Summary: "List scoped moderation reports or appeals", Tags: []string{"moderation"},
		Errors: []int{http.StatusUnauthorized, http.StatusForbidden},
	}, func(ctx context.Context, in *moderationCasesInput) (*api.Response[api.List[policy.Case]], error) {
		p, err := auth.RequireUser(ctx)
		if err != nil {
			return nil, err
		}
		games, err := h.roles.GamesFor(ctx, p, roles.HideContent)
		if err != nil {
			return nil, err
		}
		if !p.IsSuperuser && len(games) == 0 {
			return nil, apierr.New(apierr.Forbidden, "you do not moderate any game")
		}
		if p.IsSuperuser {
			games = nil
		}
		res, err := h.policy.ListCases(ctx, policy.CaseListFilter{
			Kind:        in.Kind,
			CaseState:   in.CaseState,
			ContentType: in.ContentType,
			Game:        in.Game,
			Page:        in.Page,
			PageSize:    in.PageSize,
		}, games, p.ID, p.IsSuperuser)
		if err != nil {
			return nil, err
		}
		return api.OKList(res.Cases, res.Count), nil
	})

	huma.Register(a, huma.Operation{
		OperationID: "decideModerationCase", Method: http.MethodPost, Path: "/moderation/cases/{id}/decision",
		Summary: "Decide an open report or appeal case", Tags: []string{"moderation"},
		Errors: []int{http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusConflict, http.StatusUnprocessableEntity},
	}, func(ctx context.Context, in *moderationCaseDecisionInput) (*api.Response[policy.Case], error) {
		p, err := auth.RequireUser(ctx)
		if err != nil {
			return nil, err
		}
		if !p.IsSuperuser {
			games, scopeErr := h.roles.GamesFor(ctx, p, roles.HideContent)
			if scopeErr != nil {
				return nil, scopeErr
			}
			if len(games) == 0 {
				return nil, apierr.New(apierr.Forbidden, "you do not moderate any game")
			}
			allowed, scopeErr := h.policy.CanReviewCase(ctx, in.ID, games)
			if scopeErr != nil {
				return nil, scopeErr
			}
			if !allowed {
				return nil, apierr.New(apierr.Forbidden, "you do not moderate this case")
			}
		}
		c, err := h.policy.DecideCase(ctx, p, in.ID, in.Body.ExpectedRevision, in.Body.Outcome, in.Body.Reason, in.Body.ReviewedContentRevision)
		if err != nil {
			return nil, err
		}
		return api.OK(c), nil
	})

	huma.Register(a, huma.Operation{
		OperationID: "listModerationTrust", Method: http.MethodGet, Path: "/moderation/trust",
		Summary: "List account publication trust records (site administrators only)", Tags: []string{"moderation"},
		Errors: []int{http.StatusUnauthorized, http.StatusForbidden},
	}, func(ctx context.Context, in *moderationTrustListInput) (*api.Response[api.List[policy.TrustRecord]], error) {
		p, err := auth.RequireUser(ctx)
		if err != nil {
			return nil, err
		}
		if !p.IsSuperuser {
			return nil, apierr.New(apierr.Forbidden, "only site administrators may inspect global trust governance")
		}
		res, err := h.policy.ListTrust(ctx, in.Page, in.PageSize)
		if err != nil {
			return nil, err
		}
		return api.OKList(res.Records, res.Count), nil
	})

	huma.Register(a, huma.Operation{
		OperationID: "decideModerationTrust", Method: http.MethodPost, Path: "/moderation/trust/{id}/decision",
		Summary: "Grant, restrict, or restore global publication trust (site administrators only)", Tags: []string{"moderation"},
		Errors: []int{http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusConflict, http.StatusUnprocessableEntity},
	}, func(ctx context.Context, in *moderationTrustDecisionInput) (*api.Response[policy.TrustRecord], error) {
		p, err := auth.RequireUser(ctx)
		if err != nil {
			return nil, err
		}
		if !p.IsSuperuser {
			return nil, apierr.New(apierr.Forbidden, "only site administrators may adjust global publication trust")
		}
		rec, err := h.policy.DecideTrust(ctx, p, in.ID, in.Body.ExpectedRevision, in.Body.Action, in.Body.Reason)
		if err != nil {
			return nil, err
		}
		return api.OK(rec), nil
	})

	huma.Register(a, huma.Operation{
		OperationID: "listOwnModerationDecisions", Method: http.MethodGet, Path: "/moderation/me/decisions",
		Summary: "List your own private moderation decision history and appeal deadlines", Tags: []string{"moderation"},
		Errors: []int{http.StatusUnauthorized},
	}, func(ctx context.Context, in *ownModerationDecisionsInput) (*api.Response[api.List[policy.AuthorDecision]], error) {
		p, err := auth.RequireUser(ctx)
		if err != nil {
			return nil, err
		}
		rows, count, err := h.policy.ListMyDecisions(ctx, p.ID, in.Page, in.PageSize)
		if err != nil {
			return nil, err
		}
		return api.OKList(rows, count), nil
	})
}
