package privatemedia

import (
	"context"
	"crypto/sha256"
	"errors"
	"time"

	"github.com/arkive-games/arkive/backend-go/internal/core/uploads"
	"github.com/arkive-games/arkive/backend-go/internal/platform/apierr"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Store is deliberately not a blob.Store. There is no path that turns a
// private attachment into a CDN URL, even after an outage or flag change.
type Store interface {
	Available() bool
	Put(context.Context, Ref, []byte) error
	Read(context.Context, Ref) ([]byte, error)
	Discard(context.Context, Ref) error
}

func (v *Volume) Available() bool { return v.ready() }

type Archive struct {
	Pool  *pgxpool.Pool
	Store Store
}
type Entry struct {
	ID   uuid.UUID
	Ref  Ref
	MIME string
}

func (a *Archive) Available() bool { return a != nil && a.Store != nil && a.Store.Available() }

// Reserve runs with the source and unit inserts. All references are durable
// before the first private write, including when the writer later crashes.
func (a *Archive) Reserve(ctx context.Context, tx pgx.Tx, author, unit uuid.UUID, rev int64, ids []uuid.UUID, images []uploads.Prepared) ([]Entry, error) {
	return a.ReserveWithOrigins(ctx, tx, author, unit, rev, ids, images, nil)
}

func (a *Archive) ReserveWithOrigins(ctx context.Context, tx pgx.Tx, author, unit uuid.UUID, rev int64, ids []uuid.UUID, images []uploads.Prepared, origins []*time.Time) ([]Entry, error) {
	if origins != nil && len(origins) != len(ids) {
		return nil, ErrMismatch
	}
	if len(images) == 0 || len(images) > 9 || len(ids) != len(images) {
		return nil, ErrMismatch
	}
	if !a.Available() {
		return nil, ErrUnavailable
	}
	tag, err := tx.Exec(ctx, `INSERT INTO core.community_media_manifests(unit_id,revision,author_id,source_table,source_id,expected_count,state)
		SELECT id,revision,author_id,source_table,source_id,$4,'writing' FROM core.content_units
		WHERE id=$1 AND revision=$2 AND author_id=$3 AND state='pending' AND source_table IN ('forum_posts','marker_comments')`, unit, rev, author, len(ids))
	if err != nil {
		return nil, err
	}
	if tag.RowsAffected() != 1 {
		return nil, ErrMismatch
	}
	entries := make([]Entry, len(images))
	for i, im := range images {
		if len(im.Bytes) == 0 || len(im.Bytes) > MaxBytes || ids[i] == uuid.Nil {
			return nil, ErrMismatch
		}
		ref := Ref{author, unit, rev, i, sha256.Sum256(im.Bytes)}
		var origin *time.Time
		if origins != nil {
			origin = origins[i]
		}
		tag, err := tx.Exec(ctx, `INSERT INTO core.community_private_media (id,unit_id,revision,position,digest,mime,first_uploaded_at,collect_at)
		SELECT $1,$2,$3,$4,$5,$6,t,t+interval '168 hours' FROM (SELECT coalesce($7::timestamptz,transaction_timestamp()) t) v
		WHERE t<=clock_timestamp() AND t+interval '168 hours'>clock_timestamp()`, ids[i], unit, rev, i, ref.Digest[:], im.MIME, origin)
		if err != nil {
			return nil, err
		}
		if tag.RowsAffected() != 1 {
			return nil, ErrMismatch
		}
		entries[i] = Entry{ids[i], ref, im.MIME}
	}
	return entries, nil
}

// Fill serializes bounded local writes with expiry, and never runs a model
// check or external HTTP call with a database transaction open.
func (a *Archive) Fill(ctx context.Context, entries []Entry, images []uploads.Prepared) error {
	if !a.Available() {
		return ErrUnavailable
	}
	if len(entries) == 0 || len(entries) != len(images) {
		return ErrMismatch
	}
	tx, err := a.Pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	ref := entries[0].Ref
	var count int
	err = tx.QueryRow(ctx, `SELECT expected_count FROM core.community_media_manifests WHERE unit_id=$1 AND revision=$2 AND author_id=$3 AND state='writing' AND expires_at>now() FOR UPDATE`, ref.Unit, ref.Revision, ref.Owner).Scan(&count)
	if err != nil {
		return err
	}
	if count != len(entries) {
		return ErrMismatch
	}
	stored, err := a.load(ctx, tx, ref.Unit, ref.Revision)
	if err != nil {
		return err
	}
	if len(stored) != count {
		return ErrMismatch
	}
	for i, e := range entries {
		if e != stored[i] || e.MIME != images[i].MIME {
			return ErrMismatch
		}
		if err = a.Store.Put(ctx, e.Ref, images[i].Bytes); err != nil {
			return err
		}
	}
	if _, err = tx.Exec(ctx, `UPDATE core.community_media_manifests SET state='staged' WHERE unit_id=$1 AND revision=$2`, ref.Unit, ref.Revision); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func (a *Archive) load(ctx context.Context, tx pgx.Tx, unit uuid.UUID, rev int64) ([]Entry, error) {
	rows, err := tx.Query(ctx, `SELECT f.id,m.author_id,f.position,f.digest,f.mime FROM core.community_private_media f JOIN core.community_media_manifests m USING(unit_id,revision) WHERE f.unit_id=$1 AND f.revision=$2 ORDER BY f.position`, unit, rev)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var entries []Entry
	for rows.Next() {
		var e Entry
		var digest []byte
		if err = rows.Scan(&e.ID, &e.Ref.Owner, &e.Ref.Position, &digest, &e.MIME); err != nil {
			return nil, err
		}
		if len(digest) != 32 || len(entries) >= 9 || e.Ref.Position != len(entries) {
			return nil, ErrMismatch
		}
		e.Ref.Unit, e.Ref.Revision = unit, rev
		copy(e.Ref.Digest[:], digest)
		entries = append(entries, e)
	}
	return entries, rows.Err()
}

// Staged materializes exactly the manifest bound to the pending unit. The
// caller must recheck it in the deciding transaction; reading is not approval.
func (a *Archive) Staged(ctx context.Context, tx pgx.Tx, unit uuid.UUID, rev int64) ([]uploads.Prepared, error) {
	if !a.Available() {
		return nil, ErrUnavailable
	}
	var count int
	err := tx.QueryRow(ctx, `SELECT m.expected_count FROM core.community_media_manifests m JOIN core.content_units u ON u.id=m.unit_id AND u.revision=m.revision AND u.author_id=m.author_id AND u.source_id=m.source_id AND u.source_table=m.source_table
		WHERE m.unit_id=$1 AND m.revision=$2 AND m.state='staged' AND u.state IN ('pending','rejected') AND m.expires_at>clock_timestamp()
		AND NOT EXISTS(SELECT 1 FROM core.community_private_media f WHERE f.unit_id=m.unit_id AND f.revision=m.revision AND
		(f.first_uploaded_at IS NULL OR f.removed_at IS NOT NULL OR f.first_uploaded_at+interval '168 hours'<=clock_timestamp())) FOR UPDATE OF m,u`, unit, rev).Scan(&count)
	if err != nil {
		return nil, err
	}
	entries, err := a.load(ctx, tx, unit, rev)
	if err != nil {
		return nil, err
	}
	if count != len(entries) || count == 0 {
		return nil, ErrMismatch
	}
	files := make([]uploads.Prepared, len(entries))
	for i, e := range entries {
		b, err := a.Store.Read(ctx, e.Ref)
		if err != nil {
			return nil, err
		}
		if sha256.Sum256(b) != e.Ref.Digest {
			return nil, ErrMismatch
		}
		files[i] = uploads.Prepared{Bytes: b, MIME: e.MIME}
	}
	return files, nil
}

// Activate runs only inside the moderation decision transaction. No copying
// to public storage: the published head and source are committed together.
func (a *Archive) Activate(ctx context.Context, tx pgx.Tx, unit uuid.UUID, rev int64) error {
	// An appeal can commit a penalty correction despite a failed restoration.
	// Roll back the previous head's retirement on any activation failure.
	tx, err := tx.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	if _, err := a.Staged(ctx, tx, unit, rev); err != nil {
		return err
	}
	var table string
	var source uuid.UUID
	err = tx.QueryRow(ctx, `SELECT m.source_table,m.source_id FROM core.community_media_manifests m WHERE m.unit_id=$1 AND m.revision=$2 AND NOT EXISTS
	(SELECT 1 FROM core.content_units u WHERE u.source_table=m.source_table AND u.source_id=m.source_id AND u.revision>m.revision)`, unit, rev).Scan(&table, &source)
	if err != nil {
		return err
	}
	if _, err = tx.Exec(ctx, `UPDATE core.community_media_manifests SET state='retired',expires_at=now() WHERE source_table=$1 AND source_id=$2 AND state='published'`, table, source); err != nil {
		return err
	}
	tag, err := tx.Exec(ctx, `UPDATE core.community_media_manifests m SET state='published' WHERE unit_id=$1 AND revision=$2 AND expires_at>clock_timestamp()
	AND NOT EXISTS(SELECT 1 FROM core.community_private_media f WHERE f.unit_id=m.unit_id AND f.revision=m.revision AND (f.first_uploaded_at IS NULL OR f.removed_at IS NOT NULL OR f.first_uploaded_at+interval '168 hours'<=clock_timestamp()))`, unit, rev)
	if err == nil && tag.RowsAffected() != 1 {
		return ErrMismatch
	}
	if err != nil {
		return err
	}
	return tx.Commit(ctx)
}

// Public is also used when screening is off. A URL is an identifier, not
// permission. Hiding, withdrawal and deletion therefore affect old URLs.
func (a *Archive) Public(ctx context.Context, id uuid.UUID) ([]byte, string, error) {
	var e Entry
	var digest []byte
	err := a.Pool.QueryRow(ctx, `SELECT m.author_id,m.unit_id,m.revision,f.position,f.digest,f.mime FROM core.community_private_media f
		JOIN core.community_media_manifests m USING(unit_id,revision) JOIN core.content_units u ON u.id=m.unit_id AND u.revision=m.revision
		WHERE f.id=$1 AND m.state='published' AND u.state='published' AND m.author_id=u.author_id AND m.source_id=u.source_id AND m.source_table=u.source_table
		AND NOT EXISTS(SELECT 1 FROM core.content_units n WHERE n.source_table=m.source_table AND n.source_id=m.source_id AND n.revision>m.revision AND n.state='published') AND (
		(m.source_table='forum_posts' AND EXISTS(SELECT 1 FROM core.forum_posts p WHERE p.id=m.source_id AND p.author_id=m.author_id AND p.publication_status='published' AND p.hidden_at IS NULL))
		OR (m.source_table='marker_comments' AND EXISTS(SELECT 1 FROM core.marker_comments c WHERE c.id=m.source_id AND c.author_id=m.author_id AND c.publication_status='published' AND c.hidden_at IS NULL AND c.deleted_at IS NULL
			AND (c.parent_id IS NULL OR EXISTS(SELECT 1 FROM core.marker_comments p WHERE p.id=c.parent_id AND p.publication_status='published' AND p.hidden_at IS NULL AND p.deleted_at IS NULL)))))`, id).Scan(&e.Ref.Owner, &e.Ref.Unit, &e.Ref.Revision, &e.Ref.Position, &digest, &e.MIME)
	if err != nil {
		return nil, "", err
	}
	if len(digest) != 32 {
		return nil, "", ErrMismatch
	}
	copy(e.Ref.Digest[:], digest)
	if !a.Available() {
		return nil, "", ErrUnavailable
	}
	b, err := a.Store.Read(ctx, e.Ref)
	if err != nil {
		return nil, "", err
	}
	return b, e.MIME, nil
}

// Review reads one file for an already authorized reviewer. It never returns
// a storage location; the caller must provide both the unit and its revision.
func (a *Archive) Review(ctx context.Context, unit uuid.UUID, rev int64, id uuid.UUID) ([]byte, string, error) {
	var ref Ref
	var digest []byte
	var mime string
	err := a.Pool.QueryRow(ctx, `SELECT m.author_id,f.position,f.digest,f.mime FROM core.community_private_media f
	 JOIN core.community_media_manifests m USING(unit_id,revision)
	 JOIN core.content_units u ON u.id=m.unit_id AND u.revision=m.revision AND u.source_table=m.source_table AND u.source_id=m.source_id AND u.author_id=m.author_id
	 WHERE f.id=$1 AND m.unit_id=$2 AND m.revision=$3 AND u.state IN ('pending','rejected')
	 AND m.state='staged' AND m.expires_at>clock_timestamp() AND f.removed_at IS NULL AND f.first_uploaded_at+interval '168 hours'>clock_timestamp() AND u.media->(f.position::int)->>'id'=f.id::text
	 AND NOT EXISTS(SELECT 1 FROM core.content_units newer WHERE newer.source_table=u.source_table AND newer.source_id=u.source_id AND newer.revision>u.revision)
	 AND ((m.source_table='forum_posts' AND EXISTS(SELECT 1 FROM core.forum_posts p WHERE p.id=m.source_id AND p.author_id=m.author_id AND p.hidden_at IS NULL))
	 OR (m.source_table='marker_comments' AND EXISTS(SELECT 1 FROM core.marker_comments c WHERE c.id=m.source_id AND c.author_id=m.author_id AND c.game_key=u.scope_game AND c.hidden_at IS NULL AND c.deleted_at IS NULL
		AND (c.parent_id IS NULL OR EXISTS(SELECT 1 FROM core.marker_comments p WHERE p.id=c.parent_id AND p.hidden_at IS NULL AND p.deleted_at IS NULL AND p.publication_status='published')))))`, id, unit, rev).Scan(&ref.Owner, &ref.Position, &digest, &mime)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, "", apierr.New(apierr.NotFound, "no such attachment on this revision")
	}
	if err != nil {
		return nil, "", err
	}
	if len(digest) != 32 || !a.Available() {
		return nil, "", apierr.New(apierr.StorageUnavailable, "private image is unavailable")
	}
	ref.Unit, ref.Revision = unit, rev
	copy(ref.Digest[:], digest)
	b, err := a.Store.Read(ctx, ref)
	if err != nil || sha256.Sum256(b) != ref.Digest {
		return nil, "", apierr.New(apierr.StorageUnavailable, "private image is unavailable")
	}
	// The bounded file read can still cross the deadline. Recheck against
	// the database clock before returning any bytes to the HTTP handler.
	var current bool
	if err = a.Pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM core.community_private_media f
	JOIN core.community_media_manifests m USING(unit_id,revision) WHERE f.id=$1 AND m.unit_id=$2 AND m.revision=$3
	AND m.state='staged' AND m.expires_at>clock_timestamp() AND f.first_uploaded_at+interval '168 hours'>clock_timestamp()
	AND f.removed_at IS NULL)`, id, unit, rev).Scan(&current); err != nil || !current {
		return nil, "", apierr.New(apierr.NotFound, "attachment unavailable")
	}
	return b, mime, nil
}
