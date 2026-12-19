package comments

import (
	"context"
	"encoding/json"
	"io"
	"slices"

	"github.com/arkive-games/arkive/backend-go/internal/core/auth"
	"github.com/arkive-games/arkive/backend-go/internal/core/policy"
	"github.com/arkive-games/arkive/backend-go/internal/core/privatemedia"
	"github.com/arkive-games/arkive/backend-go/internal/core/uploads"
	"github.com/arkive-games/arkive/backend-go/internal/platform/apierr"
	"github.com/google/uuid"
)

func (s *Service) WithPrivateIntake(a *privatemedia.Archive, enabled bool, route string) {
	s.archive = a
	s.privateIntake = enabled
	s.mediaRoute = route
	s.privateSlots = make(chan struct{}, 2)
}

func (s *Service) LimitPrivateIntake(games []string) { s.privateGames = slices.Clone(games) }
func (s *Service) PrivateIntakeFor(game string) bool {
	return s.privateIntake && (len(s.privateGames) == 0 || slices.Contains(s.privateGames, game))
}

func (s *Service) attachPublished(ctx context.Context, comments []MarkerCommentRead) error {
	if s.archive == nil || len(comments) == 0 {
		return nil
	}
	ids := make([]uuid.UUID, len(comments))
	index := make(map[uuid.UUID]int, len(comments))
	for i, c := range comments {
		ids[i] = c.ID
		index[c.ID] = i
	}
	rows, err := s.pool.Query(ctx, `SELECT c.id,c.public_revision,COALESCE(u.fields ? 'privateAttachmentCount', false),f.id FROM core.marker_comments c
	LEFT JOIN LATERAL (SELECT id,revision,fields,media FROM core.content_units WHERE source_id=c.id AND source_table='marker_comments' AND author_id=c.author_id
	AND state='published' AND c.publication_status='published' ORDER BY revision DESC LIMIT 1) u ON true
	LEFT JOIN core.community_media_manifests m ON m.unit_id=u.id AND m.revision=u.revision AND m.source_id=c.id AND m.source_table='marker_comments' AND m.author_id=c.author_id AND m.state='published'
	LEFT JOIN core.community_private_media f ON f.unit_id=m.unit_id AND f.revision=m.revision AND u.media->f.position::int->>'id'=f.id::text
	WHERE c.id=ANY($1) AND c.deleted_at IS NULL AND c.hidden_at IS NULL
	AND (c.parent_id IS NULL OR EXISTS(SELECT 1 FROM core.marker_comments p WHERE p.id=c.parent_id AND p.publication_status='published' AND p.hidden_at IS NULL AND p.deleted_at IS NULL))
	ORDER BY c.id,f.position`, ids)
	if err != nil {
		return err
	}
	defer rows.Close()
	seen := map[uuid.UUID]bool{}
	for rows.Next() {
		var cid uuid.UUID
		var fid *uuid.UUID
		var rev int64
		var managed bool
		if err = rows.Scan(&cid, &rev, &managed, &fid); err != nil {
			return err
		}
		i := index[cid]
		if rev != comments[i].PublicRevision {
			return editConflict()
		}
		seen[cid] = true
		comments[i].ManagedImages = managed
		if fid != nil {
			comments[i].Attachments = append(comments[i].Attachments, PublishedAttachment{*fid, s.mediaRoute + fid.String()})
		}
	}
	if err := rows.Err(); err != nil {
		return err
	}
	if len(seen) != len(ids) {
		return editConflict()
	}
	return nil
}

func (s *Service) createPrivate(ctx context.Context, p auth.Principal, in CreateInput, files []io.Reader) (out MarkerCommentWithImagesRead, err error) {
	if len(files) > 3 {
		return out, apierr.New(apierr.Validation, "too many attachments")
	}
	if len(files) > 0 && !s.archive.Available() {
		return out, apierr.New(apierr.StorageUnavailable, "private image storage is unavailable; keep your draft")
	}
	select {
	case s.privateSlots <- struct{}{}:
	default:
		return out, apierr.New(apierr.RateLimitExceeded, "comment intake is busy; keep your draft")
	}
	intakeHeld := true
	defer func() {
		if intakeHeld {
			<-s.privateSlots
		}
	}()
	target, err := validateTarget(in.GameKey, in.MapID, in.MarkerID)
	if err != nil {
		return out, err
	}
	body, err := validateBody(in.Body)
	if err != nil {
		return out, err
	}
	if in.ParentID == nil {
		if err = s.requireMarker(ctx, target); err != nil {
			return out, err
		}
	}
	_, reason, err := s.policy.PublicationStatus(ctx, p.ID)
	if err != nil {
		return out, err
	}
	if reason == "" || reason == "trusted" {
		reason = "queued"
	}
	authors, err := s.authors.PublicByIDs(ctx, []uuid.UUID{p.ID})
	if err != nil {
		return out, err
	}
	prepared := make([]uploads.Prepared, len(files))
	ids := make([]uuid.UUID, len(files))
	media := make([]map[string]any, len(files))
	for i, file := range files {
		prepared[i], err = uploads.PrepareCommunityImage(file)
		if err != nil {
			return out, err
		}
		ids[i] = uuid.New()
		media[i] = map[string]any{"id": ids[i], "kind": "image", "width": prepared[i].Width, "height": prepared[i].Height}
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return out, err
	}
	defer tx.Rollback(ctx)
	if in.ParentID != nil {
		var open bool
		err = tx.QueryRow(ctx, `SELECT true FROM core.marker_comments WHERE id=$1 AND parent_id IS NULL AND game_key=$2 AND map_id=$3 AND marker_id=$4 AND public_revision=$5 AND publication_status='published' AND deleted_at IS NULL AND hidden_at IS NULL FOR SHARE`, *in.ParentID, target.GameKey, target.MapID, target.MarkerID, in.ParentRevision).Scan(&open)
		if err != nil {
			return out, apierr.New(apierr.Integrity, "the reply target changed; keep your draft and review the current comment")
		}
	}
	writer := *s
	writer.privateIntake = false
	writer.q = s.q.WithTx(tx)
	writer.authors = prefetchedAuthors(authors)
	writer.policy = nil
	writer.notifier = &pendingNotifications{}
	writer.markers = nil
	writer.publicationStatusOverride = "pending"
	out.Comment, err = writer.Create(ctx, p, in)
	if err != nil {
		return out, err
	}
	values := map[string]any{"privateAttachmentCount": len(files), "game": target.GameKey, "map": target.MapID, "marker": target.MarkerID, "parentId": in.ParentID}
	if in.ParentID != nil {
		values["parentRevision"] = in.ParentRevision
	}
	fields, err := json.Marshal(values)
	if err != nil {
		return out, err
	}
	metadata, err := json.Marshal(media)
	if err != nil {
		return out, err
	}
	candidate := policy.Candidate{Body: body, Fields: fields, Media: metadata}
	unit, err := s.policy.CreateUnitTx(ctx, tx, p.ID, "map", "marker_comments", target.GameKey, &out.Comment.ID, reason, candidate)
	if err != nil {
		return out, err
	}
	if len(files) > 0 {
		entries, e := s.archive.Reserve(ctx, tx, p.ID, unit, 1, ids, prepared)
		if e != nil {
			return out, e
		}
		refs, e := s.archive.LeaseReplacement(ctx, p.ID, unit, 1, prepared)
		if e != nil {
			return out, e
		}
		if e = s.archive.SealReplacement(ctx, tx, entries, refs, prepared); e != nil {
			return out, apierr.New(apierr.StorageUnavailable, "private images were not staged; keep your draft")
		}
	}
	if err = tx.Commit(ctx); err != nil {
		return out, err
	}
	out.Images = []MarkerImageRead{}
	out.AcceptedImages = len(files)
	<-s.privateSlots
	intakeHeld = false
	// Intake already committed. A screening failure must not invite a duplicate submission.
	if e := s.policy.ScreenNewMarker(ctx, p.ID, out.Comment.ID, unit, 1, candidate, prepared); e != nil && s.logger != nil {
		s.logger.Warn("marker screening did not complete", "unit", unit)
	}
	return out, nil
}
