package privatemedia

import (
	"context"
	"io"
	"os"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Both witnesses are provisioned by the operator, never created on startup.
// A new empty mount must not turn a missing filename into a deletion receipt.
func OpenRegistered(ctx context.Context, path string, pool *pgxpool.Pool) (*Volume, error) {
	v, err := Open(path)
	if err != nil {
		return nil, err
	}
	ok := false
	defer func() {
		if !ok {
			v.Close()
		}
	}()
	const marker = ".arkive-private-volume"
	s, err := v.root.Lstat(marker)
	if err != nil || !s.Mode().IsRegular() || s.Mode().Perm()&0077 != 0 {
		return nil, ErrUnavailable
	}
	f, err := v.root.Open(marker)
	if err != nil {
		return nil, ErrUnavailable
	}
	defer f.Close()
	st, err := f.Stat()
	if err != nil || !os.SameFile(s, st) {
		return nil, ErrUnavailable
	}
	b, err := io.ReadAll(io.LimitReader(f, 39))
	if err != nil || len(b) > 38 {
		return nil, ErrUnavailable
	}
	id, err := uuid.Parse(strings.TrimSpace(string(b)))
	if err != nil || id == uuid.Nil {
		return nil, ErrUnavailable
	}
	var registered bool
	if err = pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM core.community_volume_binding WHERE singleton AND volume_id=$1)`, id).Scan(&registered); err != nil || !registered {
		return nil, ErrUnavailable
	}
	ok = true
	return v, nil
}
