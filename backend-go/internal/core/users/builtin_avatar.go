package users

import (
	"context"
	"errors"
	"github.com/arkive-games/arkive/backend-go/internal/core/policy"
	"github.com/arkive-games/arkive/backend-go/internal/core/uploads"
	"github.com/arkive-games/arkive/backend-go/internal/platform/apierr"
	"strings"

	"github.com/arkive-games/arkive/backend-go/internal/core/coredb"
	"github.com/google/uuid"
)

func (s *Service) setDirectAvatar(ctx context.Context, id uuid.UUID, key *string, title string, write func() error) (coredb.CoreUser, bool, error) {
	params := coredb.SetUserAvatarParams{ID: id, AvatarKey: key}
	if s.policy == nil {
		if write != nil {
			if err := write(); err != nil {
				return coredb.CoreUser{}, false, err
			}
		}
		u, err := s.q.SetUserAvatar(ctx, params)
		return u, true, err
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return coredb.CoreUser{}, false, err
	}
	defer tx.Rollback(ctx)
	value := ""
	if key != nil {
		value = *key
	}
	if err = s.policy.TrackTrustedProfileTx(ctx, tx, id, title, "avatarKey", value); err != nil {
		return coredb.CoreUser{}, false, err
	}
	if write != nil {
		if err = policy.CheckAvatarTx(ctx, tx, id, value); err != nil {
			return coredb.CoreUser{}, false, err
		}
		if err = write(); err != nil {
			return coredb.CoreUser{}, false, err
		}
	}
	q := s.q.WithTx(tx)
	user, err := q.GetUserByID(ctx, id)
	if err != nil {
		return coredb.CoreUser{}, false, err
	}
	if key == nil && user.AvatarKey == nil || key != nil && user.AvatarKey != nil && *key == *user.AvatarKey {
		return user, false, tx.Commit(ctx)
	}
	user, err = q.SetUserAvatar(ctx, params)
	if err != nil {
		return coredb.CoreUser{}, false, err
	}
	return user, true, tx.Commit(ctx)
}

func (s *Service) WithBuiltinAvatars(enabled bool) *Service {
	s.builtinAvatarPublication = enabled
	return s
}

func (s *Service) freshProfile(ctx context.Context, id uuid.UUID) (UserRead, error) {
	u, err := s.q.GetUserByID(ctx, id)
	if err != nil {
		return UserRead{}, err
	}
	return toUserRead(u, s.avatarResolver()), nil
}

func (s *Service) ClearOwnAvatar(ctx context.Context, id uuid.UUID) (UserRead, error) {
	if s.directAvatars {
		return s.publishAvatar(ctx, id, "Reset avatar", "", nil)
	}
	if s.builtinAvatarPublication {
		if u, done, err := s.tryBuiltinAvatar(ctx, id, ""); done || err != nil {
			return u, err
		}
	}
	return s.ClearAvatar(ctx, id)
}

func (s *Service) WithDirectAvatars(enabled bool) *Service { s.directAvatars = enabled; return s }

func (s *Service) publishAvatar(ctx context.Context, id uuid.UUID, title, key string, store func() error) (UserRead, error) {
	verifyOriginal := func(uid int64) (bool, error) {
		// Never write the submission to manufacture a witness for an old ruling.
		_, _, e := s.readAvatarObject(ctx, uid, key)
		var unavailable *apierr.Error
		if errors.As(e, &unavailable) && unavailable.ErrorCode == apierr.NotFound {
			return false, nil
		}
		return e == nil, e
	}
	if err := s.policy.PublishAvatar(ctx, id, title, key, store, verifyOriginal); err != nil {
		return UserRead{}, err
	}
	u, e := s.q.GetUserByID(ctx, id)
	if e != nil {
		return UserRead{}, e
	}
	if e = s.cleanAvatarObjects(ctx, id, u.UID); e != nil {
		s.logger.WarnContext(ctx, "could not clean superseded avatars", "user_id", id)
	}
	return toUserRead(u, s.avatarResolver()), nil
}

func (s *Service) cleanAvatarObjects(ctx context.Context, owner uuid.UUID, uid int64) error {
	if s.blobs == nil {
		return nil
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	if _, err = tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended('users:'||$1::uuid::text,0))`, owner); err != nil {
		return err
	}
	rows, err := tx.Query(ctx, `SELECT avatar_key FROM core.users WHERE id=$1 AND avatar_key IS NOT NULL
 UNION SELECT c.fields->>'avatarKey' FROM core.content_units c WHERE c.source_table='users' AND c.source_id=$1 AND c.fields ? 'avatarKey' AND
 (c.state='pending' OR EXISTS(SELECT 1 FROM core.moderation_cases m WHERE m.unit_id=c.id AND m.state='open') OR
 EXISTS(SELECT 1 FROM core.moderation_decisions d WHERE d.unit_id=c.id AND d.decision IN ('reject','hide') AND d.created_at >= now()-make_interval(secs=>$2)))
 UNION SELECT h.object_key FROM core.avatar_review_holds h WHERE h.owner_id=$1 AND h.needs_original
 AND NOT EXISTS(SELECT 1 FROM core.avatar_disposition_releases r WHERE r.disposition_id=h.id)`, owner, policy.AppealWindow.Seconds())
	if err != nil {
		return err
	}
	keep := map[string]bool{}
	for rows.Next() {
		var k string
		if err = rows.Scan(&k); err != nil {
			rows.Close()
			return err
		}
		keep[k] = true
	}
	rows.Close()
	if err = rows.Err(); err != nil {
		return err
	}
	prefix := uploads.UserUploadPrefix(uid)
	keys, err := s.blobs.List(ctx, prefix)
	if err != nil {
		return err
	}
	for _, k := range keys {
		if strings.HasPrefix(k, prefix) && !keep[k] {
			if err = s.blobs.Delete(ctx, k); err != nil {
				return err
			}
		}
	}
	return tx.Commit(ctx)
}

func (s *Service) tryBuiltinAvatar(ctx context.Context, id uuid.UUID, preset string) (UserRead, bool, error) {
	if s.policy == nil {
		return UserRead{}, false, nil
	}
	done, err := s.policy.PublishBuiltinAvatar(ctx, id, preset)
	if !done || err != nil {
		return UserRead{}, false, err
	}
	u, err := s.q.GetUserByID(ctx, id)
	if err != nil {
		return UserRead{}, true, err
	}
	return toUserRead(u, s.avatarResolver()), true, nil
}
