-- +goose Up
CREATE TABLE core.avatar_approvals (
    decision_id uuid PRIMARY KEY REFERENCES core.moderation_decisions(id),
    original_unit uuid NOT NULL UNIQUE REFERENCES core.content_units(id),
    owner_id uuid NOT NULL REFERENCES core.users(id),
    avatar_key text NOT NULL,
    reused_unit uuid UNIQUE REFERENCES core.content_units(id),
    revoked_at timestamptz,
    case_epoch bigint NOT NULL DEFAULT 0
);
CREATE INDEX avatar_approval_owner_key ON core.avatar_approvals(owner_id,avatar_key);
CREATE TABLE core.current_avatar_approval (
    owner_id uuid PRIMARY KEY REFERENCES core.users(id),
    decision_id uuid NOT NULL REFERENCES core.avatar_approvals(decision_id)
);

-- Every writer, including older binaries and same-key independent decisions,
-- detaches the previous provenance. Only the granting transaction can rebind.
-- +goose StatementBegin
CREATE FUNCTION core.detach_avatar_approval() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM core.current_avatar_approval WHERE owner_id=NEW.id;
    RETURN NEW;
END $$;
-- +goose StatementEnd
CREATE TRIGGER detach_avatar_approval AFTER UPDATE OF avatar_key ON core.users
FOR EACH ROW EXECUTE FUNCTION core.detach_avatar_approval();

-- Updating the grant serializes reports with consumption, including a report
-- opened while a serializable screening transaction has an older snapshot.
-- +goose StatementBegin
CREATE FUNCTION core.avatar_report_fence() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.kind='reports' THEN
        UPDATE core.avatar_approvals SET case_epoch=case_epoch+1,
            revoked_at=CASE WHEN NEW.state='upheld' THEN COALESCE(revoked_at,clock_timestamp()) ELSE revoked_at END
        WHERE original_unit=NEW.unit_id OR reused_unit=NEW.unit_id;
    END IF;
    RETURN NEW;
END $$;
-- +goose StatementEnd
CREATE TRIGGER avatar_report_fence AFTER INSERT OR UPDATE OF state ON core.moderation_cases
FOR EACH ROW EXECUTE FUNCTION core.avatar_report_fence();
-- +goose StatementBegin
CREATE FUNCTION core.invalidate_avatar_unit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF OLD.state='published' AND (NEW.state<>'published' OR NEW.revision<>OLD.revision OR NEW.fields<>OLD.fields) THEN
        UPDATE core.avatar_approvals SET revoked_at=clock_timestamp()
        WHERE revoked_at IS NULL AND (original_unit=OLD.id OR reused_unit=OLD.id);
    END IF;
    RETURN NEW;
END $$;
-- +goose StatementEnd
CREATE TRIGGER invalidate_avatar_unit AFTER UPDATE OF state,revision,fields ON core.content_units
FOR EACH ROW EXECUTE FUNCTION core.invalidate_avatar_unit();
-- +goose StatementBegin
CREATE FUNCTION core.invalidate_avatar_decision() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    UPDATE core.avatar_approvals SET revoked_at=clock_timestamp()
    WHERE revoked_at IS NULL AND (original_unit=NEW.unit_id OR reused_unit=NEW.unit_id);
    RETURN NEW;
END $$;
-- +goose StatementEnd
CREATE TRIGGER invalidate_avatar_decision AFTER INSERT ON core.moderation_decisions
FOR EACH ROW WHEN (NEW.decision IN ('hide','reject')) EXECUTE FUNCTION core.invalidate_avatar_decision();
-- +goose StatementBegin
CREATE FUNCTION core.remove_dependent_avatar() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.revoked_at IS NOT NULL AND OLD.revoked_at IS NULL THEN
        UPDATE core.users u SET avatar_key=NULL FROM core.current_avatar_approval cur
        WHERE u.id=NEW.owner_id AND u.avatar_key=NEW.avatar_key
          AND cur.owner_id=u.id AND cur.decision_id=NEW.decision_id;
    END IF;
    RETURN NEW;
END $$;
-- +goose StatementEnd
CREATE TRIGGER remove_dependent_avatar AFTER UPDATE OF revoked_at ON core.avatar_approvals
FOR EACH ROW EXECUTE FUNCTION core.remove_dependent_avatar();

-- +goose Down
DROP TRIGGER invalidate_avatar_decision ON core.moderation_decisions;
DROP FUNCTION core.invalidate_avatar_decision();
DROP TRIGGER remove_dependent_avatar ON core.avatar_approvals;
DROP TRIGGER invalidate_avatar_unit ON core.content_units;
DROP TRIGGER avatar_report_fence ON core.moderation_cases;
DROP TRIGGER detach_avatar_approval ON core.users;
DROP FUNCTION core.remove_dependent_avatar(),core.invalidate_avatar_unit(),core.avatar_report_fence(),core.detach_avatar_approval();
DROP TABLE core.current_avatar_approval,core.avatar_approvals;
