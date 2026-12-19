-- +goose Up
ALTER TABLE core.profile_screenings DROP CONSTRAINT profile_screenings_outcome_check,
    ADD CHECK (outcome IN ('safe','review','incomplete','unavailable','manual','overloaded'));

-- +goose Down
-- Do not remove audit rows to make a down migration succeed.
ALTER TABLE core.profile_screenings DROP CONSTRAINT profile_screenings_outcome_check,
    ADD CHECK (outcome IN ('safe','review','incomplete','unavailable','manual'));
