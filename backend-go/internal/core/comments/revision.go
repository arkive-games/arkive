package comments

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

type MarkerEditAttachment struct {
	ID     uuid.UUID `json:"id"`
	Width  int       `json:"width"`
	Height int       `json:"height"`
}
type MarkerEditState struct {
	Complete    bool   `json:"complete"`
	Revision    int64  `json:"revision"`
	SourceStamp string `json:"sourceStamp"`

	Body          string                 `json:"body"`
	Images        []MarkerEditAttachment `json:"images"`
	LegacyImages  bool                   `json:"legacyImages"`
	ParentChanged bool                   `json:"parentChanged"`
}

func editConflict() error {
	return apierr.New(apierr.Integrity, "the comment changed; keep your draft and reload the current revision")
}

func (s *Service) editState(ctx context.Context, tx pgx.Tx, owner, source uuid.UUID) (MarkerEditState, error) {
	var e MarkerEditState
	e.Complete = true
	var media []byte
	err := tx.QueryRow(ctx, `SELECT p.xmin::text,COALESCE(u.revision,0),
 CASE WHEN u.state IN ('pending','rejected') THEN u.body ELSE p.body END,
 CASE WHEN u.fields ? 'privateAttachmentCount' AND u.state IN ('published','pending','rejected') THEN u.media ELSE '[]'::jsonb END,
 EXISTS(SELECT 1 FROM core.marker_images i WHERE i.comment_id=p.id) AND NOT COALESCE(u.fields ? 'privateAttachmentCount',false),
 COALESCE(p.parent_id IS NOT NULL AND u.state IN ('pending','rejected') AND u.fields ? 'parentRevision' AND NOT EXISTS(SELECT 1 FROM core.marker_comments parent WHERE parent.id=p.parent_id AND parent.public_revision=(u.fields->>'parentRevision')::bigint),false)
 FROM core.marker_comments p LEFT JOIN LATERAL(SELECT * FROM core.content_units WHERE source_table='marker_comments' AND source_id=p.id ORDER BY revision DESC LIMIT 1) u ON true
 WHERE p.id=$1 AND p.author_id=$2 AND p.hidden_at IS NULL AND p.deleted_at IS NULL AND p.publication_status IN ('published','pending','rejected')`, source, owner).Scan(&e.SourceStamp, &e.Revision, &e.Body, &media, &e.LegacyImages, &e.ParentChanged)
	if err != nil {
		return e, err
	}
	err = json.Unmarshal(media, &e.Images)
	return e, err
}
func (s *Service) MarkerEditState(ctx context.Context, p auth.Principal, id uuid.UUID) (MarkerEditState, error) {
	post, err := s.owned(ctx, p, id)
	if err != nil {
		return MarkerEditState{}, err
	}
	if !s.privateIntake {
		return MarkerEditState{Body: post.Body, Images: []MarkerEditAttachment{}}, nil
	}
	tx, err := s.archive.Pool.Begin(ctx)
	if err != nil {
		return MarkerEditState{}, err
	}
	defer tx.Rollback(ctx)
	return s.editState(ctx, tx, p.ID, post.ID)
}

// Order contains a retained attachment ID or an empty string for the next
// uploaded file. The entire final list is required even for text-only edits.
type MarkerReplaceInput struct {
	ParentRevision int64  `json:"parentRevision"`
	Revision       int64  `json:"revision"`
	SourceStamp    string `json:"sourceStamp"`

	Body      string   `json:"body"`
	Order     []string `json:"order"`
	RemoveAll bool     `json:"removeAll"`
}

func (s *Service) ReplaceMarker(ctx context.Context, p auth.Principal, id uuid.UUID, in MarkerReplaceInput, files []io.Reader) (MarkerEditState, error) {
	var out MarkerEditState
	if !s.privateIntake {
		return out, apierr.New(apierr.StorageUnavailable, "revision intake is unavailable; keep your draft")
	}
	body, err := validateBody(in.Body)
	if err != nil {
		return out, err
	}
	if in.Order == nil || len(in.Order) > 3 || in.SourceStamp == "" || in.Revision < 0 {
		return out, editConflict()
	}
	if len(in.Order) > 0 && !s.archive.Available() {
		return out, apierr.New(apierr.StorageUnavailable, "private storage is unavailable; keep your draft")
	}
	select {
	case s.privateSlots <- struct{}{}:
	default:
		return out, apierr.New(apierr.RateLimitExceeded, "image intake is busy; keep your draft")
	}
	held := true
	defer func() {
		if held {
			<-s.privateSlots
		}
	}()
	post, err := s.owned(ctx, p, id)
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
	if _, err = tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1,0))`, "marker_comments:"+post.ID.String()); err != nil {
		return out, err
	}
	// The decision paths lock the unit before the public source.
	if _, err = tx.Exec(ctx, `SELECT id FROM core.content_units WHERE source_table='marker_comments' AND source_id=$1 ORDER BY revision DESC LIMIT 1 FOR UPDATE`, post.ID); err != nil {
		return out, err
	}
	var active bool
	err = tx.QueryRow(ctx, `SELECT a.is_active FROM core.marker_comments p JOIN core.users a ON a.id=p.author_id WHERE p.id=$1 AND p.author_id=$2 AND p.hidden_at IS NULL AND p.deleted_at IS NULL FOR UPDATE OF p,a`, post.ID, p.ID).Scan(&active)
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
	media := make([]MarkerEditAttachment, len(ids))
	for i, key := range in.Order {
		if key != "" {
			v, err := s.archive.RetainMarkerImage(ctx, tx, p.ID, post.ID, uuid.MustParse(key), in.Revision)
			if err != nil {
				return out, apierr.New(apierr.Integrity, "the selected image is unavailable; keep your draft and select a replacement")
			}
			prepared[i] = v.Image
			if v.Deadline != nil && (deadline == nil || v.Deadline.Before(*deadline)) {
				deadline = v.Deadline
			}
		}
		ids[i] = uuid.New()
		media[i] = MarkerEditAttachment{ids[i], prepared[i].Width, prepared[i].Height}
	}
	values := map[string]any{"privateAttachmentCount": len(ids), "sourceStamp": e.SourceStamp, "game": post.GameKey, "map": post.MapID, "marker": post.MarkerID, "parentId": post.ParentID}
	if post.ParentID != nil {
		var ok bool
		if err = tx.QueryRow(ctx, `SELECT true FROM core.marker_comments WHERE id=$1 AND public_revision=$2 AND publication_status='published' AND deleted_at IS NULL AND hidden_at IS NULL FOR SHARE`, *post.ParentID, in.ParentRevision).Scan(&ok); err != nil {
			return out, editConflict()
		}
		values["parentRevision"] = in.ParentRevision
	}
	fields, err := json.Marshal(values)
	if err != nil {
		return out, err
	}
	type item struct {
		MarkerEditAttachment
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
	candidate := policy.Candidate{Body: body, Fields: fields, Media: m}
	unit, err := s.policy.CreateRevisionUnitTx(ctx, tx, p.ID, "map", "marker_comments", post.GameKey, &post.ID, rev, reason, candidate, nil)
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
	if _, err = tx.Exec(ctx, `UPDATE core.content_units SET state='withdrawn',updated_at=now() WHERE source_table='marker_comments' AND source_id=$1 AND revision<$2 AND state='pending'`, post.ID, rev); err != nil {
		return out, err
	}
	if err = tx.Commit(ctx); err != nil {
		return out, err
	}
	<-s.privateSlots
	held = false
	if err = s.policy.ScreenNewMarker(ctx, p.ID, post.ID, unit, rev, candidate, prepared); err != nil {
		s.logger.Warn("map edit screening did not complete")
	}
	return MarkerEditState{Complete: true, Revision: rev, SourceStamp: e.SourceStamp, Body: candidate.Body, Images: media}, nil
}
