package users

import (
	"context"

	"github.com/arkive-games/arkive/backend-go/internal/core/coredb"
	"github.com/google/uuid"
)

func (s *Service) setDirectAvatar(ctx context.Context, id uuid.UUID, key *string, title string) (coredb.CoreUser, bool, error) {
	params := coredb.SetUserAvatarParams{ID: id, AvatarKey: key}
	if s.policy == nil {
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
	if s.builtinAvatarPublication {
		if u, done, err := s.tryBuiltinAvatar(ctx, id, ""); done || err != nil {
			return u, err
		}
	}
	return s.ClearAvatar(ctx, id)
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
