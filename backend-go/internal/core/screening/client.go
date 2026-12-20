// Package screening implements the private sidecar protocol, not a classifier.
package screening

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net"
	"net/http"
	"strconv"
	"time"

	"github.com/google/uuid"
)

const Policy = "arkive-public-content-v1"
const AvatarTriagePolicy = "arkive-avatar-mobilenet-ocr7-qr-triage-v3"

type Item struct {
	Type  string `json:"type"`
	Text  string `json:"text,omitempty"`
	Image []byte `json:"image,omitempty"`
}

type request struct {
	Request string `json:"request"`
	Policy  string `json:"policy"`
	Items   []Item `json:"items"`
}
type result struct {
	Index   *int   `json:"index"`
	Verdict string `json:"verdict"`
}
type receipt struct {
	Request string   `json:"request"`
	Policy  string   `json:"policy"`
	Results []result `json:"results"`
}

type Client struct {
	policy string
	port   int
	http   *http.Client
}

func New(port int) *Client {
	// Only the core network namespace: no DNS, ambient proxy, redirects, TLS
	// interception settings or remote origin selected by submitted data.
	return &Client{policy: Policy, port: port, http: &http.Client{
		Timeout: 2 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
		Transport: &http.Transport{DialContext: (&net.Dialer{Timeout: 300 * time.Millisecond}).DialContext, DisableCompression: true, DisableKeepAlives: true, MaxResponseHeaderBytes: 8192},
	}}
}

func NewAvatarTriage(port int) *Client {
	c := New(port)
	c.policy = AvatarTriagePolicy
	return c
}

// Check returns fixed audit codes. Never retain the response or propagate an
// error containing user content. The caller supplies only owned, normalized
// inputs and has already acquired a concurrency slot before loading them.
func (c *Client) Check(ctx context.Context, items []Item) string {
	if c.port < 1 || c.port > 65535 || len(items) == 0 || len(items) > 8 {
		return "unavailable"
	}
	total := 0
	for _, it := range items {
		total += len(it.Text) + len(it.Image)
		switch it.Type {
		case "text":
			if len(it.Text) == 0 || len(it.Text) > 16384 || len(it.Image) != 0 {
				return "incomplete"
			}
		case "image/png", "image/jpeg", "image/webp":
			if len(it.Image) == 0 || len(it.Image) > 2<<20 || it.Text != "" {
				return "incomplete"
			}
		default:
			return "incomplete"
		}
	}
	if total > 4<<20 {
		return "incomplete"
	}
	nonce := uuid.NewString()
	body, err := json.Marshal(request{nonce, c.policy, items})
	if err != nil {
		return "unavailable"
	}
	req, err := http.NewRequestWithContext(ctx, "POST", "http://127.0.0.1:"+strconv.Itoa(c.port)+"/v1/screen", bytes.NewReader(body))
	if err != nil {
		return "unavailable"
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Cache-Control", "no-store")
	res, err := c.http.Do(req)
	if err != nil {
		return "unavailable"
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return "unavailable"
	}
	b, err := io.ReadAll(io.LimitReader(res.Body, 8193))
	if err != nil || len(b) > 8192 || !exactReceiptKeys(b) {
		return "incomplete"
	}
	dec := json.NewDecoder(bytes.NewReader(b))
	dec.DisallowUnknownFields()
	var out receipt
	if dec.Decode(&out) != nil || out.Request != nonce || out.Policy != c.policy || len(out.Results) != len(items) {
		return "incomplete"
	}
	seen := make([]bool, len(items))
	verdict := "safe"
	for _, r := range out.Results {
		if r.Index == nil || *r.Index < 0 || *r.Index >= len(items) || seen[*r.Index] {
			return "incomplete"
		}
		seen[*r.Index] = true
		if c.policy == AvatarTriagePolicy {
			// Partial risk coverage cannot authorize publication, even if
			// a misconfigured sidecar says safe. Only escalate a signal.
			if len(items) == 1 && r.Verdict == "unsafe" {
				return "review"
			}
			if len(items) == 1 && (items[0].Type == "image/png" || items[0].Type == "image/jpeg") && r.Verdict == "match_only" {
				return "check_approval"
			}
			return "incomplete"
		}
		switch r.Verdict {
		case "safe":
		case "review", "unsafe":
			verdict = "review"
		default:
			return "incomplete"
		}
	}
	return verdict
}

// Struct decoding folds field names, so verify the exact wire keys first.
func exactReceiptKeys(b []byte) bool {
	d := json.NewDecoder(bytes.NewReader(b))
	var value func(int) bool
	value = func(depth int) bool {
		if depth > 5 {
			return false
		}
		t, e := d.Token()
		if e != nil {
			return false
		}
		switch t {
		case json.Delim('{'):
			var required int
			switch depth {
			case 0:
				required = 3
			case 2:
				required = 2
			default:
				return false
			}
			seen := map[string]bool{}
			for d.More() {
				k, e := d.Token()
				s, ok := k.(string)
				if e != nil || !ok || seen[s] {
					return false
				}
				if depth == 0 && s != "request" && s != "policy" && s != "results" ||
					depth == 2 && s != "index" && s != "verdict" {
					return false
				}
				seen[s] = true
				if !value(depth + 1) {
					return false
				}
			}
			t, e = d.Token()
			return e == nil && t == json.Delim('}') && len(seen) == required
		case json.Delim('['):
			if depth != 1 {
				return false
			}
			for d.More() {
				if !value(depth + 1) {
					return false
				}
			}
			t, e = d.Token()
			return e == nil && t == json.Delim(']')
		default:
			return true
		}
	}
	if !value(0) {
		return false
	}
	_, err := d.Token()
	return err == io.EOF
}
