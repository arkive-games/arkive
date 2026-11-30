package core_test

import "testing"

func TestMapProgressIsPrivateAndChangesOnlyTheNamedMarker(t *testing.T) {
	h := newHarness(t)
	a := h.registerAndLogin("first", "first@example.test", "hunter2hunter2")
	b := h.registerAndLogin("second", "second@example.test", "hunter2hunter2")
	const path = "/map-progress/palworld/MainWorld"
	if r := h.do("GET", path, nil); r.status != 401 {
		t.Fatal(r.status)
	}
	mutate := func(token, id string, done bool) {
		t.Helper()
		if r := h.do("PUT", path, map[string]any{"marker": id, "completed": done}, withBearer(token)); r.status != 200 {
			t.Fatalf("write %d %s", r.status, r.body)
		}
	}
	list := func(token, path string) []any {
		t.Helper()
		r := h.do("GET", path, nil, withBearer(token))
		if r.status != 200 {
			t.Fatalf("read %d %s", r.status, r.body)
		}
		return r.data(t)["completed"].([]any)
	}
	mutate(a, "one", true)
	mutate(a, "one", true)
	mutate(a, "two", true)
	if got := list(a, path); len(got) != 2 {
		t.Fatal(got)
	}
	if len(list(b, path)) != 0 || len(list(a, "/map-progress/pbz/MainWorld")) != 0 || len(list(a, "/map-progress/palworld/Other")) != 0 {
		t.Fatal("progress escaped scope")
	}
	mutate(b, "three", true)
	mutate(a, "one", false)
	if got := list(a, path); len(got) != 1 || got[0] != "two" {
		t.Fatal(got)
	}
	if r := h.do("DELETE", path, nil, withBearer(a)); r.status != 200 {
		t.Fatal(r.status)
	}
	if len(list(a, path)) != 0 || len(list(b, path)) != 1 {
		t.Fatal("clear escaped owner")
	}
}
