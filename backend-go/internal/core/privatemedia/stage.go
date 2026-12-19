// Package privatemedia stages normalized community images. It has no URL
// constructor: deciding whether a revision may be read belongs to its source.
package privatemedia

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"errors"
	"io"
	"io/fs"
	"os"
	"path/filepath"

	"github.com/google/uuid"
)

const MaxBytes = 2 << 20

var (
	ErrUnavailable = errors.New("private attachment storage is unavailable")
	ErrMismatch    = errors.New("attachment does not match the revision")
)

// Ref is issued by the writer, never taken from a client. Unit is the
// moderation unit, not a post number shared across games.
type Ref struct {
	Owner, Unit uuid.UUID
	Revision    int64
	Position    int
	Digest      [sha256.Size]byte
}

func (r Ref) key() (string, error) {
	if r.Owner == uuid.Nil || r.Unit == uuid.Nil || r.Revision < 1 || r.Position < 0 || r.Position >= 9 {
		return "", ErrMismatch
	}
	b := make([]byte, 0, 73)
	b = append(b, r.Owner[:]...)
	b = append(b, r.Unit[:]...)
	b = binary.BigEndian.AppendUint64(b, uint64(r.Revision))
	b = append(b, byte(r.Position))
	b = append(b, r.Digest[:]...)
	key := sha256.Sum256(b)
	return hex.EncodeToString(key[:]), nil
}

// A production volume is provisioned separately from any public file server
// or object store. Opening never creates it or changes its permissions.
type Volume struct{ root *os.Root }

func Open(path string) (*Volume, error) {
	if !filepath.IsAbs(path) {
		return nil, ErrUnavailable
	}
	s, err := os.Lstat(path)
	if err != nil || !privateDirectory(s) {
		return nil, ErrUnavailable
	}
	root, err := os.OpenRoot(path)
	if err != nil {
		return nil, ErrUnavailable
	}
	d, err := root.Stat(".")
	if err != nil || !os.SameFile(d, s) || !privateDirectory(d) {
		root.Close()
		return nil, ErrUnavailable
	}
	return &Volume{root}, nil
}

func (v *Volume) Close() error { return v.root.Close() }
func (v *Volume) ready() bool {
	if v == nil || v.root == nil {
		return false
	}
	s, err := v.root.Stat(".")
	return err == nil && privateDirectory(s)
}
func (v *Volume) Put(ctx context.Context, r Ref, data []byte) error {
	if !v.ready() {
		return ErrUnavailable
	}
	k, err := r.key()
	if err != nil || len(data) == 0 || len(data) > MaxBytes || r.Digest != sha256.Sum256(data) {
		return ErrMismatch
	}
	if err = ctx.Err(); err != nil {
		return err
	}
	// Install only a complete file; a second writer cannot replace it.
	// A crash must not strand a random temporary name that only a directory
	// scan could discover. The admission transaction serializes this ref.
	tmp := "part-" + k
	f, err := v.root.OpenFile(tmp, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
	if err != nil {
		return ErrUnavailable
	}
	defer v.root.Remove(tmp)
	_, err = f.Write(data)
	if err == nil {
		err = f.Sync()
	}
	closeErr := f.Close()
	if err != nil || closeErr != nil || !v.ready() {
		return ErrUnavailable
	}
	err = v.root.Link(tmp, k)
	if errors.Is(err, fs.ErrExist) {
		old, e := v.Read(ctx, r)
		if e == nil && bytes.Equal(old, data) {
			return nil
		}
		return ErrMismatch
	}
	if err != nil {
		return ErrUnavailable
	}
	return nil
}
func (v *Volume) Read(ctx context.Context, r Ref) ([]byte, error) {
	if !v.ready() {
		return nil, ErrUnavailable
	}
	k, err := r.key()
	if err != nil {
		return nil, err
	}
	if err = ctx.Err(); err != nil {
		return nil, err
	}
	f, err := v.root.Open(k)
	if err != nil {
		return nil, ErrUnavailable
	}
	defer f.Close()
	s, err := f.Stat()
	if err != nil || !s.Mode().IsRegular() || s.Mode().Perm()&0077 != 0 || s.Size() <= 0 || s.Size() > MaxBytes {
		return nil, ErrMismatch
	}
	b, err := io.ReadAll(io.LimitReader(f, MaxBytes+1))
	if err != nil || len(b) > MaxBytes || sha256.Sum256(b) != r.Digest {
		return nil, ErrMismatch
	}
	return b, nil
}
func (v *Volume) Discard(ctx context.Context, r Ref) error {
	if !v.ready() {
		return ErrUnavailable
	}
	k, err := r.key()
	if err != nil {
		return err
	}
	if err = ctx.Err(); err != nil {
		return err
	}
	if s, e := v.root.Lstat(k); e == nil {
		if !s.Mode().IsRegular() {
			return ErrMismatch
		}
		if _, e = v.Read(ctx, r); e != nil {
			return e
		}
	} else if !errors.Is(e, fs.ErrNotExist) {
		return ErrUnavailable
	}
	for _, name := range []string{"part-" + k, k} {
		if err = v.root.Remove(name); err != nil && !errors.Is(err, fs.ErrNotExist) {
			return ErrUnavailable
		}
	}
	d, e := v.root.Open(".")
	if e != nil {
		return ErrUnavailable
	}
	defer d.Close()
	return d.Sync()
}
