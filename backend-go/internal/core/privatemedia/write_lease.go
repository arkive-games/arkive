package privatemedia

import (
	"context"
	"crypto/sha256"
	"time"

	"github.com/arkive-games/arkive/backend-go/internal/core/uploads"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// LeaseReplacement journals opaque references independently of the source
// transaction. No content unit changes if a subsequent disk write fails.
func (a *Archive) LeaseReplacement(ctx context.Context, owner, unit uuid.UUID, rev int64, images []uploads.Prepared) ([]Ref, error) {
	return a.LeaseWithOrigins(ctx, owner, unit, rev, images, nil)
}

func (a *Archive) LeaseWithOrigins(ctx context.Context, owner, unit uuid.UUID, rev int64, images []uploads.Prepared, origins []*time.Time) ([]Ref, error) {
	if origins != nil && len(origins) != len(images) {
		return nil, ErrMismatch
	}
	if !a.Available() {
		return nil, ErrUnavailable
	}
	if owner == uuid.Nil || unit == uuid.Nil || rev < 1 || len(images) == 0 || len(images) > 9 {
		return nil, ErrMismatch
	}
	// The caller holds its source transaction. Bound the independent
	// journal checkout even when the whole database pool is saturated.
	ctx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	tx, err := a.Pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)
	refs := make([]Ref, len(images))
	for i, im := range images {
		if len(im.Bytes) == 0 || len(im.Bytes) > MaxBytes {
			return nil, ErrMismatch
		}
		r := Ref{owner, unit, rev, i, sha256.Sum256(im.Bytes)}
		var origin *time.Time
		if origins != nil {
			origin = origins[i]
		}
		if _, err = tx.Exec(ctx, `INSERT INTO core.community_media_write_leases(unit_id,revision,author_id,position,digest,first_uploaded_at,collect_at)
		SELECT $1,$2,$3,$4,$5,t,greatest(t+interval '168 hours',now()+interval '5 minutes') FROM (SELECT coalesce($6::timestamptz,now()) t) v`, unit, rev, owner, i, r.Digest[:], origin); err != nil {
			return nil, err
		}
		refs[i] = r
	}
	return refs, tx.Commit(ctx)
}

// SealReplacement must execute in the same transaction that binds Reserve's
// manifest and makes the revision current. On rollback all leases remain.
func (a *Archive) SealReplacement(ctx context.Context, tx pgx.Tx, entries []Entry, refs []Ref, images []uploads.Prepared) error {
	if !a.Available() {
		return ErrUnavailable
	}
	if len(entries) == 0 || len(entries) > 9 || len(entries) != len(images) || len(entries) != len(refs) {
		return ErrMismatch
	}
	for i, e := range entries {
		r := refs[i]
		if r != e.Ref || r.Position != i || e.MIME != images[i].MIME || r.Digest != sha256.Sum256(images[i].Bytes) {
			return ErrMismatch
		}
		tag, err := tx.Exec(ctx, `DELETE FROM core.community_media_write_leases WHERE unit_id=$1 AND revision=$2 AND position=$3 AND author_id=$4 AND digest=$5 AND expires_at>clock_timestamp()`, r.Unit, r.Revision, i, r.Owner, r.Digest[:])
		if err != nil {
			return err
		}
		if tag.RowsAffected() != 1 {
			return ErrMismatch
		}
		if err = a.Store.Put(ctx, r, images[i].Bytes); err != nil {
			return err
		}
	}
	r := refs[0]
	tag, err := tx.Exec(ctx, `UPDATE core.community_media_manifests SET state='staged' WHERE unit_id=$1 AND revision=$2 AND author_id=$3 AND state='writing' AND expected_count=$4 AND expires_at>clock_timestamp()
	AND NOT EXISTS(SELECT 1 FROM core.community_private_media WHERE unit_id=$1 AND revision=$2 AND
	(first_uploaded_at IS NULL OR first_uploaded_at+interval '168 hours'<=clock_timestamp()))`, r.Unit, r.Revision, r.Owner, len(images))
	if err != nil {
		return err
	}
	if tag.RowsAffected() != 1 {
		return ErrMismatch
	}
	return nil
}
