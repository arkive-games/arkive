package config

import "testing"

func TestAvatarPublicationMode(t *testing.T) {
	t.Setenv("DEBUG", "true")
	for _, tc := range []struct{ value, want string }{{"", "direct"}, {"direct", "direct"}, {"legacy", "legacy"}, {"typo", ""}} {
		t.Setenv("AVATAR_PUBLICATION_MODE", tc.value)
		c, err := Load()
		if (err != nil) != (tc.want == "") || c.AvatarPublicationMode != tc.want {
			t.Fatalf("mode %q: got %q, error %v", tc.value, c.AvatarPublicationMode, err)
		}
	}
}
