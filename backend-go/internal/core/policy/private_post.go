package policy

import (
	"context"
	"encoding/json"
	"errors"

	"github.com/arkive-games/arkive/backend-go/internal/core/privatemedia"
	"github.com/arkive-games/arkive/backend-go/internal/platform/apierr"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

func (s *Service) SetCommunityArchive(a *privatemedia.Archive) { s.archive = a }

func lockCommunitySource(ctx context.Context, tx pgx.Tx, unit uuid.UUID) error {
	_, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended(source_table||':'||source_id::text,0)) FROM core.content_units WHERE id=$1 AND source_table IN ('forum_posts','marker_comments') AND source_id IS NOT NULL`, unit)
	return err
}

func (s *Service) ReviewAttachment(ctx context.Context, unit uuid.UUID, rev int64, id uuid.UUID) ([]byte, string, error) {
	if s.archive == nil {
		return nil, "", apierr.New(apierr.StorageUnavailable, "private images are unavailable")
	}
	return s.archive.Review(ctx, unit, rev, id)
}

const (
	appealMissing = "Appeal granted. The penalty was reversed. The original images expired or are missing. Submit the images with a new revision for review; the original was not restored."
	appealStale   = "Appeal granted. The penalty was reversed. The original revision is no longer current and was not restored."
	appealUnseen  = "Appeal granted. The penalty was reversed. The complete original images could not be verified. Submit a new revision for review; the original was not restored."
)

func (s *Service) preparePrivateAppeal(ctx context.Context, tx pgx.Tx, unit uuid.UUID, decision *uuid.UUID, rev int64, table string, fields []byte, reviewed *int64) (string, error) {
	var current bool
	err := tx.QueryRow(ctx, `SELECT d.expected_revision=u.revision AND u.state='rejected'
		AND NOT EXISTS(SELECT 1 FROM core.content_units n WHERE n.source_table=u.source_table AND n.source_id=u.source_id AND n.revision>u.revision)
		AND NOT EXISTS(SELECT 1 FROM core.moderation_decisions n WHERE n.unit_id=u.id AND n.created_at>d.created_at)
		FROM core.content_units u JOIN core.moderation_decisions d ON d.unit_id=u.id AND d.id=$2
		WHERE u.id=$1 AND u.revision=$3`, unit, decision, rev).Scan(&current)
	if err != nil {
		return "", err
	}
	if !current {
		return appealStale, nil
	}
	var active bool
	err = tx.QueryRow(ctx, `SELECT state='staged' AND expires_at>clock_timestamp() AND NOT EXISTS(
	SELECT 1 FROM core.community_private_media f WHERE f.unit_id=$1 AND f.revision=$2 AND
	(f.first_uploaded_at IS NULL OR f.removed_at IS NOT NULL OR f.first_uploaded_at+interval '168 hours'<=clock_timestamp()))
	FROM core.community_media_manifests WHERE unit_id=$1 AND revision=$2 FOR UPDATE`, unit, rev).Scan(&active)
	if errors.Is(err, pgx.ErrNoRows) || err == nil && !active {
		return appealMissing, nil
	}
	if err != nil {
		return "", err
	}
	if reviewed == nil || *reviewed != rev {
		return appealUnseen, nil
	}
	if table == "marker_comments" {
		err = s.activatePrivateMarker(ctx, tx, unit, rev, fields)
	} else if table == "forum_posts" {
		err = s.activatePrivatePost(ctx, tx, unit, rev, fields)
	} else {
		return appealUnseen, nil
	}
	var e *apierr.Error
	if errors.As(err, &e) {
		switch e.ErrorCode {
		case apierr.Integrity:
			return appealStale, nil
		case apierr.StorageUnavailable:
			return appealUnseen, nil
		}
	}
	return "", err
}

// Private intake is a property of the stored revision, not of the current
// process configuration. A rollback must not weaken a pending decision.
func (s *Service) activatePrivatePost(ctx context.Context, tx pgx.Tx, id uuid.UUID, rev int64, fields []byte) error {
	var f struct {
		Count *int `json:"privateAttachmentCount"`
	}
	if err := json.Unmarshal(fields, &f); err != nil {
		return err
	}
	if f.Count == nil {
		return nil
	}
	var current bool
	err := tx.QueryRow(ctx, `SELECT jsonb_array_length(u.media)=$3
		AND (CASE WHEN u.fields ? 'sourceStamp' THEN u.revision>1 AND u.fields->>'sourceStamp'=p.xmin::text AND u.fields->>'channel'=p.channel
		ELSE u.title=p.title AND u.body=p.body AND u.fields=jsonb_build_object('privateAttachmentCount',$3::integer,
		 'channel',p.channel,'gameIds',p.game_ids,'tags',p.tags,'topic',p.topic,'videoUrl',p.video_url)
		 AND p.publication_status IN ('pending','rejected') AND NOT EXISTS(SELECT 1 FROM core.forum_post_images i WHERE i.post_id=p.id) END)
		AND NOT EXISTS(SELECT 1 FROM core.content_units n WHERE n.source_table=u.source_table AND n.source_id=u.source_id AND n.revision>u.revision)
		AND (SELECT count(*) FROM core.community_private_media i WHERE i.unit_id=u.id AND i.revision=u.revision)=$3
		AND NOT EXISTS(SELECT 1 FROM core.community_private_media i WHERE i.unit_id=u.id AND i.revision=u.revision
		 AND (u.media->(i.position::integer)->>'id') IS DISTINCT FROM i.id::text)
		FROM core.content_units u JOIN core.forum_posts p ON p.id=u.source_id AND p.author_id=u.author_id
		JOIN core.users a ON a.id=u.author_id AND a.is_active
		WHERE u.source_table='forum_posts' AND u.id=$1 AND u.revision=$2 AND u.state IN ('pending','rejected')
		AND p.publication_status IN ('published','pending','rejected') AND p.hidden_at IS NULL FOR UPDATE OF u,p,a`, id, rev, *f.Count).Scan(&current)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return err
	}
	if !current {
		return apierr.New(apierr.Integrity, "the post revision or its attachments changed")
	}
	if *f.Count > 0 {
		if s.archive == nil || s.archive.Activate(ctx, tx, id, rev) != nil {
			return apierr.New(apierr.StorageUnavailable, "the complete private image revision is unavailable")
		}
	}
	if rev > 1 {
		// The references switch atomically with the approved text. Never
		// reclaim legacy CDN objects, which may have other readers.
		if _, err = tx.Exec(ctx, `DELETE FROM core.forum_post_images WHERE post_id=(SELECT source_id FROM core.content_units WHERE id=$1)`, id); err != nil {
			return err
		}
		if *f.Count == 0 {
			if _, err = tx.Exec(ctx, `UPDATE core.community_media_manifests SET state='retired',expires_at=now() WHERE source_table='forum_posts' AND source_id=(SELECT source_id FROM core.content_units WHERE id=$1) AND state='published'`, id); err != nil {
				return err
			}
		}
	}
	return nil
}
