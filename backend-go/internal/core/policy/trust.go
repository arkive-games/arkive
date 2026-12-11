package policy

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/arkive-games/arkive/backend-go/internal/core/auth"
	"github.com/arkive-games/arkive/backend-go/internal/platform/apierr"
)

// TrustRecord is a site-administrator governance view of an account's global
// publication trust state, violations, holds, and audit history.
type TrustRecord struct {
	ID                 uuid.UUID     `json:"id"`
	Revision           int64         `json:"revision"`
	Author             AuthorSummary `json:"author"`
	OrdinaryViolations int           `json:"ordinaryViolations"`
	SeriousViolations  int           `json:"seriousViolations"`
	HoldReason         string        `json:"holdReason,omitempty"`
	RecoveryAt         *time.Time    `json:"recoveryAt,omitempty"`
	AllowedActions     []string      `json:"allowedActions"`
	Audit              []AuditEntry  `json:"audit"`
}

// TrustListResult is a paginated list of trust records.
type TrustListResult struct {
	Count   int64
	Records []TrustRecord
}

func allowedTrustActions(e Eligibility, holdReason string) []string {
	actions := []string{}
	hasHold := strings.TrimSpace(holdReason) != ""
	if e.Tier == TierRestricted {
		if e.Active && e.EmailVerified && e.CleanHistory {
			actions = append(actions, "restore")
		}
		return actions
	}
	if e.Tier == TierNew {
		if e.Active && e.EmailVerified && e.CleanHistory && !hasHold {
			actions = append(actions, "grant")
		}
		actions = append(actions, "restrict")
		return actions
	}
	// TierTrusted
	actions = append(actions, "restrict")
	return actions
}

// ListTrust returns accounts managed under the global trust ledger, oldest
// updated first. Caller must be verified as a site administrator by the handler.
func (s *Service) ListTrust(ctx context.Context, page, pageSize int) (TrustListResult, error) {
	if page < 1 {
		page = 1
	}
	if pageSize < 1 || pageSize > 100 {
		pageSize = 20
	}
	var count int64
	if err := s.pool.QueryRow(ctx, `SELECT count(*) FROM core.users`).Scan(&count); err != nil {
		return TrustListResult{}, fmt.Errorf("count trust accounts: %w", err)
	}
	rows, err := s.pool.Query(ctx, `
		SELECT u.id
		FROM core.users u
		LEFT JOIN core.moderation_trust t ON t.user_id = u.id
		ORDER BY COALESCE(t.updated_at, u.created_at) ASC, u.id ASC
		LIMIT $1 OFFSET $2`, pageSize, (page-1)*pageSize)
	if err != nil {
		return TrustListResult{}, fmt.Errorf("list trust accounts: %w", err)
	}
	defer rows.Close()
	ids := []uuid.UUID{}
	for rows.Next() {
		var id uuid.UUID
		if err := rows.Scan(&id); err != nil {
			return TrustListResult{}, fmt.Errorf("scan trust account id: %w", err)
		}
		ids = append(ids, id)
	}
	if err := rows.Err(); err != nil {
		return TrustListResult{}, fmt.Errorf("iterate trust accounts: %w", err)
	}
	records := make([]TrustRecord, 0, len(ids))
	for _, id := range ids {
		rec, err := s.loadTrustRecord(ctx, id)
		if err != nil {
			return TrustListResult{}, err
		}
		records = append(records, rec)
	}
	return TrustListResult{Count: count, Records: records}, nil
}

func (s *Service) loadTrustRecord(ctx context.Context, userID uuid.UUID) (TrustRecord, error) {
	var name string
	var revision int64
	var holdReason *string
	var restrictedUntil *time.Time
	err := s.pool.QueryRow(ctx, `
		SELECT u.name, COALESCE(t.revision, 1), t.administrator_hold, t.restricted_until
		FROM core.users u
		LEFT JOIN core.moderation_trust t ON t.user_id = u.id
		WHERE u.id = $1`, userID).Scan(&name, &revision, &holdReason, &restrictedUntil)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return TrustRecord{}, apierr.New(apierr.UserNotFound, "no such user")
		}
		return TrustRecord{}, fmt.Errorf("load trust record: %w", err)
	}
	e, err := s.Eligibility(ctx, userID)
	if err != nil {
		return TrustRecord{}, err
	}
	audit, err := s.loadTrustAudit(ctx, userID)
	if err != nil {
		return TrustRecord{}, err
	}
	hold := ""
	if holdReason != nil {
		hold = *holdReason
	}
	return TrustRecord{
		ID:       userID,
		Revision: revision,
		Author: AuthorSummary{
			ID:                  userID,
			Name:                name,
			Tier:                e.Tier,
			EmailVerified:       e.EmailVerified,
			AccountAgeHours:     int(e.AccountAge / time.Hour),
			QualifyingApprovals: e.QualifyingApprovals,
			CleanHistory:        e.CleanHistory,
		},
		OrdinaryViolations: e.OrdinaryViolations,
		SeriousViolations:  e.SeriousViolations,
		HoldReason:         hold,
		RecoveryAt:         restrictedUntil,
		AllowedActions:     allowedTrustActions(e, hold),
		Audit:              audit,
	}, nil
}

func (s *Service) loadTrustAudit(ctx context.Context, userID uuid.UUID) ([]AuditEntry, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT COALESCE(u.name, 'administrator'), a.created_at, a.action, a.reason
		FROM core.moderation_trust_audit a
		LEFT JOIN core.users u ON u.id = a.actor_id
		WHERE a.user_id = $1
		ORDER BY a.created_at ASC, a.id ASC`, userID)
	if err != nil {
		return nil, fmt.Errorf("load trust audit: %w", err)
	}
	defer rows.Close()
	out := []AuditEntry{}
	for rows.Next() {
		var entry AuditEntry
		if err := rows.Scan(&entry.Actor, &entry.At, &entry.Action, &entry.Reason); err != nil {
			return nil, fmt.Errorf("scan trust audit: %w", err)
		}
		out = append(out, entry)
	}
	return out, rows.Err()
}

// DecideTrust executes a site-administrator-only, revision-checked global trust
// adjustment (grant, restrict, or restore) with an auditable reason.
func (s *Service) DecideTrust(ctx context.Context, actor auth.Principal, userID uuid.UUID, expectedRevision int64, action, reason string) (TrustRecord, error) {
	if !actor.IsSuperuser {
		return TrustRecord{}, apierr.New(apierr.Forbidden, "only site administrators may change global publication trust")
	}
	trimmedReason := strings.TrimSpace(reason)
	if trimmedReason == "" {
		return TrustRecord{}, apierr.New(apierr.Validation, "trust adjustment reason is required")
	}
	if action != "grant" && action != "restrict" && action != "restore" {
		return TrustRecord{}, apierr.New(apierr.Validation, "unsupported trust action")
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return TrustRecord{}, fmt.Errorf("begin trust decision: %w", err)
	}
	defer tx.Rollback(ctx)

	var active, verified bool
	if err := tx.QueryRow(ctx, `SELECT is_active, is_verified FROM core.users WHERE id=$1 FOR UPDATE`, userID).Scan(&active, &verified); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return TrustRecord{}, apierr.New(apierr.UserNotFound, "no such user")
		}
		return TrustRecord{}, fmt.Errorf("lock trust user: %w", err)
	}

	// Ensure a trust row exists before comparing expectedRevision so first-time
	// actions check against the initial revision (1).
	if _, err := tx.Exec(ctx, `
		INSERT INTO core.moderation_trust (user_id, tier, qualifying_approvals, revision)
		VALUES ($1, 'new', 0, 1)
		ON CONFLICT (user_id) DO NOTHING`, userID); err != nil {
		return TrustRecord{}, fmt.Errorf("seed trust row: %w", err)
	}

	var currentTier string
	var currentRevision int64
	var holdReason *string
	err = tx.QueryRow(ctx, `
		SELECT tier, revision, administrator_hold
		FROM core.moderation_trust
		WHERE user_id = $1 AND revision = $2
		FOR UPDATE`, userID, expectedRevision).Scan(&currentTier, &currentRevision, &holdReason)
	if errors.Is(err, pgx.ErrNoRows) {
		return TrustRecord{}, apierr.New(apierr.Integrity, "the trust record revision changed")
	}
	if err != nil {
		return TrustRecord{}, fmt.Errorf("lock trust record: %w", err)
	}

	var activeViolations int
	if err := tx.QueryRow(ctx, `
		SELECT count(*) FROM core.moderation_violations
		WHERE user_id = $1 AND overturned_at IS NULL AND created_at >= now() - interval '30 days'`, userID).Scan(&activeViolations); err != nil {
		return TrustRecord{}, fmt.Errorf("count trust violations: %w", err)
	}

	var nextTier string
	switch action {
	case "grant":
		if !active || !verified || activeViolations > 0 {
			return TrustRecord{}, apierr.New(apierr.Validation, "granting trusted status requires an active, email-verified account with clean violation history")
		}
		if holdReason != nil && strings.TrimSpace(*holdReason) != "" {
			return TrustRecord{}, apierr.New(apierr.Validation, "resolve the administrator hold with restore before granting trust")
		}
		nextTier = string(TierTrusted)
		if _, err := tx.Exec(ctx, `
			UPDATE core.moderation_trust
			SET tier = 'trusted', restricted_until = NULL, administrator_hold = NULL, revision = revision + 1, updated_at = now()
			WHERE user_id = $1`, userID); err != nil {
			return TrustRecord{}, fmt.Errorf("grant trust: %w", err)
		}
	case "restrict":
		nextTier = string(TierRestricted)
		if _, err := tx.Exec(ctx, `
			UPDATE core.moderation_trust
			SET tier = 'restricted', qualifying_approvals = 0, restricted_until = now() + interval '30 days', administrator_hold = $2, revision = revision + 1, updated_at = now()
			WHERE user_id = $1`, userID, trimmedReason); err != nil {
			return TrustRecord{}, fmt.Errorf("restrict trust: %w", err)
		}
	case "restore":
		if !active || !verified || activeViolations > 0 {
			return TrustRecord{}, apierr.New(apierr.Validation, "restoring trusted status requires an active, email-verified account with clean violation history")
		}
		nextTier = string(TierTrusted)
		if _, err := tx.Exec(ctx, `
			UPDATE core.moderation_trust
			SET tier = 'trusted', restricted_until = NULL, administrator_hold = NULL, revision = revision + 1, updated_at = now()
			WHERE user_id = $1`, userID); err != nil {
			return TrustRecord{}, fmt.Errorf("restore trust: %w", err)
		}
	}

	if _, err := tx.Exec(ctx, `
		INSERT INTO core.moderation_trust_audit (id, user_id, actor_id, action, old_tier, new_tier, reason)
		VALUES ($1, $2, $3, $4, $5, $6, $7)`,
		uuid.New(), userID, actor.ID, action, currentTier, nextTier, trimmedReason); err != nil {
		return TrustRecord{}, fmt.Errorf("record trust audit: %w", err)
	}

	notice := fmt.Sprintf("Publication trust update (%s): %s", action, trimmedReason)
	if err := sendModerationNotificationTx(ctx, tx, userID, nil, nil, notice); err != nil {
		return TrustRecord{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		return TrustRecord{}, fmt.Errorf("commit trust decision: %w", err)
	}
	return s.loadTrustRecord(ctx, userID)
}
