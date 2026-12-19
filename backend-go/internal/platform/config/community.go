package config

import (
	"fmt"
	"os"
	"strconv"
	"strings"

	"github.com/arkive-games/arkive/backend-go/internal/core/games"
)

// Never silently interpret a typo as permission to use legacy public intake.
func loadCommunityIntake(c *Config) error {
	if v := os.Getenv("MODERATION_FORUM_POST_INTAKE"); v != "" {
		b, e := strconv.ParseBool(v)
		if e != nil {
			return fmt.Errorf("invalid MODERATION_FORUM_POST_INTAKE")
		}
		c.ForumPostIntake = b
	}
	if v := os.Getenv("MODERATION_MARKER_COMMENT_INTAKE_GAMES"); v != "" {
		for _, key := range strings.Split(v, ",") {
			key = strings.TrimSpace(key)
			if !games.Valid(key) {
				return fmt.Errorf("unknown map intake game")
			}
			c.MarkerIntakeGames = append(c.MarkerIntakeGames, key)
		}
		c.MarkerCommentIntake = true
	}
	for name, dst := range map[string]*int{"MODERATION_FORUM_POST_SCREENING_PORT": &c.ForumPostScreeningPort, "MODERATION_MARKER_COMMENT_SCREENING_PORT": &c.MarkerCommentScreeningPort} {
		if v := os.Getenv(name); v != "" {
			p, e := strconv.Atoi(v)
			if e != nil || p < 0 || p > 65535 {
				return fmt.Errorf("invalid %s", name)
			}
			*dst = p
		}
	}
	return nil
}
