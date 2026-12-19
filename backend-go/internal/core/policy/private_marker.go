package policy

import (
	"context"
	"encoding/json"
	"errors"

	"github.com/arkive-games/arkive/backend-go/internal/platform/apierr"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

func (s *Service) activatePrivateMarker(ctx context.Context, tx pgx.Tx, unit uuid.UUID, rev int64, fields []byte) error {
	var f struct {
		Count          *int   `json:"privateAttachmentCount"`
		ParentRevision *int64 `json:"parentRevision"`
	}
	if err := json.Unmarshal(fields, &f); err != nil {
		return err
	}
	if f.Count == nil {
		return nil
	}
	var current bool
	var parent *uuid.UUID
	err := tx.QueryRow(ctx, `SELECT u.body=c.body AND u.title='' AND u.scope_game=c.game_key AND (u.fields-'parentRevision')=jsonb_build_object('privateAttachmentCount',$3::int,'game',c.game_key,'map',c.map_id,'marker',c.marker_id,'parentId',c.parent_id)
   AND jsonb_array_length(u.media)=$3 AND NOT EXISTS(SELECT 1 FROM core.content_units n WHERE n.source_table=u.source_table AND n.source_id=u.source_id AND n.revision>u.revision)
   AND (SELECT count(*) FROM core.community_private_media i WHERE i.unit_id=u.id AND i.revision=u.revision)=$3
   AND NOT EXISTS(SELECT 1 FROM core.community_private_media i WHERE i.unit_id=u.id AND i.revision=u.revision AND u.media->(i.position::int)->>'id' IS DISTINCT FROM i.id::text)
   AND NOT EXISTS(SELECT 1 FROM core.marker_images i WHERE i.comment_id=c.id),c.parent_id
   FROM core.content_units u JOIN core.marker_comments c ON c.id=u.source_id AND c.author_id=u.author_id JOIN core.users a ON a.id=c.author_id AND a.is_active
   WHERE u.source_table='marker_comments' AND u.id=$1 AND u.revision=$2 AND u.state IN ('pending','rejected') AND c.publication_status IN ('pending','rejected') AND c.deleted_at IS NULL AND c.hidden_at IS NULL FOR UPDATE OF u,c,a`, unit, rev, *f.Count).Scan(&current, &parent)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return err
	}
	if current && parent != nil {
		err = tx.QueryRow(ctx, `SELECT true FROM core.marker_comments WHERE id=$1 AND public_revision=$2 AND publication_status='published' AND hidden_at IS NULL AND deleted_at IS NULL FOR SHARE`, *parent, f.ParentRevision).Scan(&current)
		if errors.Is(err, pgx.ErrNoRows) {
			current = false
		} else if err != nil {
			return err
		}
	}
	if !current {
		return apierr.New(apierr.Integrity, "the comment or its parent is no longer current")
	}
	if *f.Count > 0 && (s.archive == nil || s.archive.Activate(ctx, tx, unit, rev) != nil) {
		return apierr.New(apierr.StorageUnavailable, "the complete comment image revision is unavailable")
	}
	return nil
}
