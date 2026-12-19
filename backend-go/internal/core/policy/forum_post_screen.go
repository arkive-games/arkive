package policy

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"github.com/arkive-games/arkive/backend-go/internal/core/screening"
	"github.com/arkive-games/arkive/backend-go/internal/core/uploads"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

func (s *Service) EnablePrivatePostScreening(port int) {
	s.forumPosts = &forumCommentScreen{screening.New(port), make(chan struct{}, 2)}
}

func (s *Service) EnablePrivateMarkerScreening(port int) {
	s.markerComments = &forumCommentScreen{screening.New(port), make(chan struct{}, 2)}
}

func (s *Service) ScreenNewMarker(ctx context.Context, owner, source, unit uuid.UUID, rev int64, candidate Candidate, images []uploads.Prepared) error {
	return s.screenPrivateSubmission(ctx, "marker_comments", s.markerComments, owner, source, unit, rev, candidate, images)
}

// ScreenNewPost only handles a just-submitted unit. Never call it to scan
// the pending queue: an old submission has no current publication intent.
func (s *Service) ScreenNewPost(ctx context.Context, owner, source, unit uuid.UUID, rev int64, candidate Candidate, images []uploads.Prepared) error {
	return s.screenPrivateSubmission(ctx, "forum_posts", s.forumPosts, owner, source, unit, rev, candidate, images)
}

func (s *Service) screenPrivateSubmission(ctx context.Context, table string, screen *forumCommentScreen, owner, source, unit uuid.UUID, rev int64, candidate Candidate, images []uploads.Prepared) error {
	if screen == nil {
		return nil
	}
	outcome := "manual"
	reserved := false
	if screenEligible(ctx, s.pool, owner) {
		select {
		case screen.slots <- struct{}{}:
			reserved = true
			outcome = "pending"
			defer func() { <-screen.slots }()
		default:
			outcome = "overloaded"
		}
	}
	tag, err := s.pool.Exec(ctx, `INSERT INTO core.community_screenings(unit_id,revision,policy_version,outcome)
		SELECT id,revision,$5,$6 FROM core.content_units WHERE id=$1 AND revision=$2 AND author_id=$3 AND source_id=$4 AND source_table=$7 AND state='pending'
		ON CONFLICT DO NOTHING`, unit, rev, owner, source, screening.Policy, outcome, table)
	if err != nil || tag.RowsAffected() != 1 || !reserved {
		return err
	}
	var f struct {
		Count    *int     `json:"privateAttachmentCount"`
		Tags     []string `json:"tags"`
		Topic    *string  `json:"topic"`
		VideoURL *string  `json:"videoUrl"`
	}
	outcome = "incomplete"
	if json.Unmarshal(candidate.Fields, &f) == nil && f.Count != nil && *f.Count == len(images) {
		r := screening.CommunityRevision{Text: []string{candidate.Title, candidate.Body}, ExpectedImages: *f.Count, HasExternalTarget: f.VideoURL != nil}
		if table == "marker_comments" {
			r.Text = []string{candidate.Body}
		}
		r.Text = append(r.Text, f.Tags...)
		if f.Topic != nil {
			r.Text = append(r.Text, *f.Topic)
		}
		for _, im := range images {
			r.Images = append(r.Images, screening.Item{Type: im.MIME, Image: im.Bytes})
		}
		outcome = screen.client.CheckCommunity(ctx, r)
	}
	finish, cancel := context.WithTimeout(context.WithoutCancel(ctx), 3*time.Second)
	defer cancel()
	tx, err := s.pool.BeginTx(finish, pgx.TxOptions{})
	if err != nil {
		return err
	}
	defer tx.Rollback(finish)
	if err = lockCommunitySource(finish, tx, unit); err != nil {
		return err
	}
	var current bool
	err = tx.QueryRow(finish, `SELECT true FROM core.content_units u WHERE u.id=$1 AND u.revision=$2 AND u.author_id=$3 AND u.source_id=$4
		AND u.source_table=$9 AND u.state='pending' AND u.title=$5 AND u.body=$6 AND u.fields=$7::jsonb AND u.media=$8::jsonb
		AND ((u.source_table='forum_posts' AND EXISTS(SELECT 1 FROM core.forum_posts p WHERE p.id=u.source_id AND p.author_id=u.author_id AND p.hidden_at IS NULL
			AND (NOT (u.fields ? 'sourceStamp') OR u.fields->>'sourceStamp'=p.xmin::text)))
			OR (u.source_table='marker_comments' AND EXISTS(SELECT 1 FROM core.marker_comments c WHERE c.id=u.source_id AND c.author_id=u.author_id AND c.deleted_at IS NULL AND c.hidden_at IS NULL)))
		AND NOT EXISTS(SELECT 1 FROM core.content_units n WHERE n.source_table=u.source_table AND n.source_id=u.source_id AND n.revision>u.revision) FOR UPDATE`,
		unit, rev, owner, source, candidate.Title, candidate.Body, candidate.Fields, candidate.Media, table).Scan(&current)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return err
	}
	if !current {
		outcome = "stale"
	} else if outcome == "safe" {
		if !screenEligible(finish, tx, owner) {
			outcome = "manual"
		} else {
			if table == "marker_comments" {
				err = s.activatePrivateMarker(finish, tx, unit, rev, candidate.Fields)
			} else {
				err = s.activatePrivatePost(finish, tx, unit, rev, candidate.Fields)
			}
		}
		if err != nil {
			// Activation may already have written inside this transaction. Do
			// not commit even an intermediate state when revalidation fails.
			if e := tx.Rollback(finish); e != nil {
				return e
			}
			_, err = s.pool.Exec(finish, `UPDATE core.community_screenings SET outcome='incomplete' WHERE unit_id=$1 AND revision=$2 AND outcome='pending'`, unit, rev)
			return err
		}
	}
	tag, err = tx.Exec(finish, `UPDATE core.community_screenings SET outcome=$3 WHERE unit_id=$1 AND revision=$2 AND outcome='pending'`, unit, rev, outcome)
	if err != nil || tag.RowsAffected() != 1 {
		return err
	}
	if outcome == "safe" {
		if err = applySourceStateTx(finish, tx, uuid.Nil, table, "", &source, rev, "approve", "published", candidate.Title, candidate.Body, candidate.Fields); err != nil {
			return err
		}
		if _, err = tx.Exec(finish, `UPDATE core.content_units SET state='published',published_at=now(),updated_at=now() WHERE id=$1`, unit); err != nil {
			return err
		}
	} else if outcome == "review" {
		message := "A forum post needs manual safety review."
		if table == "marker_comments" {
			message = "A map comment needs manual safety review."
		}
		if _, err = tx.Exec(finish, `INSERT INTO core.notifications(id,recipient_id,kind,moderation_unit_id,body) SELECT gen_random_uuid(),id,'system',$1,$2 FROM core.users WHERE is_active AND is_superuser`, unit, message); err != nil {
			return err
		}
	}
	return tx.Commit(finish)
}
