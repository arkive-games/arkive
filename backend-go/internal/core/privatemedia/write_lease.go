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

// LeaseReplacement journals opaque references independently of the source
// transaction. No content unit changes if a subsequent disk write fails.
func (a *Archive) LeaseReplacement(ctx context.Context, owner, unit uuid.UUID, rev int64, images []uploads.Prepared) ([]Ref, error) {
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
		if _, err = tx.Exec(ctx, `INSERT INTO core.community_media_write_leases(unit_id,revision,author_id,position,digest) VALUES($1,$2,$3,$4,$5)`, unit, rev, owner, i, r.Digest[:]); err != nil {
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
	tag, err := tx.Exec(ctx, `UPDATE core.community_media_manifests SET state='staged' WHERE unit_id=$1 AND revision=$2 AND author_id=$3 AND state='writing' AND expected_count=$4 AND expires_at>clock_timestamp()`, r.Unit, r.Revision, r.Owner, len(images))
	if err != nil {
		return err
	}
	if tag.RowsAffected() != 1 {
		return ErrMismatch
	}
	return nil
}

func (a *Archive) expireWriteLease(ctx context.Context, tx pgx.Tx) (bool, error) {
	var r Ref
	var d []byte
	err := tx.QueryRow(ctx, `SELECT unit_id,revision,author_id,position,digest FROM core.community_media_write_leases WHERE expires_at<=clock_timestamp() ORDER BY expires_at LIMIT 1 FOR UPDATE SKIP LOCKED`).Scan(&r.Unit, &r.Revision, &r.Owner, &r.Position, &d)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	if len(d) != len(r.Digest) {
		return false, ErrMismatch
	}
	copy(r.Digest[:], d)
	// Never remove an object claimed by a committed manifest, even if a
	// future importer accidentally leaves a redundant lease behind.
	var claimed bool
	err = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM core.community_private_media f JOIN core.community_media_manifests m USING(unit_id,revision) WHERE f.unit_id=$1 AND f.revision=$2 AND f.position=$3 AND f.digest=$4 AND m.author_id=$5)`, r.Unit, r.Revision, r.Position, d, r.Owner).Scan(&claimed)
	if err != nil {
		return false, err
	}
	if !claimed {
		if err = a.Store.Discard(ctx, r); err != nil {
			return false, err
		}
	}
	_, err = tx.Exec(ctx, `DELETE FROM core.community_media_write_leases WHERE unit_id=$1 AND revision=$2 AND position=$3`, r.Unit, r.Revision, r.Position)
	return true, err
}
