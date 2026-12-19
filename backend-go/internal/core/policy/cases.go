package policy

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/arkive-games/arkive/backend-go/internal/core/auth"
	"github.com/arkive-games/arkive/backend-go/internal/platform/apierr"
)

// OriginalDecision summarizes the moderation decision being appealed.
type OriginalDecision struct {
	Action         string    `json:"action"`
	Reason         string    `json:"reason"`
	At             time.Time `json:"at"`
	AppealDeadline time.Time `json:"appealDeadline"`
}

// CaseResolution records how a report or appeal case was decided.
type CaseResolution struct {
	Actor            string    `json:"actor"`
	At               time.Time `json:"at"`
	Reason           string    `json:"reason"`
	SelfReassessment bool      `json:"selfReassessment"`
}

// Case is a unified report or appeal case attached to a content unit.
type Case struct {
	ID               uuid.UUID         `json:"id"`
	Revision         int64             `json:"revision"`
	Kind             string            `json:"kind" enum:"reports,appeals"`
	State            string            `json:"state" enum:"open,upheld,dismissed,overturned"`
	CreatedAt        time.Time         `json:"createdAt"`
	Reason           string            `json:"reason"`
	Evidence         string            `json:"evidence"`
	OriginalDecision *OriginalDecision `json:"originalDecision,omitempty"`
	Resolution       *CaseResolution   `json:"resolution,omitempty"`
	Content          Unit              `json:"content"`
	CanDecide        bool              `json:"canDecide"`
}

// CaseListFilter narrows the unified case queue before pagination.
type CaseListFilter struct {
	Kind        string
	CaseState   string
	ContentType string
	Game        string
	Page        int
	PageSize    int
}

// CaseListResult is a paginated slice of moderation cases.
type CaseListResult struct {
	Count int64
	Cases []Case
}

// AuthorDecision is a private decision record visible to the content's author.
type AuthorDecision struct {
	DecisionID     uuid.UUID  `json:"decisionId"`
	UnitID         uuid.UUID  `json:"unitId"`
	ContentType    string     `json:"contentType"`
	Game           string     `json:"game,omitempty"`
	Title          string     `json:"title"`
	UnitState      string     `json:"unitState"`
	Decision       string     `json:"decision"`
	Classification string     `json:"classification"`
	Reason         string     `json:"reason"`
	CreatedAt      time.Time  `json:"createdAt"`
	AppealDeadline *time.Time `json:"appealDeadline,omitempty"`
	AppealCaseID   *uuid.UUID `json:"appealCaseId" nullable:"true" doc:"The appeal case identifier if appealed, or null"`
	AppealState    string     `json:"appealState,omitempty"`
}

// CreateReport files a unified report case against a published content unit.
// Reporting alone never hides content or demotes its author.
func (s *Service) CreateReport(ctx context.Context, reporter auth.Principal, unitID uuid.UUID, reason, evidence string) (Case, error) {
	trimmedReason := strings.TrimSpace(reason)
	trimmedEvidence := strings.TrimSpace(evidence)
	if trimmedReason == "" {
		return Case{}, apierr.New(apierr.Validation, "report reason is required")
	}
	var state string
	if err := s.pool.QueryRow(ctx, `SELECT state FROM core.content_units WHERE id=$1`, unitID).Scan(&state); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return Case{}, apierr.New(apierr.NotFound, "no such content unit")
		}
		return Case{}, fmt.Errorf("load reportable content unit: %w", err)
	}
	if state != "published" {
		return Case{}, apierr.New(apierr.NotFound, "no such public content unit")
	}
	caseID := uuid.New()
	if _, err := s.pool.Exec(ctx, `
		INSERT INTO core.moderation_cases (id, kind, unit_id, reporter_id, state, revision, reason, evidence)
		VALUES ($1, 'reports', $2, $3, 'open', 1, $4, $5)`,
		caseID, unitID, reporter.ID, trimmedReason, trimmedEvidence); err != nil {
		return Case{}, fmt.Errorf("create moderation report case: %w", err)
	}
	return s.loadCase(ctx, caseID, reporter.ID, false)
}

// CreateAppeal files a single appeal against an adverse moderation decision
// within the persisted appeal window derived from the committed decision time.
func (s *Service) CreateAppeal(ctx context.Context, author auth.Principal, unitID uuid.UUID, decisionID *uuid.UUID, reason, evidence string) (Case, error) {
	trimmedReason := strings.TrimSpace(reason)
	trimmedEvidence := strings.TrimSpace(evidence)
	if trimmedReason == "" {
		return Case{}, apierr.New(apierr.Validation, "appeal reason is required")
	}
	var unitAuthor uuid.UUID
	var unitState string
	if err := s.pool.QueryRow(ctx, `SELECT author_id, state FROM core.content_units WHERE id=$1`, unitID).Scan(&unitAuthor, &unitState); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return Case{}, apierr.New(apierr.NotFound, "no such content unit")
		}
		return Case{}, fmt.Errorf("load appeal unit: %w", err)
	}
	if unitAuthor != author.ID {
		return Case{}, apierr.New(apierr.Forbidden, "only the author may appeal this decision")
	}
	var origID uuid.UUID
	var origDecision string
	var origAt time.Time
	if decisionID != nil {
		err := s.pool.QueryRow(ctx, `
			SELECT id, decision, created_at
			FROM core.moderation_decisions
			WHERE id=$1 AND unit_id=$2`, *decisionID, unitID).Scan(&origID, &origDecision, &origAt)
		if errors.Is(err, pgx.ErrNoRows) {
			return Case{}, apierr.New(apierr.NotFound, "no such moderation decision")
		}
		if err != nil {
			return Case{}, fmt.Errorf("load original decision: %w", err)
		}
	} else {
		err := s.pool.QueryRow(ctx, `
			SELECT id, decision, created_at
			FROM core.moderation_decisions
			WHERE unit_id=$1 AND decision IN ('reject', 'hide')
			ORDER BY created_at DESC LIMIT 1`, unitID).Scan(&origID, &origDecision, &origAt)
		if errors.Is(err, pgx.ErrNoRows) {
			return Case{}, apierr.New(apierr.Validation, "this content has no appealable decision")
		}
		if err != nil {
			return Case{}, fmt.Errorf("find latest appealable decision: %w", err)
		}
	}
	if origDecision != "reject" && origDecision != "hide" {
		return Case{}, apierr.New(apierr.Validation, "only rejections and removals can be appealed")
	}
	deadline := origAt.Add(AppealWindow)
	if time.Now().After(deadline) {
		return Case{}, apierr.New(apierr.Validation, "the appeal window for this decision has closed")
	}
	caseID := uuid.New()
	_, err := s.pool.Exec(ctx, `
		INSERT INTO core.moderation_cases (id, kind, unit_id, original_decision_id, reporter_id, state, revision, reason, evidence, appeal_deadline)
		VALUES ($1, 'appeals', $2, $3, $4, 'open', 1, $5, $6, $7)`,
		caseID, unitID, origID, author.ID, trimmedReason, trimmedEvidence, deadline)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			return Case{}, apierr.New(apierr.Integrity, "an appeal already exists for this decision")
		}
		return Case{}, fmt.Errorf("create appeal case: %w", err)
	}
	return s.loadCase(ctx, caseID, author.ID, false)
}

// CanReviewCase checks whether a reviewer with the given game scope may inspect
// or decide a case. Profile and untagged global cases require a site admin.
func (s *Service) CanReviewCase(ctx context.Context, caseID uuid.UUID, games []string) (bool, error) {
	var allowed bool
	err := s.pool.QueryRow(ctx, `
		SELECT EXISTS (
			SELECT 1
			FROM core.moderation_cases mc
			JOIN core.content_units c ON c.id = mc.unit_id
			WHERE mc.id = $1
			  AND c.content_type <> 'profile'
			  AND (
				c.scope_game = ANY($2::text[])
				OR (c.source_table='forum_posts' AND EXISTS (
					SELECT 1 FROM core.forum_posts p
					WHERE p.id=c.source_id AND p.game_ids && $2::text[]
				))
			  )
		)`, caseID, games).Scan(&allowed)
	if err != nil {
		return false, fmt.Errorf("check case moderation scope: %w", err)
	}
	return allowed, nil
}

// ListCases returns scoped report or appeal cases, oldest first.
func (s *Service) ListCases(ctx context.Context, filter CaseListFilter, games []string, viewerID uuid.UUID, isSiteAdmin bool) (CaseListResult, error) {
	if filter.Page < 1 {
		filter.Page = 1
	}
	if filter.PageSize < 1 || filter.PageSize > 100 {
		filter.PageSize = 20
	}
	caseState := filter.CaseState
	if caseState == "" {
		caseState = "open"
	}
	args := []any{filter.Kind, caseState, filter.ContentType, filter.Game, games, filter.PageSize, (filter.Page - 1) * filter.PageSize}
	var count int64
	if err := s.pool.QueryRow(ctx, `
		SELECT count(*)
		FROM core.moderation_cases mc
		JOIN core.content_units c ON c.id = mc.unit_id
		WHERE ($1 = '' OR mc.kind = $1)
		  AND (($2 = 'open' AND mc.state = 'open') OR ($2 = 'closed' AND mc.state <> 'open'))
		  AND ($3 = '' OR c.content_type = $3)
		  AND ($4 = '' OR c.scope_game = $4)
		  AND ($5::text[] IS NULL OR (
			c.content_type <> 'profile' AND (
				c.scope_game = ANY($5::text[])
				OR (c.source_table='forum_posts' AND EXISTS (
					SELECT 1 FROM core.forum_posts p WHERE p.id=c.source_id AND p.game_ids && $5::text[]
				))
			)
		  ))`, args[:5]...).Scan(&count); err != nil {
		return CaseListResult{}, fmt.Errorf("count moderation cases: %w", err)
	}
	rows, err := s.pool.Query(ctx, `
		SELECT mc.id
		FROM core.moderation_cases mc
		JOIN core.content_units c ON c.id = mc.unit_id
		WHERE ($1 = '' OR mc.kind = $1)
		  AND (($2 = 'open' AND mc.state = 'open') OR ($2 = 'closed' AND mc.state <> 'open'))
		  AND ($3 = '' OR c.content_type = $3)
		  AND ($4 = '' OR c.scope_game = $4)
		  AND ($5::text[] IS NULL OR (
			c.content_type <> 'profile' AND (
				c.scope_game = ANY($5::text[])
				OR (c.source_table='forum_posts' AND EXISTS (
					SELECT 1 FROM core.forum_posts p WHERE p.id=c.source_id AND p.game_ids && $5::text[]
				))
			)
		  ))
		ORDER BY mc.created_at ASC, mc.id ASC
		LIMIT $6 OFFSET $7`, args...)
	if err != nil {
		return CaseListResult{}, fmt.Errorf("list moderation cases: %w", err)
	}
	defer rows.Close()
	ids := []uuid.UUID{}
	for rows.Next() {
		var id uuid.UUID
		if err := rows.Scan(&id); err != nil {
			return CaseListResult{}, fmt.Errorf("scan moderation case id: %w", err)
		}
		ids = append(ids, id)
	}
	if err := rows.Err(); err != nil {
		return CaseListResult{}, fmt.Errorf("iterate moderation cases: %w", err)
	}
	cases := make([]Case, 0, len(ids))
	for _, id := range ids {
		c, err := s.loadCase(ctx, id, viewerID, isSiteAdmin || len(games) > 0)
		if err != nil {
			return CaseListResult{}, err
		}
		cases = append(cases, c)
	}
	return CaseListResult{Count: count, Cases: cases}, nil
}

func (s *Service) loadCase(ctx context.Context, id uuid.UUID, viewerID uuid.UUID, canDecide bool) (Case, error) {
	var c Case
	var unitID uuid.UUID
	var origDecisionID, resolvedBy *uuid.UUID
	var appealDeadline, resolvedAt *time.Time
	var resolutionReason string
	var selfReassessment bool
	err := s.pool.QueryRow(ctx, `
		SELECT id, revision, kind, state, unit_id, original_decision_id, reason, evidence, appeal_deadline, resolved_by, resolved_at, resolution_reason, self_reassessment, created_at
		FROM core.moderation_cases WHERE id=$1`, id).Scan(
		&c.ID, &c.Revision, &c.Kind, &c.State, &unitID, &origDecisionID, &c.Reason, &c.Evidence,
		&appealDeadline, &resolvedBy, &resolvedAt, &resolutionReason, &selfReassessment, &c.CreatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return Case{}, apierr.New(apierr.NotFound, "no such moderation case")
		}
		return Case{}, fmt.Errorf("load moderation case: %w", err)
	}
	unit, err := s.loadUnit(ctx, unitID, viewerID)
	if err != nil {
		return Case{}, err
	}
	c.Content = unit
	c.CanDecide = canDecide && c.State == "open"
	if origDecisionID != nil {
		var action, reason string
		var at time.Time
		if err := s.pool.QueryRow(ctx, `SELECT decision, reason, created_at FROM core.moderation_decisions WHERE id=$1`, *origDecisionID).Scan(&action, &reason, &at); err == nil {
			dl := at.Add(AppealWindow)
			if appealDeadline != nil {
				dl = *appealDeadline
			}
			c.OriginalDecision = &OriginalDecision{Action: action, Reason: reason, At: at, AppealDeadline: dl}
		}
	}
	if resolvedAt != nil {
		actorName := "staff"
		if resolvedBy != nil {
			var name string
			if err := s.pool.QueryRow(ctx, `SELECT name FROM core.users WHERE id=$1`, *resolvedBy).Scan(&name); err == nil {
				actorName = name
			}
		}
		c.Resolution = &CaseResolution{Actor: actorName, At: *resolvedAt, Reason: resolutionReason, SelfReassessment: selfReassessment}
	}
	return c, nil
}

// DecideCase commits a revision-checked decision on an open report or appeal.
// Overturning an appeal atomically restores content visibility, overturns the
// unit's confirmed violations, re-evaluates trust eligibility, records the
// audit decision, and delivers a single private notification to the affected user.
func (s *Service) DecideCase(ctx context.Context, actor auth.Principal, caseID uuid.UUID, expectedRevision int64, outcome, reason string, reviewedRevision *int64) (Case, error) {
	trimmedReason := strings.TrimSpace(reason)
	if trimmedReason == "" {
		return Case{}, apierr.New(apierr.Validation, "decision reason is required")
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return Case{}, fmt.Errorf("begin case decision: %w", err)
	}
	defer tx.Rollback(ctx)

	var kind, state string
	var unitID uuid.UUID
	var origDecisionID *uuid.UUID
	err = tx.QueryRow(ctx, `
		SELECT kind, state, unit_id, original_decision_id
		FROM core.moderation_cases
		WHERE id = $1 AND revision = $2
		FOR UPDATE`, caseID, expectedRevision).Scan(&kind, &state, &unitID, &origDecisionID)
	if errors.Is(err, pgx.ErrNoRows) {
		var exists bool
		_ = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM core.moderation_cases WHERE id=$1)`, caseID).Scan(&exists)
		if !exists {
			return Case{}, apierr.New(apierr.NotFound, "no such moderation case")
		}
		return Case{}, apierr.New(apierr.Integrity, "the case revision changed")
	}
	if err != nil {
		return Case{}, fmt.Errorf("lock moderation case: %w", err)
	}
	if state != "open" {
		return Case{}, apierr.New(apierr.Integrity, "the case is already closed")
	}
	switch kind {
	case "reports":
		if outcome != "upheld" && outcome != "dismissed" {
			return Case{}, apierr.New(apierr.Validation, "report cases must be upheld or dismissed")
		}
	case "appeals":
		if outcome != "upheld" && outcome != "overturned" {
			return Case{}, apierr.New(apierr.Validation, "appeal cases must be upheld or overturned")
		}
	default:
		return Case{}, apierr.New(apierr.Validation, "unsupported case kind")
	}

	var authorID uuid.UUID
	if err = lockCommunitySource(ctx, tx, unitID); err != nil {
		return Case{}, err
	}
	if err = lockUnitProfile(ctx, tx, unitID); err != nil {
		return Case{}, err
	}
	var unitState, sourceTable, scopeGame, title, body string
	var sourceID *uuid.UUID
	var unitRevision int64
	var fields []byte
	if err = tx.QueryRow(ctx, `
		SELECT author_id, state, source_table, COALESCE(scope_game, ''), source_id, revision, title, body, fields
		FROM core.content_units WHERE id = $1 FOR UPDATE`, unitID).Scan(
		&authorID, &unitState, &sourceTable, &scopeGame, &sourceID, &unitRevision, &title, &body, &fields,
	); err != nil {
		return Case{}, fmt.Errorf("lock case content unit: %w", err)
	}

	selfReassessment := false
	if kind == "appeals" && origDecisionID != nil {
		var origActor uuid.UUID
		if err := tx.QueryRow(ctx, `SELECT actor_id FROM core.moderation_decisions WHERE id=$1`, *origDecisionID).Scan(&origActor); err == nil && origActor == actor.ID {
			selfReassessment = true
		}
	}

	if _, err = tx.Exec(ctx, `
		UPDATE core.moderation_cases
		SET state = $2, revision = revision + 1, resolved_by = $3, resolved_at = now(), resolution_reason = $4, self_reassessment = $5, updated_at = now()
		WHERE id = $1`, caseID, outcome, actor.ID, trimmedReason, selfReassessment); err != nil {
		return Case{}, fmt.Errorf("update moderation case: %w", err)
	}

	privateNotice := ""
	if kind == "appeals" && outcome == "overturned" {
		managed := false
		if sourceTable == "forum_posts" || sourceTable == "marker_comments" {
			var f struct {
				Count *int `json:"privateAttachmentCount"`
			}
			if err = json.Unmarshal(fields, &f); err != nil {
				return Case{}, err
			}
			managed = f.Count != nil && *f.Count > 0
		}
		if _, err = tx.Exec(ctx, `
			UPDATE core.moderation_violations v SET overturned_at = now()
			WHERE v.unit_id = $1 AND v.overturned_at IS NULL AND (NOT $2 OR EXISTS
			(SELECT 1 FROM core.moderation_decisions d WHERE d.id=$3 AND d.unit_id=v.unit_id AND d.classification=v.severity
			AND d.created_at=v.created_at AND d.evidence=v.evidence))`, unitID, managed, origDecisionID); err != nil {
			return Case{}, fmt.Errorf("overturn unit violations: %w", err)
		}
		superseded := false
		if (sourceTable == "forum_posts" || sourceTable == "marker_comments") && sourceID != nil {
			var stale bool
			if err = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM core.content_units WHERE source_table=$3 AND source_id=$1 AND revision>$2 AND fields ? 'privateAttachmentCount')`, *sourceID, unitRevision, sourceTable).Scan(&stale); err != nil {
				return Case{}, err
			}
			if stale {
				privateNotice = appealStale
			}
		}
		if managed && unitState != "published" && privateNotice == "" {
			privateNotice, err = s.preparePrivateAppeal(ctx, tx, unitID, origDecisionID, unitRevision, sourceTable, fields, reviewedRevision)
			if err != nil {
				return Case{}, err
			}
		}
		if !managed && sourceTable == "marker_comments" && unitState != "published" && privateNotice == "" {
			if e := s.activatePrivateMarker(ctx, tx, unitID, unitRevision, fields); e != nil {
				var conflict *apierr.Error
				if !errors.As(e, &conflict) || conflict.ErrorCode != apierr.Integrity {
					return Case{}, e
				}
				privateNotice = appealStale
			}
		}
		if sourceID != nil && sourceTable == "users" && unitState != "published" {
			if superseded, err = profileSuperseded(ctx, tx, *sourceID, unitID, unitRevision); err != nil {
				return Case{}, err
			}
		}
		if superseded {
			if _, err = tx.Exec(ctx, `UPDATE core.content_units SET state='withdrawn',updated_at=now() WHERE id=$1`, unitID); err != nil {
				return Case{}, err
			}
		} else if unitState != "published" && privateNotice == "" {
			if sourceTable == "forum_posts" && !managed {
				if err := s.activatePrivatePost(ctx, tx, unitID, unitRevision, fields); err != nil {
					return Case{}, err
				}
			}
			if err := applySourceStateTx(ctx, tx, actor.ID, sourceTable, scopeGame, sourceID, unitRevision, "restore", "published", title, body, fields); err != nil {
				return Case{}, err
			}
			if _, err = tx.Exec(ctx, `UPDATE core.content_units SET state='published', published_at=COALESCE(published_at, now()), updated_at=now() WHERE id=$1`, unitID); err != nil {
				return Case{}, fmt.Errorf("restore content unit: %w", err)
			}
		}
		if privateNotice == "" {
			if _, err = tx.Exec(ctx, `
			INSERT INTO core.moderation_decisions (id, unit_id, expected_revision, actor_id, decision, classification, qualification_credit, reason, evidence)
			VALUES ($1, $2, $3, $4, 'restore', 'quality', false, $5, '')`,
				uuid.New(), unitID, unitRevision, actor.ID, trimmedReason); err != nil {
				return Case{}, fmt.Errorf("record appeal restoration audit: %w", err)
			}
		}
		if err := reevaluateTrustTx(ctx, tx, authorID); err != nil {
			return Case{}, err
		}
	}

	// Notify the affected author on appeal outcomes and upheld reports, referencing
	// both the content unit and the case without duplicating notifications.
	if kind == "appeals" || outcome == "upheld" {
		notice := fmt.Sprintf("Moderation %s outcome (%s): %s", kind, outcome, trimmedReason)
		if privateNotice != "" {
			notice = privateNotice
		}
		uRef := unitID
		cRef := caseID
		if err := sendModerationNotificationTx(ctx, tx, authorID, &uRef, &cRef, notice); err != nil {
			return Case{}, err
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return Case{}, fmt.Errorf("commit case decision: %w", err)
	}
	return s.loadCase(ctx, caseID, actor.ID, true)
}

// ListMyDecisions returns the caller's private moderation decision history,
// including persisted appeal deadlines and any filed appeals.
func (s *Service) ListMyDecisions(ctx context.Context, userID uuid.UUID, page, pageSize int) ([]AuthorDecision, int64, error) {
	if page < 1 {
		page = 1
	}
	if pageSize < 1 || pageSize > 100 {
		pageSize = 20
	}
	var count int64
	if err := s.pool.QueryRow(ctx, `
		SELECT count(*)
		FROM core.moderation_decisions d
		JOIN core.content_units c ON c.id = d.unit_id
		WHERE c.author_id = $1`, userID).Scan(&count); err != nil {
		return nil, 0, fmt.Errorf("count author decisions: %w", err)
	}
	rows, err := s.pool.Query(ctx, `
		SELECT d.id, c.id, c.content_type, COALESCE(c.scope_game, ''), c.title, c.state,
		       d.decision, d.classification, d.reason, d.created_at,
		       mc.id, COALESCE(mc.state, ''), mc.appeal_deadline
		FROM core.moderation_decisions d
		JOIN core.content_units c ON c.id = d.unit_id
		LEFT JOIN core.moderation_cases mc ON mc.original_decision_id = d.id AND mc.kind = 'appeals'
		WHERE c.author_id = $1
		ORDER BY d.created_at DESC, d.id DESC
		LIMIT $2 OFFSET $3`, userID, pageSize, (page-1)*pageSize)
	if err != nil {
		return nil, 0, fmt.Errorf("list author decisions: %w", err)
	}
	defer rows.Close()
	out := []AuthorDecision{}
	for rows.Next() {
		var row AuthorDecision
		var storedDeadline *time.Time
		if err := rows.Scan(
			&row.DecisionID, &row.UnitID, &row.ContentType, &row.Game, &row.Title, &row.UnitState,
			&row.Decision, &row.Classification, &row.Reason, &row.CreatedAt,
			&row.AppealCaseID, &row.AppealState, &storedDeadline,
		); err != nil {
			return nil, 0, fmt.Errorf("scan author decision: %w", err)
		}
		if row.Decision == "reject" || row.Decision == "hide" {
			dl := row.CreatedAt.Add(AppealWindow)
			if storedDeadline != nil {
				dl = *storedDeadline
			}
			row.AppealDeadline = &dl
		}
		out = append(out, row)
	}
	return out, count, rows.Err()
}
