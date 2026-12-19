package policy

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"github.com/arkive-games/arkive/backend-go/internal/core/screening"
	"github.com/arkive-games/arkive/backend-go/internal/platform/apierr"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type forumCommentScreen struct {
	client *screening.Client
	slots  chan struct{}
}

func (s *Service) EnableForumCommentScreening(port int) {
	s.forumComments = &forumCommentScreen{screening.New(port), make(chan struct{}, 2)}
}

func (s *Service) ForumCommentScreeningEnabled() bool { return s.forumComments != nil }

// QueueForumComment pairs a new source row (when insert is supplied) and its
// candidate in one transaction. Edits never overwrite the public body here.
func (s *Service) QueueForumComment(ctx context.Context, author, source uuid.UUID, body string, insert func(pgx.Tx) error) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	if _, err = tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1,0))`, "forum_comments:"+source.String()); err != nil {
		return err
	}
	if insert != nil {
		if err = insert(tx); err != nil {
			return err
		}
	}
	var previous, status, game string
	err = tx.QueryRow(ctx, `SELECT c.body,c.publication_status,COALESCE(p.game_ids[1],'') FROM core.forum_comments c JOIN core.forum_posts p ON p.id=c.post_id
		WHERE c.id=$1 AND c.author_id=$2 AND c.hidden_at IS NULL AND p.hidden_at IS NULL AND p.publication_status='published'
		AND c.publication_status IN ('published','pending') AND (c.parent_id IS NULL OR EXISTS
		(SELECT 1 FROM core.forum_comments parent WHERE parent.id=c.parent_id AND parent.post_id=p.id AND parent.hidden_at IS NULL AND parent.publication_status='published'))
		FOR UPDATE OF c`, source, author).Scan(&previous, &status, &game)
	if errors.Is(err, pgx.ErrNoRows) {
		return apierr.New(apierr.NotFound, "no such visible thread")
	}
	if err != nil {
		return err
	}
	e, err := readEligibility(ctx, tx, author)
	if err != nil {
		return err
	}
	if !e.Active {
		return apierr.New(apierr.Forbidden, "inactive account")
	}
	reason := "queued"
	if e.Tier == TierRestricted {
		reason = "restricted"
	} else if !e.EmailVerified {
		reason = "unverified"
	}
	var id uuid.UUID
	var pendingBody string
	var revision int64
	err = tx.QueryRow(ctx, `SELECT id,body FROM core.content_units WHERE source_table='forum_comments' AND source_id=$1 AND state='pending' ORDER BY revision DESC LIMIT 1 FOR UPDATE`, source).Scan(&id, &pendingBody)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return err
	}
	if err == nil && pendingBody == body {
		return tx.Commit(ctx)
	}
	if err = tx.QueryRow(ctx, `SELECT COALESCE(MAX(revision),0)+1 FROM core.content_units WHERE source_table='forum_comments' AND source_id=$1`, source).Scan(&revision); err != nil {
		return err
	}
	var snapshot json.RawMessage
	if status == "published" {
		if revision < 2 {
			revision = 2
		}
		snapshot, _ = json.Marshal(map[string]string{"body": previous})
	}
	if id == uuid.Nil {
		id, err = s.createUnit(ctx, tx, author, "forum", "forum_comments", game, &source, revision, reason, Candidate{Body: body}, snapshot)
	} else {
		_, err = tx.Exec(ctx, `UPDATE core.content_units SET body=$2,revision=$3,review_reason=$4,previous_public=$5,updated_at=now() WHERE id=$1`, id, body, revision, reason, snapshot)
	}
	if err != nil {
		return err
	}
	outcome := "manual"
	reserved := false
	if screenEligible(ctx, tx, author) {
		select {
		case s.forumComments.slots <- struct{}{}:
			reserved = true
			outcome = "pending"
			defer func() { <-s.forumComments.slots }()
		default:
			outcome = "overloaded"
		}
	}
	_, err = tx.Exec(ctx, `INSERT INTO core.community_screenings(unit_id,revision,policy_version,outcome) VALUES ($1,$2,$3,$4)`, id, revision, screening.Policy, outcome)
	if err != nil {
		return err
	}
	if err = tx.Commit(ctx); err != nil {
		return err
	}
	if !reserved {
		return nil
	}
	result := s.forumComments.client.CheckCommunity(ctx, screening.CommunityRevision{Text: []string{body}})
	// Disconnects must not discard the audit after the pending write committed.
	finish, cancel := context.WithTimeout(context.WithoutCancel(ctx), 2*time.Second)
	defer cancel()
	return s.finishForumComment(finish, author, source, id, revision, body, previous, status, result)
}

func (s *Service) finishForumComment(ctx context.Context, author, source, id uuid.UUID, rev int64, body, previous, status, result string) error {
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.Serializable})
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	if _, err = tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1,0))`, "forum_comments:"+source.String()); err != nil {
		return err
	}
	var valid bool
	err = tx.QueryRow(ctx, `SELECT true FROM core.content_units u JOIN core.forum_comments c ON c.id=u.source_id JOIN core.forum_posts p ON p.id=c.post_id
		WHERE u.id=$1 AND u.source_table='forum_comments' AND u.source_id=$2 AND u.revision=$3 AND u.state='pending'
		AND u.body=$4 AND u.title='' AND u.fields='{}' AND u.media='[]' AND u.author_id=$5 AND c.author_id=$5 AND c.body=$6 AND c.publication_status=$7
		AND p.publication_status='published' AND p.hidden_at IS NULL AND c.hidden_at IS NULL AND (c.parent_id IS NULL OR EXISTS
		(SELECT 1 FROM core.forum_comments parent WHERE parent.id=c.parent_id AND parent.post_id=p.id AND parent.publication_status='published' AND parent.hidden_at IS NULL))
		AND NOT EXISTS(SELECT 1 FROM core.content_units newer WHERE newer.source_table=u.source_table AND newer.source_id=u.source_id AND newer.revision>u.revision)
		FOR UPDATE OF u,c`, id, source, rev, body, author, previous, status).Scan(&valid)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return err
	}
	if !valid {
		result = "stale"
	} else if result == "safe" && !screenEligible(ctx, tx, author) {
		result = "manual"
	}
	tag, err := tx.Exec(ctx, `UPDATE core.community_screenings SET outcome=$3 WHERE unit_id=$1 AND revision=$2 AND outcome='pending'`, id, rev, result)
	if err != nil {
		return err
	}
	if tag.RowsAffected() != 1 {
		return nil
	}
	switch result {
	case "safe":
		if _, err = tx.Exec(ctx, `UPDATE core.forum_comments SET publication_status='published',body=$2 WHERE id=$1`, source, body); err != nil {
			return err
		}
		if _, err = tx.Exec(ctx, `UPDATE core.content_units SET state='published',published_at=now(),updated_at=now() WHERE id=$1`, id); err != nil {
			return err
		}
	case "review":
		if _, err = tx.Exec(ctx, `INSERT INTO core.notifications(id,recipient_id,kind,moderation_unit_id,body)
			SELECT gen_random_uuid(),id,'system',$1,'A forum comment needs manual safety review.' FROM core.users WHERE is_active AND is_superuser`, id); err != nil {
			return err
		}
	}
	return tx.Commit(ctx)
}
