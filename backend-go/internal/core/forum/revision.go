package forum

import (
	"context"
	"encoding/json"
	"io"
	"time"

	"github.com/arkive-games/arkive/backend-go/internal/core/auth"
	"github.com/arkive-games/arkive/backend-go/internal/core/policy"
	"github.com/arkive-games/arkive/backend-go/internal/core/uploads"
	"github.com/arkive-games/arkive/backend-go/internal/platform/apierr"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type EditAttachment struct {
	ID     uuid.UUID `json:"id"`
	Width  int       `json:"width"`
	Height int       `json:"height"`
}
type EditState struct {
	Revision     int64            `json:"revision"`
	SourceStamp  string           `json:"sourceStamp"`
	Title        string           `json:"title"`
	Body         string           `json:"body"`
	Images       []EditAttachment `json:"images"`
	LegacyImages bool             `json:"legacyImages"`
}

func editConflict() error {
	return apierr.New(apierr.Integrity, "the post changed; keep your draft and reload the current revision")
}

func (s *Service) editState(ctx context.Context, tx pgx.Tx, owner, source uuid.UUID) (EditState, error) {
	var e EditState
	var media []byte
	err := tx.QueryRow(ctx, `SELECT p.xmin::text,COALESCE(u.revision,0),
 CASE WHEN u.state IN ('pending','rejected') THEN u.title ELSE p.title END,
 CASE WHEN u.state IN ('pending','rejected') THEN u.body ELSE p.body END,
 CASE WHEN u.fields ? 'privateAttachmentCount' AND u.state IN ('published','pending','rejected') THEN u.media ELSE '[]'::jsonb END,
 EXISTS(SELECT 1 FROM core.forum_post_images i WHERE i.post_id=p.id) AND NOT COALESCE(u.fields ? 'privateAttachmentCount',false)
 FROM core.forum_posts p LEFT JOIN LATERAL(SELECT * FROM core.content_units WHERE source_table='forum_posts' AND source_id=p.id ORDER BY revision DESC LIMIT 1) u ON true
 WHERE p.id=$1 AND p.author_id=$2 AND p.hidden_at IS NULL AND p.publication_status IN ('published','pending','rejected')`, source, owner).Scan(&e.SourceStamp, &e.Revision, &e.Title, &e.Body, &media, &e.LegacyImages)
	if err != nil {
		return e, err
	}
	err = json.Unmarshal(media, &e.Images)
	return e, err
}
func (s *Service) EditState(ctx context.Context, p auth.Principal, no int64) (EditState, error) {
	if !s.privateIntake {
		return EditState{}, apierr.New(apierr.Integrity, "complete edits are not enabled")
	}
	post, err := s.ownedPost(ctx, p, no)
	if err != nil {
		return EditState{}, err
	}
	tx, err := s.archive.Pool.Begin(ctx)
	if err != nil {
		return EditState{}, err
	}
	defer tx.Rollback(ctx)
	return s.editState(ctx, tx, p.ID, post.ID)
}

// Order contains a retained attachment ID or an empty string for the next
// uploaded file. The entire final list is required even for text-only edits.
type ReplaceInput struct {
	Revision    int64    `json:"revision"`
	SourceStamp string   `json:"sourceStamp"`
	Title       string   `json:"title"`
	Body        string   `json:"body"`
	Order       []string `json:"order"`
	RemoveAll   bool     `json:"removeAll"`
}

func (s *Service) ReplacePost(ctx context.Context, p auth.Principal, no int64, in ReplaceInput, files []io.Reader) (EditState, error) {
	var out EditState
	if !s.privateIntake {
		return out, apierr.New(apierr.StorageUnavailable, "revision intake is unavailable; keep your draft")
	}
	if err := validateTitle(in.Title); err != nil {
		return out, err
	}
	if err := validateBody(in.Body, "post"); err != nil {
		return out, err
	}
	if in.Order == nil || len(in.Order) > MaxPostImages || in.SourceStamp == "" || in.Revision < 0 {
		return out, editConflict()
	}
	if len(in.Order) > 0 && !s.archive.Available() {
		return out, apierr.New(apierr.StorageUnavailable, "private storage is unavailable; keep your draft")
	}
	select {
	case s.intakeSlots <- struct{}{}:
	default:
		return out, apierr.New(apierr.RateLimitExceeded, "image intake is busy; keep your draft")
	}
	held := true
	defer func() {
		if held {
			<-s.intakeSlots
		}
	}()
	post, err := s.ownedPost(ctx, p, no)
	if err != nil {
		return out, err
	}
	_, reason, err := s.policy.PublicationStatus(ctx, p.ID)
	if err != nil {
		return out, err
	}
	if reason == "" || reason == "trusted" {
		reason = "queued"
	}
	prepared := make([]uploads.Prepared, len(in.Order))
	fi := 0
	seen := map[uuid.UUID]bool{}
	for i, key := range in.Order {
		if key != "" {
			id, e := uuid.Parse(key)
			if e != nil || seen[id] {
				return out, editConflict()
			}
			seen[id] = true
			continue
		}
		if fi >= len(files) {
			return out, editConflict()
		}
		prepared[i], err = uploads.PrepareCommunityImage(files[fi])
		if err != nil {
			return out, err
		}
		fi++
	}
	if fi != len(files) {
		return out, editConflict()
	}
	tx, err := s.archive.Pool.Begin(ctx)
	if err != nil {
		return out, err
	}
	defer tx.Rollback(ctx)
	if _, err = tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1,0))`, "forum_posts:"+post.ID.String()); err != nil {
		return out, err
	}
	// The decision paths lock the unit before the public source.
	if _, err = tx.Exec(ctx, `SELECT id FROM core.content_units WHERE source_table='forum_posts' AND source_id=$1 ORDER BY revision DESC LIMIT 1 FOR UPDATE`, post.ID); err != nil {
		return out, err
	}
	var active bool
	err = tx.QueryRow(ctx, `SELECT a.is_active FROM core.forum_posts p JOIN core.users a ON a.id=p.author_id WHERE p.id=$1 AND p.author_id=$2 AND p.hidden_at IS NULL FOR UPDATE OF p,a`, post.ID, p.ID).Scan(&active)
	if err == pgx.ErrNoRows || err == nil && !active {
		return out, editConflict()
	}
	if err != nil {
		return out, err
	}
	e, err := s.editState(ctx, tx, p.ID, post.ID)
	if err != nil {
		return out, err
	}
	if e.Revision != in.Revision || e.SourceStamp != in.SourceStamp || len(in.Order) == 0 && (len(e.Images) > 0 || e.LegacyImages) && !in.RemoveAll {
		return out, editConflict()
	}
	rev := max(int64(1), in.Revision) + 1
	var deadline *time.Time
	ids := make([]uuid.UUID, len(in.Order))
	media := make([]EditAttachment, len(ids))
	for i, key := range in.Order {
		if key != "" {
			v, err := s.archive.RetainForumImage(ctx, tx, p.ID, post.ID, uuid.MustParse(key), in.Revision)
			if err != nil {
				return out, apierr.New(apierr.Integrity, "the selected image is unavailable; keep your draft and select a replacement")
			}
			prepared[i] = v.Image
			if v.Deadline != nil && (deadline == nil || v.Deadline.Before(*deadline)) {
				deadline = v.Deadline
			}
		}
		ids[i] = uuid.New()
		media[i] = EditAttachment{ids[i], prepared[i].Width, prepared[i].Height}
	}
	// The existing editor changes title, body and attachments only. Preserve
	// the remaining fields of the latest candidate, not stale public defaults.
	var fields []byte
	err = tx.QueryRow(ctx, `SELECT jsonb_build_object('privateAttachmentCount',$2::int,'sourceStamp',$3::text,'channel',p.channel,
 'gameIds',COALESCE(u.fields->'gameIds',to_jsonb(p.game_ids)),'tags',COALESCE(u.fields->'tags',to_jsonb(p.tags)),
 'topic',COALESCE(u.fields->'topic',to_jsonb(p.topic)),'videoUrl',COALESCE(u.fields->'videoUrl',to_jsonb(p.video_url)))
 FROM core.forum_posts p LEFT JOIN core.content_units u ON u.source_id=p.id AND u.source_table='forum_posts' AND u.revision=$4 AND u.state IN ('pending','rejected') WHERE p.id=$1`, post.ID, len(ids), e.SourceStamp, e.Revision).Scan(&fields)
	if err != nil {
		return out, err
	}
	type item struct {
		EditAttachment
		Kind string `json:"kind"`
	}
	items := make([]item, len(media))
	for i, im := range media {
		items[i] = item{im, "image"}
	}
	m, err := json.Marshal(items)
	if err != nil {
		return out, err
	}
	candidate := policy.Candidate{Title: trimmed(in.Title), Body: trimmed(in.Body), Fields: fields, Media: m}
	unit, err := s.policy.CreateRevisionUnitTx(ctx, tx, p.ID, "forum", "forum_posts", firstGame(post.GameIDs), &post.ID, rev, reason, candidate, nil)
	if err != nil {
		return out, err
	}
	if len(ids) > 0 {
		entries, err := s.archive.Reserve(ctx, tx, p.ID, unit, rev, ids, prepared)
		if err != nil {
			return out, err
		}
		if deadline != nil {
			if _, err = tx.Exec(ctx, `UPDATE core.community_media_manifests SET expires_at=least(expires_at,$2) WHERE unit_id=$1`, unit, *deadline); err != nil {
				return out, err
			}
		}
		refs, err := s.archive.LeaseReplacement(ctx, p.ID, unit, rev, prepared)
		if err != nil {
			return out, err
		}
		if err = s.archive.SealReplacement(ctx, tx, entries, refs, prepared); err != nil {
			return out, apierr.New(apierr.StorageUnavailable, "private images were not staged; keep your draft")
		}
	}
	if _, err = tx.Exec(ctx, `UPDATE core.content_units SET state='withdrawn',updated_at=now() WHERE source_table='forum_posts' AND source_id=$1 AND revision<$2 AND state='pending'`, post.ID, rev); err != nil {
		return out, err
	}
	if err = tx.Commit(ctx); err != nil {
		return out, err
	}
	<-s.intakeSlots
	held = false
	if err = s.policy.ScreenNewPost(ctx, p.ID, post.ID, unit, rev, candidate, prepared); err != nil {
		s.logger.Warn("forum edit screening did not complete")
	}
	return EditState{Revision: rev, SourceStamp: e.SourceStamp, Title: candidate.Title, Body: candidate.Body, Images: media}, nil
}
