-- name: ConfirmCurrentEmail :one
UPDATE core.users SET is_verified=true WHERE id=$1 AND email=$2 AND is_active AND NOT is_verified RETURNING *;
