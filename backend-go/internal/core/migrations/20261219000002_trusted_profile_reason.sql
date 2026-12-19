-- +goose Up
ALTER TABLE core.content_units DROP CONSTRAINT content_units_review_reason_check,
    ADD CHECK (review_reason IN ('new','restricted','unverified','queued','restoration','builtin_avatar','trusted'));

-- +goose Down
-- Roll back the runtime switch, not recorded publication history.
ALTER TABLE core.content_units DROP CONSTRAINT content_units_review_reason_check,
    ADD CHECK (review_reason IN ('new','restricted','unverified','queued','restoration','builtin_avatar'));
