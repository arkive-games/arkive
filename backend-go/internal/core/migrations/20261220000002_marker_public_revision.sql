-- +goose Up
-- Pending edits do not modify the public source. Count publication events,
-- including image-only replacements, but never likes or visibility toggles.
ALTER TABLE core.marker_comments
    ADD COLUMN public_revision bigint NOT NULL DEFAULT 1 CHECK (public_revision > 0);

-- +goose StatementBegin
CREATE FUNCTION core.advance_marker_public_revision() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.publication_status = 'published' THEN
        NEW.public_revision := OLD.public_revision + 1;
    END IF;
    RETURN NEW;
END;
$$;
-- +goose StatementEnd

CREATE TRIGGER marker_public_revision
BEFORE UPDATE OF body, publication_status ON core.marker_comments
FOR EACH ROW EXECUTE FUNCTION core.advance_marker_public_revision();

-- +goose Down
DROP TRIGGER marker_public_revision ON core.marker_comments;
DROP FUNCTION core.advance_marker_public_revision();
ALTER TABLE core.marker_comments DROP COLUMN public_revision;
