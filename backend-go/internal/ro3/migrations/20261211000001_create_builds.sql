-- +goose Up
-- Cloud-saved RO3 builds with private owner drafts, moderated public snapshots,
-- retry-safe creates, and per-account bookmarks.
--
-- owner_id and user_id reference core.users logically without cross-schema
-- foreign keys, preserving per-module schema isolation.

-- +goose StatementBegin
CREATE SCHEMA IF NOT EXISTS ro3;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE TABLE ro3.builds (
    id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    public_id          text NOT NULL UNIQUE,
    owner_id           uuid NOT NULL,
    create_request_id  text NOT NULL,
    schema_version     integer NOT NULL,
    revision           bigint NOT NULL DEFAULT 1,

    title              text NOT NULL,
    summary            text NOT NULL DEFAULT '',
    job_id             integer NOT NULL,
    root_id            integer NOT NULL DEFAULT 0,
    branch_id          integer NOT NULL,
    data               jsonb NOT NULL,

    publication_state  text NOT NULL DEFAULT 'private',
    pending_revision   bigint,
    published_revision bigint,
    published_title    text,
    published_summary  text,
    published_job_id   integer,
    published_root_id  integer,
    published_branch_id integer,
    published_data     jsonb,
    published_at       timestamptz,

    created_at         timestamptz NOT NULL DEFAULT now(),
    updated_at         timestamptz NOT NULL DEFAULT now(),

    UNIQUE (owner_id, create_request_id),
    CONSTRAINT ro3_builds_schema_version CHECK (schema_version = 2),
    CONSTRAINT ro3_builds_revision CHECK (revision > 0),
    CONSTRAINT ro3_builds_title_length CHECK (char_length(title) BETWEEN 1 AND 60),
    CONSTRAINT ro3_builds_summary_length CHECK (char_length(summary) <= 500),
    CONSTRAINT ro3_builds_data_object CHECK (jsonb_typeof(data) = 'object'),
    CONSTRAINT ro3_builds_published_data_object CHECK (published_data IS NULL OR jsonb_typeof(published_data) = 'object'),
    CONSTRAINT ro3_builds_publication_state CHECK (publication_state IN ('private', 'pending', 'published', 'rejected'))
);
-- +goose StatementEnd

CREATE INDEX ro3_builds_owner_idx ON ro3.builds (owner_id, updated_at DESC, id);
CREATE INDEX ro3_builds_public_idx ON ro3.builds (published_at DESC, id)
    WHERE published_revision IS NOT NULL;
CREATE INDEX ro3_builds_public_filter_idx ON ro3.builds (published_root_id, published_branch_id, published_at DESC)
    WHERE published_revision IS NOT NULL;

-- +goose StatementBegin
CREATE TABLE ro3.build_favorites (
    user_id    uuid NOT NULL,
    build_id   uuid NOT NULL REFERENCES ro3.builds(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, build_id)
);
-- +goose StatementEnd

CREATE INDEX ro3_build_favorites_user_idx ON ro3.build_favorites (user_id, created_at DESC);

-- +goose Down
DROP TABLE IF EXISTS ro3.build_favorites;
DROP TABLE IF EXISTS ro3.builds;
