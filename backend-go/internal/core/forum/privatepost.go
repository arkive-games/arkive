package forum

import (
	"context"
	"encoding/json"
	"io"
	"time"

	"github.com/arkive-games/arkive/backend-go/internal/core/auth"
	"github.com/arkive-games/arkive/backend-go/internal/core/coredb"
	"github.com/arkive-games/arkive/backend-go/internal/core/policy"
	"github.com/arkive-games/arkive/backend-go/internal/core/privatemedia"
	"github.com/arkive-games/arkive/backend-go/internal/core/uploads"
	"github.com/arkive-games/arkive/backend-go/internal/platform/apierr"
	"github.com/google/uuid"
)

func (s *Service) WithPrivatePostIntake(a *privatemedia.Archive, enabled bool, mediaRoute string) *Service {
	s.archive = a
	s.mediaRoute = mediaRoute
	s.privateIntake = enabled
	s.intakeSlots = make(chan struct{}, 2)
	return s
}

func (s *Service) PrivatePostIntakeEnabled() bool { return s.privateIntake }

func (s *Service) SubmitPost(ctx context.Context, p auth.Principal, in CreatePostInput, count int, files []io.Reader) (PostRead, error) {
	if !s.privateIntake {
		return PostRead{}, apierr.New(apierr.StorageUnavailable, "private post submissions are unavailable; keep your draft")
	}
	if count < 0 || count > MaxPostImages || count != len(files) {
		return PostRead{}, apierr.New(apierr.Validation, "the final attachment count does not match the files")
	}
	if count > 0 && !s.archive.Available() {
		return PostRead{}, apierr.New(apierr.StorageUnavailable, "private image storage is unavailable; keep your draft")
	}
	return s.createPost(ctx, p, in, files)
}

// A rollback disables new intake without allowing unversioned mutations of
// posts already admitted under the complete-revision contract.
func (s *Service) allowLegacyRevision(ctx context.Context, id uuid.UUID) error {
	managed := s.privateIntake
	if !managed && s.archive != nil {
		if err := s.archive.Pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM core.content_units WHERE source_table='forum_posts' AND source_id=$1 AND fields ? 'privateAttachmentCount')`, id).Scan(&managed); err != nil {
			return err
		}
	}
	if managed {
		return apierr.New(apierr.Integrity, "this post requires a complete replacement revision; keep your draft")
	}
	return nil
}

func (s *Service) createPrivatePost(ctx context.Context, p auth.Principal, params coredb.CreateForumPostParams, reason string, files []io.Reader) (PostRead, error) {
	var out PostRead
	intakeHeld := false
	releaseIntake := func() {
		if intakeHeld {
			<-s.intakeSlots
			intakeHeld = false
		}
	}
	if len(files) > 0 {
		select {
		case s.intakeSlots <- struct{}{}:
			intakeHeld = true
			defer releaseIntake()
		default:
			return out, apierr.New(apierr.RateLimitExceeded, "image intake is busy; keep your draft")
		}
	}
	images := make([]uploads.Prepared, 0, len(files))
	ids := make([]uuid.UUID, 0, len(files))
	type attachment struct {
		ID     uuid.UUID `json:"id"`
		Kind   string    `json:"kind"`
		Width  int       `json:"width"`
		Height int       `json:"height"`
	}
	media := make([]attachment, 0, len(files))
	for _, file := range files {
		img, err := uploads.PrepareCommunityImage(file)
		if err != nil {
			return out, err
		}
		id := uuid.New()
		images = append(images, img)
		ids = append(ids, id)
		media = append(media, attachment{id, "image", img.Width, img.Height})
	}
	author, err := s.author(ctx, p.ID)
	if err != nil {
		return out, err
	}
	tx, err := s.archive.Pool.Begin(ctx)
	if err != nil {
		return out, err
	}
	defer tx.Rollback(ctx)
	params.PublicationStatus = "pending"
	if reason == "trusted" || reason == "" {
		reason = "queued"
	}
	post, err := s.q.WithTx(tx).CreateForumPost(ctx, params)
	if err != nil {
		return out, mapConstraintError(err)
	}
	fields, err := json.Marshal(map[string]any{"privateAttachmentCount": len(files), "channel": post.Channel, "gameIds": post.GameIDs, "tags": post.Tags, "topic": post.Topic, "videoUrl": post.VideoUrl})
	if err != nil {
		return out, err
	}
	m, err := json.Marshal(media)
	if err != nil {
		return out, err
	}
	candidate := policy.Candidate{Title: post.Title, Body: post.Body, Fields: fields, Media: m}
	unit, err := s.policy.CreateUnitTx(ctx, tx, p.ID, "forum", "forum_posts", firstGame(post.GameIDs), &post.ID, reason, candidate)
	if err != nil {
		return out, err
	}
	var entries []privatemedia.Entry
	if len(files) > 0 {
		entries, err = s.archive.Reserve(ctx, tx, p.ID, unit, 1, ids, images)
		if err != nil {
			return out, err
		}
	}
	if err = tx.Commit(ctx); err != nil {
		return out, err
	}
	if len(entries) > 0 {
		if err = s.archive.Fill(ctx, entries, images); err != nil {
			// Entries remain durable even if the request disconnects. Expiry can
			// remove every partially written file, including after process death.
			clean, cancel := context.WithTimeout(context.WithoutCancel(ctx), 2*time.Second)
			defer cancel()
			_, cleanupErr := s.archive.Pool.Exec(clean, `WITH retired AS (
				UPDATE core.community_media_manifests SET state='retired',expires_at=now()
				WHERE unit_id=$1 AND revision=1 AND state='writing' RETURNING unit_id)
				UPDATE core.content_units SET state='withdrawn',updated_at=now()
				WHERE id IN (SELECT unit_id FROM retired) AND state='pending'`, unit)
			if cleanupErr != nil {
				s.logger.Warn("could not retire an incomplete forum submission")
			}
			return out, apierr.New(apierr.StorageUnavailable, "private image storage did not accept the complete post; keep your draft")
		}
	}
	releaseIntake()
	if err = s.policy.ScreenNewPost(ctx, p.ID, post.ID, unit, 1, candidate, images); err != nil {
		s.logger.Warn("post screening did not complete; the admitted post must not be resubmitted automatically")
	}
	return toPostRead(post, author, Reactions{}), nil
}
