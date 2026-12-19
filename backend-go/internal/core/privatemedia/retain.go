package privatemedia

import (
	"context"
	"crypto/sha256"
	"errors"
	"time"

	"github.com/arkive-games/arkive/backend-go/internal/core/uploads"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// Retained is an input to a new screening, never a receipt from an old one.
// A staged input keeps its original deadline even if an edit is submitted.
type Retained struct {
	Image       uploads.Prepared
	FirstUpload *time.Time
}

// RetainForumImage resolves a server-issued attachment ID under the author's
// current editable revision. Public URLs and storage keys are not inputs.
// The caller must keep tx open until the new intent has been bound.
func (a *Archive) RetainForumImage(ctx context.Context, tx pgx.Tx, author, post, id uuid.UUID, revision int64) (Retained, error) {
	return a.retainImage(ctx, tx, author, post, id, revision, false)
}

func (a *Archive) RetainMarkerImage(ctx context.Context, tx pgx.Tx, author, source, id uuid.UUID, revision int64) (Retained, error) {
	return a.retainImage(ctx, tx, author, source, id, revision, true)
}

func (a *Archive) retainImage(ctx context.Context, tx pgx.Tx, author, source, id uuid.UUID, revision int64, marker bool) (Retained, error) {
	var out Retained
	if !a.Available() {
		return out, ErrUnavailable
	}
	var ref Ref
	var digest []byte
	table := "forum_posts"
	visible := "p.hidden_at IS NULL"
	if marker {
		table = "marker_comments"
		visible += " AND p.deleted_at IS NULL AND (p.parent_id IS NULL OR EXISTS(SELECT 1 FROM core.marker_comments parent WHERE parent.id=p.parent_id AND parent.hidden_at IS NULL AND parent.deleted_at IS NULL AND parent.publication_status='published'))"
	}
	err := tx.QueryRow(ctx, `SELECT m.author_id,m.unit_id,m.revision,f.position,f.digest,f.mime,
		(u.media->f.position::int->>'width')::int,(u.media->f.position::int->>'height')::int,
		f.first_uploaded_at
		FROM core.community_private_media f JOIN core.community_media_manifests m USING(unit_id,revision)
		JOIN core.content_units u ON u.id=m.unit_id AND u.revision=m.revision AND u.author_id=m.author_id
		AND u.source_table=m.source_table AND u.source_id=m.source_id
		JOIN core.`+table+` p ON p.id=u.source_id AND p.author_id=u.author_id
		JOIN core.users a ON a.id=p.author_id AND a.is_active
		WHERE f.id=$1 AND m.author_id=$2 AND m.source_id=$3 AND m.revision=$4 AND m.source_table=$5
		AND `+visible+` AND (u.media->f.position::int->>'id')=f.id::text
		AND f.first_uploaded_at+interval '168 hours'>clock_timestamp() AND f.removed_at IS NULL
		AND ((m.state='published' AND u.state='published' AND p.publication_status='published')
		 OR (m.state='staged' AND m.expires_at>clock_timestamp() AND u.state IN ('pending','rejected')))
		AND NOT EXISTS (SELECT 1 FROM core.content_units n WHERE n.source_table=m.source_table AND n.source_id=m.source_id AND n.revision>m.revision)
		FOR SHARE OF u,p,m,a`, id, author, source, revision, table).Scan(&ref.Owner, &ref.Unit, &ref.Revision, &ref.Position, &digest, &out.Image.MIME, &out.Image.Width, &out.Image.Height, &out.FirstUpload)
	if errors.Is(err, pgx.ErrNoRows) {
		return Retained{}, ErrMismatch
	}
	if err != nil {
		return Retained{}, err
	}
	if len(digest) != len(ref.Digest) || out.Image.Width <= 0 || out.Image.Height <= 0 {
		return Retained{}, ErrMismatch
	}
	copy(ref.Digest[:], digest)
	b, err := a.Store.Read(ctx, ref)
	if err != nil {
		return Retained{}, err
	}
	if len(b) == 0 || len(b) > MaxBytes || sha256.Sum256(b) != ref.Digest {
		return Retained{}, ErrMismatch
	}
	out.Image.Bytes = b
	return out, nil
}
