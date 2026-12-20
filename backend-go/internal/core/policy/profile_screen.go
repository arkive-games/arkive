package policy

import (
	"context"
	"encoding/json"
	"time"
	"unicode"

	"github.com/arkive-games/arkive/backend-go/internal/core/screening"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type avatarReader func(context.Context, uuid.UUID, int64) ([]byte, string, error)
type profileScreen struct {
	policy string
	client *screening.Client
	slots  chan struct{}
	avatar avatarReader
}

func (s *Service) EnableProfileScreening(port int) {
	s.screen = &profileScreen{policy: screening.Policy, client: screening.New(port), slots: make(chan struct{}, 2)}
}
func (s *Service) EnableAvatarTriage(port int) {
	s.avatarTriage = &profileScreen{policy: screening.AvatarTriagePolicy, client: screening.NewAvatarTriage(port), slots: make(chan struct{}, 2)}
}
func (s *Service) AvatarScreeningEnabled() bool  { return s.screen != nil || s.avatarTriage != nil }
func (s *Service) ProfileScreeningEnabled() bool { return s.screen != nil }
func (s *Service) SetScreenAvatarReader(read avatarReader) {
	if s.avatarTriage != nil {
		s.avatarTriage.avatar = read
	}
	if s.screen != nil {
		s.screen.avatar = read
	}
}

type rowReader interface {
	QueryRow(context.Context, string, ...any) pgx.Row
}

func screenEligible(ctx context.Context, db rowReader, author uuid.UUID) bool {
	e, err := readEligibility(ctx, db, author)
	if err != nil || !e.Active || !e.EmailVerified || !e.CleanHistory || e.Tier == TierRestricted || e.AccountAge < MinimumAccountAge {
		return false
	}
	var open bool
	err = db.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM core.moderation_cases mc JOIN core.content_units c ON c.id=mc.unit_id WHERE mc.state='open' AND c.author_id=$1)`, author).Scan(&open)
	return err == nil && !open
}

// Names containing link syntax, controls or ambiguous markup are outside
// this rollout. This filter only escalates; it cannot certify safe content.
func plainName(name string) bool {
	if name == "" {
		return false
	}
	for _, r := range name {
		if !(unicode.IsLetter(r) || unicode.IsNumber(r) || r == ' ' || r == '-' || r == '_') {
			return false
		}
	}
	return true
}

// Only a request that just committed a new revision calls this function. No
// queue scan, background replay, external calls while holding a source lock,
// or retries after an outage. A full worker set leaves the unit pending.
func (s *Service) screenSubmittedProfile(parent context.Context, screen *profileScreen, author, id uuid.UUID, rev int64, c Candidate, fresh bool) {
	ctx, cancel := context.WithTimeout(parent, 4*time.Second)
	defer cancel()
	field, err := candidateField(c)
	if err != nil {
		return
	}
	var fields map[string]string
	if json.Unmarshal(c.Fields, &fields) != nil {
		return
	}
	outcome := "manual"
	if screenEligible(ctx, s.pool, author) {
		var inputs []screening.Item
		switch field {
		case "name":
			if plainName(fields[field]) {
				inputs = []screening.Item{{Type: "text", Text: fields[field]}}
			}
		case "avatarKey":
			outcome = "incomplete"
			if screen.avatar != nil {
				b, mime, e := screen.avatar(ctx, id, rev)
				if e == nil && (mime == "image/png" || mime == "image/jpeg") {
					inputs = []screening.Item{{Type: mime, Image: b}}
				}
			}
		}
		if len(inputs) > 0 {
			outcome = screen.client.Check(ctx, inputs)
		}
	}
	// Transaction failure, deadline or client disconnect leaves the already
	// committed unit pending. It must not trigger a second submission.
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.Serializable})
	if err != nil {
		return
	}
	defer tx.Rollback(ctx)
	if lockProfile(ctx, tx, author) != nil {
		return
	}
	var title string
	err = tx.QueryRow(ctx, `SELECT title FROM core.content_units WHERE id=$1 AND revision=$2 AND state='pending' AND author_id=$3 AND source_id=$3 AND source_table='users' AND (`+profileFieldSQL+`)=$4 AND fields=$5::jsonb FOR UPDATE`, id, rev, author, field, c.Fields).Scan(&title)
	if err != nil || title != c.Title {
		return
	}
	stale, err := profileSuperseded(ctx, tx, author, id, rev)
	if err != nil || stale {
		return
	}
	if outcome == "safe" && !screenEligible(ctx, tx, author) {
		outcome = "manual"
	}
	if outcome == "safe" && field == "avatarKey" && (s.checkAvatar == nil || s.checkAvatar(ctx, tx, id, rev) != nil) {
		outcome = "incomplete"
	}
	var reused uuid.UUID
	if outcome == "check_approval" {
		outcome = "incomplete"
		if fresh && s.avatarReuse && screen == s.avatarTriage && field == "avatarKey" && screenEligible(ctx, tx, author) && s.checkAvatar != nil && s.checkAvatar(ctx, tx, id, rev) == nil {
			reused, err = consumeAvatarApproval(ctx, tx, author, id, rev, fields[field])
			if err != nil {
				return
			}
		}
	}
	tag, err := tx.Exec(ctx, `INSERT INTO core.profile_screenings(unit_id,revision,policy_version,outcome) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING`, id, rev, screen.policy, outcome)
	if err != nil || tag.RowsAffected() != 1 {
		return
	}
	// Keep the partial model outcome incomplete. The separate grant ledger
	// records the authorizing human decision, never a fabricated safe verdict.
	if outcome == "safe" || reused != uuid.Nil {
		if err := applySourceStateTx(ctx, tx, uuid.Nil, "users", "", &author, rev, "approve", "published", title, "", c.Fields); err != nil {
			return
		}
		if _, err = tx.Exec(ctx, `UPDATE core.content_units SET state='published',published_at=now(),updated_at=now() WHERE id=$1`, id); err != nil {
			return
		}
		if reused != uuid.Nil && bindCurrentAvatar(ctx, tx, author, reused) != nil {
			return
		}
	} else if outcome == "review" {
		// One notice per revision and recipient. Neither content nor object
		// references are exposed through the notification body.
		if _, err = tx.Exec(ctx, `INSERT INTO core.notifications(id,recipient_id,kind,moderation_unit_id,body)
		 SELECT gen_random_uuid(),id,'system',$1,'A profile change needs manual safety review.' FROM core.users WHERE is_active AND is_superuser`, id); err != nil {
			return
		}
	}
	_ = tx.Commit(ctx)
}

// Reserve capacity without waiting. If there is none, record why this exact
// revision remains pending in the same transaction that creates it.
func (screen *profileScreen) reserveProfileScreen(ctx context.Context, tx pgx.Tx, id uuid.UUID, rev int64) (bool, error) {
	select {
	case screen.slots <- struct{}{}:
		return true, nil
	default:
		_, err := tx.Exec(ctx, `INSERT INTO core.profile_screenings(unit_id,revision,policy_version,outcome)
		VALUES($1,$2,$3,'overloaded') ON CONFLICT (unit_id,revision) DO NOTHING`, id, rev, screen.policy)
		return false, err
	}
}
