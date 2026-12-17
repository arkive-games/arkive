-- +goose Up
-- Register ArcheAge Chronicles for shared platform links and future game data.
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION core.game_keys() RETURNS text[]
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$ SELECT ARRAY['aion2', 'gmzz', 'palworld', 'vrising', 'sts2', 'ro3', 'pbz', 'oss', 'archeage'] $$;
-- +goose StatementEnd

-- Forward-only: removing a key requires auditing all game-scoped data.
