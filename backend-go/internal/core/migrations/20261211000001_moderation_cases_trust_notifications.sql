-- +goose Up

-- Unified moderation cases (reports and appeals), revisioned trust governance
-- with audit trail, and moderation outcome notification references.

-- +goose StatementBegin
ALTER TABLE core.moderation_trust
    ADD COLUMN revision bigint NOT NULL DEFAULT 1 CHECK (revision > 0);
-- +goose StatementEnd

-- +goose StatementBegin
CREATE TABLE core.moderation_cases (
    id                   uuid PRIMARY KEY,
    kind                 text NOT NULL CHECK (kind IN ('reports', 'appeals')),
    unit_id              uuid NOT NULL REFERENCES core.content_units(id) ON DELETE CASCADE,
    original_decision_id uuid REFERENCES core.moderation_decisions(id) ON DELETE SET NULL,
    reporter_id          uuid NOT NULL REFERENCES core.users(id) ON DELETE CASCADE,
    state                text NOT NULL DEFAULT 'open' CHECK (state IN ('open', 'upheld', 'dismissed', 'overturned')),
    revision             bigint NOT NULL DEFAULT 1 CHECK (revision > 0),
    reason               text NOT NULL,
    evidence             text NOT NULL DEFAULT '',
    appeal_deadline      timestamptz,
    resolved_by          uuid REFERENCES core.users(id),
    resolved_at          timestamptz,
    resolution_reason    text NOT NULL DEFAULT '',
    self_reassessment    boolean NOT NULL DEFAULT false,
    created_at           timestamptz NOT NULL DEFAULT now(),
    updated_at           timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX moderation_cases_one_appeal_per_decision
    ON core.moderation_cases (original_decision_id)
    WHERE kind = 'appeals' AND original_decision_id IS NOT NULL;
CREATE INDEX moderation_cases_queue_idx
    ON core.moderation_cases (kind, state, created_at, id);
CREATE INDEX moderation_cases_unit_idx
    ON core.moderation_cases (unit_id, created_at DESC);
-- +goose StatementEnd

-- +goose StatementBegin
CREATE TABLE core.moderation_trust_audit (
    id         uuid PRIMARY KEY,
    user_id    uuid NOT NULL REFERENCES core.users(id) ON DELETE CASCADE,
    actor_id   uuid NOT NULL REFERENCES core.users(id),
    action     text NOT NULL CHECK (action IN ('grant', 'restrict', 'restore')),
    old_tier   text NOT NULL CHECK (old_tier IN ('new', 'trusted', 'restricted')),
    new_tier   text NOT NULL CHECK (new_tier IN ('new', 'trusted', 'restricted')),
    reason     text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX moderation_trust_audit_user_idx
    ON core.moderation_trust_audit (user_id, created_at DESC);
-- +goose StatementEnd

-- +goose StatementBegin
ALTER TABLE core.notifications
    ADD COLUMN moderation_unit_id uuid REFERENCES core.content_units(id) ON DELETE SET NULL,
    ADD COLUMN moderation_case_id uuid REFERENCES core.moderation_cases(id) ON DELETE SET NULL;
CREATE INDEX notifications_moderation_case_idx
    ON core.notifications (moderation_case_id)
    WHERE moderation_case_id IS NOT NULL;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DROP INDEX IF EXISTS core.notifications_moderation_case_idx;
ALTER TABLE core.notifications
    DROP COLUMN IF EXISTS moderation_case_id,
    DROP COLUMN IF EXISTS moderation_unit_id;
DROP TABLE IF EXISTS core.moderation_trust_audit;
DROP TABLE IF EXISTS core.moderation_cases;
ALTER TABLE core.moderation_trust DROP COLUMN IF EXISTS revision;
-- +goose StatementEnd
