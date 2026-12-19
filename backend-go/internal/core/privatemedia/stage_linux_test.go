package privatemedia

import (
	"bytes"
	"crypto/sha256"
	"errors"
	"os"
	"path/filepath"
	"testing"

	"github.com/google/uuid"
)

func TestPrivateVolumeRevisionIsolation(t *testing.T) {
	dir := t.TempDir()
	if err := os.Chmod(dir, 0700); err != nil {
		t.Fatal(err)
	}
	v, err := Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer v.Close()
	b := []byte("synthetic normalized bytes")
	r := Ref{uuid.New(), uuid.New(), 1, 0, sha256.Sum256(b)}
	if err = v.Put(t.Context(), r, b); err != nil {
		t.Fatal(err)
	}
	if err = v.Put(t.Context(), r, b); err != nil {
		t.Fatal(err)
	}
	if err = v.Put(t.Context(), r, []byte("different")); !errors.Is(err, ErrMismatch) {
		t.Fatal(err)
	}
	for _, edit := range []func(*Ref){
		func(a *Ref) { a.Revision++ }, func(a *Ref) { a.Position++ }, func(a *Ref) { a.Owner = uuid.New() }, func(a *Ref) { a.Unit = uuid.New() }, func(a *Ref) { a.Digest = sha256.Sum256(nil) },
	} {
		other := r
		edit(&other)
		if _, err = v.Read(t.Context(), other); err == nil {
			t.Fatal("another binding read the object")
		}
	}
	if got, e := v.Read(t.Context(), r); e != nil || !bytes.Equal(got, b) {
		t.Fatal("bound read failed", e)
	}
	if err = os.Chmod(dir, 0755); err != nil {
		t.Fatal(err)
	}
	if _, err = v.Read(t.Context(), r); !errors.Is(err, ErrUnavailable) {
		t.Fatal("permission change ignored", err)
	}
	if _, err = Open(dir); !errors.Is(err, ErrUnavailable) {
		t.Fatal("opened public directory", err)
	}
	if err = os.Chmod(dir, 0700); err != nil {
		t.Fatal(err)
	}
	key, _ := r.key()
	if err = os.WriteFile(filepath.Join(dir, key), []byte("changed"), 0600); err != nil {
		t.Fatal(err)
	}
	if _, err = v.Read(t.Context(), r); !errors.Is(err, ErrMismatch) {
		t.Fatal("digest mismatch ignored", err)
	}
	if err = v.Discard(t.Context(), r); !errors.Is(err, ErrMismatch) {
		t.Fatal("discard accepted an unconfirmed object", err)
	}
	if got, e := os.ReadFile(filepath.Join(dir, key)); e != nil || string(got) != "changed" {
		t.Fatal("unconfirmed object was not preserved", e)
	}
	if err = os.WriteFile(filepath.Join(dir, key), b, 0600); err != nil {
		t.Fatal(err)
	}
	if err = v.Discard(t.Context(), r); err != nil {
		t.Fatal(err)
	}
	if err = v.Discard(t.Context(), r); err != nil {
		t.Fatal(err)
	}
	if _, err = v.Read(t.Context(), r); err == nil {
		t.Fatal("discarded attachment readable")
	}
}
