package httpapi

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"strconv"

	"github.com/danielgtaylor/huma/v2"
	"github.com/danielgtaylor/huma/v2/adapters/humachi"

	"github.com/arkive-games/arkive/backend-go/internal/core/auth"
	"github.com/arkive-games/arkive/backend-go/internal/core/forum"
	"github.com/arkive-games/arkive/backend-go/internal/core/uploads"
	"github.com/arkive-games/arkive/backend-go/internal/platform/api"
	"github.com/arkive-games/arkive/backend-go/internal/platform/apierr"
)

// postImageForm is the multipart body of a post-image upload.
//
// No contentType allow-list, for the same three reasons the avatar form documents: the
// part's declared type is chosen by the client and describes nothing, Go's own
// CreateFormFile labels every part application/octet-stream, and the refusal would arrive
// as an opaque "validation failed" instead of the pipeline's specific message.
type postImageForm struct {
	File huma.FormFile `form:"file" required:"true" doc:"The image: JPEG, PNG, GIF or WebP, at most 4 MB and at most 3000x3000 pixels. It is resized to fit 2048 on its longest side with the aspect ratio preserved, and re-encoded — which also discards metadata such as EXIF location. The declared content type is ignored; the bytes are decoded to determine the format."`
}

type attachImageInput struct {
	PostNo   int64 `path:"postNo" minimum:"1" doc:"Permanent post number"`
	Position int   `path:"position" minimum:"0" maximum:"8" doc:"Slot within the post, from 0"`
	RawBody  huma.MultipartFormFiles[postImageForm]
}

type detachImageInput struct {
	PostNo   int64 `path:"postNo" minimum:"1" doc:"Permanent post number"`
	Position int   `path:"position" minimum:"0" maximum:"8" doc:"Slot within the post"`
}

type completePostForm struct {
	Post  string          `form:"post" required:"true" maxLength:"160000" doc:"JSON-encoded post fields, excluding attachments."`
	Count string          `form:"count" required:"true" pattern:"^[0-9]$" doc:"Final number of ordered image files, including zero."`
	Files []huma.FormFile `form:"files" required:"false" maxItems:"9"`
}

type completePostInput struct {
	RawBody huma.MultipartFormFiles[completePostForm]
}

type postIntakeRead struct {
	Enabled bool `json:"enabled" doc:"The server requires a complete post manifest."`
}

// RegisterPostImageRoutes mounts the post-image surface.
func (h *Handlers) RegisterPostImageRoutes(a huma.API) {
	const maxCompletePostBytes = forum.MaxPostImages*uploads.MaxPostImageBytes + (1 << 20)
	// Two requests may be waiting on screening after intake. Leave room
	// for two bounded uploads to stage and record a manual overload.
	readers := make(chan struct{}, 4)
	huma.Register(a, huma.Operation{OperationID: "getForumPostIntake", Method: http.MethodGet, Path: "/forum/post-intake", Summary: "Read the forum post submission mode", Tags: []string{"forum"}, Middlewares: huma.Middlewares{func(c huma.Context, next func(huma.Context)) {
		c.SetHeader("Cache-Control", "private, no-store")
		next(c)
	}}}, func(_ context.Context, _ *struct{}) (*api.Response[postIntakeRead], error) {
		return api.OK(postIntakeRead{Enabled: h.forum.PrivatePostIntakeEnabled()}), nil
	})
	admit := func(newPost bool) huma.Middlewares {
		return huma.Middlewares{func(c huma.Context, next func(huma.Context)) {
			c.SetHeader("Cache-Control", "private, no-store")
			p, err := auth.RequireUser(c.Context())
			if err != nil {
				_ = huma.WriteErr(a, c, http.StatusUnauthorized, "sign in to submit a post")
				return
			}
			if newPost && !h.forum.PrivatePostIntakeEnabled() {
				_ = huma.WriteErr(a, c, http.StatusServiceUnavailable, "private post submissions are unavailable; keep your draft")
				return
			}
			if !h.postLimiter.AllowKey(p.ID.String()) {
				_ = huma.WriteErr(a, c, http.StatusTooManyRequests, "too many submissions; keep your draft")
				return
			}
			select {
			case readers <- struct{}{}:
				defer func() { <-readers }()
			default:
				_ = huma.WriteErr(a, c, http.StatusTooManyRequests, "post intake is busy; keep your draft")
				return
			}
			r, w := humachi.Unwrap(c)
			if r.ContentLength > maxCompletePostBytes {
				_ = huma.WriteErr(a, c, http.StatusRequestEntityTooLarge, "post exceeds the upload limit")
				return
			}
			r.Body = http.MaxBytesReader(w, r.Body, maxCompletePostBytes)
			next(c)
		}}
	}
	huma.Register(a, huma.Operation{
		OperationID: "submitCompleteForumPost", Method: http.MethodPost, Path: "/forum/posts/submit",
		Summary: "Submit one complete post and its ordered image files", Tags: []string{"forum"},
		MaxBodyBytes: maxCompletePostBytes, Errors: []int{401, 403, 409, 413, 422, 429, 503},
		Middlewares: admit(true),
	}, func(ctx context.Context, in *completePostInput) (*api.Response[forum.PostRead], error) {
		p, err := auth.RequireUser(ctx)
		if err != nil {
			return nil, err
		}
		data := in.RawBody.Data()
		files := make([]io.Reader, 0, len(data.Files))
		for _, f := range data.Files {
			defer f.Close()
			files = append(files, f)
		}
		form := in.RawBody.Form
		if len(form.Value) != 2 || len(form.Value["post"]) != 1 || len(form.Value["count"]) != 1 || len(form.File["files"]) != len(files) || len(form.File) > 1 || (len(form.File) == 1 && len(files) == 0) {
			return nil, apierr.New(apierr.Validation, "invalid final post form")
		}
		n, err := strconv.Atoi(data.Count)
		if err != nil || n != len(files) || n > forum.MaxPostImages {
			return nil, apierr.New(apierr.Validation, "the final attachment count does not match the files")
		}
		var body CreatePostBody
		if err := json.Unmarshal([]byte(data.Post), &body); err != nil {
			return nil, apierr.New(apierr.Validation, "invalid post fields")
		}
		if n > 0 && !h.avatarLimiter.AllowKey(p.ID.String()) {
			return nil, apierr.New(apierr.RateLimitExceeded, "too many submissions; keep your draft and try later")
		}
		post, err := h.forum.SubmitPost(ctx, p, forum.CreatePostInput{Channel: forum.Channel(body.Channel), Title: body.Title, Body: body.Body, Topic: body.Topic, Tags: body.Tags, GameIDs: gameKeyStrings(body.GameIDs), VideoURL: body.VideoURL}, n, files)
		if err != nil {
			return nil, err
		}
		return api.OK(post), nil
	})
	type editTarget struct {
		PostNo int64 `path:"postNo" minimum:"1"`
	}
	type editRequest struct {
		PostNo  int64 `path:"postNo" minimum:"1"`
		RawBody huma.MultipartFormFiles[completePostForm]
	}
	huma.Register(a, huma.Operation{OperationID: "getForumEditRevision", Method: http.MethodGet, Path: "/forum/posts/{postNo}/edit-revision", Summary: "Read the author's current editable post revision", Tags: []string{"forum"}, Middlewares: huma.Middlewares{func(c huma.Context, next func(huma.Context)) {
		c.SetHeader("Cache-Control", "private, no-store")
		next(c)
	}}}, func(ctx context.Context, in *editTarget) (*api.Response[forum.EditState], error) {
		p, err := auth.RequireUser(ctx)
		if err != nil {
			return nil, err
		}
		state, err := h.forum.EditState(ctx, p, in.PostNo)
		if err != nil {
			return nil, err
		}
		return api.OK(state), nil
	})
	huma.Register(a, huma.Operation{OperationID: "replaceForumPostRevision", Method: http.MethodPut, Path: "/forum/posts/{postNo}/edit-revision", Summary: "Submit a complete post replacement", Tags: []string{"forum"}, MaxBodyBytes: maxCompletePostBytes, Middlewares: admit(false), Errors: []int{401, 403, 409, 413, 422, 429, 503}}, func(ctx context.Context, in *editRequest) (*api.Response[forum.EditState], error) {
		p, err := auth.RequireUser(ctx)
		if err != nil {
			return nil, err
		}
		form, data := in.RawBody.Form, in.RawBody.Data()
		var draft forum.ReplaceInput
		if len(form.Value) != 2 || len(form.Value["post"]) != 1 || len(form.Value["count"]) != 1 || len(form.File) > 1 || len(form.File["files"]) != len(data.Files) || json.Unmarshal([]byte(data.Post), &draft) != nil || strconv.Itoa(len(draft.Order)) != data.Count {
			return nil, apierr.New(apierr.Validation, "invalid complete edit; keep your draft")
		}
		var files []io.Reader
		for _, f := range data.Files {
			defer f.Close()
			files = append(files, f)
		}
		if len(files) > 0 && !h.avatarLimiter.AllowKey(p.ID.String()) {
			return nil, apierr.New(apierr.RateLimitExceeded, "too many uploads; keep your draft")
		}
		state, err := h.forum.ReplacePost(ctx, p, in.PostNo, draft, files)
		if err != nil {
			return nil, err
		}
		return api.OK(state), nil
	})
	huma.Register(a, huma.Operation{
		OperationID: "attachForumPostImage",
		Method:      http.MethodPut,
		Path:        "/forum/posts/{postNo}/images/{position}",
		Summary:     "Attach an image to a post",
		Description: "The author only. Re-attaching at the same position replaces what is " +
			"there, so correcting one slot needs no detach first. The image is always " +
			"re-encoded, so metadata including EXIF location is discarded, and an animated " +
			"GIF keeps only its first frame. Rate limited per account.",
		Tags: []string{"forum"},
		// The transfer limit. It bounds the request but not the decoded image — a small
		// file can describe an enormous canvas — so the pipeline checks dimensions from
		// the header before allocating any pixels.
		MaxBodyBytes: uploads.MaxPostImageBytes,
		Errors: []int{
			http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound,
			http.StatusRequestEntityTooLarge, http.StatusTooManyRequests,
			http.StatusUnprocessableEntity, http.StatusServiceUnavailable,
		},
	}, func(ctx context.Context, in *attachImageInput) (*api.Response[forum.ImageRead], error) {
		principal, err := auth.RequireUser(ctx)
		if err != nil {
			return nil, err
		}
		// The same limiter the avatar route uses, keyed on the account: an image upload
		// costs the same decode-and-re-encode work, so it belongs under the same budget
		// rather than a second one nobody would think to configure.
		if !h.avatarLimiter.AllowKey(principal.ID.String()) {
			return nil, apierr.New(apierr.RateLimitExceeded,
				"too many image uploads; please wait a moment")
		}

		file := in.RawBody.Data().File
		if !file.IsSet {
			return nil, apierr.New(apierr.UploadInvalidImage, "no image was supplied")
		}
		defer file.Close()

		// The object key is prefixed with the uploader's public number, which is what
		// makes reclamation a scoped list over one account.
		uid, err := h.users.UIDByID(ctx, principal.ID)
		if err != nil {
			return nil, err
		}

		image, err := h.forum.AttachImage(ctx, principal, in.PostNo, in.Position, uid, file)
		if err != nil {
			return nil, err
		}
		return api.OK(image), nil
	})

	huma.Register(a, huma.Operation{
		OperationID: "detachForumPostImage",
		Method:      http.MethodDelete,
		Path:        "/forum/posts/{postNo}/images/{position}",
		Summary:     "Remove an image from a post",
		Description: "The author only. Idempotent: a slot that carries nothing is already " +
			"in the state the caller asked for.",
		Tags:   []string{"forum"},
		Errors: []int{http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound},
	}, func(ctx context.Context, in *detachImageInput) (*api.Response[api.Empty], error) {
		principal, err := auth.RequireUser(ctx)
		if err != nil {
			return nil, err
		}
		if err := h.forum.DetachImage(ctx, principal, in.PostNo, in.Position); err != nil {
			return nil, err
		}
		return api.OKEmpty(), nil
	})
}
