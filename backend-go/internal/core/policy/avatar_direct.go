package policy

import (
	"context"
	"encoding/json"
	"strings"

	"github.com/arkive-games/arkive/backend-go/internal/platform/apierr"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// Check the effective ruling while holding the owner lock through object write
// or publication. FOR SHARE also fences legacy serializable screen results.
func CheckAvatarTx(ctx context.Context, tx pgx.Tx, owner uuid.UUID, key string) error {
	if !strings.HasPrefix(key, "avatars/u/") {
		return nil
	}
	var epoch int64
	if err := tx.QueryRow(ctx, `SELECT version FROM core.avatar_ruling_epoch WHERE singleton FOR SHARE`).Scan(&epoch); err != nil {
		return err
	}
	var denied bool
	if err := tx.QueryRow(ctx, `SELECT core.avatar_disallowed($1,$2)`, owner, key).Scan(&denied); err != nil {
		return err
	}
	if denied {
		return apierr.New(apierr.Forbidden, "this avatar is subject to an active moderation decision")
	}
	return nil
}

// The caller derives key from a normalized upload or the built-in catalogue.
// The account lock fences queued decisions; a shared ruling lock orders
// uploads across accounts with a content-wide disposition.
func (s *Service) PublishAvatar(ctx context.Context, owner uuid.UUID, title, key string, store func() error, verifyOriginal func(int64) (bool, error)) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	if err = lockProfile(ctx, tx, owner); err != nil {
		return err
	}
	old, err := profileSnapshot(ctx, tx, owner, "avatarKey")
	if err != nil {
		return err
	}
	e, err := readEligibility(ctx, tx, owner)
	if err != nil {
		return err
	}
	if !e.Active || e.Tier == TierRestricted {
		return apierr.New(apierr.Forbidden, "avatar changes are restricted for this account")
	}
	ids, err := profilePending(ctx, tx, owner, "avatarKey")
	if err != nil {
		return err
	}
	if store != nil {
		if err = CheckAvatarTx(ctx, tx, owner, key); err != nil {
			return err
		}
		var witnessed, needsOriginal bool
		err = tx.QueryRow(ctx, `SELECT COALESCE(bool_or(NOT h.needs_original),false),COALESCE(bool_or(h.needs_original),false)
 FROM core.avatar_review_holds h WHERE h.owner_id=$1 AND h.object_key=$2
 AND NOT EXISTS(SELECT 1 FROM core.avatar_disposition_releases r WHERE r.disposition_id=h.id)
 AND NOT EXISTS(SELECT 1 FROM core.content_units u JOIN core.moderation_decisions d ON d.unit_id=u.id AND d.expected_revision=u.revision
 WHERE u.source_table='users' AND u.author_id=$1 AND u.source_id=$1 AND u.title='Public avatar update' AND u.fields->>'avatarKey'=$2
 AND u.revision>h.revision AND d.decision='approve')
 AND NOT (h.needs_original AND EXISTS(SELECT 1 FROM core.content_units u WHERE u.source_table='users' AND u.source_id=$1
 AND u.revision>h.revision AND u.fields->>'avatarKey'=$2 AND u.review_reason='avatar_direct'))`, owner, key).Scan(&witnessed, &needsOriginal)
		if err != nil {
			return err
		}
		if !witnessed && needsOriginal {
			var uid int64
			if err = tx.QueryRow(ctx, "SELECT uid FROM core.users WHERE id=$1", owner).Scan(&uid); err != nil {
				return err
			}
			witnessed, err = verifyOriginal(uid)
			if err != nil {
				return err
			}
		}
		if witnessed {
			return apierr.New(apierr.Forbidden, "this avatar has an effective adverse review")
		}
	}
	fields, _ := json.Marshal(map[string]string{"avatarKey": key})
	replay, err := profileIntentReplay(ctx, tx, owner, "avatarKey", "avatar_direct", fields, old, ids, false)
	if err != nil {
		return err
	}
	if !replay || len(ids) > 0 {
		if err = withdrawProfile(ctx, tx, ids); err != nil {
			return err
		}
		var rev int64
		if err = tx.QueryRow(ctx, `SELECT COALESCE(max(revision),0)+1 FROM core.content_units WHERE source_table='users' AND source_id=$1`, owner).Scan(&rev); err != nil {
			return err
		}
		unit, err := s.createUnit(ctx, tx, owner, "profile", "users", "", &owner, rev, "avatar_direct", Candidate{Title: title, Fields: fields}, old)
		if err != nil {
			return err
		}
		if _, err = tx.Exec(ctx, `UPDATE core.content_units SET state='published',published_at=now() WHERE id=$1`, unit); err != nil {
			return err
		}
		if _, err = tx.Exec(ctx, `UPDATE core.users SET avatar_key=NULLIF($2,'') WHERE id=$1`, owner, key); err != nil {
			return err
		}
	}
	if store != nil {
		if err = store(); err != nil {
			return err
		}
	}
	return tx.Commit(ctx)
}

func (s *Service) ReleaseAvatarDisposition(ctx context.Context, actor, id uuid.UUID, reason string) error {
	if strings.TrimSpace(reason) == "" {
		return apierr.New(apierr.Validation, "a revocation reason is required")
	}
	tag, err := s.pool.Exec(ctx, `INSERT INTO core.avatar_disposition_releases(disposition_id,actor_id,reason)
 SELECT $1,$2,$3 WHERE EXISTS(SELECT 1 FROM core.avatar_dispositions WHERE id=$1 UNION ALL SELECT 1 FROM core.avatar_review_holds WHERE id=$1) ON CONFLICT DO NOTHING`, id, actor, strings.TrimSpace(reason))
	if err != nil {
		return err
	}
	if tag.RowsAffected() != 1 {
		return apierr.New(apierr.Integrity, "disposition unavailable or already revoked")
	}
	return nil
}
