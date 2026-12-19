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

func (s *Service) ReviewAttachment(ctx context.Context, unit uuid.UUID, rev int64, id uuid.UUID) ([]byte, string, error) {
	if s.archive == nil {
		return nil, "", apierr.New(apierr.StorageUnavailable, "private images are unavailable")
	}
	return s.archive.Review(ctx, unit, rev, id)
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
		AND u.title=p.title AND u.body=p.body AND u.fields=jsonb_build_object('privateAttachmentCount',$3::integer,
		 'channel',p.channel,'gameIds',p.game_ids,'tags',p.tags,'topic',p.topic,'videoUrl',p.video_url)
		AND NOT EXISTS(SELECT 1 FROM core.content_units n WHERE n.source_table=u.source_table AND n.source_id=u.source_id AND n.revision>u.revision)
		AND NOT EXISTS(SELECT 1 FROM core.forum_post_images i WHERE i.post_id=p.id)
		AND (SELECT count(*) FROM core.community_private_media i WHERE i.unit_id=u.id AND i.revision=u.revision)=$3
		AND NOT EXISTS(SELECT 1 FROM core.community_private_media i WHERE i.unit_id=u.id AND i.revision=u.revision
		 AND (u.media->(i.position::integer)->>'id') IS DISTINCT FROM i.id::text)
		FROM core.content_units u JOIN core.forum_posts p ON p.id=u.source_id AND p.author_id=u.author_id
		JOIN core.users a ON a.id=u.author_id AND a.is_active
		WHERE u.source_table='forum_posts' AND u.id=$1 AND u.revision=$2 AND u.state IN ('pending','rejected')
		AND p.publication_status IN ('pending','rejected') AND p.hidden_at IS NULL FOR UPDATE OF u,p,a`, id, rev, *f.Count).Scan(&current)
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
	return nil
}
