package httpapi

import (
	"context"
	"github.com/google/uuid"
	"net/http"

	"github.com/danielgtaylor/huma/v2"

	"github.com/arkive-games/arkive/backend-go/internal/core/auth"
	"github.com/arkive-games/arkive/backend-go/internal/core/uploads"
	"github.com/arkive-games/arkive/backend-go/internal/core/users"
	"github.com/arkive-games/arkive/backend-go/internal/platform/api"
	"github.com/arkive-games/arkive/backend-go/internal/platform/apierr"
)

// avatarForm is the multipart body of an avatar upload.
//
// There is deliberately no `contentType` allow-list on the field, even though
// huma supports one and it would look like a security measure. It is not:
//
//   - The part's Content-Type is chosen by the client, so it cannot be trusted
//     to describe the bytes. Decoding them is the only real check, and the
//     pipeline does that.
//   - Enforcing it rejects legitimate clients. Go's own multipart
//     CreateFormFile labels every part application/octet-stream, as do many HTTP
//     libraries, so an allow-list of image types refuses correct uploads.
//   - The refusal is opaque. huma's per-field detail is discarded by the shared
//     error envelope, so the caller receives "validation failed" with no
//     indication of which field or why, instead of the pipeline's specific
//     message naming the supported formats.
//
// The accepted formats are therefore documented here rather than enforced here.
type avatarForm struct {
	File huma.FormFile `form:"file" required:"true" doc:"The image to use: JPEG, PNG, GIF or WebP, at most 1 MB and at most 3000x3000 pixels; around 500x500 gives the best result. It is cropped to a square, resized to 256 and re-encoded, which also strips any metadata such as EXIF location. The declared content type is ignored; the bytes are decoded to determine the format."`
}

type uploadAvatarInput struct {
	RawBody huma.MultipartFormFiles[avatarForm]
}

// setPresetBody chooses a preset by id.
type setPresetBody struct {
	PresetID string `json:"presetId" minLength:"1" maxLength:"64" doc:"An id from /users/avatar-presets"`
}

type setPresetInput struct {
	Body setPresetBody
}

type avatarRemovalInput struct {
	ID             uuid.UUID `path:"id"`
	ConfirmedImage string    `query:"confirmedImage" maxLength:"128" doc:"Only to affirm a content-wide violation: the exact reviewed normalized upload filename. Omit for account-only removal."`
}

// registerAvatarRoutes mounts the avatar surface.
func (h *Handlers) registerAvatarRoutes(a huma.API) {
	huma.Register(a, huma.Operation{
		OperationID: "setCurrentUserAvatar",
		Method:      http.MethodPut,
		Path:        "/users/me/avatar",
		Summary:     "Replace the signed-in account's picture",
		Description: "Accepts JPEG, PNG, GIF or WebP at most 1 MB and at most 3000x3000 " +
			"pixels, and stores a 256x256 square in the same format it arrived in, so a PNG " +
			"stays lossless and a WebP stays a WebP. Around 500x500 gives the best result. " +
			"The image is always re-encoded, so metadata including EXIF location is " +
			"discarded, and an animated GIF keeps only its first frame. Rate limited per " +
			"account.",
		Tags: []string{"users"},
		// The transfer limit, matching GitHub's. It bounds the request but not the
		// decoded image — a small file can describe an enormous canvas, so the
		// pipeline checks dimensions separately before allocating.
		//
		// Keeping it at 1 MB also keeps it below the reverse proxy's own body
		// limit, so an oversized upload is refused here, with a message naming the
		// limit, rather than by nginx with its error page.
		MaxBodyBytes: uploads.MaxUploadBytes,
		Errors: []int{
			http.StatusUnauthorized, http.StatusRequestEntityTooLarge,
			http.StatusTooManyRequests, http.StatusUnprocessableEntity,
			http.StatusServiceUnavailable,
		},
	}, func(ctx context.Context, in *uploadAvatarInput) (*api.Response[users.UserRead], error) {
		principal, err := auth.RequireUser(ctx)
		if err != nil {
			return nil, err
		}
		// Keyed on the account, not the address: see auth.RateLimiter.AllowKey.
		if !h.avatarLimiter.AllowKey(principal.ID.String()) {
			return nil, apierr.New(apierr.RateLimitExceeded,
				"too many avatar uploads; please wait a moment")
		}

		file := in.RawBody.Data().File
		if !file.IsSet {
			return nil, apierr.New(apierr.UploadInvalidImage, "no image was supplied")
		}
		defer file.Close()

		user, err := h.users.SetAvatar(ctx, principal.ID, file)
		if err != nil {
			return nil, err
		}
		return api.OK(user), nil
	})

	huma.Register(a, huma.Operation{
		OperationID: "listAvatarPresets",
		Method:      http.MethodGet,
		Path:        "/users/avatar-presets",
		Summary:     "List the avatars an account may choose",
		Description: "Public. Returns the preset ids and their URLs, so a picker can be " +
			"rendered from any site without bundling the artwork per app.",
		Tags: []string{"users"},
	}, func(ctx context.Context, _ *struct{}) (*api.Response[users.AvatarPresetList], error) {
		return api.OK(h.users.AvatarPresets()), nil
	})

	huma.Register(a, huma.Operation{
		OperationID: "setCurrentUserAvatarPreset",
		Method:      http.MethodPut,
		Path:        "/users/me/avatar/preset",
		Summary:     "Choose a preset avatar",
		Description: "Points the account at one of the shared preset avatars and discards " +
			"anything it had uploaded.",
		Tags:   []string{"users"},
		Errors: []int{http.StatusUnauthorized, http.StatusUnprocessableEntity},
	}, func(ctx context.Context, in *setPresetInput) (*api.Response[users.UserRead], error) {
		principal, err := auth.RequireUser(ctx)
		if err != nil {
			return nil, err
		}
		if !h.avatarLimiter.AllowKey(principal.ID.String()) {
			return nil, apierr.New(apierr.RateLimitExceeded, "too many avatar changes; please wait a moment")
		}
		user, err := h.users.SetAvatarPreset(ctx, principal.ID, in.Body.PresetID)
		if err != nil {
			return nil, err
		}
		return api.OK(user), nil
	})

	huma.Register(a, huma.Operation{
		OperationID: "deleteCurrentUserAvatar",
		Method:      http.MethodDelete,
		Path:        "/users/me/avatar",
		Summary:     "Remove the signed-in account's picture",
		Description: "Returns the account to the default preset derived from its uid, and " +
			"deletes what it had uploaded. avatarUrl is never empty, so there is nothing " +
			"for a client to fall back to.",
		Tags:   []string{"users"},
		Errors: []int{http.StatusUnauthorized},
	}, func(ctx context.Context, _ *struct{}) (*api.Response[users.UserRead], error) {
		principal, err := auth.RequireUser(ctx)
		if err != nil {
			return nil, err
		}
		if !h.avatarLimiter.AllowKey(principal.ID.String()) {
			return nil, apierr.New(apierr.RateLimitExceeded, "too many avatar changes; please wait a moment")
		}
		user, err := h.users.ClearOwnAvatar(ctx, principal.ID)
		if err != nil {
			return nil, err
		}
		return api.OK(user), nil
	})

	huma.Register(a, huma.Operation{
		OperationID: "deleteUserAvatar",
		Method:      http.MethodDelete,
		Path:        "/users/{id}/avatar",
		Summary:     "Remove an account's picture",
		Description: "Administrators only. Exists so an unacceptable picture can be taken down " +
			"without disabling the account.",
		Tags:   []string{"users"},
		Errors: []int{http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound},
	}, func(ctx context.Context, in *avatarRemovalInput) (*api.Response[users.UserRead], error) {
		admin, err := auth.RequireSuperuser(ctx)
		if err != nil {
			return nil, err
		}
		user, err := h.users.TakeDownAvatar(ctx, admin.ID, in.ID, in.ConfirmedImage)
		if err != nil {
			return nil, err
		}
		return api.OK(user), nil
	})
	huma.Register(a, huma.Operation{OperationID: "releaseAvatarDisposition", Method: http.MethodPost, Path: "/moderation/avatar-dispositions/{id}/release", Summary: "Revoke one specific avatar disposition", Tags: []string{"moderation"}}, func(ctx context.Context, in *struct {
		ID   uuid.UUID `path:"id"`
		Body struct {
			Reason string `json:"reason" minLength:"1" maxLength:"512"`
		}
	}) (*api.Response[bool], error) {
		p, e := auth.RequireSuperuser(ctx)
		if e != nil {
			return nil, e
		}
		if e = h.policy.ReleaseAvatarDisposition(ctx, p.ID, in.ID, in.Body.Reason); e != nil {
			return nil, e
		}
		return api.OK(true), nil
	})
}
