package httpapi

import (
	"context"
	"encoding/json"
	"io"
	"net/http"

	"github.com/arkive-games/arkive/backend-go/internal/core/auth"
	"github.com/arkive-games/arkive/backend-go/internal/core/comments"
	"github.com/arkive-games/arkive/backend-go/internal/core/uploads"
	"github.com/arkive-games/arkive/backend-go/internal/platform/api"
	"github.com/arkive-games/arkive/backend-go/internal/platform/apierr"
	"github.com/danielgtaylor/huma/v2"
	"github.com/google/uuid"
)

type markerImageForm struct {
	File huma.FormFile `form:"file" required:"true" doc:"JPEG, PNG, GIF or WebP, up to 4 MB. Re-encoded to discard metadata."`
}

type markerCommentImagesForm struct {
	Text         string          `form:"body" minLength:"1" maxLength:"2000"`
	ParentID     string          `form:"parentId" required:"false" doc:"Optional top-level comment to reply to"`
	Files        []huma.FormFile `form:"files" required:"false" maxItems:"3"`
	PrivateFiles []huma.FormFile `form:"privateFiles" required:"false" maxItems:"3" doc:"Ordered files for the private protocol only."`
}

type uploadMarkerImageInput struct {
	Game    MarkerGameKey `query:"game" required:"true"`
	Map     string        `query:"map" required:"true" pattern:"^[A-Za-z0-9_-]{1,64}$"`
	Marker  string        `query:"marker" required:"true" pattern:"^[A-Za-z0-9_-]{1,128}$"`
	RawBody huma.MultipartFormFiles[markerImageForm]
}

type createMarkerCommentImagesInput struct {
	Mode           string        `query:"mode" required:"false" enum:"private,legacy"`
	ParentRevision int64         `query:"parentRevision" required:"false" doc:"Public version of the reply target seen by the author"`
	ExpectedImages int           `query:"expectedImages" required:"false" minimum:"1" maximum:"3" doc:"Final attachment count. Required during private intake."`
	Game           MarkerGameKey `query:"game" required:"true"`
	Map            string        `query:"map" required:"true" pattern:"^[A-Za-z0-9_-]{1,64}$"`
	Marker         string        `query:"marker" required:"true" pattern:"^[A-Za-z0-9_-]{1,128}$"`
	RawBody        huma.MultipartFormFiles[markerCommentImagesForm]
}

type reviewMarkerImageInput struct {
	ID   uuid.UUID `path:"id"`
	Body struct {
		Publish bool `json:"publish" doc:"Approve for public display, or reject/withdraw it"`
	}
}

func checkMarkerMode(mode string, private bool) error {
	if mode != "" && ((mode == "private") != private) {
		return apierr.New(apierr.Integrity, "comment intake changed; keep your draft and check the submission mode")
	}
	return nil
}

// RegisterMarkerImageRoutes persists contributions in the selected store.
// Uploads stay pending until a game moderator or site administrator approves them.
func (h *Handlers) RegisterMarkerImageRoutes(a huma.API) {
	cacheGuard := huma.Middlewares{func(c huma.Context, next func(huma.Context)) {
		c.SetHeader("Cache-Control", "private, no-store")
		next(c)
	}}
	type modeInput struct {
		Game MarkerGameKey `query:"game" required:"true"`
	}
	huma.Register(a, huma.Operation{OperationID: "getMarkerCommentIntake", Method: http.MethodGet, Path: "/map-markers/comment-intake", Tags: []string{"comments"}, Summary: "Read the comment submission mode for one game", Middlewares: cacheGuard}, func(_ context.Context, in *modeInput) (*api.Response[postIntakeRead], error) {
		return api.OK(postIntakeRead{Enabled: h.markerComments.PrivateIntakeFor(string(in.Game))}), nil
	})
	huma.Register(a, huma.Operation{OperationID: "getMarkerEditRevision", Method: http.MethodGet, Path: "/map-markers/comments/{id}/edit-revision", Tags: []string{"comments"}, Summary: "Read the author's current map comment draft", Middlewares: cacheGuard}, func(ctx context.Context, in *markerCommentIDInput) (*api.Response[comments.MarkerEditState], error) {
		p, err := auth.RequireUser(ctx)
		if err != nil {
			return nil, err
		}
		state, err := h.markerComments.MarkerEditState(ctx, p, in.ID)
		if err != nil {
			return nil, err
		}
		return api.OK(state), nil
	})
	type replacementForm struct {
		Revision string          `form:"revision" required:"true" maxLength:"16384"`
		Files    []huma.FormFile `form:"files" required:"false" maxItems:"3"`
	}
	type replacementInput struct {
		ID      uuid.UUID `path:"id"`
		RawBody huma.MultipartFormFiles[replacementForm]
	}
	huma.Register(a, huma.Operation{OperationID: "replaceMarkerEditRevision", Method: http.MethodPut, Path: "/map-markers/comments/{id}/edit-revision", Tags: []string{"comments"}, Summary: "Submit a complete replacement map comment and ordered attachments", MaxBodyBytes: 3*uploads.MaxPostImageBytes + (1 << 20), Middlewares: cacheGuard}, func(ctx context.Context, in *replacementInput) (*api.Response[comments.MarkerEditState], error) {
		p, err := auth.RequireUser(ctx)
		if err != nil {
			return nil, err
		}
		if !h.commentLimiter.AllowKey(p.ID.String()) {
			return nil, apierr.New(apierr.RateLimitExceeded, "too many comment revisions; keep your draft")
		}
		f, d := in.RawBody.Form, in.RawBody.Data()
		var draft comments.MarkerReplaceInput
		if len(f.Value) != 1 || len(f.Value["revision"]) != 1 || len(f.File) > 1 || len(f.File["files"]) != len(d.Files) || json.Unmarshal([]byte(d.Revision), &draft) != nil {
			return nil, apierr.New(apierr.Validation, "invalid complete revision")
		}
		if len(d.Files) > 0 && !h.avatarLimiter.AllowKey(p.ID.String()) {
			return nil, apierr.New(apierr.RateLimitExceeded, "too many image uploads; keep your draft")
		}
		var files []io.Reader
		for _, file := range d.Files {
			defer file.Close()
			files = append(files, file)
		}
		state, err := h.markerComments.ReplaceMarker(ctx, p, in.ID, draft, files)
		if err != nil {
			return nil, err
		}
		return api.OK(state), nil
	})
	huma.Register(a, huma.Operation{OperationID: "listMarkerImages", Method: http.MethodGet, Path: "/map-markers/images", Summary: "Read a marker's images", Tags: []string{"comments"}},
		func(ctx context.Context, in *listMarkerCommentsInput) (*api.Response[api.List[comments.MarkerImageRead]], error) {
			var viewer *auth.Principal
			if p, ok := auth.PrincipalFrom(ctx); ok {
				viewer = &p
			}
			rows, count, err := h.markerComments.ListImages(ctx, comments.Target{GameKey: in.Game, MapID: in.Map, MarkerID: in.Marker}, viewer, in.Page, in.PageSize)
			if err != nil {
				return nil, err
			}
			return api.OKList(rows, count), nil
		})
	huma.Register(a, huma.Operation{OperationID: "uploadMarkerImage", Method: http.MethodPost, Path: "/map-markers/images", Summary: "Submit a player image", Description: "New or restricted accounts enter the unified moderation queue; trusted accounts publish directly.", Tags: []string{"comments"}, MaxBodyBytes: uploads.MaxPostImageBytes + (1 << 20), Errors: []int{401, 413, 422, 429, 503}},
		func(ctx context.Context, in *uploadMarkerImageInput) (*api.Response[comments.MarkerImageRead], error) {
			p, err := h.markerImageWriter(ctx)
			if err != nil {
				return nil, err
			}
			file := in.RawBody.Data().File
			if !file.IsSet {
				return nil, apierr.New(apierr.UploadInvalidImage, "no image was supplied")
			}
			defer file.Close()
			row, err := h.markerComments.UploadGalleryImage(ctx, p, comments.Target{GameKey: string(in.Game), MapID: in.Map, MarkerID: in.Marker}, file)
			if err != nil {
				return nil, err
			}
			return api.OK(row), nil
		})
	huma.Register(a, huma.Operation{OperationID: "createMarkerCommentWithImages", Method: http.MethodPost, Path: "/map-markers/comments/with-images", Summary: "Submit a comment with up to three images", Description: "The text and every image form one complete submission. New or restricted accounts publish only after review; trusted accounts publish directly. A failed upload publishes neither a partial comment nor partial attachments.", Tags: []string{"comments"}, MaxBodyBytes: 3*uploads.MaxPostImageBytes + (1 << 20), Errors: []int{401, 413, 422, 429, 503}},
		func(ctx context.Context, in *createMarkerCommentImagesInput) (*api.Response[comments.MarkerCommentWithImagesRead], error) {
			p, err := h.markerImageWriter(ctx)
			if err != nil {
				return nil, err
			}
			if !h.commentLimiter.AllowKey(p.ID.String()) {
				return nil, apierr.New(apierr.RateLimitExceeded, "you are commenting too quickly; please wait a moment")
			}
			data := in.RawBody.Data()
			private := h.markerComments.PrivateIntakeFor(string(in.Game))
			if err := checkMarkerMode(in.Mode, private); err != nil {
				return nil, err
			}
			parts := data.Files
			if in.Mode == "private" {
				parts = data.PrivateFiles
			}
			if len(in.RawBody.Form.File) != 1 || len(parts) == 0 || (in.Mode != "private" && len(data.PrivateFiles) != 0) || (in.Mode == "private" && len(data.Files) != 0) {
				return nil, apierr.New(apierr.Validation, "the selected files are incomplete; keep your draft")
			}
			if (private || in.ExpectedImages != 0) && in.ExpectedImages != len(parts) {
				return nil, apierr.New(apierr.Validation, "the final image count does not match; keep your draft")
			}
			files := make([]io.Reader, 0, len(parts))
			for _, file := range parts {
				defer file.Close()
				files = append(files, file)
			}
			var parent *uuid.UUID
			if data.ParentID != "" {
				id, err := uuid.Parse(data.ParentID)
				if err != nil {
					return nil, apierr.New(apierr.Validation, "parentId is not a comment identifier")
				}
				parent = &id
			}
			row, err := h.markerComments.CreateWithImages(ctx, p, comments.CreateInput{GameKey: string(in.Game), MapID: in.Map, MarkerID: in.Marker, Body: data.Text, ParentID: parent, ParentRevision: in.ParentRevision}, files)
			if err != nil {
				return nil, err
			}
			return api.OK(row), nil
		})
	huma.Register(a, huma.Operation{OperationID: "listPendingMarkerImages", Method: http.MethodGet, Path: "/map-markers/moderation/images", Summary: "Player images awaiting your review", Tags: []string{"moderation"}, Errors: []int{401, 403}},
		func(ctx context.Context, in *moderationQueueInput) (*api.Response[api.List[comments.MarkerImageRead]], error) {
			p, err := auth.RequireUser(ctx)
			if err != nil {
				return nil, err
			}
			rows, count, err := h.markerComments.PendingImages(ctx, p, in.Page, in.PageSize)
			if err != nil {
				return nil, err
			}
			return api.OKList(rows, count), nil
		})
	huma.Register(a, huma.Operation{OperationID: "reviewMarkerImage", Method: http.MethodPut, Path: "/map-markers/images/{id}/review", Summary: "Approve or reject a player image", Tags: []string{"moderation"}, Errors: []int{401, 403, 404}},
		func(ctx context.Context, in *reviewMarkerImageInput) (*api.Response[comments.MarkerImageRead], error) {
			p, err := auth.RequireUser(ctx)
			if err != nil {
				return nil, err
			}
			row, err := h.markerComments.ReviewImage(ctx, p, in.ID, in.Body.Publish)
			if err != nil {
				return nil, err
			}
			return api.OK(row), nil
		})
}

func (h *Handlers) markerImageWriter(ctx context.Context) (auth.Principal, error) {
	p, err := auth.RequireUser(ctx)
	if err != nil {
		return p, err
	}
	if !h.avatarLimiter.AllowKey(p.ID.String()) {
		return p, apierr.New(apierr.RateLimitExceeded, "too many image uploads; please wait a moment")
	}
	return p, nil
}
