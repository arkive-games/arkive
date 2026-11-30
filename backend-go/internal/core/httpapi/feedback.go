package httpapi

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/arkive-games/arkive/backend-go/internal/core/auth"
	"github.com/arkive-games/arkive/backend-go/internal/core/coredb"
	"github.com/arkive-games/arkive/backend-go/internal/platform/api"
	"github.com/arkive-games/arkive/backend-go/internal/platform/apierr"
	"github.com/arkive-games/arkive/backend-go/internal/platform/ratelimit"
	"github.com/danielgtaylor/huma/v2"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type FeedbackTicket struct {
	ID        uuid.UUID `json:"id"`
	Message   string    `json:"message"`
	Status    string    `json:"status" enum:"open,resolved"`
	CreatedAt time.Time `json:"createdAt"`
}
type FeedbackPage struct {
	Items   []FeedbackTicket `json:"items"`
	HasMore bool             `json:"hasMore"`
}

func ticket(row coredb.CoreSiteFeedback) FeedbackTicket {
	return FeedbackTicket{row.ID, row.Message, row.Status, row.CreatedAt}
}
func ticketPage(rows []coredb.CoreSiteFeedback, err error) (*api.Response[FeedbackPage], error) {
	if err != nil {
		return nil, err
	}
	page := FeedbackPage{Items: make([]FeedbackTicket, 0, min(20, len(rows))), HasMore: len(rows) > 20}
	for _, r := range rows[:min(20, len(rows))] {
		page.Items = append(page.Items, ticket(r))
	}
	return api.OK(page), nil
}

type createFeedbackInput struct {
	Body struct {
		Message string `json:"message" minLength:"1" maxLength:"2000"`
	}
}
type ownFeedbackInput struct {
	Page int64 `query:"page" default:"1" minimum:"1" maximum:"1000000"`
}
type queueFeedbackInput struct {
	Page   int64  `query:"page" default:"1" minimum:"1" maximum:"1000000"`
	Status string `query:"status" default:"open" enum:"open,resolved"`
}
type resolveFeedbackInput struct {
	ID uuid.UUID `path:"id"`
}

func (h *Handlers) RegisterFeedbackRoutes(a huma.API, q *coredb.Queries) {
	op := func(id, method, path, summary string, statuses ...int) huma.Operation {
		return huma.Operation{OperationID: id, Method: method, Path: path, Summary: summary, Tags: []string{"feedback"}, Errors: statuses,
			Middlewares: huma.Middlewares{func(ctx huma.Context, next func(huma.Context)) {
				ctx.SetHeader("Cache-Control", "private, no-store")
				next(ctx)
			}},
		}
	}
	huma.Register(a, op("createSiteFeedback", http.MethodPost, "/feedback", "Submit private site feedback", 401, 422, 429), func(ctx context.Context, in *createFeedbackInput) (*api.Response[FeedbackTicket], error) {
		p, err := auth.RequireUser(ctx)
		if err != nil {
			return nil, err
		}
		msg := strings.TrimSpace(in.Body.Message)
		if msg == "" {
			return nil, apierr.New(apierr.Validation, "feedback must not be blank")
		}
		if !h.limits.Allow(ctx, ratelimit.Key("feedback", "user", p.ID.String()), ratelimit.Rule{Limit: 5, Window: time.Hour}).Allowed {
			return nil, apierr.New(apierr.RateLimitExceeded, "too many feedback submissions")
		}
		row, err := q.CreateFeedback(ctx, coredb.CreateFeedbackParams{ID: uuid.New(), AuthorID: p.ID, Message: msg})
		if err != nil {
			return nil, err
		}
		return api.OK(ticket(row)), nil
	})
	huma.Register(a, op("listMySiteFeedback", http.MethodGet, "/feedback/me", "List your own feedback", 401), func(ctx context.Context, in *ownFeedbackInput) (*api.Response[FeedbackPage], error) {
		p, err := auth.RequireUser(ctx)
		if err != nil {
			return nil, err
		}
		return ticketPage(q.ListOwnFeedback(ctx, coredb.ListOwnFeedbackParams{AuthorID: p.ID, RowOffset: (in.Page - 1) * 20}))
	})
	huma.Register(a, op("listSiteFeedbackQueue", http.MethodGet, "/feedback/admin", "List private feedback as a site administrator", 401, 403), func(ctx context.Context, in *queueFeedbackInput) (*api.Response[FeedbackPage], error) {
		if _, err := auth.RequireSuperuser(ctx); err != nil {
			return nil, err
		}
		return ticketPage(q.ListFeedbackQueue(ctx, coredb.ListFeedbackQueueParams{Status: in.Status, RowOffset: (in.Page - 1) * 20}))
	})
	huma.Register(a, op("resolveSiteFeedback", http.MethodPost, "/feedback/admin/{id}/resolve", "Mark an open feedback ticket as resolved", 401, 403, 404), func(ctx context.Context, in *resolveFeedbackInput) (*api.Response[FeedbackTicket], error) {
		p, err := auth.RequireSuperuser(ctx)
		if err != nil {
			return nil, err
		}
		row, err := q.ResolveFeedback(ctx, coredb.ResolveFeedbackParams{ID: in.ID, HandledBy: &p.ID})
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, apierr.New(apierr.NotFound, "no open feedback ticket with this id")
		}
		if err != nil {
			return nil, err
		}
		return api.OK(ticket(row)), nil
	})
}
