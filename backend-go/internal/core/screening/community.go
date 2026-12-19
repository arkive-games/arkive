package screening

import (
	"context"
	"unicode"
)

// CommunityRevision is reconstructed by a source adapter, never decoded from
// a client's claim about its own attachments. Text includes every free-form
// field that will be published. Images are normalized bytes in manifest order.
type CommunityRevision struct {
	Text              []string
	ExpectedImages    int
	Images            []Item
	HasExternalTarget bool
}

// CheckCommunity deliberately accepts only unformatted text in this rollout.
// Punctuation used in addresses, markdown and embedded targets is not in the
// allowed alphabet. This can only route to manual review, never certify text.
func (c *Client) CheckCommunity(ctx context.Context, r CommunityRevision) string {
	if len(r.Text) == 0 || r.ExpectedImages != len(r.Images) || len(r.Text)+len(r.Images) > 8 {
		return "incomplete"
	}
	if r.HasExternalTarget {
		return "manual"
	}
	items := make([]Item, 0, len(r.Text)+len(r.Images))
	for _, text := range r.Text {
		if len(text) == 0 || len(text) > 16384 {
			return "incomplete"
		}
		for _, ch := range text {
			if !(unicode.IsLetter(ch) || unicode.IsNumber(ch) || ch == ' ' || ch == '\n' || ch == ',' || ch == '!' || ch == '?') {
				return "manual"
			}
		}
		items = append(items, Item{Type: "text", Text: text})
	}
	for _, im := range r.Images {
		if (im.Type != "image/png" && im.Type != "image/jpeg") || im.Text != "" || len(im.Image) == 0 {
			return "incomplete"
		}
		items = append(items, im)
	}
	return c.Check(ctx, items)
}
