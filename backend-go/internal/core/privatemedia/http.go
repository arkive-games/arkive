package privatemedia

import (
	"errors"
	"net/http"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// ServePublic handles only the revision-gated read; the private volume is
// never mounted as a static directory. Even successful reads are not cached.
func (a *Archive) ServePublic(w http.ResponseWriter, r *http.Request, rawID string) {
	w.Header().Set("Cache-Control", "private, no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Referrer-Policy", "no-referrer")
	id, err := uuid.Parse(rawID)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	data, mime, err := a.Public(r.Context(), id)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(w, r)
		return
	}
	if err != nil {
		http.Error(w, "attachment unavailable", http.StatusServiceUnavailable)
		return
	}
	w.Header().Set("Content-Type", mime)
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(data)
}
