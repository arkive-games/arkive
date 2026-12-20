package users

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"io"
	"io/fs"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/arkive-games/arkive/backend-go/internal/core/uploads"
	"github.com/arkive-games/arkive/backend-go/internal/platform/apierr"
)

// ReviewAvatar reads only the immutable normalized image attached to this revision.
// Object storage locations and storage errors never cross the HTTP boundary.
func (s *Service) ReviewAvatar(ctx context.Context, unit uuid.UUID, revision int64) ([]byte, string, error) {
	return s.reviewAvatar(ctx, s.pool, unit, revision)
}

func (s *Service) reviewAvatar(ctx context.Context, db interface {
	QueryRow(context.Context, string, ...any) pgx.Row
}, unit uuid.UUID, revision int64) ([]byte, string, error) {
	ctx, cancel := context.WithTimeout(ctx, 8*time.Second)
	defer cancel()
	const query = `SELECT u.uid, c.fields->>'avatarKey' FROM core.content_units c
		JOIN core.users u ON u.id = c.author_id AND u.id = c.source_id
		WHERE c.id=$1 AND c.revision=$2 AND c.state='pending' AND c.content_type='profile'
		AND c.source_table='users' AND COALESCE(c.scope_game,'')='' AND c.title='Public avatar update'
		AND jsonb_typeof(c.fields->'avatarKey')='string'`
	missing := apierr.New(apierr.NotFound, "candidate image unavailable for this revision")
	var uid int64
	var key string
	err := db.QueryRow(ctx, query, unit, revision).Scan(&uid, &key)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, "", missing
	}
	if err != nil {
		return nil, "", err
	}
	b, mime, err := s.readAvatarObject(ctx, uid, key)
	if err != nil {
		return nil, "", err
	}
	// A slow object read can overlap a resubmission or a moderation decision.
	var stillCurrent bool
	if err := db.QueryRow(ctx, "SELECT EXISTS ("+query+" AND c.fields->>'avatarKey'=$3)", unit, revision, key).Scan(&stillCurrent); err != nil {
		return nil, "", err
	}
	if !stillCurrent {
		return nil, "", missing
	}
	return b, mime, nil
}

// An absent witness is not a ruling. A failed read is not absence either:
// callers must abort before changing the profile or its moderation history.
func (s *Service) verifyAvatarObject(ctx context.Context, uid int64, key string) (bool, error) {
	_, _, err := s.readAvatarObject(ctx, uid, key)
	var unavailable *apierr.Error
	if errors.As(err, &unavailable) && unavailable.ErrorCode == apierr.NotFound {
		return false, nil
	}
	return err == nil, err
}

func (s *Service) readAvatarObject(ctx context.Context, uid int64, key string) ([]byte, string, error) {
	missing := apierr.New(apierr.NotFound, "avatar object unavailable")
	name, ok := strings.CutPrefix(key, uploads.UserUploadPrefix(uid))
	digest, ext, okExt := strings.Cut(name, ".")
	hash, err := base64.RawURLEncoding.Strict().DecodeString(digest)
	if !ok || !okExt || err != nil || len(hash) != sha256.Size || base64.RawURLEncoding.EncodeToString(hash) != digest {
		return nil, "", missing
	}
	mime := map[string]string{"png": "image/png", "jpg": "image/jpeg", "webp": "image/webp", "gif": "image/gif"}[ext]
	if mime == "" {
		return nil, "", missing
	}
	reader, ok := s.blobs.(interface {
		OpenObject(context.Context, string) (io.ReadCloser, error)
	})
	if !ok {
		return nil, "", apierr.New(apierr.StorageUnavailable, "candidate image storage unavailable")
	}
	r, err := reader.OpenObject(ctx, key)
	if err != nil {
		if !errors.Is(err, fs.ErrNotExist) {
			return nil, "", apierr.New(apierr.StorageUnavailable, "avatar object temporarily unavailable")
		}
		return nil, "", missing
	}
	defer r.Close()
	const limit = 2 * uploads.MaxUploadBytes
	b, err := io.ReadAll(io.LimitReader(r, limit+1))
	sum := sha256.Sum256(b)
	if err != nil {
		return nil, "", apierr.New(apierr.StorageUnavailable, "avatar object read failed")
	}
	if len(b) > limit || http.DetectContentType(b) != mime || base64.RawURLEncoding.EncodeToString(sum[:]) != digest {
		return nil, "", apierr.New(apierr.StorageUnavailable, "stored avatar could not be verified")
	}
	return b, mime, nil
}
