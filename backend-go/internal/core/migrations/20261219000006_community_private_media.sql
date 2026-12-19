-- +goose Up
-- Bytes reside only on the private volume. The public read route checks the
-- active revision; knowledge of a media ID never authorizes a pending read.
CREATE TABLE core.community_media_manifests (
    unit_id uuid NOT NULL REFERENCES core.content_units(id),
    revision bigint NOT NULL CHECK (revision > 0),
    author_id uuid NOT NULL REFERENCES core.users(id),
    source_table text NOT NULL CHECK (source_table IN ('forum_posts','marker_comments')),
    source_id uuid NOT NULL,
    expected_count smallint NOT NULL CHECK (expected_count BETWEEN 0 AND 9),
    state text NOT NULL CHECK (state IN ('writing','staged','published','retired','expired')),
    expires_at timestamptz NOT NULL DEFAULT (now() + interval '7 days'),
    PRIMARY KEY (unit_id,revision)
);
CREATE UNIQUE INDEX community_media_public_head ON core.community_media_manifests(source_table,source_id) WHERE state='published';
CREATE INDEX community_media_expiry ON core.community_media_manifests(expires_at) WHERE state IN ('writing','staged','retired');
CREATE TABLE core.community_private_media (
    id uuid PRIMARY KEY,
    unit_id uuid NOT NULL,
    revision bigint NOT NULL,
    position smallint NOT NULL CHECK (position BETWEEN 0 AND 8),
    digest bytea NOT NULL CHECK (octet_length(digest)=32),
    mime text NOT NULL CHECK (mime IN ('image/png','image/jpeg','image/gif','image/webp')),
    UNIQUE(unit_id,revision,position),
    FOREIGN KEY(unit_id,revision) REFERENCES core.community_media_manifests(unit_id,revision) ON DELETE CASCADE
);
-- +goose Down
DROP TABLE core.community_private_media;
DROP TABLE core.community_media_manifests;
