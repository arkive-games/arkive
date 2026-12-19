package privatemedia

import (
	"context"
	"errors"
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5"
)

// A row lock is the claim, not a timer. A writer that retains an image locks
// the same manifest and copies it to a different revision-specific object.
// A crash after unlink but before commit simply repeats the same unlink.
func (a *Archive) collect(ctx context.Context, lease bool) (string, error) {
	if !a.Available() {
		return "", ErrUnavailable
	}
	tx, err := a.Pool.Begin(ctx)
	if err != nil {
		return "", err
	}
	defer tx.Rollback(ctx)
	var ref Ref
	var digest []byte
	var proven bool
	table := "core.community_private_media"
	if lease {
		table = "core.community_media_write_leases"
		err = tx.QueryRow(ctx, `SELECT l.author_id,l.unit_id,l.revision,l.position,l.digest,
		 l.expires_at<=clock_timestamp() AND l.first_uploaded_at+interval '168 hours'<=clock_timestamp()
		 AND NOT EXISTS(SELECT 1 FROM core.community_media_manifests m WHERE m.unit_id=l.unit_id AND m.revision=l.revision)
		 FROM core.community_media_write_leases l WHERE collect_at<=statement_timestamp()
		 ORDER BY collect_at LIMIT 1 FOR UPDATE SKIP LOCKED`).Scan(&ref.Owner, &ref.Unit, &ref.Revision, &ref.Position, &digest, &proven)
	} else {
		err = tx.QueryRow(ctx, `SELECT m.author_id,f.unit_id,f.revision,f.position,f.digest,coalesce(
		 f.first_uploaded_at+interval '168 hours'<=clock_timestamp() AND f.removed_at IS NULL
		 AND u.revision=m.revision AND u.source_id=m.source_id AND u.author_id=m.author_id AND u.source_table=m.source_table
		 AND u.media->(f.position::int)->>'id'=f.id::text
		 AND NOT EXISTS(SELECT 1 FROM core.content_units other WHERE other.source_table=m.source_table AND other.source_id=m.source_id
		      AND other.id<>u.id AND other.state IN ('published','pending') AND other.media @> jsonb_build_array(jsonb_build_object('id',f.id)))
		 AND ((m.source_table='forum_posts' AND EXISTS(SELECT 1 FROM core.forum_posts p WHERE p.id=m.source_id AND p.author_id=m.author_id))
		   OR (m.source_table='marker_comments' AND EXISTS(SELECT 1 FROM core.marker_comments p WHERE p.id=m.source_id AND p.author_id=m.author_id)))
		 AND ((m.state IN ('writing','staged') AND u.state IN ('pending','rejected','withdrawn') AND u.published_at IS NULL)
		   OR (m.state='retired' AND m.retired_at IS NOT NULL AND u.published_at IS NOT NULL AND EXISTS(SELECT 1 FROM core.content_units newer
		       WHERE newer.source_id=m.source_id AND newer.source_table=m.source_table AND newer.author_id=m.author_id
		       AND newer.revision>m.revision AND newer.state='published' AND newer.fields ? 'privateAttachmentCount'
		       AND NOT newer.media @> jsonb_build_array(jsonb_build_object('id',f.id))))),false)
		 FROM core.community_private_media f JOIN core.community_media_manifests m USING(unit_id,revision)
		 JOIN core.content_units u ON u.id=m.unit_id WHERE f.collect_at<=statement_timestamp()
		 ORDER BY f.collect_at LIMIT 1 FOR UPDATE OF m,f,u SKIP LOCKED`).Scan(&ref.Owner, &ref.Unit, &ref.Revision, &ref.Position, &digest, &proven)
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return "", nil
	}
	if err != nil {
		return "", err
	}
	keys := []any{ref.Unit, ref.Revision, ref.Position}
	match := " WHERE unit_id=$1 AND revision=$2 AND position=$3"
	outcome := "held"
	switch {
	case !proven || len(digest) != len(ref.Digest):
		_, err = tx.Exec(ctx, "UPDATE "+table+" SET collect_at=NULL,cleanup_failures=8"+match, keys...)
	default:
		copy(ref.Digest[:], digest)
		if e := a.Store.Discard(ctx, ref); e != nil {
			outcome = "retry_or_held"
			_, err = tx.Exec(ctx, "UPDATE "+table+` SET cleanup_failures=least(8,cleanup_failures+1),
			 collect_at=CASE WHEN cleanup_failures<7 THEN clock_timestamp()+interval '1 minute'*(1<<cleanup_failures::int) END`+match, keys...)
		} else if lease {
			outcome = "orphan_removed"
			_, err = tx.Exec(ctx, "DELETE FROM "+table+match, keys...)
		} else {
			outcome = "image_removed"
			_, err = tx.Exec(ctx, "UPDATE "+table+" SET removed_at=clock_timestamp(), collect_at=NULL"+match, keys...)
			if err == nil {
				_, err = tx.Exec(ctx, `UPDATE core.community_media_manifests SET state='expired'
				WHERE unit_id=$1 AND revision=$2 AND state IN ('writing','staged','retired') AND NOT EXISTS(
				SELECT 1 FROM core.community_private_media WHERE unit_id=$1 AND revision=$2 AND removed_at IS NULL)`, ref.Unit, ref.Revision)
			}
		}
	}
	if err != nil {
		return "", err
	}
	return outcome, tx.Commit(ctx)
}

// RunMaintenance starts with a catch-up batch. Each journal has its own
// budget, so failed uploads cannot starve sealed attachments or vice versa.
func (a *Archive) RunMaintenance(ctx context.Context, log *slog.Logger) {
	for ctx.Err() == nil {
		batch, cancel := context.WithTimeout(ctx, 10*time.Second)
		counts := map[string]int{}
		for _, lease := range []bool{false, true} {
			for range 16 {
				out, err := a.collect(batch, lease)
				if err != nil {
					counts["unavailable"]++
					break
				}
				if out == "" {
					break
				}
				counts[out]++
			}
		}
		cancel()
		if len(counts) > 0 {
			log.Info("private media maintenance", "counts", counts)
		}
		timer := time.NewTimer(time.Minute)
		select {
		case <-ctx.Done():
			timer.Stop()
			return
		case <-timer.C:
		}
	}
}

// ExpireOne is the same bounded work unit used by isolated maintenance checks.
func (a *Archive) ExpireOne(ctx context.Context) (bool, error) {
	out, err := a.collect(ctx, false)
	if err == nil && out == "" {
		out, err = a.collect(ctx, true)
	}
	return out != "", err
}
