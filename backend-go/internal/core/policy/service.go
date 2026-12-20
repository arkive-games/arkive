// Package policy owns the publication tier and the audit-backed moderation unit.
package policy

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"github.com/arkive-games/arkive/backend-go/internal/core/privatemedia"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/arkive-games/arkive/backend-go/internal/core/auth"
	"github.com/arkive-games/arkive/backend-go/internal/platform/apierr"
)

const (
	PolicyVersion           = "1.0.0"
	QualifyingApprovals     = 3
	MinimumAccountAge       = 72 * time.Hour
	ViolationLookback       = 30 * 24 * time.Hour
	OrdinaryViolationsLimit = 2
	CleanRestrictionPeriod  = 30 * 24 * time.Hour
	AppealWindow            = 14 * 24 * time.Hour
)

// ToolOutputHandler updates a game module's published tool/build snapshot inside
// the moderation decision transaction without coupling core to game schemas.
type ToolOutputHandler func(ctx context.Context, tx pgx.Tx, sourceID uuid.UUID, revision int64, state string) error

var (
	toolHandlersMu sync.RWMutex
	toolHandlers   = map[string]ToolOutputHandler{}
)

// RegisterToolOutputHandler registers the moderation state hook for a game's
// shared tool outputs (for example RO3 cloud builds).
func RegisterToolOutputHandler(game string, fn ToolOutputHandler) {
	toolHandlersMu.Lock()
	defer toolHandlersMu.Unlock()
	if fn == nil {
		delete(toolHandlers, game)
		return
	}
	toolHandlers[game] = fn
}

func toolOutputHandler(game string) ToolOutputHandler {
	toolHandlersMu.RLock()
	defer toolHandlersMu.RUnlock()
	return toolHandlers[game]
}

type Tier string

const (
	TierNew        Tier = "new"
	TierTrusted    Tier = "trusted"
	TierRestricted Tier = "restricted"
)

type Eligibility struct {
	Tier                Tier
	EmailVerified       bool
	Active              bool
	AccountAge          time.Duration
	QualifyingApprovals int
	OrdinaryViolations  int
	SeriousViolations   int
	CleanHistory        bool
}

func (e Eligibility) RequiresReview() bool { return e.Tier != TierTrusted }

type Candidate struct {
	Title  string          `json:"title"`
	Body   string          `json:"body"`
	Fields json.RawMessage `json:"fields"`
	Media  json.RawMessage `json:"media"`
}

type AuditEntry struct {
	Actor  string    `json:"actor"`
	At     time.Time `json:"at"`
	Action string    `json:"action"`
	Reason string    `json:"reason"`
}

type Unit struct {
	ID              uuid.UUID       `json:"id"`
	AuthorID        uuid.UUID       `json:"authorId"`
	ContentType     string          `json:"contentType"`
	SourceTable     string          `json:"sourceTable"`
	SourceID        *uuid.UUID      `json:"sourceId" nullable:"true"`
	Game            string          `json:"game,omitempty"`
	Revision        int64           `json:"revision"`
	State           string          `json:"state"`
	ReviewReason    string          `json:"reviewReason"`
	Candidate       Candidate       `json:"candidate"`
	PreviousPublic  json.RawMessage `json:"previousPublic,omitempty"`
	PolicyVersion   string          `json:"policyVersion"`
	SubmittedAt     time.Time       `json:"submittedAt"`
	Author          AuthorSummary   `json:"author"`
	CanAwardCredit  bool            `json:"canAwardCredit"`
	CreditExclusion string          `json:"creditExclusion,omitempty"`
	Audit           []AuditEntry    `json:"audit"`
}

type AuthorSummary struct {
	ID                  uuid.UUID `json:"id"`
	Name                string    `json:"name"`
	Tier                Tier      `json:"tier"`
	EmailVerified       bool      `json:"emailVerified"`
	AccountAgeHours     int       `json:"accountAgeHours"`
	QualifyingApprovals int       `json:"qualifyingApprovals"`
	CleanHistory        bool      `json:"cleanHistory"`
}

type ListFilter struct {
	ContentType string
	Game        string
	State       string
	Page        int
	PageSize    int
}

type ListResult struct {
	Count int64
	Units []Unit
}

type Service struct {
	archive        *privatemedia.Archive
	forumComments  *forumCommentScreen
	forumPosts     *forumCommentScreen
	markerComments *forumCommentScreen
	screen         *profileScreen
	avatarTriage   *profileScreen
	avatarReuse    bool
	pool           *pgxpool.Pool
	checkAvatar    func(context.Context, pgx.Tx, uuid.UUID, int64) error
}

// SetAvatarApprovalCheck wires the bounded storage check without coupling policy to object storage.
func (s *Service) SetAvatarApprovalCheck(check func(context.Context, pgx.Tx, uuid.UUID, int64) error) {
	s.checkAvatar = check
}

type executor interface {
	Exec(context.Context, string, ...any) (pgconn.CommandTag, error)
}

func NewService(pool *pgxpool.Pool) *Service { return &Service{pool: pool} }

func (s *Service) Eligibility(ctx context.Context, userID uuid.UUID) (Eligibility, error) {
	return readEligibility(ctx, s.pool, userID)
}

func readEligibility(ctx context.Context, db interface {
	QueryRow(context.Context, string, ...any) pgx.Row
}, userID uuid.UUID) (Eligibility, error) {
	var e Eligibility
	var created time.Time
	var approvals, ordinary, serious int
	var tier string
	var verified, active bool
	var holdReason *string
	var restrictedUntil *time.Time
	err := db.QueryRow(ctx, `
		SELECT u.created_at, u.is_verified, u.is_active,
		       COALESCE(t.tier, 'new'), COALESCE(t.qualifying_approvals, 0),
		       t.administrator_hold, t.restricted_until,
		       COALESCE((SELECT count(*) FROM core.moderation_violations v
		          WHERE v.user_id = u.id AND v.severity = 'ordinary'
		            AND v.overturned_at IS NULL AND v.created_at >= now() - $2::interval), 0),
		       COALESCE((SELECT count(*) FROM core.moderation_violations v
		          WHERE v.user_id = u.id AND v.severity = 'serious'
		            AND v.overturned_at IS NULL AND v.created_at >= now() - $2::interval), 0)
		FROM core.users u LEFT JOIN core.moderation_trust t ON t.user_id = u.id
		WHERE u.id = $1`, userID, "30 days").Scan(&created, &verified, &active, &tier, &approvals, &holdReason, &restrictedUntil, &ordinary, &serious)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return Eligibility{}, apierr.New(apierr.UserNotFound, "no such user")
		}
		return Eligibility{}, fmt.Errorf("load publication eligibility: %w", err)
	}
	e = Eligibility{Tier: Tier(tier), EmailVerified: verified, Active: active, AccountAge: time.Since(created), QualifyingApprovals: approvals, OrdinaryViolations: ordinary, SeriousViolations: serious, CleanHistory: ordinary == 0 && serious == 0}
	hasHold := holdReason != nil && strings.TrimSpace(*holdReason) != ""
	underRestrictionWindow := restrictedUntil != nil && restrictedUntil.After(time.Now())
	if serious > 0 || ordinary >= OrdinaryViolationsLimit || hasHold || (e.Tier == TierRestricted && underRestrictionWindow) {
		e.Tier = TierRestricted
	} else if e.Tier == TierTrusted {
		// Trusted status is durable across ordinary changes; only an inactive account
		// or unverified email pauses direct publication.
		if !active || !verified {
			e.Tier = TierNew
		}
	}
	return e, nil
}

func (s *Service) PublicationStatus(ctx context.Context, userID uuid.UUID) (string, string, error) {
	e, err := s.Eligibility(ctx, userID)
	if err != nil {
		return "", "", err
	}
	if !e.RequiresReview() {
		return "published", "trusted", nil
	}
	reason := "new"
	if e.Tier == TierRestricted {
		reason = "restricted"
	} else if !e.EmailVerified {
		reason = "unverified"
	}
	return "pending", reason, nil
}

func (s *Service) CreateUnit(ctx context.Context, authorID uuid.UUID, contentType, sourceTable, game string, sourceID *uuid.UUID, reviewReason string, candidate Candidate) (uuid.UUID, error) {
	return s.createUnit(ctx, s.pool, authorID, contentType, sourceTable, game, sourceID, 1, reviewReason, candidate, nil)
}

// CreateUnitTx keeps the publication unit in the same transaction as the
// source row and its attachments.
func (s *Service) CreateUnitTx(ctx context.Context, tx pgx.Tx, authorID uuid.UUID, contentType, sourceTable, game string, sourceID *uuid.UUID, reviewReason string, candidate Candidate) (uuid.UUID, error) {
	return s.createUnit(ctx, tx, authorID, contentType, sourceTable, game, sourceID, 1, reviewReason, candidate, nil)
}

// CreateRevisionUnitTx stores an edit candidate while the current public row
// remains visible until the candidate is approved.
func (s *Service) CreateRevisionUnitTx(ctx context.Context, tx pgx.Tx, authorID uuid.UUID, contentType, sourceTable, game string, sourceID *uuid.UUID, revision int64, reviewReason string, candidate Candidate, previousPublic json.RawMessage) (uuid.UUID, error) {
	return s.createUnit(ctx, tx, authorID, contentType, sourceTable, game, sourceID, revision, reviewReason, candidate, previousPublic)
}

func (s *Service) createUnit(ctx context.Context, db executor, authorID uuid.UUID, contentType, sourceTable, game string, sourceID *uuid.UUID, revision int64, reviewReason string, candidate Candidate, previousPublic json.RawMessage) (uuid.UUID, error) {
	if revision < 1 {
		revision = 1
	}
	fields := candidate.Fields
	if len(fields) == 0 {
		fields = json.RawMessage(`{}`)
	}
	media := candidate.Media
	if len(media) == 0 {
		media = json.RawMessage(`[]`)
	}
	id := uuid.New()
	_, err := db.Exec(ctx, `INSERT INTO core.content_units (id, author_id, content_type, source_table, scope_game, source_id, revision, review_reason, title, body, fields, media, previous_public, policy_version) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`, id, authorID, contentType, sourceTable, game, sourceID, revision, reviewReason, candidate.Title, candidate.Body, fields, media, previousPublic, PolicyVersion)
	if err != nil {
		return uuid.Nil, fmt.Errorf("create moderation unit: %w", err)
	}
	return id, nil
}

func (s *Service) NextRevision(ctx context.Context, sourceTable string, sourceID uuid.UUID) (int64, error) {
	var revision int64
	if err := s.pool.QueryRow(ctx, `SELECT COALESCE(MAX(revision), 0) + 1 FROM core.content_units WHERE source_table=$1 AND source_id=$2`, sourceTable, sourceID).Scan(&revision); err != nil {
		return 0, fmt.Errorf("load moderation revision: %w", err)
	}
	return revision, nil
}

// ReplacePendingUnit advances the candidate revision for an already pending
// source. This prevents a user editing a queued item from creating two review
// cards for the same publication slot.
func (s *Service) ReplacePendingUnit(ctx context.Context, authorID uuid.UUID, contentType, sourceTable, game string, sourceID uuid.UUID, reviewReason string, candidate Candidate, previousPublic json.RawMessage) (uuid.UUID, error) {
	return s.replacePendingUnit(ctx, authorID, contentType, sourceTable, game, sourceID, reviewReason, candidate, previousPublic, false, nil)
}

func (s *Service) QueueAvatar(ctx context.Context, owner uuid.UUID, reason, key string, write func() error) error {
	fields, _ := json.Marshal(map[string]string{"avatarKey": key})
	_, err := s.replacePendingUnit(ctx, owner, "profile", "users", "", owner, reason, Candidate{Title: "Public avatar update", Fields: fields}, nil, false, func(tx pgx.Tx) error {
		if err := CheckAvatarTx(ctx, tx, owner, key); err != nil {
			return err
		}
		return write()
	})
	return err
}

// A multi-field account request may repeat the public name without altering a
// pending moderation intent as a side effect of another, possibly invalid edit.
func (s *Service) CheckNameReplay(ctx context.Context, id uuid.UUID, reason string, candidate Candidate) error {
	_, err := s.replacePendingUnit(ctx, id, "profile", "users", "", id, reason, candidate, nil, true, nil)
	return err
}

func (s *Service) replacePendingUnit(ctx context.Context, authorID uuid.UUID, contentType, sourceTable, game string, sourceID uuid.UUID, reviewReason string, candidate Candidate, previousPublic json.RawMessage, replayOnly bool, stage func(pgx.Tx) error) (uuid.UUID, error) {
	fields := candidate.Fields
	if len(fields) == 0 {
		fields = json.RawMessage(`{}`)
	}
	media := candidate.Media
	if len(media) == 0 {
		media = json.RawMessage(`[]`)
	}
	var id uuid.UUID
	var revision int64
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return uuid.Nil, err
	}
	defer tx.Rollback(ctx)
	// A new source has no row to lock. Serialize allocation for that slot,
	// then lock any pending row against an overlapping reviewer decision.
	if _, err = tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1,0))`, sourceTable+":"+sourceID.String()); err != nil {
		return uuid.Nil, fmt.Errorf("lock publication slot: %w", err)
	}
	var retryClearedReport bool
	if sourceTable == "users" {
		field, e := candidateField(candidate)
		if e != nil || contentType != "profile" || sourceID != authorID || game != "" {
			return uuid.Nil, profileConflict()
		}
		ids, e := profilePending(ctx, tx, sourceID, field)
		if e != nil {
			return uuid.Nil, e
		}
		previousPublic, e = profileSnapshot(ctx, tx, sourceID, field)
		if e != nil {
			return uuid.Nil, e
		}
		elig, e := readEligibility(ctx, tx, sourceID)
		if e != nil {
			return uuid.Nil, e
		}
		if !elig.Active {
			return uuid.Nil, apierr.New(apierr.Forbidden, "inactive account")
		}
		if stage != nil {
			if e = stage(tx); e != nil {
				return uuid.Nil, e
			}
		}
		switch {
		case elig.Tier == TierRestricted:
			reviewReason = "restricted"
		case !elig.EmailVerified:
			reviewReason = "unverified"
		case elig.RequiresReview():
			reviewReason = "new"
		default:
			reviewReason = "queued"
		}
		replay, e := profileIntentReplay(ctx, tx, sourceID, field, reviewReason, fields, previousPublic, ids, true)
		if e != nil {
			return uuid.Nil, e
		}
		if replay && s.avatarReuse && candidate.Title == "Public avatar update" && len(ids) == 1 && screenEligible(ctx, tx, authorID) {
			// A submission made during a report hold stayed manual. After the
			// hold clears, an explicit selection may obtain a new revision.
			e = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM core.content_units c
			 JOIN core.avatar_approvals g ON g.owner_id=c.author_id AND g.avatar_key=c.fields->>'avatarKey'
			 JOIN core.moderation_decisions d ON d.id=g.decision_id
			 WHERE c.id=$1 AND g.revoked_at IS NULL AND g.reused_unit IS NULL
			 AND d.created_at>clock_timestamp()-interval '24 hours'
			 AND EXISTS(SELECT 1 FROM core.moderation_cases r WHERE r.kind='reports' AND r.unit_id=g.original_unit AND r.state='dismissed' AND r.resolved_at>=c.updated_at))`, ids[0]).Scan(&retryClearedReport)
			if e != nil {
				return uuid.Nil, e
			}
		}
		if replay && !retryClearedReport {
			return uuid.Nil, tx.Commit(ctx)
		}
		if replayOnly {
			return uuid.Nil, profileConflict()
		}
		err = pgx.ErrNoRows
		if len(ids) > 0 {
			if err = withdrawProfile(ctx, tx, ids[1:]); err != nil {
				return uuid.Nil, err
			}
			id = ids[0]
		}
	} else {
		err = tx.QueryRow(ctx, `SELECT id FROM core.content_units WHERE source_table=$1 AND source_id=$2 AND state='pending' ORDER BY revision DESC LIMIT 1 FOR UPDATE`, sourceTable, sourceID).Scan(&id)
	}
	create := errors.Is(err, pgx.ErrNoRows)
	if err != nil && !create {
		return uuid.Nil, fmt.Errorf("find pending moderation unit: %w", err)
	}
	if err := tx.QueryRow(ctx, `SELECT COALESCE(MAX(revision),0)+1 FROM core.content_units WHERE source_table=$1 AND source_id=$2`, sourceTable, sourceID).Scan(&revision); err != nil {
		return uuid.Nil, fmt.Errorf("allocate moderation revision: %w", err)
	}
	if create {
		if revision == 1 && len(previousPublic) > 0 && string(previousPublic) != "null" {
			revision = 2
		}
		id, err = s.createUnit(ctx, tx, authorID, contentType, sourceTable, game, &sourceID, revision, reviewReason, candidate, previousPublic)
	} else {
		_, err = tx.Exec(ctx, `UPDATE core.content_units SET author_id=$2, content_type=$3, scope_game=$4, revision=$5, review_reason=$6, title=$7, body=$8, fields=$9, media=$10, previous_public=$11, updated_at=now() WHERE id=$1`, id, authorID, contentType, game, revision, reviewReason, candidate.Title, candidate.Body, fields, media, previousPublic)
	}
	if err != nil {
		return uuid.Nil, fmt.Errorf("replace pending moderation unit: %w", err)
	}
	var reserved bool
	screen := s.screen
	if candidate.Title == "Public avatar update" && s.avatarTriage != nil {
		screen = s.avatarTriage
	}
	if screen != nil && sourceTable == "users" && (candidate.Title == "Public profile update" || candidate.Title == "Public avatar update") {
		reserved, err = screen.reserveProfileScreen(ctx, tx, id, revision)
		if err != nil {
			return uuid.Nil, err
		}
		if reserved {
			defer func() { <-screen.slots }()
		}
	}
	if err = tx.Commit(ctx); err != nil {
		return uuid.Nil, err
	}
	if reserved {
		s.screenSubmittedProfile(ctx, screen, sourceID, id, revision, candidate, create || retryClearedReport)
	}
	return id, nil
}

// ScopeForUnit returns the game scope used by the moderation authorization
// boundary. An empty scope is platform content and therefore site-admin only.
func (s *Service) ScopeForUnit(ctx context.Context, id uuid.UUID) (string, error) {
	var game string
	if err := s.pool.QueryRow(ctx, `SELECT COALESCE(scope_game, '') FROM core.content_units WHERE id=$1`, id).Scan(&game); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return "", apierr.New(apierr.NotFound, "no such moderation unit")
		}
		return "", fmt.Errorf("load moderation scope: %w", err)
	}
	return game, nil
}

// CanReviewUnit applies the same scope rule to a decision that ListUnits uses
// for paging. Forum posts may carry several game tags, so a moderator of any
// tagged game can review the single publication unit.
func (s *Service) CanReviewUnit(ctx context.Context, id uuid.UUID, games []string) (bool, error) {
	var allowed bool
	if err := s.pool.QueryRow(ctx, `
		SELECT EXISTS (
			SELECT 1 FROM core.content_units c
			WHERE c.id=$1 AND (
				c.scope_game = ANY($2::text[])
				OR (c.source_table='forum_posts' AND EXISTS (
					SELECT 1 FROM core.forum_posts p
					WHERE p.id=c.source_id AND p.game_ids && $2::text[]
				))
			)
		)`, id, games).Scan(&allowed); err != nil {
		return false, fmt.Errorf("check moderation scope: %w", err)
	}
	return allowed, nil
}

func (s *Service) ListUnits(ctx context.Context, filter ListFilter, games []string, viewerID uuid.UUID) (ListResult, error) {
	if filter.Page < 1 {
		filter.Page = 1
	}
	if filter.PageSize < 1 || filter.PageSize > 100 {
		filter.PageSize = 20
	}
	stateFilter := filter.State
	if stateFilter == "all" {
		stateFilter = ""
	}
	args := []any{filter.ContentType, stateFilter, filter.Game, games, filter.PageSize, (filter.Page - 1) * filter.PageSize}
	var count int64
	if err := s.pool.QueryRow(ctx, `
		SELECT count(*) FROM core.content_units
		WHERE ($1 = '' OR content_type = $1)
		  AND ($2 = '' OR state = $2)
		  AND ($3 = '' OR scope_game = $3)
		  AND ($4::text[] IS NULL OR scope_game = ANY($4::text[])
		       OR (source_table='forum_posts' AND EXISTS (
				SELECT 1 FROM core.forum_posts p WHERE p.id=source_id AND p.game_ids && $4::text[]
			)))`, args[:4]...).Scan(&count); err != nil {
		return ListResult{}, fmt.Errorf("count moderation units: %w", err)
	}
	rows, err := s.pool.Query(ctx, `
		SELECT c.id, c.author_id, c.content_type, c.source_table, COALESCE(c.scope_game, ''), c.source_id, c.revision, c.state, c.review_reason, c.title, c.body, c.fields, c.media, COALESCE(c.previous_public, 'null'::jsonb), c.policy_version, c.submitted_at
		FROM core.content_units c
		WHERE ($1 = '' OR content_type = $1)
		  AND ($2 = '' OR state = $2)
		  AND ($3 = '' OR scope_game = $3)
		  AND ($4::text[] IS NULL OR scope_game = ANY($4::text[])
		       OR (source_table='forum_posts' AND EXISTS (
				SELECT 1 FROM core.forum_posts p WHERE p.id=source_id AND p.game_ids && $4::text[]
			)))
		ORDER BY c.submitted_at, c.id LIMIT $5 OFFSET $6`, args...)
	if err != nil {
		return ListResult{}, fmt.Errorf("list moderation units: %w", err)
	}
	defer rows.Close()
	result := ListResult{Count: count, Units: []Unit{}}
	for rows.Next() {
		var u Unit
		if err := rows.Scan(&u.ID, &u.AuthorID, &u.ContentType, &u.SourceTable, &u.Game, &u.SourceID, &u.Revision, &u.State, &u.ReviewReason, &u.Candidate.Title, &u.Candidate.Body, &u.Candidate.Fields, &u.Candidate.Media, &u.PreviousPublic, &u.PolicyVersion, &u.SubmittedAt); err != nil {
			return ListResult{}, fmt.Errorf("scan moderation unit: %w", err)
		}
		if err := s.hydrateUnit(ctx, &u, viewerID); err != nil {
			return ListResult{}, err
		}
		result.Units = append(result.Units, u)
	}
	if err := rows.Err(); err != nil {
		return ListResult{}, fmt.Errorf("iterate moderation units: %w", err)
	}
	return result, nil
}

func (s *Service) loadUnit(ctx context.Context, id uuid.UUID, viewerID uuid.UUID) (Unit, error) {
	var u Unit
	err := s.pool.QueryRow(ctx, `
		SELECT id, author_id, content_type, source_table, COALESCE(scope_game, ''), source_id, revision, state, review_reason, title, body, fields, media, COALESCE(previous_public, 'null'::jsonb), policy_version, submitted_at
		FROM core.content_units WHERE id=$1`, id).Scan(
		&u.ID, &u.AuthorID, &u.ContentType, &u.SourceTable, &u.Game, &u.SourceID, &u.Revision, &u.State, &u.ReviewReason,
		&u.Candidate.Title, &u.Candidate.Body, &u.Candidate.Fields, &u.Candidate.Media, &u.PreviousPublic, &u.PolicyVersion, &u.SubmittedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return Unit{}, apierr.New(apierr.NotFound, "no such moderation unit")
		}
		return Unit{}, fmt.Errorf("load moderation unit: %w", err)
	}
	if err := s.hydrateUnit(ctx, &u, viewerID); err != nil {
		return Unit{}, err
	}
	return u, nil
}

func (s *Service) hydrateUnit(ctx context.Context, u *Unit, viewerID uuid.UUID) error {
	if u.ContentType == "profile" && u.SourceTable == "users" && u.Candidate.Title == "Public avatar update" {
		u.Candidate.Fields = json.RawMessage(`{}`)
		if u.State == "pending" {
			u.Candidate.Fields = json.RawMessage(`{"privateAvatar":true}`)
		}
		u.Candidate.Media = json.RawMessage(`[]`)
	}
	var name string
	if err := s.pool.QueryRow(ctx, `SELECT name FROM core.users WHERE id=$1`, u.AuthorID).Scan(&name); err != nil {
		return fmt.Errorf("load moderation author: %w", err)
	}
	eligibility, err := s.Eligibility(ctx, u.AuthorID)
	if err != nil {
		return err
	}
	u.Author = AuthorSummary{
		ID:                  u.AuthorID,
		Name:                name,
		Tier:                eligibility.Tier,
		EmailVerified:       eligibility.EmailVerified,
		AccountAgeHours:     int(eligibility.AccountAge / time.Hour),
		QualifyingApprovals: eligibility.QualifyingApprovals,
		CleanHistory:        eligibility.CleanHistory,
	}
	u.CanAwardCredit, u.CreditExclusion, err = s.creditEligibility(ctx, u, viewerID)
	if err != nil {
		return err
	}
	u.Audit, err = s.loadUnitAudit(ctx, u.ID)
	return err
}

func (s *Service) creditEligibility(ctx context.Context, u *Unit, viewerID uuid.UUID) (bool, string, error) {
	if u.ContentType == "profile" {
		return false, "profile", nil
	}
	if u.Revision > 1 {
		return false, "revision", nil
	}
	if viewerID != uuid.Nil && viewerID == u.AuthorID {
		return false, "self", nil
	}
	var exists bool
	if err := s.pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM core.moderation_credits WHERE unit_id=$1)`, u.ID).Scan(&exists); err != nil {
		return false, "", fmt.Errorf("check unit credit: %w", err)
	}
	if exists {
		return false, "duplicate", nil
	}
	return true, "", nil
}

func (s *Service) loadUnitAudit(ctx context.Context, unitID uuid.UUID) ([]AuditEntry, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT COALESCE(u.name, 'staff'), d.created_at, d.decision, d.reason
		FROM core.moderation_decisions d
		LEFT JOIN core.users u ON u.id = d.actor_id
		WHERE d.unit_id = $1
		ORDER BY d.created_at ASC, d.id ASC`, unitID)
	if err != nil {
		return nil, fmt.Errorf("load unit audit: %w", err)
	}
	defer rows.Close()
	out := []AuditEntry{}
	for rows.Next() {
		var entry AuditEntry
		if err := rows.Scan(&entry.Actor, &entry.At, &entry.Action, &entry.Reason); err != nil {
			return nil, fmt.Errorf("scan unit audit: %w", err)
		}
		out = append(out, entry)
	}
	return out, rows.Err()
}

func applySourceStateTx(ctx context.Context, tx pgx.Tx, actorID uuid.UUID, sourceTable, scopeGame string, sourceID *uuid.UUID, revision int64, decision, unitState, title, body string, fields []byte) error {
	if sourceID == nil {
		return nil
	}
	sourceStatus := unitState
	if (sourceTable == "forum_posts" || sourceTable == "marker_comments") && revision > 1 && decision == "reject" {
		var f struct {
			Stamp *string `json:"sourceStamp"`
		}
		if err := json.Unmarshal(fields, &f); err != nil {
			return err
		}
		if f.Stamp != nil {
			return nil
		} // Reject only the candidate, never the snapshot it sought to replace.
	}
	if decision == "reject" && revision > 1 && sourceTable != "marker_images" {
		// A rejected replacement leaves the last public snapshot in place.
		sourceStatus = "published"
	}
	if sourceTable == "tool_outputs" {
		if fn := toolOutputHandler(scopeGame); fn != nil {
			return fn(ctx, tx, *sourceID, revision, unitState)
		}
		return nil
	}
	var query string
	switch sourceTable {
	case "marker_comments":
		query = `UPDATE core.marker_comments SET publication_status=$2, body=CASE WHEN $4::boolean THEN $3 ELSE body END WHERE id=$1`
	case "forum_posts":
		query = `UPDATE core.forum_posts SET publication_status=$2, title=CASE WHEN $5::boolean THEN NULLIF($3,'') ELSE title END, body=CASE WHEN $5::boolean THEN NULLIF($4,'') ELSE body END WHERE id=$1`
	case "forum_comments":
		query = `UPDATE core.forum_comments SET publication_status=$2, body=CASE WHEN $4::boolean THEN $3 ELSE body END WHERE id=$1`
	case "marker_images":
		query = `UPDATE core.marker_images SET status=$2, reviewed_by=$3, reviewed_at=now() WHERE id=$1`
	}
	isPublish := decision == "approve" || decision == "restore"
	if query != "" {
		applyCandidate := isPublish && revision > 1
		var args []any
		switch sourceTable {
		case "marker_comments", "forum_comments":
			args = []any{*sourceID, sourceStatus, body, applyCandidate}
		case "forum_posts":
			args = []any{*sourceID, sourceStatus, title, body, applyCandidate}
		case "marker_images":
			args = []any{*sourceID, sourceStatus, actorID}
		}
		if _, err := tx.Exec(ctx, query, args...); err != nil {
			return fmt.Errorf("update published source: %w", err)
		}
		if sourceTable == "marker_comments" {
			imageStatus := sourceStatus
			if decision == "reject" {
				imageStatus = "rejected"
			}
			if _, err := tx.Exec(ctx, `UPDATE core.marker_images SET status=$2, reviewed_by=$3, reviewed_at=now() WHERE comment_id=$1 AND status IN ('pending', 'rejected')`, *sourceID, imageStatus, actorID); err != nil {
				return fmt.Errorf("update marker attachments: %w", err)
			}
		}
	}
	if sourceTable == "users" && isPublish {
		var profile map[string]any
		if err := json.Unmarshal(fields, &profile); err != nil {
			return fmt.Errorf("decode profile candidate: %w", err)
		}
		if name, _ := profile["name"].(string); name != "" {
			if _, err := tx.Exec(ctx, `UPDATE core.users SET name=$2 WHERE id=$1`, *sourceID, name); err != nil {
				return fmt.Errorf("publish profile candidate: %w", err)
			}
		}
		if avatarKey, ok := profile["avatarKey"].(string); ok {
			if err := CheckAvatarTx(ctx, tx, *sourceID, avatarKey); err != nil {
				return err
			}
			var key *string
			if avatarKey != "" {
				key = &avatarKey
			}
			if _, err := tx.Exec(ctx, `UPDATE core.users SET avatar_key=$2 WHERE id=$1`, *sourceID, key); err != nil {
				return fmt.Errorf("publish avatar candidate: %w", err)
			}
		}
	}
	if sourceTable == "forum_posts" && isPublish && revision > 1 {
		var values map[string]json.RawMessage
		if err := json.Unmarshal(fields, &values); err != nil {
			return fmt.Errorf("decode forum candidate: %w", err)
		}
		var gameIDs, tags []string
		_ = json.Unmarshal(values["gameIds"], &gameIDs)
		_ = json.Unmarshal(values["tags"], &tags)
		var topic, videoURL *string
		if raw, ok := values["topic"]; ok && string(raw) != "null" {
			var value string
			if json.Unmarshal(raw, &value) == nil {
				topic = &value
			}
		}
		if raw, ok := values["videoUrl"]; ok && string(raw) != "null" {
			var value string
			if json.Unmarshal(raw, &value) == nil {
				videoURL = &value
			}
		}
		if _, err := tx.Exec(ctx, `UPDATE core.forum_posts SET topic=$2, game_ids=$3, tags=$4, video_url=$5 WHERE id=$1`, *sourceID, topic, gameIDs, tags, videoURL); err != nil {
			return fmt.Errorf("publish forum candidate fields: %w", err)
		}
	}
	if sourceTable == "forum_posts" {
		imageStatus := sourceStatus
		if decision == "reject" && revision > 1 {
			imageStatus = "rejected"
		}
		if _, err := tx.Exec(ctx, `UPDATE core.forum_post_images SET publication_status=$2 WHERE post_id=$1 AND publication_status IN ('pending', 'rejected')`, *sourceID, imageStatus); err != nil {
			return fmt.Errorf("update forum attachments: %w", err)
		}
	}
	return nil
}

func sendModerationNotificationTx(ctx context.Context, tx pgx.Tx, recipient uuid.UUID, unitID, caseID *uuid.UUID, body string) error {
	_, err := tx.Exec(ctx, `
		INSERT INTO core.notifications (id, recipient_id, kind, actor_id, moderation_unit_id, moderation_case_id, body)
		VALUES ($1, $2, 'system', NULL, $3, $4, $5)`,
		uuid.New(), recipient, unitID, caseID, body)
	if err != nil {
		return fmt.Errorf("write moderation notification: %w", err)
	}
	return nil
}

func reevaluateTrustTx(ctx context.Context, tx pgx.Tx, userID uuid.UUID) error {
	// Lift violation-triggered restrictions when active violations drop below the
	// threshold and no administrator hold remains.
	if _, err := tx.Exec(ctx, `
		UPDATE core.moderation_trust t
		SET tier = 'new', restricted_until = NULL, revision = t.revision + 1, updated_at = now()
		WHERE t.user_id = $1
		  AND t.tier = 'restricted'
		  AND (t.administrator_hold IS NULL OR btrim(t.administrator_hold) = '')
		  AND (SELECT count(*) FROM core.moderation_violations v WHERE v.user_id = t.user_id AND v.severity = 'serious' AND v.overturned_at IS NULL AND v.created_at >= now() - interval '30 days') = 0
		  AND (SELECT count(*) FROM core.moderation_violations v WHERE v.user_id = t.user_id AND v.severity = 'ordinary' AND v.overturned_at IS NULL AND v.created_at >= now() - interval '30 days') < $2`,
		userID, OrdinaryViolationsLimit); err != nil {
		return fmt.Errorf("re-evaluate restriction recovery: %w", err)
	}
	// Promote when all automatic promotion criteria hold and no hold or restriction blocks it.
	if _, err := tx.Exec(ctx, `
		UPDATE core.moderation_trust t
		SET tier = 'trusted', revision = t.revision + 1, updated_at = now()
		FROM core.users u
		WHERE t.user_id = $1
		  AND u.id = t.user_id
		  AND t.tier = 'new'
		  AND (t.administrator_hold IS NULL OR btrim(t.administrator_hold) = '')
		  AND (t.restricted_until IS NULL OR t.restricted_until <= now())
		  AND u.is_active
		  AND u.is_verified
		  AND u.created_at <= now() - interval '72 hours'
		  AND t.qualifying_approvals >= $2
		  AND NOT EXISTS (
			SELECT 1 FROM core.moderation_violations v
			WHERE v.user_id = t.user_id AND v.overturned_at IS NULL AND v.created_at >= now() - interval '30 days'
		  )`, userID, QualifyingApprovals); err != nil {
		return fmt.Errorf("promote trusted author: %w", err)
	}
	return nil
}

func (s *Service) DecideUnit(ctx context.Context, actor auth.Principal, id uuid.UUID, expectedRevision int64, decision, classification, reason, evidence string, credit bool) error {
	trimmedReason := strings.TrimSpace(reason)
	trimmedEvidence := strings.TrimSpace(evidence)
	if decision != "approve" && decision != "reject" {
		return apierr.New(apierr.Validation, "unsupported content decision")
	}
	if decision == "reject" && trimmedReason == "" {
		return apierr.New(apierr.Validation, "decision reason is required")
	}
	if decision == "approve" && !credit && trimmedReason == "" {
		return apierr.New(apierr.Validation, "a reason is required when approving without qualification credit")
	}
	if decision == "approve" && trimmedReason == "" {
		trimmedReason = "Approved"
	}
	if classification != "quality" && trimmedEvidence == "" {
		return apierr.New(apierr.Validation, "confirmed violations require evidence")
	}
	if decision == "approve" && classification != "quality" {
		return apierr.New(apierr.Validation, "an approved submission cannot carry a violation classification")
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin moderation decision: %w", err)
	}
	defer tx.Rollback(ctx)
	var author uuid.UUID
	if err = lockCommunitySource(ctx, tx, id); err != nil {
		return err
	}
	if err = lockUnitProfile(ctx, tx, id); err != nil {
		return err
	}
	var contentType, state, sourceTable, scopeGame string
	var sourceID *uuid.UUID
	var fields, media []byte
	var title, body string
	var revision int64
	err = tx.QueryRow(ctx, `SELECT author_id, content_type, state, source_table, COALESCE(scope_game, ''), source_id, revision, title, body, fields, media FROM core.content_units WHERE id=$1 AND revision=$2 FOR UPDATE`, id, expectedRevision).Scan(&author, &contentType, &state, &sourceTable, &scopeGame, &sourceID, &revision, &title, &body, &fields, &media)
	_ = media
	if errors.Is(err, pgx.ErrNoRows) {
		return apierr.New(apierr.Integrity, "the content revision changed")
	}
	if err != nil {
		return fmt.Errorf("lock moderation unit: %w", err)
	}
	if state != "pending" {
		return apierr.New(apierr.Integrity, "the content is no longer pending")
	}
	if sourceTable == "users" {
		if sourceID == nil {
			return profileConflict()
		}
		stale, e := profileSuperseded(ctx, tx, *sourceID, id, revision)
		if e != nil {
			return e
		}
		if stale {
			return profileConflict()
		}
		field, e := candidateField(Candidate{Title: title, Fields: fields, Body: body, Media: media})
		if e != nil {
			return e
		}
		ids, e := profilePending(ctx, tx, *sourceID, field)
		if e != nil {
			return e
		}
		if len(ids) == 0 || ids[0] != id {
			return profileConflict()
		}
		if e = withdrawProfile(ctx, tx, ids[1:]); e != nil {
			return e
		}
	}
	if credit && decision == "approve" {
		if actor.ID == author {
			return apierr.New(apierr.Validation, "a reviewer cannot earn credit for their own submission")
		}
		if contentType == "profile" {
			return apierr.New(apierr.Validation, "profile changes do not earn qualification credit")
		}
		if revision > 1 {
			return apierr.New(apierr.Validation, "replacement revisions do not earn additional qualification credit")
		}
	}
	unitState := "rejected"
	if decision == "approve" {
		if sourceTable == "marker_comments" {
			if err := s.activatePrivateMarker(ctx, tx, id, revision, fields); err != nil {
				return err
			}
		}
		if sourceTable == "forum_posts" {
			if err := s.activatePrivatePost(ctx, tx, id, revision, fields); err != nil {
				return err
			}
		}
		if contentType == "profile" && sourceTable == "users" && title == "Public avatar update" {
			if !actor.IsSuperuser {
				return apierr.New(apierr.Forbidden, "site administrator required")
			}
			if s.checkAvatar == nil {
				return apierr.New(apierr.StorageUnavailable, "candidate image unavailable")
			}
			if err := s.checkAvatar(ctx, tx, id, revision); err != nil {
				return err
			}
		}
		unitState = "published"
	}
	if err := applySourceStateTx(ctx, tx, actor.ID, sourceTable, scopeGame, sourceID, revision, decision, unitState, title, body, fields); err != nil {
		return err
	}
	if _, err = tx.Exec(ctx, `UPDATE core.content_units SET state=$2, published_at=CASE WHEN $2='published' THEN now() ELSE published_at END, updated_at=now() WHERE id=$1`, id, unitState); err != nil {
		return fmt.Errorf("update moderation unit: %w", err)
	}
	decisionID := uuid.New()
	if _, err = tx.Exec(ctx, `INSERT INTO core.moderation_decisions (id,unit_id,expected_revision,actor_id,decision,classification,qualification_credit,reason,evidence) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, decisionID, id, expectedRevision, actor.ID, decision, classification, credit && decision == "approve", trimmedReason, trimmedEvidence); err != nil {
		return fmt.Errorf("record moderation decision: %w", err)
	}
	if s.avatarReuse && decision == "approve" && sourceTable == "users" && title == "Public avatar update" && contentType == "profile" && actor.IsSuperuser && actor.ID != author && sourceID != nil && *sourceID == author && screenEligible(ctx, tx, author) {
		if _, err = tx.Exec(ctx, `INSERT INTO core.avatar_approvals(decision_id,original_unit,owner_id,avatar_key) SELECT $1,id,author_id,fields->>'avatarKey' FROM core.content_units WHERE id=$2 AND revision=$3 AND state='published'`, decisionID, id, expectedRevision); err != nil {
			return err
		}
		if err = bindCurrentAvatar(ctx, tx, author, decisionID); err != nil {
			return err
		}
	}
	if classification != "quality" && decision == "reject" {
		severity := classification
		if _, err = tx.Exec(ctx, `INSERT INTO core.moderation_violations (id,user_id,unit_id,severity,evidence) VALUES ($1,$2,$3,$4,$5)`, uuid.New(), author, id, severity, trimmedEvidence); err != nil {
			return fmt.Errorf("record moderation violation: %w", err)
		}
		var ordinaryCount, seriousCount int
		if err = tx.QueryRow(ctx, `
			SELECT
				COALESCE(count(*) FILTER (WHERE severity = 'ordinary'), 0),
				COALESCE(count(*) FILTER (WHERE severity = 'serious'), 0)
			FROM core.moderation_violations
			WHERE user_id = $1 AND overturned_at IS NULL AND created_at >= now() - interval '30 days'`, author).Scan(&ordinaryCount, &seriousCount); err != nil {
			return fmt.Errorf("count active violations: %w", err)
		}
		if seriousCount > 0 || ordinaryCount >= OrdinaryViolationsLimit {
			if _, err = tx.Exec(ctx, `
				INSERT INTO core.moderation_trust (user_id, tier, qualifying_approvals, restricted_until, revision)
				VALUES ($1, 'restricted', 0, now() + interval '30 days', 1)
				ON CONFLICT (user_id) DO UPDATE SET
					tier = 'restricted',
					qualifying_approvals = 0,
					restricted_until = now() + interval '30 days',
					revision = core.moderation_trust.revision + 1,
					updated_at = now()`, author); err != nil {
				return fmt.Errorf("restrict author: %w", err)
			}
		}
	}
	if credit && decision == "approve" {
		tag, err := tx.Exec(ctx, `INSERT INTO core.moderation_credits (id,unit_id,reviewer_id,author_id,reason) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (unit_id) DO NOTHING`, uuid.New(), id, actor.ID, author, trimmedReason)
		if err != nil {
			return fmt.Errorf("record moderation credit: %w", err)
		}
		if tag.RowsAffected() > 0 {
			if _, err = tx.Exec(ctx, `INSERT INTO core.moderation_trust (user_id, qualifying_approvals, tier, revision) VALUES ($1, 1, 'new', 1) ON CONFLICT (user_id) DO UPDATE SET qualifying_approvals = core.moderation_trust.qualifying_approvals + 1, revision = core.moderation_trust.revision + 1, updated_at=now()`, author); err != nil {
				return fmt.Errorf("record qualification progress: %w", err)
			}
		}
		if err := reevaluateTrustTx(ctx, tx, author); err != nil {
			return err
		}
	}
	noticeBody := fmt.Sprintf("Moderation decision (%s): %s", unitState, trimmedReason)
	unitRef := id
	if err := sendModerationNotificationTx(ctx, tx, author, &unitRef, nil, noticeBody); err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit moderation decision: %w", err)
	}
	return nil
}

// WithdrawPendingUnits marks any pending moderation units for a source withdrawn
// when the author cancels or deletes an unpublished submission.
func (s *Service) WithdrawPendingUnitsTx(ctx context.Context, tx pgx.Tx, sourceTable string, sourceID uuid.UUID, newState string) error {
	if newState != "withdrawn" && newState != "deleted" {
		newState = "withdrawn"
	}
	_, err := tx.Exec(ctx, `
		UPDATE core.content_units
		SET state = $3, updated_at = now()
		WHERE source_table = $1 AND source_id = $2 AND state = 'pending'`, sourceTable, sourceID, newState)
	if err != nil {
		return fmt.Errorf("withdraw pending moderation units: %w", err)
	}
	return nil
}
