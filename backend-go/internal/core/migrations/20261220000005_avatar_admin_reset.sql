-- +goose Up
ALTER TABLE core.content_units DROP CONSTRAINT content_units_review_reason_check,
    ADD CHECK (review_reason IN ('new','restricted','unverified','queued','restoration','builtin_avatar','trusted','admin_takedown'));

-- +goose Down
-- A live admin audit cannot be relabelled as a voluntary reset for rollback.
ALTER TABLE core.content_units DROP CONSTRAINT content_units_review_reason_check,
    ADD CHECK (review_reason IN ('new','restricted','unverified','queued','restoration','builtin_avatar','trusted'));
