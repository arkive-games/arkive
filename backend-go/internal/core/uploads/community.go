package uploads

import (
	"io"

	"github.com/arkive-games/arkive/backend-go/internal/platform/apierr"
)

// Prepared is the re-encoded image, never the sender's original container.
type Prepared struct {
	Bytes         []byte
	MIME          string
	Width, Height int
}

func PrepareCommunityImage(r io.Reader) (Prepared, error) {
	b, err := io.ReadAll(io.LimitReader(r, MaxPostImageBytes+1))
	if err != nil {
		return Prepared{}, err
	}
	if len(b) > MaxPostImageBytes {
		return Prepared{}, apierr.New(apierr.RequestEntityTooBig, "an image must be at most 4 MB")
	}
	b, format, bounds, err := renderPostImage(b)
	if err != nil {
		return Prepared{}, err
	}
	if len(b) > 2<<20 {
		return Prepared{}, apierr.New(apierr.RequestEntityTooBig, "the normalized image exceeds private storage limits")
	}
	return Prepared{b, format.ContentType, bounds.Dx(), bounds.Dy()}, nil
}
