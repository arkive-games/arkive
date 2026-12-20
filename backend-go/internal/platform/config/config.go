// Package config loads service configuration from the environment.
//
// Every setting has a default that is safe for local development, except the
// two secrets: they must be set explicitly outside debug mode. The Python
// service shipped placeholder defaults ("YOUR-JWT-SECRET-KEY"), which meant a
// misconfigured production deploy silently signed tokens with a public string.
package config

import (
	"errors"
	"fmt"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"
)

// Config is the fully resolved service configuration.
type Config struct {
	Debug                      bool
	BuiltinAvatarPublication   bool
	AvatarPublicationMode      string
	ProfileScreening           bool
	ProfileScreeningPort       int
	AvatarTriage               bool
	AvatarApprovalReuse        bool
	AvatarTriagePort           int
	ForumCommentScreening      bool
	ForumCommentScreeningPort  int
	ForumPostIntake            bool
	ForumPostScreeningPort     int
	MarkerCommentIntake        bool
	MarkerIntakeGames          []string
	MarkerCommentScreeningPort int

	// Modules names the modules this process serves. Empty means all
	// registered modules. Splitting the service into one process per game is
	// a change to this value and nothing else.
	Modules []string

	Server   Server
	Postgres Postgres
	Redis    Redis
	Auth     Auth
	CORS     CORS
	S3       S3
	Data     Data
}

// Data locates the game artifact repositories.
//
// The backend owns dynamic data and the pipeline owns game content, so the only
// thing the backend ever reads from those repositories is a marker index: whether
// a marker a comment is being attached to actually exists. That check is a
// courtesy to the writer, not an invariant, so an empty map disables it rather
// than refusing to start.
type Data struct {
	// BaseURLs maps a game key to the root of its data artifact, which serves
	// version.json and markers/<mapId>.json.
	BaseURLs map[string]string

	// Timeout bounds one fetch of version.json or a marker file. The check
	// happens inside a comment POST, so it must not outlast the request's
	// patience; a timeout falls back to format-only validation.
	Timeout time.Duration
}

// Redis holds cache/counter settings.
//
// Optional: with no address configured, rate limiting and Altcha replay
// protection fall back to in-process state, which is correct for one process
// but forgets everything on restart.
type Redis struct {
	Addr     string
	Password string
	DB       int
}

// Server holds HTTP listener settings.
type Server struct {
	Host      string
	Port      int
	APIPrefix string
}

// Addr renders the listen address.
func (s Server) Addr() string {
	return fmt.Sprintf("%s:%d", s.Host, s.Port)
}

// Postgres holds database connection settings.
type Postgres struct {
	// URL, when set, is used verbatim and the discrete fields are ignored.
	// Managed Postgres providers hand out a single connection string, and
	// tests point at an ephemeral instance the same way.
	URL string

	Host     string
	Port     int
	User     string
	Password string
	Database string
	SSLMode  string
	MaxConns int
}

// DSN renders a libpq connection URL. The password is escaped, so passwords
// containing "@" or "/" connect correctly.
func (p Postgres) DSN() string {
	if p.URL != "" {
		return p.URL
	}
	u := &url.URL{
		Scheme: "postgres",
		User:   url.UserPassword(p.User, p.Password),
		Host:   fmt.Sprintf("%s:%d", p.Host, p.Port),
		Path:   "/" + p.Database,
	}
	q := u.Query()
	q.Set("sslmode", p.SSLMode)
	u.RawQuery = q.Encode()
	return u.String()
}

// Auth holds token, cookie and registration-gate settings.
type Auth struct {
	JWTSecret string

	// JWTAudience scopes session tokens to this service. It is Arkive's own
	// value, not the Python service's "fastapi-users:auth", so tokens issued
	// before the rewrite are rejected and every user signs in once more.
	JWTAudience string

	TokenLifetime       time.Duration
	ResetTokenLifetime  time.Duration
	VerifyTokenLifetime time.Duration

	CookieName     string
	CookieSecure   bool
	CookieSameSite string
	CookieDomain   string
	CookiePath     string

	AltchaHMACKey   string
	AltchaMaxNumber int64

	// RegisterPerMinute is the per-IP registration rate limit.
	RegisterPerMinute int

	// Password-reset limits. The per-address limit is the one that prevents a
	// chosen person being mail-bombed; the per-IP limit alone is bypassed by
	// rotating source addresses.
	ForgotPerHourPerIP    int
	ForgotPerHourPerEmail int

	// Mail delivery. Empty SMTPHost keeps the logging mailer, so a deployment
	// without mail configured degrades to recording tokens rather than failing
	// every reset request.
	SMTPHost     string
	SMTPPort     int
	SMTPUsername string
	SMTPPassword string
	SMTPFromName string

	// ResetURLTemplate receives the token via %s. Used only by the SMTP path;
	// the SES template embeds the domain itself, because Tencent's review rules
	// forbid a variable standing in for a whole URL.
	ResetURLTemplate string

	// Tencent Cloud SES, used instead of SMTP. Personal real-name accounts
	// cannot use SMTP at all, and the API refuses freeform content on that
	// tier, so the body lives in an approved template and only variables are
	// sent. Preferred over SMTP whenever configured.
	SESSecretID       string
	SESSecretKey      string
	SESRegion         string
	SESFrom           string
	SESFromName       string
	SESResetTemplate  int64
	SESVerifyTemplate int64
	// Forum write limits, per account rather than per address: the caller is
	// signed in, so throttling by address would penalise everyone behind one NAT
	// while doing nothing about a single account in a loop. Posting is tighter
	// than commenting because a new thread costs every reader attention.
	ForumPostsPerMinute    int
	ForumCommentsPerMinute int

	// Argon2 parameters. Defaults match what pwdlib writes, so hashes stay
	// mutually readable during cutover.
	Argon2Memory      uint32
	Argon2Iterations  uint32
	Argon2Parallelism uint8
	Argon2SaltLength  uint32
	Argon2KeyLength   uint32
}

// S3 holds object-storage settings, used for avatars today and for comment and
// feedback images later.
//
// One struct serves both deployments. MinIO in development and Tencent COS in
// production speak the same S3 API; UsePathStyle is the only behavioural
// difference, and PublicBaseURL exists because reads normally leave through a
// CDN rather than the endpoint writes go to.
type S3 struct {
	Endpoint        string
	Region          string
	Bucket          string
	AccessKeyID     string
	SecretAccessKey string
	UsePathStyle    bool
	PublicBaseURL   string

	// AvatarUploadsPerMinute limits avatar uploads per account. The route is
	// authenticated, so the limit is keyed on the account rather than the
	// address: IP keying would throttle everyone behind one NAT while doing
	// nothing about a single account uploading in a loop.
	AvatarUploadsPerMinute int
}

// Configured reports whether object storage can be used at all.
//
// It is a method rather than a validation error because in debug the service
// starts without storage and only the upload routes fail. Requiring MinIO to run
// would tax every developer working on something else. Outside debug, validate
// makes this true or refuses to start.
func (s S3) Configured() bool {
	return s.Endpoint != "" && s.Bucket != "" && s.AccessKeyID != "" && s.SecretAccessKey != ""
}

// CORS holds cross-origin settings.
type CORS struct {
	AllowedOrigins   []string
	AllowCredentials bool

	// PublicFallback answers an unlisted origin with a wildcard and no
	// credentials, instead of refusing it.
	//
	// This is what lets a Bilibili Toy sign in. A Toy runs as a third-party
	// iframe on bilibili.com, where the session cookie is blocked by the
	// browser whatever CORS says, so it authenticates with a bearer token and
	// sends no credentials. Such a request cannot ride an existing session, so
	// answering it with "*" grants no access the caller did not already have a
	// token for — while cookie-bearing requests stay restricted to
	// AllowedOrigins.
	PublicFallback bool
}

// Load reads configuration from the environment and validates it.
func Load() (Config, error) {
	c := Config{
		Debug:                     envBool("DEBUG", false),
		BuiltinAvatarPublication:  envBool("MODERATION_BUILTIN_AVATARS", false),
		AvatarPublicationMode:     envString("AVATAR_PUBLICATION_MODE", "direct"),
		ProfileScreening:          envBool("MODERATION_PROFILE_SCREENING", false),
		ProfileScreeningPort:      envInt("MODERATION_PROFILE_SCREENING_PORT", 0),
		AvatarTriage:              envBool("MODERATION_AVATAR_TRIAGE", false),
		AvatarApprovalReuse:       envBool("MODERATION_AVATAR_APPROVAL_REUSE", false),
		AvatarTriagePort:          envInt("MODERATION_AVATAR_TRIAGE_PORT", 0),
		ForumCommentScreening:     envBool("MODERATION_FORUM_COMMENT_SCREENING", false),
		ForumCommentScreeningPort: envInt("MODERATION_FORUM_COMMENT_SCREENING_PORT", 0),
		Modules:                   envList("ARKIVE_MODULES", nil),
		Server: Server{
			Host:      envString("SERVER_HOST", "0.0.0.0"),
			Port:      envInt("SERVER_PORT", 9000),
			APIPrefix: envString("API_PREFIX", "/api/v1"),
		},
		Postgres: Postgres{
			URL:      envString("POSTGRES_URL", ""),
			Host:     envString("POSTGRES_HOST", "localhost"),
			Port:     envInt("POSTGRES_PORT", 5432),
			User:     envString("POSTGRES_USERNAME", "arkive"),
			Password: envString("POSTGRES_PASSWORD", "pass"),
			Database: envString("POSTGRES_DATABASE", "arkive"),
			SSLMode:  envString("POSTGRES_SSLMODE", "disable"),
			MaxConns: envInt("POSTGRES_MAX_CONNS", 10),
		},
		Redis: Redis{
			Addr:     envString("REDIS_ADDR", ""),
			Password: envString("REDIS_PASSWORD", ""),
			DB:       envInt("REDIS_DB", 0),
		},
		Auth: Auth{
			JWTSecret:           envString("JWT_SECRET_KEY", ""),
			JWTAudience:         envString("JWT_AUDIENCE", "arkive:auth"),
			TokenLifetime:       envDuration("JWT_LIFETIME", 14*24*time.Hour),
			ResetTokenLifetime:  envDuration("RESET_TOKEN_LIFETIME", time.Hour),
			VerifyTokenLifetime: envDuration("VERIFY_TOKEN_LIFETIME", 24*time.Hour),

			CookieName:     envString("AUTH_COOKIE_NAME", "arkive_auth"),
			CookieSecure:   envBool("AUTH_COOKIE_SECURE", true),
			CookieSameSite: envString("AUTH_COOKIE_SAMESITE", "lax"),
			CookieDomain:   envString("AUTH_COOKIE_DOMAIN", ""),
			CookiePath:     envString("AUTH_COOKIE_PATH", "/"),

			AltchaHMACKey:   envString("ALTCHA_HMAC_KEY", ""),
			AltchaMaxNumber: int64(envInt("ALTCHA_MAX_NUMBER", 50000)),

			RegisterPerMinute: envInt("REGISTER_PER_MINUTE", 5),

			ForgotPerHourPerIP:    envInt("FORGOT_PER_HOUR_PER_IP", 5),
			ForgotPerHourPerEmail: envInt("FORGOT_PER_HOUR_PER_EMAIL", 3),

			SMTPHost:     envString("SMTP_HOST", ""),
			SMTPPort:     envInt("SMTP_PORT", 465),
			SMTPUsername: envString("SMTP_USERNAME", ""),
			SMTPPassword: envString("SMTP_PASSWORD", ""),
			SMTPFromName: envString("SMTP_FROM_NAME", "Arkive"),

			ResetURLTemplate: envString("RESET_URL_TEMPLATE", "https://arkive.games/user?reset=%s"),

			SESSecretID:            envString("SES_SECRET_ID", ""),
			SESSecretKey:           envString("SES_SECRET_KEY", ""),
			SESRegion:              envString("SES_REGION", "ap-guangzhou"),
			SESFrom:                envString("SES_FROM", ""),
			SESFromName:            envString("SES_FROM_NAME", "藏舟 Arkive"),
			SESResetTemplate:       int64(envInt("SES_RESET_TEMPLATE_ID", 0)),
			SESVerifyTemplate:      int64(envInt("SES_VERIFY_TEMPLATE_ID", 0)),
			ForumPostsPerMinute:    envInt("FORUM_POSTS_PER_MINUTE", 2),
			ForumCommentsPerMinute: envInt("FORUM_COMMENTS_PER_MINUTE", 10),

			Argon2Memory:      uint32(envInt("ARGON2_MEMORY_KIB", 65536)),
			Argon2Iterations:  uint32(envInt("ARGON2_ITERATIONS", 3)),
			Argon2Parallelism: uint8(envInt("ARGON2_PARALLELISM", 4)),
			Argon2SaltLength:  uint32(envInt("ARGON2_SALT_LENGTH", 16)),
			Argon2KeyLength:   uint32(envInt("ARGON2_KEY_LENGTH", 32)),
		},
		S3: S3{
			Endpoint:        envString("S3_ENDPOINT", ""),
			Region:          envString("S3_REGION", "us-east-1"),
			Bucket:          envString("S3_BUCKET", ""),
			AccessKeyID:     envString("S3_ACCESS_KEY_ID", ""),
			SecretAccessKey: envString("S3_SECRET_ACCESS_KEY", ""),
			// Path style is the safe default: it is what MinIO needs, and it is
			// what the SDK falls back to anyway when the endpoint is an IP
			// address. A COS deployment turns it off explicitly.
			UsePathStyle:  envBool("S3_USE_PATH_STYLE", true),
			PublicBaseURL: envString("S3_PUBLIC_BASE_URL", ""),

			AvatarUploadsPerMinute: envInt("AVATAR_UPLOADS_PER_MINUTE", 5),
		},
		CORS: CORS{
			AllowedOrigins:   envList("ALLOWED_ORIGINS", []string{"*"}),
			AllowCredentials: envBool("ALLOW_CREDENTIALS", true),
			PublicFallback:   envBool("CORS_PUBLIC_FALLBACK", false),
		},
		Data: Data{
			BaseURLs: envGameURLs("DATA_BASE_URLS", map[string]string{
				// The deployed artifact hosts, so a production build needs no
				// environment at all. Every other game follows the same pattern:
				// data-<key>.arkive.games, served by EdgeOne from a separate repo.
				"pbz": "https://data-pbz.arkive.games",
			}),
			// Short on purpose: the check runs inside a comment POST.
			Timeout: envDuration("DATA_INDEX_TIMEOUT", 2*time.Second),
		},
	}

	if err := loadCommunityIntake(&c); err != nil {
		return Config{}, err
	}
	if c.AvatarPublicationMode != "direct" && c.AvatarPublicationMode != "legacy" {
		return Config{}, errors.New("AVATAR_PUBLICATION_MODE must be direct or legacy")
	}
	if err := c.validate(); err != nil {
		return Config{}, err
	}
	return c, nil
}

var errPlaceholderSecret = errors.New("refusing to start with a placeholder secret")

func (c *Config) validate() error {
	var problems []string

	// Outside debug the secrets must be real. In debug we fill deterministic
	// development values so `go run ./cmd/arkive` works with no setup.
	if c.Auth.JWTSecret == "" {
		if c.Debug {
			c.Auth.JWTSecret = "development-jwt-secret-do-not-use-in-production"
		} else {
			problems = append(problems, "JWT_SECRET_KEY is required")
		}
	}
	if c.Auth.AltchaHMACKey == "" {
		if c.Debug {
			c.Auth.AltchaHMACKey = "development-altcha-key-do-not-use-in-production"
		} else {
			problems = append(problems, "ALTCHA_HMAC_KEY is required")
		}
	}
	if !c.Debug {
		for name, v := range map[string]string{
			"JWT_SECRET_KEY":  c.Auth.JWTSecret,
			"ALTCHA_HMAC_KEY": c.Auth.AltchaHMACKey,
		} {
			if strings.HasPrefix(v, "YOUR-") || strings.HasPrefix(v, "development-") {
				problems = append(problems, name+" still holds a placeholder value")
			}
		}
	}
	if c.Auth.Argon2Parallelism == 0 {
		problems = append(problems, "ARGON2_PARALLELISM must be at least 1")
	}
	if c.Postgres.MaxConns < 1 {
		problems = append(problems, "POSTGRES_MAX_CONNS must be at least 1")
	}

	// Object storage is required in production and optional in development.
	//
	// The asymmetry is deliberate. A production deploy that silently cannot
	// store avatars would fail only when a user tried to set one, which is the
	// class of late failure the secret validation above exists to prevent. A
	// developer working on something unrelated should not be made to run MinIO,
	// so in debug the compose defaults are filled in and an absent server
	// surfaces as a clear error on the upload route alone.
	if c.Debug {
		if c.S3.Endpoint == "" {
			c.S3.Endpoint = "http://localhost:9000"
		}
		if c.S3.Bucket == "" {
			c.S3.Bucket = "arkive"
		}
		if c.S3.AccessKeyID == "" {
			c.S3.AccessKeyID = "minioadmin"
		}
		if c.S3.SecretAccessKey == "" {
			c.S3.SecretAccessKey = "minioadmin"
		}
	} else {
		for name, v := range map[string]string{
			"S3_ENDPOINT":          c.S3.Endpoint,
			"S3_BUCKET":            c.S3.Bucket,
			"S3_ACCESS_KEY_ID":     c.S3.AccessKeyID,
			"S3_SECRET_ACCESS_KEY": c.S3.SecretAccessKey,
		} {
			if v == "" {
				problems = append(problems, name+" is required")
			}
		}
	}
	if c.S3.AvatarUploadsPerMinute < 1 {
		problems = append(problems, "AVATAR_UPLOADS_PER_MINUTE must be at least 1")
	}

	if len(problems) > 0 {
		return fmt.Errorf("%w: %s", errPlaceholderSecret, strings.Join(problems, "; "))
	}
	return nil
}

func envString(key, def string) string {
	if v, ok := os.LookupEnv(key); ok && v != "" {
		return v
	}
	return def
}

func envInt(key string, def int) int {
	if v, ok := os.LookupEnv(key); ok && v != "" {
		if n, err := strconv.Atoi(v); err == nil {
			return n
		}
	}
	return def
}

func envBool(key string, def bool) bool {
	if v, ok := os.LookupEnv(key); ok && v != "" {
		if b, err := strconv.ParseBool(v); err == nil {
			return b
		}
	}
	return def
}

func envDuration(key string, def time.Duration) time.Duration {
	if v, ok := os.LookupEnv(key); ok && v != "" {
		if d, err := time.ParseDuration(v); err == nil {
			return d
		}
		// Bare integers are seconds, matching JWT_EXPIRE_SECONDS.
		if n, err := strconv.Atoi(v); err == nil {
			return time.Duration(n) * time.Second
		}
	}
	return def
}

// envGameURLs reads a game-keyed URL map, "pbz=https://…,palworld=https://…".
//
// The defaults are merged rather than replaced, so an environment that overrides
// one game's artifact host — a local mirror, a staging deploy — does not have to
// restate every other game's. An entry with an empty URL removes the game from the
// effective map, which is how a deployment turns the marker-existence check off.
func envGameURLs(key string, def map[string]string) map[string]string {
	out := make(map[string]string, len(def))
	for k, v := range def {
		out[k] = v
	}
	v, ok := os.LookupEnv(key)
	if !ok || strings.TrimSpace(v) == "" {
		return out
	}
	for _, pair := range strings.Split(v, ",") {
		name, url, found := strings.Cut(pair, "=")
		if name = strings.TrimSpace(name); name == "" {
			continue
		}
		if !found {
			// A bare key is a deliberate removal.
			delete(out, name)
			continue
		}
		if url = strings.TrimSpace(url); url == "" {
			delete(out, name)
			continue
		}
		out[name] = strings.TrimRight(url, "/")
	}
	return out
}

func envList(key string, def []string) []string {
	v, ok := os.LookupEnv(key)
	if !ok || strings.TrimSpace(v) == "" {
		return def
	}
	parts := strings.Split(v, ",")
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		if p = strings.TrimSpace(p); p != "" {
			out = append(out, p)
		}
	}
	if len(out) == 0 {
		return def
	}
	return out
}
