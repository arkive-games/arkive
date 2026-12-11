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

	const waterPath = "/map-progress/petit-planet/creatures-water-v1"
	const cropPath = "/map-progress/petit-planet/plants-crop-v1"
	if r := h.do("PUT", waterPath, map[string]any{"marker": "creature-water-41002", "completed": true}, withBearer(a)); r.status != 200 {
		t.Fatalf("petit-planet water write %d %s", r.status, r.body)
	}
	if r := h.do("PUT", cropPath, map[string]any{"marker": "specimen-30222", "completed": true}, withBearer(a)); r.status != 200 {
		t.Fatalf("petit-planet crop write %d %s", r.status, r.body)
	}
	if got := list(a, waterPath); len(got) != 1 || got[0] != "creature-water-41002" {
		t.Fatalf("petit-planet water read: %v", got)
	}
	if got := list(a, cropPath); len(got) != 1 || got[0] != "specimen-30222" {
		t.Fatalf("petit-planet crop read: %v", got)
	}
	if len(list(b, waterPath)) != 0 {
		t.Fatal("petit-planet progress escaped owner")
	}
	if r := h.do("DELETE", cropPath, nil, withBearer(a)); r.status != 200 {
		t.Fatalf("petit-planet crop clear %d", r.status)
	}
	if len(list(a, cropPath)) != 0 || len(list(a, waterPath)) != 1 {
		t.Fatal("petit-planet crop clear affected water scope")
	}
}
