package policy

import (
	"context"
	"errors"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

func (s *Service) EnableAvatarApprovalReuse() { s.avatarReuse = s.avatarTriage != nil }

func bindCurrentAvatar(ctx context.Context, tx pgx.Tx, user, decision uuid.UUID) error {
	_, err := tx.Exec(ctx, `INSERT INTO core.current_avatar_approval(owner_id,decision_id) VALUES ($1,$2)`, user, decision)
	return err
}

// Caller holds the account lock, has verified the actual revision bytes and
// will bind provenance and publish in this same serializable transaction.
func consumeAvatarApproval(ctx context.Context, tx pgx.Tx, user, unit uuid.UUID, rev int64, key string) (uuid.UUID, error) {
	var decision uuid.UUID
	err := tx.QueryRow(ctx, `UPDATE core.avatar_approvals g SET reused_unit=$2
	FROM core.content_units c,core.moderation_decisions d,core.users u
	WHERE g.owner_id=$1 AND g.avatar_key=$4 AND g.revoked_at IS NULL AND g.reused_unit IS NULL
	AND u.id=g.owner_id AND u.avatar_key IS DISTINCT FROM g.avatar_key AND u.is_active
	AND c.id=g.original_unit AND c.source_table='users' AND c.source_id=$1 AND c.author_id=$1
	AND c.title='Public avatar update' AND c.state='published' AND c.fields=jsonb_build_object('avatarKey',$4::text)
	AND d.id=g.decision_id AND d.unit_id=c.id AND d.expected_revision=c.revision
	AND d.actor_id<>g.owner_id AND d.decision='approve' AND d.classification='quality'
	AND d.created_at<=clock_timestamp() AND d.created_at>clock_timestamp()-interval '24 hours'
	AND NOT EXISTS(SELECT 1 FROM core.moderation_cases r WHERE r.unit_id=c.id AND r.state IN ('open','upheld'))
	AND NOT EXISTS(SELECT 1 FROM core.content_units x WHERE x.source_table='users' AND x.source_id=$1 AND x.id<>$2 AND x.state='pending' AND (x.fields ? 'avatarKey' OR (`+profileFieldSQL+`) IS NULL))
	AND NOT EXISTS(SELECT 1 FROM core.content_units x WHERE x.source_table='users' AND x.source_id=$1 AND x.id<>$2 AND x.revision>=c.revision AND x.id<>c.id AND
	  ((`+profileFieldSQL+`) IS NULL OR x.fields->>'avatarKey'=$4))
	AND NOT EXISTS(SELECT 1 FROM core.moderation_decisions newer WHERE newer.unit_id=c.id AND newer.id<>d.id AND newer.created_at>=d.created_at)
	AND c.revision<$3
	RETURNING g.decision_id`, user, unit, rev, key).Scan(&decision)
	if errors.Is(err, pgx.ErrNoRows) {
		return uuid.Nil, nil
	}
	return decision, err
}
