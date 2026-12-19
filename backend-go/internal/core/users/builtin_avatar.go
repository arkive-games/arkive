package users

import (
	"context"

	"github.com/arkive-games/arkive/backend-go/internal/core/coredb"
	"github.com/google/uuid"
)

func (s *Service) setDirectAvatar(ctx context.Context, id uuid.UUID, key *string, title string) (coredb.CoreUser, error) {
	params := coredb.SetUserAvatarParams{ID: id, AvatarKey: key}
	if s.policy == nil {
		return s.q.SetUserAvatar(ctx, params)
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return coredb.CoreUser{}, err
	}
	defer tx.Rollback(ctx)
	value := ""
	if key != nil {
		value = *key
	}
	if err = s.policy.TrackTrustedProfileTx(ctx, tx, id, title, "avatarKey", value); err != nil {
		return coredb.CoreUser{}, err
	}
	user, err := s.q.WithTx(tx).SetUserAvatar(ctx, params)
	if err != nil {
		return coredb.CoreUser{}, err
	}
	return user, tx.Commit(ctx)
}

func (s *Service) WithBuiltinAvatars(enabled bool) *Service {
	s.builtinAvatarPublication = enabled
	return s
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
