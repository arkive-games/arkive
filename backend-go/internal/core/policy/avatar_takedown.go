package policy

import (
	"context"
	"encoding/json"
	"errors"
	"github.com/arkive-games/arkive/backend-go/internal/platform/apierr"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"strings"
)

// Called only by the site administrator route, independent of intake flags.
// The caller uses a serializable transaction; a stale snapshot must fail,
// never retry against a later independently approved copy of the same bytes.
func (s *Service) TakeDownAvatarTx(ctx context.Context, tx pgx.Tx, admin, owner uuid.UUID, confirmed string, verify func(int64, string) (bool, error)) (string, int64, error) {
	if err := lockProfile(ctx, tx, owner); err != nil {
		return "", 0, err
	}
	var key string
	var uid int64
	err := tx.QueryRow(ctx, `SELECT uid,COALESCE(avatar_key,'') FROM core.users WHERE id=$1 FOR UPDATE`, owner).Scan(&uid, &key)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", 0, apierr.New(apierr.UserNotFound, "no such user")
	}
	if err != nil {
		return "", 0, err
	}
	ids, err := profilePending(ctx, tx, owner, "avatarKey")
	if err != nil {
		return "", 0, err
	}
	var name *string
	base := key[strings.LastIndexByte(key, '/')+1:]
	if key != "" {
		ok, err := verify(uid, key)
		if err != nil {
			return "", 0, err
		}
		if ok {
			name = &base
		}
	}
	if confirmed != "" && (name == nil || *name != confirmed) {
		return "", 0, profileConflict()
	}
	if confirmed != "" {
		if _, err = tx.Exec(ctx, `UPDATE core.avatar_ruling_epoch SET version=version+1 WHERE singleton`); err != nil {
			return "", 0, err
		}
	}
	if key == "" && len(ids) == 0 {
		return "", 0, nil
	}
	if err = withdrawProfile(ctx, tx, ids); err != nil {
		return "", 0, err
	}

	// The hide decision is attached to the actual visible unit, not to every
	// grant for the account or digest. Its existing trigger revokes the grant.
	var bound bool
	if err = tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM core.current_avatar_approval WHERE owner_id=$1)`, owner).Scan(&bound); err != nil {
		return "", 0, err
	}
	var decision *uuid.UUID
	if bound {
		var unit uuid.UUID
		err = tx.QueryRow(ctx, `INSERT INTO core.moderation_decisions
      (id,unit_id,expected_revision,actor_id,decision,classification,reason)
      SELECT gen_random_uuid(),c.id,c.revision,$2,'hide','quality','Administrator removed the current avatar.'
      FROM core.current_avatar_approval cur JOIN core.avatar_approvals g ON g.decision_id=cur.decision_id AND g.owner_id=cur.owner_id
      JOIN core.content_units c ON c.id=COALESCE(g.reused_unit,g.original_unit)
      WHERE cur.owner_id=$1 AND g.revoked_at IS NULL AND g.avatar_key=$3 AND c.state='published'
      RETURNING unit_id,id`, owner, admin, key).Scan(&unit, &decision)
		if err != nil {
			return "", 0, err
		}
		if _, err = tx.Exec(ctx, `UPDATE core.content_units SET state='hidden',updated_at=now() WHERE id=$1`, unit); err != nil {
			return "", 0, err
		}
	} else if name != nil {
		// Direct publications have a real unit but no approval to revoke.
		// Record a hide, not a fictional original reviewer decision.
		err = tx.QueryRow(ctx, `WITH prior AS (SELECT id,revision FROM core.content_units WHERE source_table='users' AND source_id=$1
		  AND (`+profileFieldSQL+`)='avatarKey' AND state='published' ORDER BY revision DESC LIMIT 1),
		  hidden AS (UPDATE core.content_units c SET state='hidden',updated_at=now() FROM prior WHERE c.id=prior.id AND c.fields->>'avatarKey'=$3 RETURNING c.id,c.revision)
		  INSERT INTO core.moderation_decisions(id,unit_id,expected_revision,actor_id,decision,classification,reason)
		  SELECT gen_random_uuid(),id,revision,$2,'hide','quality','Administrator removed the current avatar.' FROM hidden RETURNING id`, owner, admin, key).Scan(&decision)
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return "", 0, err
		}
	}
	var rev int64
	if err = tx.QueryRow(ctx, `SELECT COALESCE(MAX(revision),0)+1 FROM core.content_units WHERE source_table='users' AND source_id=$1`, owner).Scan(&rev); err != nil {
		return "", 0, err
	}
	previous, _ := json.Marshal(map[string]string{"avatarKey": key})
	reset, err := s.createUnit(ctx, tx, owner, "profile", "users", "", &owner, rev, "admin_takedown", Candidate{Title: "Reset avatar", Fields: json.RawMessage(`{"avatarKey":""}`)}, previous)
	if err != nil {
		return "", 0, err
	}
	if _, err = tx.Exec(ctx, `UPDATE core.content_units SET state='published',published_at=now() WHERE id=$1`, reset); err != nil {
		return "", 0, err
	}
	if _, err = tx.Exec(ctx, `INSERT INTO core.avatar_takedown_evidence(reset_id,decision_id,object_name,content_wide) VALUES($1,$2,$3,$4)`, reset, decision, name, confirmed != ""); err != nil {
		return "", 0, err
	}
	_, err = tx.Exec(ctx, `UPDATE core.users SET avatar_key=NULL WHERE id=$1`, owner)
	return key, rev, err
}

// Delete only the removed object while this exact reset is still current.
func (s *Service) CleanupTakenDownAvatar(ctx context.Context, owner uuid.UUID, rev int64, remove func() error) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	if err = lockProfile(ctx, tx, owner); err != nil {
		return err
	}
	var current bool
	if err = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM core.users WHERE id=$1 AND avatar_key IS NULL)
 AND NOT EXISTS(SELECT 1 FROM core.content_units WHERE source_table='users' AND source_id=$1 AND revision>$2 AND ((`+profileFieldSQL+`) IS DISTINCT FROM 'name'))`, owner, rev).Scan(&current); err != nil {
		return err
	}
	if current {
		if err = remove(); err != nil {
			return err
		}
	}
	return tx.Commit(ctx)
}
