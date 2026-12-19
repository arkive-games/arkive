-- +goose Up
CREATE TABLE core.profile_screenings (
    unit_id uuid NOT NULL REFERENCES core.content_units(id),
    revision bigint NOT NULL,
    policy_version text NOT NULL,
    outcome text NOT NULL CHECK (outcome IN ('safe','review','incomplete','unavailable','manual')),
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (unit_id,revision)
);
-- +goose Down
-- An operational rollback keeps audit records and the upgraded schema.
DROP TABLE core.profile_screenings;
