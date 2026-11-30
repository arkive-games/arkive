-- name: ListMarkerProgress :many
SELECT marker_id FROM core.marker_progress WHERE user_id=$1 AND game=$2 AND map_key=$3 AND identity_version=1 ORDER BY marker_id;

-- name: MarkProgress :exec
INSERT INTO core.marker_progress(user_id,game,map_key,identity_version,marker_id) VALUES ($1,$2,$3,1,$4) ON CONFLICT DO NOTHING;

-- name: UnmarkProgress :exec
DELETE FROM core.marker_progress WHERE user_id=$1 AND game=$2 AND map_key=$3 AND identity_version=1 AND marker_id=$4;

-- name: ClearMapProgress :exec
DELETE FROM core.marker_progress WHERE user_id=$1 AND game=$2 AND map_key=$3 AND identity_version=1;
