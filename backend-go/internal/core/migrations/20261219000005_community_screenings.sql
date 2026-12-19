-- +goose Up
CREATE TABLE core.community_screenings (
    unit_id uuid NOT NULL REFERENCES core.content_units(id),
    revision bigint NOT NULL,
    policy_version text NOT NULL,
    outcome text NOT NULL CHECK (outcome IN ('pending','safe','review','incomplete','unavailable','manual','overloaded','stale')),
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (unit_id,revision)
);
-- +goose Down
DROP TABLE core.community_screenings;
