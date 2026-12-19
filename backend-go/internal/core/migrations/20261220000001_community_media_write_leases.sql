-- +goose Up
-- A failed or interrupted edit must not become the current content revision.
-- Before a private write, retain only what is needed to remove that exact
-- object. A successful admission consumes the leases in the source transaction.
CREATE TABLE core.community_media_write_leases (
    unit_id uuid NOT NULL,
    revision bigint NOT NULL CHECK (revision > 0),
    author_id uuid NOT NULL,
    position smallint NOT NULL CHECK (position BETWEEN 0 AND 8),
    digest bytea NOT NULL CHECK (octet_length(digest)=32),
    expires_at timestamptz NOT NULL DEFAULT (now() + interval '5 minutes'),
    PRIMARY KEY(unit_id, revision, position)
);
CREATE INDEX community_media_write_leases_expiry ON core.community_media_write_leases(expires_at);

-- +goose Down
DROP TABLE core.community_media_write_leases;
