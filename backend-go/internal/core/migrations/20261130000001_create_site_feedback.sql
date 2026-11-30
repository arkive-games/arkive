-- +goose Up
CREATE TABLE core.site_feedback (
    id uuid PRIMARY KEY,
    author_id uuid NOT NULL REFERENCES core.users(id) ON DELETE CASCADE,
    message text NOT NULL CHECK (char_length(btrim(message)) BETWEEN 1 AND 2000),
    status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved')),
    handled_by uuid REFERENCES core.users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX site_feedback_author_idx ON core.site_feedback(author_id, created_at DESC, id DESC);
CREATE INDEX site_feedback_status_idx ON core.site_feedback(status, created_at DESC, id DESC);

-- +goose Down
DROP TABLE core.site_feedback;
