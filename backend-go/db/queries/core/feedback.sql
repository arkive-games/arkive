-- name: CreateFeedback :one
INSERT INTO core.site_feedback (id, author_id, message) VALUES ($1,$2,$3) RETURNING *;

-- name: ListOwnFeedback :many
SELECT * FROM core.site_feedback WHERE author_id=$1 ORDER BY created_at DESC, id DESC LIMIT 21 OFFSET sqlc.arg(row_offset)::bigint;

-- name: ListFeedbackQueue :many
SELECT * FROM core.site_feedback WHERE status=$1 ORDER BY created_at DESC, id DESC LIMIT 21 OFFSET sqlc.arg(row_offset)::bigint;

-- name: ResolveFeedback :one
UPDATE core.site_feedback SET status='resolved', handled_by=$2 WHERE id=$1 AND status='open' RETURNING *;
