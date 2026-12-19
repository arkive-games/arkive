package policy

import (
	"context"
	"encoding/json"
	"errors"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/arkive-games/arkive/backend-go/internal/core/uploads"
	"github.com/arkive-games/arkive/backend-go/internal/platform/apierr"
)

// The caller supplies a preset ID, never profile fields, attachments or an object key.
func (s *Service) PublishBuiltinAvatar(ctx context.Context, id uuid.UUID, preset string) (done bool, err error) {
	var key *string
	title := "Reset avatar"
	if preset != "" {
		if err := uploads.ValidatePreset(preset); err != nil {
			return false, err
		}
		k := uploads.PresetKey(preset)
		key = &k
		title = "Preset avatar update"
	}
	defer func() {
		var e *pgconn.PgError
		if errors.As(err, &e) && (e.Code == "40001" || e.Code == "40P01" || e.Code == "23505") {
			err = apierr.New(apierr.Integrity, "the profile changed; reload it and try again")
		}
	}()
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.Serializable})
	if err != nil {
		return false, err
	}
	defer tx.Rollback(ctx)
	if _, err = tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1,0))`, "users:"+id.String()); err != nil {
		return false, err
	}
	elig, err := readEligibility(ctx, tx, id)
	if err != nil {
		return false, err
	}
	if !elig.Active {
		return false, apierr.New(apierr.Forbidden, "inactive account")
	}
	// Preserve unrelated pending profile edits. A mixed legacy unit must be reviewed
	// intact; publishing any part of it here would lose the other requested changes.
	var mixed bool
	if err = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM core.content_units WHERE source_table='users' AND source_id=$1 AND state='pending' AND fields ? 'avatarKey'
		AND NOT (author_id=$1 AND content_type='profile' AND title IN ('Public avatar update','Preset avatar update','Reset avatar')
		AND body='' AND media='[]'::jsonb AND fields-'avatarKey'='{}'::jsonb))`, id).Scan(&mixed); err != nil {
		return false, err
	}
	if mixed {
		return false, apierr.New(apierr.Integrity, "a pending profile edit must be reviewed first")
	}
	tag, err := tx.Exec(ctx, `UPDATE core.content_units SET state='withdrawn',updated_at=now() WHERE source_table='users' AND source_id=$1 AND state='pending' AND fields ? 'avatarKey'`, id)
	if err != nil {
		return false, err
	}
	var previous *string
	if err = tx.QueryRow(ctx, `SELECT avatar_key FROM core.users WHERE id=$1 FOR UPDATE`, id).Scan(&previous); err != nil {
		return false, err
	}
	value := func(k *string) string {
		if k == nil {
			return ""
		}
		return *k
	}
	restricted := elig.Tier == TierRestricted
	if tag.RowsAffected() == 0 && value(key) == value(previous) {
		if restricted {
			return true, tx.Commit(ctx)
		}
		var oldDecision bool
		if err = tx.QueryRow(ctx, `SELECT COALESCE((SELECT review_reason <> 'builtin_avatar' FROM core.content_units WHERE source_table='users' AND source_id=$1 AND fields ? 'avatarKey' ORDER BY revision DESC LIMIT 1),false)`, id).Scan(&oldDecision); err != nil {
			return false, err
		}
		if !oldDecision {
			return true, tx.Commit(ctx)
		}
	}
	var rev int64
	if err = tx.QueryRow(ctx, `SELECT COALESCE(MAX(revision),0)+1 FROM core.content_units WHERE source_table='users' AND source_id=$1`, id).Scan(&rev); err != nil {
		return false, err
	}
	fields, _ := json.Marshal(map[string]string{"avatarKey": value(key)})
	old, _ := json.Marshal(map[string]string{"avatarKey": value(previous)})
	reason := "builtin_avatar"
	if restricted {
		reason = "restricted"
	}
	unit, err := s.createUnit(ctx, tx, id, "profile", "users", "", &id, rev, reason, Candidate{Title: title, Fields: fields}, old)
	if err != nil {
		return false, err
	}
	if restricted {
		return true, tx.Commit(ctx)
	}
	if _, err = tx.Exec(ctx, `UPDATE core.content_units SET state='published',published_at=now() WHERE id=$1`, unit); err != nil {
		return false, err
	}
	if _, err = tx.Exec(ctx, `UPDATE core.users SET avatar_key=$2 WHERE id=$1`, id, key); err != nil {
		return false, err
	}
	return true, tx.Commit(ctx)
}
