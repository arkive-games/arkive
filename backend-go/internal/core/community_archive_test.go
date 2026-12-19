package core_test

import (
	"bytes"
	"context"
	"errors"
	"testing"

	"github.com/arkive-games/arkive/backend-go/internal/core"
	"github.com/arkive-games/arkive/backend-go/internal/core/privatemedia"
	"github.com/arkive-games/arkive/backend-go/internal/core/uploads"
	"github.com/google/uuid"
)

// This isolated double never shares the public blob store or exposes URLs.
type archiveFixture map[privatemedia.Ref][]byte

func (s archiveFixture) Available() bool { return s != nil }
func (s archiveFixture) Put(_ context.Context, r privatemedia.Ref, b []byte) error {
	s[r] = bytes.Clone(b)
	return nil
}
func (s archiveFixture) Read(_ context.Context, r privatemedia.Ref) ([]byte, error) {
	b, ok := s[r]
	if !ok {
		return nil, privatemedia.ErrUnavailable
	}
	return bytes.Clone(b), nil
}
func (s archiveFixture) Discard(_ context.Context, r privatemedia.Ref) error {
	delete(s, r)
	return nil
}

func TestCommunityArchive(t *testing.T) {
	for _, table := range []string{"forum_posts", "marker_comments"} {
		t.Run(table, func(t *testing.T) {
			store := archiveFixture{}
			h := newHarnessWith(t, nil, nil, core.WithPrivateMedia(store))
			ctx := t.Context()
			token := h.registerAndLogin("author", "author@example.test", "synthetic-password")
			var source, owner uuid.UUID
			if err := h.pool.QueryRow(ctx, `SELECT id FROM core.users WHERE name='author'`).Scan(&owner); err != nil {
				t.Fatal(err)
			}
			kind := "forum"
			if table == "forum_posts" {
				no := h.mustCreatePost(token, simplePost())
				if err := h.pool.QueryRow(ctx, `SELECT id FROM core.forum_posts WHERE post_no=$1`, no).Scan(&source); err != nil {
					t.Fatal(err)
				}
			} else {
				kind = "map"
				row := h.mustCommentOnMarker(token, withTarget(map[string]any{"body": "Synthetic marker"}))
				source = uuid.MustParse(row["id"].(string))
			}
			unit := uuid.New()
			if _, err := h.pool.Exec(ctx, `INSERT INTO core.content_units(id,author_id,source_table,source_id,content_type,review_reason) VALUES($1,$2,$3,$4,$5,'queued')`, unit, owner, table, source, kind); err != nil {
				t.Fatal(err)
			}
			a := privatemedia.Archive{Pool: h.pool, Store: store}
			var files []uploads.Prepared
			for i := range 2 {
				im, err := uploads.PrepareCommunityImage(bytes.NewReader(pngFixture(t, 64, 64, i+1)))
				if err != nil {
					t.Fatal(err)
				}
				files = append(files, im)
			}
			ids := []uuid.UUID{uuid.New(), uuid.New()}
			tx, err := h.pool.Begin(ctx)
			if err != nil {
				t.Fatal(err)
			}
			entries, err := a.Reserve(ctx, tx, owner, unit, 1, ids, files)
			if err != nil {
				tx.Rollback(ctx)
				t.Fatal(err)
			}
			if err = tx.Commit(ctx); err != nil {
				t.Fatal(err)
			}
			if err = a.Fill(ctx, entries, files); err != nil {
				t.Fatal(err)
			}
			checkClosed := func() {
				t.Helper()
				for _, id := range ids {
					r := h.do("GET", "/community/media/"+id.String(), nil)
					if r.status != 404 || r.header.Get("Cache-Control") != "private, no-store" {
						t.Fatalf("private read: %d", r.status)
					}
					if _, _, e := a.Public(ctx, id); e == nil {
						t.Fatal("unpublished media readable")
					}
				}
			}
			checkClosed()
			publish := func() error {
				tx, e := h.pool.Begin(ctx)
				if e != nil {
					return e
				}
				defer tx.Rollback(ctx)
				if e = a.Activate(ctx, tx, unit, 1); e != nil {
					return e
				}
				if _, e = tx.Exec(ctx, `UPDATE core.content_units SET state='published' WHERE id=$1`, unit); e != nil {
					return e
				}
				return tx.Commit(ctx)
			}
			delete(store, entries[1].Ref)
			if e := publish(); !errors.Is(e, privatemedia.ErrUnavailable) {
				t.Fatalf("missing file: %v", e)
			}
			checkClosed()
			store[entries[1].Ref] = files[1].Bytes
			if err = publish(); err != nil {
				t.Fatal(err)
			}
			for i, id := range ids {
				r := h.do("GET", "/community/media/"+id.String(), nil)
				if r.status != 200 || r.header.Get("Content-Type") != files[i].MIME || !bytes.Equal(r.body, files[i].Bytes) {
					t.Fatalf("public read %d: %d", i, r.status)
				}
				b, m, e := a.Public(ctx, id)
				if e != nil || m != files[i].MIME || !bytes.Equal(b, files[i].Bytes) {
					t.Fatalf("published slot %d: %v", i, e)
				}
			}
			if _, err = h.pool.Exec(ctx, `UPDATE core.content_units SET state='withdrawn' WHERE id=$1`, unit); err != nil {
				t.Fatal(err)
			}
			checkClosed()
			if _, err = h.pool.Exec(ctx, `UPDATE core.community_media_manifests SET state='retired',expires_at=now() WHERE unit_id=$1`, unit); err != nil {
				t.Fatal(err)
			}
			if ok, e := a.ExpireOne(ctx); e != nil || ok || len(store) != 2 {
				t.Fatalf("early retirement erased a protected object: %v %v, %d objects", ok, e, len(store))
			}
			if ok, e := a.ExpireOne(ctx); e != nil || ok {
				t.Fatalf("repeat expiry: %v %v", ok, e)
			}
		})
	}
}
