package users

import (
	"context"

	"github.com/google/uuid"
)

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
