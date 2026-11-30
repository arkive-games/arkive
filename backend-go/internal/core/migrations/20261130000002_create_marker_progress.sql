-- +goose Up
CREATE TABLE core.marker_progress (
    user_id uuid NOT NULL REFERENCES core.users(id) ON DELETE CASCADE,
    game text NOT NULL,
    map_key text NOT NULL CHECK (length(map_key) BETWEEN 1 AND 128),
    identity_version integer NOT NULL,
    marker_id text NOT NULL CHECK (length(marker_id) BETWEEN 1 AND 256),
    PRIMARY KEY (user_id, game, map_key, identity_version, marker_id)
);
-- +goose Down
DROP TABLE core.marker_progress;
