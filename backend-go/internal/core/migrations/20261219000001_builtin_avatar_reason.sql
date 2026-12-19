-- +goose Up
ALTER TABLE core.content_units DROP CONSTRAINT content_units_review_reason_check,
    ADD CHECK (review_reason IN ('new','restricted','unverified','queued','restoration','builtin_avatar'));

-- +goose Down
-- Disable the feature flag for a runtime rollback. Do not erase audit history.
ALTER TABLE core.content_units DROP CONSTRAINT content_units_review_reason_check,
    ADD CHECK (review_reason IN ('new','restricted','unverified','queued','restoration'));
