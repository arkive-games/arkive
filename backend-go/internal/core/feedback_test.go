package core_test

import "testing"

func TestPrivateSiteFeedback(t *testing.T) {
	h := newHarness(t)
	a := h.registerAndLogin("alpha", "alpha@example.com", "hunter2hunter2")
	b := h.registerAndLogin("beta", "beta@example.com", "hunter2hunter2")
	admin := h.registerAndLogin("admin", "admin@example.com", "hunter2hunter2")
	h.promoteToSiteAdmin(admin)
	msg := map[string]any{"message": " Check this page "}
	if r := h.do("POST", "/feedback", msg); r.status != 401 {
		t.Fatalf("guest: %d", r.status)
	}
	if r := h.do("POST", "/feedback", map[string]any{"message": "  "}, withBearer(a)); r.status != 422 {
		t.Fatalf("blank: %d", r.status)
	}
	r := h.do("POST", "/feedback", msg, withBearer(a))
	if r.status != 200 {
		t.Fatalf("create: %d %s", r.status, r.body)
	}
	id := r.data(t)["id"].(string)
	resolve := "/feedback/admin/" + id + "/resolve"
	if r := h.do("POST", resolve, nil, withBearer(a)); r.status != 403 {
		t.Fatalf("owner resolve: %d", r.status)
	}
	if r := h.do("GET", "/feedback/admin", nil, withBearer(b)); r.status != 403 {
		t.Fatalf("queue: %d", r.status)
	}
	rows := func(path, token string) []any {
		t.Helper()
		r := h.do("GET", path, nil, withBearer(token))
		if r.status != 200 {
			t.Fatalf("%s: %d %s", path, r.status, r.body)
		}
		return r.data(t)["items"].([]any)
	}
	if len(rows("/feedback/me", b)) != 0 {
		t.Fatal("another author can see the ticket")
	}
	if got := rows("/feedback/admin", admin); len(got) != 1 || got[0].(map[string]any)["message"] != "Check this page" {
		t.Fatalf("open queue: %v", got)
	}
	if r := h.do("POST", resolve, nil, withBearer(admin)); r.status != 200 {
		t.Fatalf("resolve: %d %s", r.status, r.body)
	}
	if got := rows("/feedback/me", a); len(got) != 1 || got[0].(map[string]any)["status"] != "resolved" {
		t.Fatalf("owner history: %v", got)
	}
	if len(rows("/feedback/admin", admin)) != 0 || len(rows("/feedback/admin?status=resolved", admin)) != 1 {
		t.Fatal("resolved queue inconsistent")
	}
	for i := 0; i < 4; i++ {
		if r := h.do("POST", "/feedback", msg, withBearer(a)); r.status != 200 {
			t.Fatalf("submission %d: %d", i, r.status)
		}
	}
	if r := h.do("POST", "/feedback", msg, withBearer(a)); r.status != 429 {
		t.Fatalf("quota: %d", r.status)
	}
}
