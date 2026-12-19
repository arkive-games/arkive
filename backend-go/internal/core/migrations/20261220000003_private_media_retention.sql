-- +goose Up
-- No timestamp is inferred for a pre-migration object. In particular,
-- expires_at on a retired manifest may just be its replacement time.
ALTER TABLE core.community_private_media
    ADD COLUMN first_uploaded_at timestamptz,
    ADD COLUMN collect_at timestamptz,
    ADD COLUMN removed_at timestamptz,
    ADD COLUMN cleanup_failures smallint NOT NULL DEFAULT 0;
ALTER TABLE core.community_media_manifests ADD COLUMN retired_at timestamptz;
ALTER TABLE core.community_media_write_leases
    ADD COLUMN first_uploaded_at timestamptz,
    ADD COLUMN collect_at timestamptz,
    ADD COLUMN cleanup_failures smallint NOT NULL DEFAULT 0;
CREATE INDEX community_private_media_due ON core.community_private_media(collect_at) WHERE collect_at IS NOT NULL;
CREATE INDEX community_private_lease_due ON core.community_media_write_leases(collect_at) WHERE collect_at IS NOT NULL;
CREATE TABLE core.community_volume_binding (singleton boolean PRIMARY KEY CHECK(singleton), volume_id uuid NOT NULL);

-- +goose StatementBegin
CREATE FUNCTION core.track_private_retirement() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.state='published' AND OLD.state!='published' THEN
        UPDATE core.community_private_media SET collect_at=NULL WHERE unit_id=NEW.unit_id AND revision=NEW.revision;
    ELSIF NEW.state='retired' AND OLD.state='published' THEN
        NEW.retired_at := clock_timestamp();
        UPDATE core.community_private_media SET collect_at=greatest(NEW.retired_at,first_uploaded_at+interval '168 hours')
        WHERE unit_id=NEW.unit_id AND revision=NEW.revision AND first_uploaded_at IS NOT NULL AND removed_at IS NULL;
    END IF;
    RETURN NEW;
END;
$$;
-- +goose StatementEnd
CREATE TRIGGER private_retirement BEFORE UPDATE OF state ON core.community_media_manifests
FOR EACH ROW EXECUTE FUNCTION core.track_private_retirement();
-- +goose Down
DROP TRIGGER private_retirement ON core.community_media_manifests;
DROP FUNCTION core.track_private_retirement();
DROP TABLE core.community_volume_binding;
ALTER TABLE core.community_media_write_leases DROP COLUMN first_uploaded_at, DROP COLUMN collect_at, DROP COLUMN cleanup_failures;
ALTER TABLE core.community_media_manifests DROP COLUMN retired_at;
ALTER TABLE core.community_private_media DROP COLUMN first_uploaded_at, DROP COLUMN collect_at, DROP COLUMN removed_at, DROP COLUMN cleanup_failures;
