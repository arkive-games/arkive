// Package builds implements cloud-saved RO3 builds: private owner drafts,
// retry-safe creates, revision-checked updates, moderated public snapshots, and
// per-account favorites.
package builds

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"math/big"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/arkive-games/arkive/backend-go/internal/core/policy"
	"github.com/arkive-games/arkive/backend-go/internal/platform/apierr"
)

const (
	MaxPerOwner      = 50
	MaxDataBytes     = 128 * 1024
	maxTitleRunes    = 60
	maxSummaryRunes  = 500
	maxRequestIDLen  = 128
	publicIDLen      = 10
	DefaultPageSize  = 20
	MaxPageSize      = 50
	requiredSchemaV2 = 2
)

// Error codes owned by the RO3 builds surface.
const (
	LimitReached     apierr.Code = "BuildLimitReachedError"
	RevisionConflict apierr.Code = "BuildRevisionConflictError"
)

// PublicationState distinguishes private drafts, pending review candidates,
// published snapshots, and rejected publication requests.
type PublicationState string

const (
	StatePrivate   PublicationState = "private"
	StatePending   PublicationState = "pending"
	StatePublished PublicationState = "published"
	StateRejected  PublicationState = "rejected"
)

// CloudBuild is the wire representation returned to RO3 clients.
type CloudBuild struct {
	ID                string           `json:"id"`
	Revision          int64            `json:"revision"`
	PublishedRevision *int64           `json:"publishedRevision"`
	PendingRevision   *int64           `json:"pendingRevision,omitempty"`
	PublicationState  PublicationState `json:"publicationState" enum:"private,pending,published,rejected"`
	Editable          bool             `json:"editable"`
	Favorited         bool             `json:"favorited"`
	Data              map[string]any   `json:"data"`
}

// Page is a paginated list of builds.
type Page struct {
	Items []CloudBuild `json:"items"`
	Total int64        `json:"total"`
}

// ListQuery filters and paginates a build collection.
type ListQuery struct {
	Collection string
	Search     string
	Root       int
	Branch     int
	Page       int
	PageSize   int
}

// Service implements RO3 cloud build operations.
type Service struct {
	pool   *pgxpool.Pool
	policy *policy.Service
}

// NewService constructs the RO3 builds service.
func NewService(pool *pgxpool.Pool, policySvc *policy.Service) *Service {
	return &Service{pool: pool, policy: policySvc}
}

// ApplyModerationDecisionTx advances or rejects an RO3 build's public snapshot
// inside the core moderation decision transaction.
func ApplyModerationDecisionTx(ctx context.Context, tx pgx.Tx, sourceID uuid.UUID, revision int64, state string) error {
	switch state {
	case "published":
		_, err := tx.Exec(ctx, `
			UPDATE ro3.builds
			SET published_revision  = COALESCE(pending_revision, $2),
			    published_title     = title,
			    published_summary   = summary,
			    published_job_id    = job_id,
			    published_root_id   = root_id,
			    published_branch_id = branch_id,
			    published_data      = data,
			    published_at        = COALESCE(published_at, now()),
			    pending_revision    = NULL,
			    publication_state   = 'published',
			    updated_at          = now()
			WHERE id = $1`, sourceID, revision)
		if err != nil {
			return fmt.Errorf("publish approved ro3 build: %w", err)
		}
	case "rejected":
		_, err := tx.Exec(ctx, `
			UPDATE ro3.builds
			SET pending_revision  = NULL,
			    publication_state = CASE WHEN published_revision IS NOT NULL THEN 'published' ELSE 'rejected' END,
			    updated_at        = now()
			WHERE id = $1`, sourceID)
		if err != nil {
			return fmt.Errorf("mark rejected ro3 build: %w", err)
		}
	case "hidden":
		_, err := tx.Exec(ctx, `
			UPDATE ro3.builds
			SET published_revision  = NULL,
			    published_title     = NULL,
			    published_summary   = NULL,
			    published_job_id    = NULL,
			    published_root_id   = NULL,
			    published_branch_id = NULL,
			    published_data      = NULL,
			    published_at        = NULL,
			    pending_revision    = NULL,
			    publication_state   = 'private',
			    updated_at          = now()
			WHERE id = $1`, sourceID)
		if err != nil {
			return fmt.Errorf("hide ro3 build: %w", err)
		}
	}
	return nil
}

type parsedPayload struct {
	title    string
	summary  string
	jobID    int32
	rootID   int32
	branchID int32
	raw      []byte
}

func careerRoot(jobID int32) int32 {
	root := (jobID/1000)*1000 + 100
	switch root {
	case 1100, 2100, 3100, 4100, 5100, 6100:
		return root
	default:
		return 0
	}
}

func validatePayload(data map[string]any) (parsedPayload, error) {
	if data == nil {
		return parsedPayload{}, apierr.New(apierr.Validation, "build data is required")
	}
	v, err := readInt(data["schemaVersion"], "schemaVersion")
	if err != nil || v != requiredSchemaV2 {
		return parsedPayload{}, apierr.New(apierr.Validation, "build data must carry schemaVersion 2")
	}
	rawTitle, _ := data["title"].(string)
	title := strings.TrimSpace(rawTitle)
	if n := utf8.RuneCountInString(title); n < 1 || n > maxTitleRunes {
		return parsedPayload{}, apierr.New(apierr.Validation, fmt.Sprintf("build title must be 1 to %d characters", maxTitleRunes))
	}
	rawSummary, _ := data["summary"].(string)
	summary := strings.TrimSpace(rawSummary)
	if utf8.RuneCountInString(summary) > maxSummaryRunes {
		return parsedPayload{}, apierr.New(apierr.Validation, fmt.Sprintf("build summary must be at most %d characters", maxSummaryRunes))
	}
	jobID, err := readInt(data["jobId"], "jobId")
	if err != nil || jobID <= 0 {
		return parsedPayload{}, apierr.New(apierr.Validation, "jobId must be a positive integer")
	}
	branchID, err := readInt(data["branchId"], "branchId")
	if err != nil || branchID <= 0 {
		return parsedPayload{}, apierr.New(apierr.Validation, "branchId must be a positive integer")
	}
	// Strip client-only fields if any sneaked through.
	cleaned := make(map[string]any, len(data))
	for k, val := range data {
		if k == "id" || k == "original" || k == "recovery" || k == "owner" || k == "ownerId" {
			continue
		}
		cleaned[k] = val
	}
	cleaned["title"] = title
	raw, err := json.Marshal(cleaned)
	if err != nil {
		return parsedPayload{}, apierr.New(apierr.Validation, "build data cannot be encoded as JSON")
	}
	if len(raw) > MaxDataBytes {
		return parsedPayload{}, apierr.New(apierr.RequestEntityTooBig, fmt.Sprintf("build data exceeds %d bytes", MaxDataBytes))
	}
	return parsedPayload{
		title:    title,
		summary:  summary,
		jobID:    int32(jobID),
		rootID:   careerRoot(int32(jobID)),
		branchID: int32(branchID),
		raw:      raw,
	}, nil
}

func readInt(v any, field string) (int, error) {
	switch n := v.(type) {
	case float64:
		if math.IsNaN(n) || math.IsInf(n, 0) || math.Trunc(n) != n {
			return 0, fmt.Errorf("%s must be an integer", field)
		}
		return int(n), nil
	case int:
		return n, nil
	case int32:
		return int(n), nil
	case int64:
		return int(n), nil
	case json.Number:
		i, err := n.Int64()
		return int(i), err
	default:
		return 0, fmt.Errorf("%s must be an integer", field)
	}
}

const publicIDAlphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"

func newPublicID() (string, error) {
	var b strings.Builder
	b.Grow(publicIDLen)
	max := big.NewInt(int64(len(publicIDAlphabet)))
	for range publicIDLen {
		n, err := rand.Int(rand.Reader, max)
		if err != nil {
			return "", fmt.Errorf("generate public build id: %w", err)
		}
		b.WriteByte(publicIDAlphabet[n.Int64()])
	}
	return b.String(), nil
}

func decodeData(raw []byte) (map[string]any, error) {
	var out map[string]any
	if err := json.Unmarshal(raw, &out); err != nil {
		return nil, fmt.Errorf("decode build data: %w", err)
	}
	if out == nil {
		out = map[string]any{}
	}
	return out, nil
}

// List returns a filtered, paginated page from public, mine, or favorites.
func (s *Service) List(ctx context.Context, viewer *uuid.UUID, q ListQuery) (Page, error) {
	if q.Page < 1 {
		q.Page = 1
	}
	if q.PageSize < 1 {
		q.PageSize = DefaultPageSize
	}
	if q.PageSize > MaxPageSize {
		q.PageSize = MaxPageSize
	}
	search := strings.TrimSpace(q.Search)
	pattern := ""
	if search != "" {
		pattern = "%" + search + "%"
	}
	offset := (q.Page - 1) * q.PageSize

	switch q.Collection {
	case "public":
		return s.listPublic(ctx, viewer, pattern, q.Root, q.Branch, q.PageSize, offset)
	case "mine":
		if viewer == nil {
			return Page{}, apierr.New(apierr.Unauthorized, "authentication required")
		}
		return s.listMine(ctx, *viewer, pattern, q.Root, q.Branch, q.PageSize, offset)
	case "favorites":
		if viewer == nil {
			return Page{}, apierr.New(apierr.Unauthorized, "authentication required")
		}
		return s.listFavorites(ctx, *viewer, pattern, q.Root, q.Branch, q.PageSize, offset)
	default:
		return Page{}, apierr.New(apierr.Validation, "collection must be public, mine, or favorites")
	}
}

func (s *Service) listPublic(ctx context.Context, viewer *uuid.UUID, pattern string, root, branch, limit, offset int) (Page, error) {
	var total int64
	if err := s.pool.QueryRow(ctx, `
		SELECT count(*)
		FROM ro3.builds b
		WHERE b.published_revision IS NOT NULL
		  AND ($1 = '' OR b.published_title ILIKE $1 OR b.published_summary ILIKE $1)
		  AND ($2 = 0 OR b.published_root_id = $2)
		  AND ($3 = 0 OR b.published_branch_id = $3)`, pattern, root, branch).Scan(&total); err != nil {
		return Page{}, fmt.Errorf("count public ro3 builds: %w", err)
	}
	rows, err := s.pool.Query(ctx, `
		SELECT b.public_id, b.published_revision, b.published_data,
		       CASE WHEN $4::uuid IS NULL THEN false ELSE EXISTS (
		           SELECT 1 FROM ro3.build_favorites f WHERE f.user_id = $4::uuid AND f.build_id = b.id
		       ) END AS favorited
		FROM ro3.builds b
		WHERE b.published_revision IS NOT NULL
		  AND ($1 = '' OR b.published_title ILIKE $1 OR b.published_summary ILIKE $1)
		  AND ($2 = 0 OR b.published_root_id = $2)
		  AND ($3 = 0 OR b.published_branch_id = $3)
		ORDER BY b.published_at DESC, b.id DESC
		LIMIT $5 OFFSET $6`, pattern, root, branch, viewer, limit, offset)
	if err != nil {
		return Page{}, fmt.Errorf("list public ro3 builds: %w", err)
	}
	defer rows.Close()
	items := []CloudBuild{}
	for rows.Next() {
		var pubID string
		var pubRev int64
		var raw []byte
		var fav bool
		if err := rows.Scan(&pubID, &pubRev, &raw, &fav); err != nil {
			return Page{}, fmt.Errorf("scan public ro3 build: %w", err)
		}
		data, err := decodeData(raw)
		if err != nil {
			return Page{}, err
		}
		revCopy := pubRev
		items = append(items, CloudBuild{
			ID:                pubID,
			Revision:          pubRev,
			PublishedRevision: &revCopy,
			PublicationState:  StatePublished,
			Editable:          false,
			Favorited:         fav,
			Data:              data,
		})
	}
	return Page{Items: items, Total: total}, rows.Err()
}

func (s *Service) listMine(ctx context.Context, owner uuid.UUID, pattern string, root, branch, limit, offset int) (Page, error) {
	var total int64
	if err := s.pool.QueryRow(ctx, `
		SELECT count(*)
		FROM ro3.builds b
		WHERE b.owner_id = $1
		  AND ($2 = '' OR b.title ILIKE $2 OR b.summary ILIKE $2)
		  AND ($3 = 0 OR b.root_id = $3)
		  AND ($4 = 0 OR b.branch_id = $4)`, owner, pattern, root, branch).Scan(&total); err != nil {
		return Page{}, fmt.Errorf("count owned ro3 builds: %w", err)
	}
	rows, err := s.pool.Query(ctx, `
		SELECT b.public_id, b.revision, b.published_revision, b.pending_revision, b.publication_state, b.data,
		       EXISTS (SELECT 1 FROM ro3.build_favorites f WHERE f.user_id = $1 AND f.build_id = b.id) AS favorited
		FROM ro3.builds b
		WHERE b.owner_id = $1
		  AND ($2 = '' OR b.title ILIKE $2 OR b.summary ILIKE $2)
		  AND ($3 = 0 OR b.root_id = $3)
		  AND ($4 = 0 OR b.branch_id = $4)
		ORDER BY b.updated_at DESC, b.id DESC
		LIMIT $5 OFFSET $6`, owner, pattern, root, branch, limit, offset)
	if err != nil {
		return Page{}, fmt.Errorf("list owned ro3 builds: %w", err)
	}
	defer rows.Close()
	items := []CloudBuild{}
	for rows.Next() {
		var pubID, state string
		var rev int64
		var pubRev, pendRev *int64
		var raw []byte
		var fav bool
		if err := rows.Scan(&pubID, &rev, &pubRev, &pendRev, &state, &raw, &fav); err != nil {
			return Page{}, fmt.Errorf("scan owned ro3 build: %w", err)
		}
		data, err := decodeData(raw)
		if err != nil {
			return Page{}, err
		}
		items = append(items, CloudBuild{
			ID:                pubID,
			Revision:          rev,
			PublishedRevision: pubRev,
			PendingRevision:   pendRev,
			PublicationState:  PublicationState(state),
			Editable:          true,
			Favorited:         fav,
			Data:              data,
		})
	}
	return Page{Items: items, Total: total}, rows.Err()
}

func (s *Service) listFavorites(ctx context.Context, viewer uuid.UUID, pattern string, root, branch, limit, offset int) (Page, error) {
	var total int64
	if err := s.pool.QueryRow(ctx, `
		SELECT count(*)
		FROM ro3.build_favorites f
		JOIN ro3.builds b ON b.id = f.build_id
		WHERE f.user_id = $1
		  AND b.published_revision IS NOT NULL
		  AND ($2 = '' OR b.published_title ILIKE $2 OR b.published_summary ILIKE $2)
		  AND ($3 = 0 OR b.published_root_id = $3)
		  AND ($4 = 0 OR b.published_branch_id = $4)`, viewer, pattern, root, branch).Scan(&total); err != nil {
		return Page{}, fmt.Errorf("count favorite ro3 builds: %w", err)
	}
	rows, err := s.pool.Query(ctx, `
		SELECT b.public_id, b.published_revision, b.published_data
		FROM ro3.build_favorites f
		JOIN ro3.builds b ON b.id = f.build_id
		WHERE f.user_id = $1
		  AND b.published_revision IS NOT NULL
		  AND ($2 = '' OR b.published_title ILIKE $2 OR b.published_summary ILIKE $2)
		  AND ($3 = 0 OR b.published_root_id = $3)
		  AND ($4 = 0 OR b.published_branch_id = $4)
		ORDER BY f.created_at DESC, b.id DESC
		LIMIT $5 OFFSET $6`, viewer, pattern, root, branch, limit, offset)
	if err != nil {
		return Page{}, fmt.Errorf("list favorite ro3 builds: %w", err)
	}
	defer rows.Close()
	items := []CloudBuild{}
	for rows.Next() {
		var pubID string
		var pubRev int64
		var raw []byte
		if err := rows.Scan(&pubID, &pubRev, &raw); err != nil {
			return Page{}, fmt.Errorf("scan favorite ro3 build: %w", err)
		}
		data, err := decodeData(raw)
		if err != nil {
			return Page{}, err
		}
		revCopy := pubRev
		items = append(items, CloudBuild{
			ID:                pubID,
			Revision:          pubRev,
			PublishedRevision: &revCopy,
			PublicationState:  StatePublished,
			Editable:          false,
			Favorited:         true,
			Data:              data,
		})
	}
	return Page{Items: items, Total: total}, rows.Err()
}

// GetPublic returns the published snapshot only (never private drafts), with
// editable=false even for its owner.
func (s *Service) GetPublic(ctx context.Context, viewer *uuid.UUID, publicID string) (CloudBuild, error) {
	var pubRev int64
	var raw []byte
	var fav bool
	err := s.pool.QueryRow(ctx, `
		SELECT b.published_revision, b.published_data,
		       CASE WHEN $2::uuid IS NULL THEN false ELSE EXISTS (
		           SELECT 1 FROM ro3.build_favorites f WHERE f.user_id = $2::uuid AND f.build_id = b.id
		       ) END AS favorited
		FROM ro3.builds b
		WHERE b.public_id = $1 AND b.published_revision IS NOT NULL`, publicID, viewer).Scan(&pubRev, &raw, &fav)
	if errors.Is(err, pgx.ErrNoRows) {
		return CloudBuild{}, apierr.New(apierr.NotFound, "no such published build")
	}
	if err != nil {
		return CloudBuild{}, fmt.Errorf("load public ro3 build: %w", err)
	}
	data, err := decodeData(raw)
	if err != nil {
		return CloudBuild{}, err
	}
	revCopy := pubRev
	return CloudBuild{
		ID:                publicID,
		Revision:          pubRev,
		PublishedRevision: &revCopy,
		PublicationState:  StatePublished,
		Editable:          false,
		Favorited:         fav,
		Data:              data,
	}, nil
}

// Create stores a private build draft, deduplicated by (owner, requestId).
func (s *Service) Create(ctx context.Context, owner uuid.UUID, requestID string, data map[string]any) (CloudBuild, error) {
	reqID := strings.TrimSpace(requestID)
	if reqID == "" || len(reqID) > maxRequestIDLen {
		return CloudBuild{}, apierr.New(apierr.Validation, "requestId is required")
	}
	parsed, err := validatePayload(data)
	if err != nil {
		return CloudBuild{}, err
	}

	// Fast-path retry deduplication for an already-created requestId.
	if existing, ok, err := s.loadOwnedByRequestID(ctx, owner, reqID); err != nil {
		return CloudBuild{}, err
	} else if ok {
		return existing, nil
	}

	var count int
	if err := s.pool.QueryRow(ctx, `SELECT count(*) FROM ro3.builds WHERE owner_id = $1`, owner).Scan(&count); err != nil {
		return CloudBuild{}, fmt.Errorf("count owner ro3 builds: %w", err)
	}
	if count >= MaxPerOwner {
		return CloudBuild{}, apierr.New(LimitReached, fmt.Sprintf("an account holds at most %d builds", MaxPerOwner)).WithStatus(409)
	}

	pubID, err := newPublicID()
	if err != nil {
		return CloudBuild{}, err
	}
	_, err = s.pool.Exec(ctx, `
		INSERT INTO ro3.builds (
			public_id, owner_id, create_request_id, schema_version, revision,
			title, summary, job_id, root_id, branch_id, data, publication_state
		) VALUES ($1, $2, $3, 2, 1, $4, $5, $6, $7, $8, $9, 'private')`,
		pubID, owner, reqID, parsed.title, parsed.summary, parsed.jobID, parsed.rootID, parsed.branchID, parsed.raw)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			if existing, ok, loadErr := s.loadOwnedByRequestID(ctx, owner, reqID); loadErr == nil && ok {
				return existing, nil
			}
		}
		return CloudBuild{}, fmt.Errorf("create ro3 build: %w", err)
	}
	return s.loadOwnedByPublicID(ctx, owner, pubID)
}

// Update saves a revision-checked private draft without changing the published snapshot.
func (s *Service) Update(ctx context.Context, owner uuid.UUID, publicID string, revision int64, data map[string]any) (CloudBuild, error) {
	if revision < 1 {
		return CloudBuild{}, apierr.New(apierr.Validation, "revision must be positive")
	}
	parsed, err := validatePayload(data)
	if err != nil {
		return CloudBuild{}, err
	}
	tag, err := s.pool.Exec(ctx, `
		UPDATE ro3.builds
		SET title = $4, summary = $5, job_id = $6, root_id = $7, branch_id = $8, data = $9,
		    revision = revision + 1, updated_at = now()
		WHERE public_id = $1 AND owner_id = $2 AND revision = $3`,
		publicID, owner, revision, parsed.title, parsed.summary, parsed.jobID, parsed.rootID, parsed.branchID, parsed.raw)
	if err != nil {
		return CloudBuild{}, fmt.Errorf("update ro3 build: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return CloudBuild{}, s.ownedRevisionOrNotFound(ctx, owner, publicID)
	}
	return s.loadOwnedByPublicID(ctx, owner, publicID)
}

// Publish requests publication of precisely the indicated saved revision under
// the unified content moderation policy. Trusted, email-verified accounts
// publish atomically; all others queue a moderation candidate without advancing
// the public snapshot.
func (s *Service) Publish(ctx context.Context, owner uuid.UUID, publicID string, revision int64) (CloudBuild, error) {
	if revision < 1 {
		return CloudBuild{}, apierr.New(apierr.Validation, "revision must be positive")
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return CloudBuild{}, fmt.Errorf("begin ro3 publish: %w", err)
	}
	defer tx.Rollback(ctx)

	var id uuid.UUID
	var curRev int64
	var pubRev *int64
	var title, summary string
	var jobID, rootID, branchID int32
	var raw []byte
	var prevPubRaw []byte
	err = tx.QueryRow(ctx, `
		SELECT id, revision, published_revision, title, summary, job_id, root_id, branch_id, data, published_data
		FROM ro3.builds
		WHERE public_id = $1 AND owner_id = $2
		FOR UPDATE`, publicID, owner).Scan(&id, &curRev, &pubRev, &title, &summary, &jobID, &rootID, &branchID, &raw, &prevPubRaw)
	if errors.Is(err, pgx.ErrNoRows) {
		return CloudBuild{}, apierr.New(apierr.NotFound, "no such build")
	}
	if err != nil {
		return CloudBuild{}, fmt.Errorf("lock ro3 build for publish: %w", err)
	}
	if curRev != revision {
		return CloudBuild{}, apierr.New(RevisionConflict, "build revision does not match latest saved draft").WithStatus(409)
	}

	status, reviewReason := "published", "trusted"
	if s.policy != nil {
		status, reviewReason, err = s.policy.PublicationStatus(ctx, owner)
		if err != nil {
			return CloudBuild{}, err
		}
	}

	if status == "published" {
		if _, err := tx.Exec(ctx, `
			UPDATE ro3.builds
			SET published_revision  = $2,
			    published_title     = title,
			    published_summary   = summary,
			    published_job_id    = job_id,
			    published_root_id   = root_id,
			    published_branch_id = branch_id,
			    published_data      = data,
			    published_at        = now(),
			    pending_revision    = NULL,
			    publication_state   = 'published',
			    updated_at          = now()
			WHERE id = $1`, id, revision); err != nil {
			return CloudBuild{}, fmt.Errorf("publish ro3 build snapshot: %w", err)
		}
		if s.policy != nil {
			if err := s.policy.WithdrawPendingUnitsTx(ctx, tx, "tool_outputs", id, "withdrawn"); err != nil {
				return CloudBuild{}, err
			}
		}
	} else {
		if _, err := tx.Exec(ctx, `
			UPDATE ro3.builds
			SET pending_revision  = $2,
			    publication_state = 'pending',
			    updated_at        = now()
			WHERE id = $1`, id, revision); err != nil {
			return CloudBuild{}, fmt.Errorf("queue ro3 build publication: %w", err)
		}
		fields, _ := json.Marshal(map[string]any{
			"publicId": publicID,
			"jobId":    jobID,
			"rootId":   rootID,
			"branchId": branchID,
			"revision": revision,
		})
		var prevPub json.RawMessage
		if len(prevPubRaw) > 0 {
			prevPub = prevPubRaw
		}
		if s.policy != nil {
			// Withdraw any older pending unit before queuing this exact revision so
			// only one active candidate sits in the moderation queue.
			if err := s.policy.WithdrawPendingUnitsTx(ctx, tx, "tool_outputs", id, "withdrawn"); err != nil {
				return CloudBuild{}, err
			}
			unitRev := revision
			if pubRev != nil && unitRev <= 1 {
				unitRev = 2
			}
			if _, err := s.policy.CreateRevisionUnitTx(ctx, tx, owner, "build", "tool_outputs", "ro3", &id, unitRev, reviewReason, policy.Candidate{
				Title:  title,
				Body:   summary,
				Fields: fields,
			}, prevPub); err != nil {
				return CloudBuild{}, err
			}
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return CloudBuild{}, fmt.Errorf("commit ro3 publish: %w", err)
	}
	return s.loadOwnedByPublicID(ctx, owner, publicID)
}

// Unpublish withdraws public visibility and any queued publication request.
func (s *Service) Unpublish(ctx context.Context, owner uuid.UUID, publicID string, revision int64) (CloudBuild, error) {
	if revision < 1 {
		return CloudBuild{}, apierr.New(apierr.Validation, "revision must be positive")
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return CloudBuild{}, fmt.Errorf("begin ro3 unpublish: %w", err)
	}
	defer tx.Rollback(ctx)

	var id uuid.UUID
	var curRev int64
	err = tx.QueryRow(ctx, `SELECT id, revision FROM ro3.builds WHERE public_id=$1 AND owner_id=$2 FOR UPDATE`, publicID, owner).Scan(&id, &curRev)
	if errors.Is(err, pgx.ErrNoRows) {
		return CloudBuild{}, apierr.New(apierr.NotFound, "no such build")
	}
	if err != nil {
		return CloudBuild{}, fmt.Errorf("lock ro3 build for unpublish: %w", err)
	}
	if curRev != revision {
		return CloudBuild{}, apierr.New(RevisionConflict, "build revision changed").WithStatus(409)
	}

	if _, err := tx.Exec(ctx, `
		UPDATE ro3.builds
		SET published_revision  = NULL,
		    published_title     = NULL,
		    published_summary   = NULL,
		    published_job_id    = NULL,
		    published_root_id   = NULL,
		    published_branch_id = NULL,
		    published_data      = NULL,
		    published_at        = NULL,
		    pending_revision    = NULL,
		    publication_state   = 'private',
		    revision            = revision + 1,
		    updated_at          = now()
		WHERE id = $1`, id); err != nil {
		return CloudBuild{}, fmt.Errorf("unpublish ro3 build: %w", err)
	}
	if s.policy != nil {
		if err := s.policy.WithdrawPendingUnitsTx(ctx, tx, "tool_outputs", id, "withdrawn"); err != nil {
			return CloudBuild{}, err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return CloudBuild{}, fmt.Errorf("commit ro3 unpublish: %w", err)
	}
	return s.loadOwnedByPublicID(ctx, owner, publicID)
}

// Delete removes an owned build, its public visibility, and all bookmarks.
func (s *Service) Delete(ctx context.Context, owner uuid.UUID, publicID string, revision int64) error {
	if revision < 1 {
		return apierr.New(apierr.Validation, "revision must be positive")
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin ro3 delete: %w", err)
	}
	defer tx.Rollback(ctx)

	var id uuid.UUID
	var curRev int64
	err = tx.QueryRow(ctx, `SELECT id, revision FROM ro3.builds WHERE public_id=$1 AND owner_id=$2 FOR UPDATE`, publicID, owner).Scan(&id, &curRev)
	if errors.Is(err, pgx.ErrNoRows) {
		return apierr.New(apierr.NotFound, "no such build")
	}
	if err != nil {
		return fmt.Errorf("lock ro3 build for delete: %w", err)
	}
	if curRev != revision {
		return apierr.New(RevisionConflict, "build revision changed").WithStatus(409)
	}
	if _, err := tx.Exec(ctx, `DELETE FROM ro3.builds WHERE id = $1`, id); err != nil {
		return fmt.Errorf("delete ro3 build: %w", err)
	}
	if s.policy != nil {
		if err := s.policy.WithdrawPendingUnitsTx(ctx, tx, "tool_outputs", id, "deleted"); err != nil {
			return err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit ro3 delete: %w", err)
	}
	return nil
}

// SetFavorite idempotently bookmarks or unbookmarks a published build.
func (s *Service) SetFavorite(ctx context.Context, userID uuid.UUID, publicID string, enabled bool) error {
	var id uuid.UUID
	var pubRev *int64
	err := s.pool.QueryRow(ctx, `SELECT id, published_revision FROM ro3.builds WHERE public_id = $1`, publicID).Scan(&id, &pubRev)
	if errors.Is(err, pgx.ErrNoRows) {
		return apierr.New(apierr.NotFound, "no such build")
	}
	if err != nil {
		return fmt.Errorf("load favorite target build: %w", err)
	}
	if enabled {
		if pubRev == nil {
			return apierr.New(apierr.NotFound, "no such published build")
		}
		if _, err := s.pool.Exec(ctx, `INSERT INTO ro3.build_favorites (user_id, build_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, userID, id); err != nil {
			return fmt.Errorf("add ro3 build favorite: %w", err)
		}
		return nil
	}
	if _, err := s.pool.Exec(ctx, `DELETE FROM ro3.build_favorites WHERE user_id = $1 AND build_id = $2`, userID, id); err != nil {
		return fmt.Errorf("remove ro3 build favorite: %w", err)
	}
	return nil
}

func (s *Service) ownedRevisionOrNotFound(ctx context.Context, owner uuid.UUID, publicID string) error {
	var exists bool
	if err := s.pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM ro3.builds WHERE public_id=$1 AND owner_id=$2)`, publicID, owner).Scan(&exists); err != nil {
		return fmt.Errorf("check ro3 build ownership: %w", err)
	}
	if !exists {
		return apierr.New(apierr.NotFound, "no such build")
	}
	return apierr.New(RevisionConflict, "build revision changed").WithStatus(409)
}

func (s *Service) loadOwnedByRequestID(ctx context.Context, owner uuid.UUID, reqID string) (CloudBuild, bool, error) {
	var pubID string
	err := s.pool.QueryRow(ctx, `SELECT public_id FROM ro3.builds WHERE owner_id=$1 AND create_request_id=$2`, owner, reqID).Scan(&pubID)
	if errors.Is(err, pgx.ErrNoRows) {
		return CloudBuild{}, false, nil
	}
	if err != nil {
		return CloudBuild{}, false, fmt.Errorf("lookup ro3 build by requestId: %w", err)
	}
	b, err := s.loadOwnedByPublicID(ctx, owner, pubID)
	return b, err == nil, err
}

func (s *Service) loadOwnedByPublicID(ctx context.Context, owner uuid.UUID, publicID string) (CloudBuild, error) {
	var rev int64
	var pubRev, pendRev *int64
	var state string
	var raw []byte
	var fav bool
	err := s.pool.QueryRow(ctx, `
		SELECT b.revision, b.published_revision, b.pending_revision, b.publication_state, b.data,
		       EXISTS (SELECT 1 FROM ro3.build_favorites f WHERE f.user_id = $1 AND f.build_id = b.id)
		FROM ro3.builds b
		WHERE b.public_id = $2 AND b.owner_id = $1`, owner, publicID).Scan(&rev, &pubRev, &pendRev, &state, &raw, &fav)
	if errors.Is(err, pgx.ErrNoRows) {
		return CloudBuild{}, apierr.New(apierr.NotFound, "no such build")
	}
	if err != nil {
		return CloudBuild{}, fmt.Errorf("load owned ro3 build: %w", err)
	}
	data, err := decodeData(raw)
	if err != nil {
		return CloudBuild{}, err
	}
	return CloudBuild{
		ID:                publicID,
		Revision:          rev,
		PublishedRevision: pubRev,
		PendingRevision:   pendRev,
		PublicationState:  PublicationState(state),
		Editable:          true,
		Favorited:         fav,
		Data:              data,
	}, nil
}

// Keep time imported if needed for future extensions.
var _ = time.Now
