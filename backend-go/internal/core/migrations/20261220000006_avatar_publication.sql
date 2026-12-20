-- +goose Up
ALTER TABLE core.content_units DROP CONSTRAINT content_units_review_reason_check,
 ADD CHECK(review_reason IN ('new','restricted','unverified','queued','restoration','builtin_avatar','trusted','admin_takedown','avatar_direct'));

-- A new takedown always records whether the original object was verified.
-- A null name is not evidence of an image match.
CREATE TABLE core.avatar_takedown_evidence (
 reset_id uuid PRIMARY KEY REFERENCES core.content_units(id),
 decision_id uuid REFERENCES core.moderation_decisions(id),
 object_name text,
 content_wide boolean NOT NULL DEFAULT false,
 CHECK (NOT content_wide OR object_name IS NOT NULL)
);
CREATE INDEX avatar_takedown_name ON core.avatar_takedown_evidence(object_name);
-- A serializable legacy reviewer must abort if its snapshot predates a
-- concurrent content-wide ruling. Readers share the row; only rulings bump it.
CREATE TABLE core.avatar_ruling_epoch (singleton boolean PRIMARY KEY CHECK(singleton), version bigint NOT NULL);
INSERT INTO core.avatar_ruling_epoch VALUES(true,0);
CREATE TABLE core.avatar_disposition_releases (
 disposition_id uuid PRIMARY KEY,
 actor_id uuid NOT NULL REFERENCES core.users(id),
 reason text NOT NULL,
 released_at timestamptz NOT NULL DEFAULT now()
);

-- Old administrator resets with a byte-verified approval and a matching
-- hide decision are evidence. Voluntary resets and unbound legacy records
-- with no trustworthy image witness are not. No account or image backfill.
CREATE VIEW core.avatar_dispositions AS
 SELECT r.id AS id,r.author_id AS owner_id,x.object_name,x.content_wide,x.decision_id
 FROM core.avatar_takedown_evidence x JOIN core.content_units r ON r.id=x.reset_id
 WHERE x.object_name IS NOT NULL
 UNION ALL
 SELECT r.id,r.author_id,split_part(g.avatar_key,'/',4),false,d.id
 FROM core.content_units r JOIN core.avatar_approvals g ON g.owner_id=r.author_id AND g.avatar_key=r.previous_public->>'avatarKey'
 JOIN core.moderation_decisions d ON d.unit_id=COALESCE(g.reused_unit,g.original_unit)
 AND d.decision='hide' AND d.created_at=r.created_at AND d.reason='Administrator removed the current avatar.'
 WHERE r.review_reason='admin_takedown' AND r.source_table='users' AND r.source_id=r.author_id
 AND NOT EXISTS(SELECT 1 FROM core.avatar_takedown_evidence x WHERE x.reset_id=r.id);

-- +goose StatementBegin
CREATE FUNCTION core.avatar_disallowed(who uuid, object_key text) RETURNS boolean
LANGUAGE sql STABLE AS $$
 SELECT EXISTS(SELECT 1 FROM core.avatar_dispositions a
 WHERE a.object_name=split_part(object_key,'/',4) AND (a.content_wide OR a.owner_id=who)
 AND NOT EXISTS(SELECT 1 FROM core.avatar_disposition_releases r WHERE r.disposition_id=a.id)
 AND NOT EXISTS(SELECT 1 FROM core.moderation_cases c WHERE c.kind='appeals'
 AND c.original_decision_id=a.decision_id AND c.state='overturned'))
$$;
-- +goose StatementEnd

-- A legacy violation can prevent automatic re-publication by its owner;
-- it cannot establish content-wide scope. A rejected upload needs its
-- original bytes checked before writing the incoming object. An upheld
-- report tied to a human grant already has a byte witness. A newer human
-- approval of the exact object is independent of the older proceeding.
CREATE VIEW core.avatar_review_holds AS
 SELECT d.id,c.author_id AS owner_id,c.fields->>'avatarKey' AS object_key,c.revision,true AS needs_original
 FROM core.moderation_decisions d JOIN core.content_units c ON c.id=d.unit_id AND c.revision=d.expected_revision
 JOIN core.moderation_violations v ON v.unit_id=c.id AND v.user_id=c.author_id AND v.created_at=d.created_at
 AND v.severity=d.classification AND v.evidence=d.evidence AND v.overturned_at IS NULL
 WHERE d.decision='reject' AND c.source_table='users' AND c.source_id=c.author_id AND c.content_type='profile'
 AND c.title='Public avatar update' AND c.fields-'avatarKey'='{}'::jsonb AND c.state='rejected'
 UNION ALL
 SELECT m.id,g.owner_id,g.avatar_key,c.revision,false
 FROM core.moderation_cases m JOIN core.avatar_approvals g ON m.unit_id IN (g.original_unit,g.reused_unit)
 JOIN core.content_units c ON c.id=m.unit_id
 WHERE m.kind='reports' AND m.state='upheld' AND g.revoked_at IS NOT NULL;

-- +goose Down
DROP VIEW core.avatar_review_holds;
DROP FUNCTION core.avatar_disallowed(uuid,text);
DROP VIEW core.avatar_dispositions;
DROP TABLE core.avatar_disposition_releases,core.avatar_takedown_evidence,core.avatar_ruling_epoch;
ALTER TABLE core.content_units DROP CONSTRAINT content_units_review_reason_check,
 ADD CHECK(review_reason IN ('new','restricted','unverified','queued','restoration','builtin_avatar','trusted','admin_takedown'));
