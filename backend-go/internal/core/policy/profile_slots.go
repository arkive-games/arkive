package policy

import (
	"context"
	"encoding/json"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/arkive-games/arkive/backend-go/internal/platform/apierr"
)

// Only the exact server-generated shapes have a single independently writable field.
// Unrecognized and mixed history must never be treated as an empty slot.
const profileFieldSQL = `CASE WHEN author_id=source_id AND content_type='profile' AND COALESCE(scope_game,'')='' AND body='' AND media='[]'::jsonb THEN
 CASE WHEN title='Public profile update' AND jsonb_typeof(fields->'name')='string' AND fields-'name'='{}'::jsonb THEN 'name'
 WHEN title IN ('Public avatar update','Preset avatar update','Reset avatar') AND jsonb_typeof(fields->'avatarKey')='string' AND fields-'avatarKey'='{}'::jsonb THEN 'avatarKey' END END`

func profileConflict() error {
	return apierr.New(apierr.Integrity, "conflicting profile revision; reload before continuing")
}

func profileSnapshot(ctx context.Context, tx pgx.Tx, user uuid.UUID, field string) (json.RawMessage, error) {
	var value string
	err := tx.QueryRow(ctx, `SELECT CASE WHEN $2='name' THEN name ELSE COALESCE(avatar_key,'') END FROM core.users WHERE id=$1 FOR UPDATE`, user, field).Scan(&value)
	if err != nil {
		return nil, err
	}
	return json.Marshal(map[string]string{field: value})
}

func lockProfile(ctx context.Context, tx pgx.Tx, user uuid.UUID) error {
	_, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1,0))`, "users:"+user.String())
	return err
}

// Discover the immutable source before locking the unit (same order as submission).
func lockUnitProfile(ctx context.Context, tx pgx.Tx, unit uuid.UUID) error {
	_, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended('users:'||source_id::text,0))
	  FROM core.content_units WHERE id=$1 AND source_table='users'`, unit)
	return err
}

func profilePending(ctx context.Context, tx pgx.Tx, user uuid.UUID, field string) ([]uuid.UUID, error) {
	rows, err := tx.Query(ctx, `SELECT id,COALESCE(`+profileFieldSQL+`,'') FROM core.content_units
	  WHERE source_table='users' AND source_id=$1 AND state='pending' ORDER BY revision DESC FOR UPDATE`, user)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var ids []uuid.UUID
	for rows.Next() {
		var id uuid.UUID
		var slot string
		if err := rows.Scan(&id, &slot); err != nil {
			return nil, err
		}
		if slot == "" {
			return nil, profileConflict()
		}
		if slot == field {
			ids = append(ids, id)
		}
	}
	return ids, rows.Err()
}

func withdrawProfile(ctx context.Context, tx pgx.Tx, ids []uuid.UUID) error {
	if len(ids) == 0 {
		return nil
	}
	_, err := tx.Exec(ctx, `UPDATE core.content_units SET state='withdrawn',updated_at=now() WHERE id=ANY($1::uuid[]) AND state='pending'`, ids)
	return err
}

func candidateField(c Candidate) (string, error) {
	var fields map[string]string
	if json.Unmarshal(c.Fields, &fields) != nil || len(fields) != 1 || c.Body != "" || len(c.Media) > 0 && string(c.Media) != "[]" {
		return "", profileConflict()
	}
	if _, ok := fields["name"]; ok && c.Title == "Public profile update" {
		return "name", nil
	}
	if _, ok := fields["avatarKey"]; ok && (c.Title == "Public avatar update" || c.Title == "Preset avatar update" || c.Title == "Reset avatar") {
		return "avatarKey", nil
	}
	return "", profileConflict()
}

// A newer change to a different field does not supersede this unit.
func profileSuperseded(ctx context.Context, tx pgx.Tx, user, unit uuid.UUID, revision int64) (bool, error) {
	var field string
	if err := tx.QueryRow(ctx, `SELECT COALESCE(`+profileFieldSQL+`,'') FROM core.content_units WHERE id=$1`, unit).Scan(&field); err != nil {
		return false, err
	}
	if field == "" {
		return false, profileConflict()
	}
	var unknown, newer bool
	err := tx.QueryRow(ctx, `SELECT COALESCE(bool_or(slot IS NULL),false),COALESCE(bool_or(slot=$3 AND revision>$2),false) FROM
	 (SELECT revision,`+profileFieldSQL+` AS slot FROM core.content_units WHERE source_table='users' AND source_id=$1 AND (revision>$2 OR state='pending')) u`, user, revision, field).Scan(&unknown, &newer)
	if err == nil && unknown {
		return false, profileConflict()
	}
	return newer, err
}

// Protect manual history across a flag rollback or a later trust grant. The
// public write and its revision fence must commit or roll back together.
func (s *Service) TrackTrustedProfileTx(ctx context.Context, tx pgx.Tx, user uuid.UUID, title, field, value string) error {
	if err := lockProfile(ctx, tx, user); err != nil {
		return err
	}
	old, err := profileSnapshot(ctx, tx, user, field)
	if err != nil {
		return err
	}
	elig, err := readEligibility(ctx, tx, user)
	if err != nil {
		return err
	}
	if !elig.Active || elig.RequiresReview() {
		return profileConflict()
	}
	ids, err := profilePending(ctx, tx, user, field)
	if err != nil {
		return err
	}
	var tracked bool
	var rev int64
	if err = tx.QueryRow(ctx, `SELECT COALESCE(bool_or(fields ? $2),false),COALESCE(max(revision),0)+1 FROM core.content_units WHERE source_table='users' AND source_id=$1`, user, field).Scan(&tracked, &rev); err != nil {
		return err
	}
	if !tracked {
		return nil
	}
	if err = withdrawProfile(ctx, tx, ids); err != nil {
		return err
	}
	fields, _ := json.Marshal(map[string]string{field: value})
	if len(ids) == 0 && string(fields) == string(old) {
		var alreadyCurrent bool
		if err = tx.QueryRow(ctx, `SELECT state='published' AND fields=$3::jsonb FROM core.content_units WHERE source_table='users' AND source_id=$1 AND fields ? $2 ORDER BY revision DESC LIMIT 1`, user, field, fields).Scan(&alreadyCurrent); err != nil {
			return err
		}
		if alreadyCurrent {
			return nil
		}
	}
	unit, err := s.createUnit(ctx, tx, user, "profile", "users", "", &user, rev, "trusted", Candidate{Title: title, Fields: fields}, old)
	if err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `UPDATE core.content_units SET state='published',published_at=now() WHERE id=$1`, unit)
	return err
}
