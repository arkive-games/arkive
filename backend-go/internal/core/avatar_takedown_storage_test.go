package core_test

import (
	"context"
	"errors"
	"io"
	"net/url"
	"path"
	"strconv"
	"testing"
	"testing/iotest"
	"time"

	"github.com/arkive-games/arkive/backend-go/internal/platform/blob"
	"github.com/arkive-games/arkive/backend-go/internal/platform/config"
)

// Keep writes, missing-key responses and healthy reads on the real S3 path.
// Interrupt only the response body for the fault case.
type takedownStore struct {
	*blob.S3Store
	readFault       string
	writing, resume chan struct{}
}

func (s *takedownStore) OpenObject(ctx context.Context, key string) (io.ReadCloser, error) {
	r, err := s.S3Store.OpenObject(ctx, key)
	if err != nil || s.readFault == "" {
		return r, err
	}
	body := io.LimitReader(r, 8)
	if s.readFault == "interrupted" {
		body = io.MultiReader(body, iotest.ErrReader(errors.New("synthetic interrupted read")))
	}
	return struct {
		io.Reader
		io.Closer
	}{body, r}, nil
}

func (s *takedownStore) Put(ctx context.Context, key string, r io.Reader, n int64, opt blob.PutOptions) error {
	if s.writing != nil {
		close(s.writing)
		select {
		case <-s.resume:
		case <-ctx.Done():
			return ctx.Err()
		}
	}
	return s.S3Store.Put(ctx, key, r, n, opt)
}

func TestAvatarTakedownStorage(t *testing.T) {
	store := &takedownStore{S3Store: realStore(t)}
	h := newHarnessWith(t, func(c *config.Config) { c.AvatarPublicationMode = "direct" }, store)
	admin := h.registerAndLogin("reviewer", "reviewer@example.test", "synthetic-password")
	h.promoteToSiteAdmin(admin)
	owner := h.registerAndLogin("owner", "owner@example.test", "synthetic-password")
	peer := h.registerAndLogin("peer", "peer@example.test", "synthetic-password")
	third := h.registerAndLogin("third", "third@example.test", "synthetic-password")
	ctx := t.Context()
	a, b := pngFixture(t, 64, 64, 81), pngFixture(t, 64, 64, 82)
	put := func(token string, pic []byte) response {
		return h.uploadFileAs("/users/me/avatar", "avatar.png", "", pic, withBearer(token))
	}
	check := func(r response, status int) {
		t.Helper()
		if r.status != status {
			t.Fatalf("status %d want %d: %s", r.status, status, r.body)
		}
	}
	ownerPath := "/users/" + idOf(t, h, owner) + "/avatar"
	del := func(route string) response { return h.do("DELETE", route, nil, withBearer(admin)) }
	public := func() string {
		return avatarURLOf(t, h.do("GET", "/users/uid/"+strconv.FormatInt(h.uidOf(owner), 10), nil))
	}
	evidence := func(verified, missing int) {
		t.Helper()
		var v, m int
		if err := h.pool.QueryRow(ctx, `SELECT count(object_name),count(*)-count(object_name) FROM core.avatar_takedown_evidence`).Scan(&v, &m); err != nil || v != verified || m != missing {
			t.Fatalf("verified/absent evidence %d/%d: %v", v, m, err)
		}
	}

	first := put(owner, a)
	check(first, 200)
	oldURL := avatarURLOf(t, first)
	for _, fault := range []string{"interrupted", "short"} {
		store.readFault = fault
		check(del(ownerPath), 503)
		evidence(0, 0)
		if public() != oldURL {
			t.Fatal("read failure changed the public profile")
		}
	}
	store.readFault = ""
	check(del(ownerPath), 200)
	evidence(1, 0)
	if !isPreset(public()) {
		t.Fatal("retry did not remove the image")
	}
	check(put(owner, a), 403)
	other := put(peer, a)
	check(other, 200)
	check(del("/users/"+idOf(t, h, peer)+"/avatar?confirmedImage="+url.QueryEscape(path.Base(avatarURLOf(t, other)))), 200)
	check(put(peer, a), 403)
	check(put(third, a), 403)

	// With no original bytes, a reset is not evidence for a future ban.
	check(put(owner, b), 200)
	var key string
	if err := h.pool.QueryRow(ctx, "SELECT avatar_key FROM core.users WHERE id=$1", idOf(t, h, owner)).Scan(&key); err != nil {
		t.Fatal(err)
	}
	if err := store.Delete(ctx, key); err != nil {
		t.Fatal(err)
	}
	check(del(ownerPath), 200)
	evidence(2, 1)
	check(put(owner, b), 200)

	// The replacement holds the profile lock. The removal has taken its old
	// serializable snapshot before the replacement is allowed to commit.
	store.writing, store.resume = make(chan struct{}), make(chan struct{})
	write, remove := make(chan response, 1), make(chan response, 1)
	resumed := false
	defer func() {
		if !resumed {
			close(store.resume)
		}
	}()
	c := pngFixture(t, 64, 64, 83)
	go func() { write <- put(owner, c) }()
	select {
	case <-store.writing:
	case <-time.After(5 * time.Second):
		t.Fatal("replacement did not reach storage")
	}
	go func() { remove <- del(ownerPath) }()
	deadline := time.Now().Add(5 * time.Second)
	for {
		var waiting bool
		if err := h.pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE datname=current_database() AND wait_event='advisory' AND cardinality(pg_blocking_pids(pid))>0)`).Scan(&waiting); err != nil {
			t.Fatal(err)
		}
		if waiting {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("removal did not reach the account lock")
		}
		time.Sleep(5 * time.Millisecond)
	}
	close(store.resume)
	resumed = true
	replaced := <-write
	check(replaced, 200)
	check(<-remove, 409)
	if public() != avatarURLOf(t, replaced) {
		t.Fatal("stale removal changed the new avatar")
	}
	evidence(2, 1)
}
