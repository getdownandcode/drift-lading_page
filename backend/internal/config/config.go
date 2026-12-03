package config

import (
	"bufio"
	"encoding/base64"
	"fmt"
	"os"
	"strings"
)

// Config holds runtime settings for the Drift Go API server.
type Config struct {
	Port                   string
	DatabaseURL            string
	ClerkPublishableKey    string
	ClerkSecretKey         string
	ClerkJWKSURL           string
	ClerkIssuer            string
	ClerkAudience          string
	BetterAuthJWKSURL      string
	BetterAuthIssuer       string
	BetterAuthAudience     string
	AdminEmails            map[string]struct{}
	RazorpayKeyID          string
	RazorpayKeySecret      string
	RazorpayWebhookSecret  string
	RazorpayPlanMonthlyINR string
	RazorpayPlanMonthlyUSD string
	RazorpayPlanYearlyINR  string
	RazorpayPlanYearlyUSD  string
	GAMeasurementID        string
	GA4APISecret           string
	GitHubRepo             string
	GitHubToken            string
	AllowedOrigins         []string
}

// Load reads optional .env files and constructs a Config from environment variables.
// Existing process environment variables always take precedence over .env file entries.
func Load(envFiles ...string) (*Config, error) {
	paths := envFiles
	if len(paths) == 0 {
		paths = []string{".env", "../.env"}
	}
	for _, p := range paths {
		if err := loadDotEnvFile(p); err != nil {
			return nil, err
		}
	}

	pubKey := strings.TrimSpace(os.Getenv("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY"))
	clerkIssuer := strings.TrimSpace(os.Getenv("CLERK_ISSUER"))
	clerkJWKS := strings.TrimSpace(os.Getenv("CLERK_JWKS_URL"))
	if domain := decodeClerkDomain(pubKey); domain != "" {
		if clerkIssuer == "" {
			clerkIssuer = "https://" + domain
		}
		if clerkJWKS == "" {
			clerkJWKS = "https://" + domain + "/.well-known/jwks.json"
		}
	}

	cfg := &Config{
		Port:                   envOrDefault("GO_BACKEND_PORT", "8080"),
		DatabaseURL:            strings.TrimSpace(os.Getenv("DATABASE_URL")),
		ClerkPublishableKey:    pubKey,
		ClerkSecretKey:         strings.TrimSpace(os.Getenv("CLERK_SECRET_KEY")),
		ClerkJWKSURL:           clerkJWKS,
		ClerkIssuer:            clerkIssuer,
		ClerkAudience:          strings.TrimSpace(os.Getenv("CLERK_AUDIENCE")),
		BetterAuthJWKSURL:      envOrDefault("BETTER_AUTH_JWKS_URL", "http://127.0.0.1:3000/api/auth/jwks"),
		BetterAuthIssuer:       strings.TrimSpace(os.Getenv("BETTER_AUTH_URL")),
		BetterAuthAudience:     strings.TrimSpace(os.Getenv("BETTER_AUTH_AUDIENCE")),
		AdminEmails:            parseEmailSet(os.Getenv("ADMIN_EMAILS")),
		RazorpayKeyID:          strings.TrimSpace(os.Getenv("RAZORPAY_KEY_ID")),
		RazorpayKeySecret:      strings.TrimSpace(os.Getenv("RAZORPAY_KEY_SECRET")),
		RazorpayWebhookSecret:  strings.TrimSpace(os.Getenv("RAZORPAY_WEBHOOK_SECRET")),
		RazorpayPlanMonthlyINR: strings.TrimSpace(os.Getenv("RAZORPAY_PLAN_MONTHLY_INR")),
		RazorpayPlanMonthlyUSD: strings.TrimSpace(os.Getenv("RAZORPAY_PLAN_MONTHLY_USD")),
		RazorpayPlanYearlyINR:  strings.TrimSpace(os.Getenv("RAZORPAY_PLAN_YEARLY_INR")),
		RazorpayPlanYearlyUSD:  strings.TrimSpace(os.Getenv("RAZORPAY_PLAN_YEARLY_USD")),
		GAMeasurementID:        firstNonEmpty(os.Getenv("GA_MEASUREMENT_ID"), os.Getenv("NEXT_PUBLIC_GA_MEASUREMENT_ID")),
		GA4APISecret:           strings.TrimSpace(os.Getenv("GA_API_SECRET")),
		GitHubRepo:             envOrDefault("GITHUB_REPO", "getdownandcode/Nodo"),
		GitHubToken:            strings.TrimSpace(os.Getenv("GITHUB_TOKEN")),
		AllowedOrigins:         parseAllowedOrigins(),
	}

	return cfg, nil
}

// JWKSURL returns the active JWKS endpoint, preferring Clerk over legacy Better Auth fallback.
func (c *Config) JWKSURL() string {
	if c == nil {
		return ""
	}
	return firstNonEmpty(c.ClerkJWKSURL, c.BetterAuthJWKSURL)
}

// Issuer returns the expected JWT issuer, preferring Clerk over legacy Better Auth fallback.
func (c *Config) Issuer() string {
	if c == nil {
		return ""
	}
	return firstNonEmpty(c.ClerkIssuer, c.BetterAuthIssuer)
}

// Audience returns the expected JWT audience, preferring Clerk over legacy Better Auth fallback.
func (c *Config) Audience() string {
	if c == nil {
		return ""
	}
	return firstNonEmpty(c.ClerkAudience, c.BetterAuthAudience)
}

func decodeClerkDomain(publishableKey string) string {
	encoded := strings.TrimSpace(publishableKey)
	switch {
	case strings.HasPrefix(encoded, "pk_test_"):
		encoded = strings.TrimPrefix(encoded, "pk_test_")
	case strings.HasPrefix(encoded, "pk_live_"):
		encoded = strings.TrimPrefix(encoded, "pk_live_")
	default:
		return ""
	}
	if encoded == "" {
		return ""
	}
	var decoded []byte
	var err error
	for _, enc := range []*base64.Encoding{
		base64.StdEncoding,
		base64.RawStdEncoding,
		base64.URLEncoding,
		base64.RawURLEncoding,
	} {
		decoded, err = enc.DecodeString(encoded)
		if err == nil {
			break
		}
	}
	if err != nil {
		return ""
	}
	domain := strings.TrimSuffix(strings.TrimSpace(string(decoded)), "$")
	if domain == "" || strings.ContainsAny(domain, " \t\r\n/") || !strings.Contains(domain, ".") {
		return ""
	}
	return domain
}

// ValidateRuntime ensures required production settings for starting the HTTP server are present.
func (c *Config) ValidateRuntime() error {
	if strings.TrimSpace(c.DatabaseURL) == "" {
		return fmt.Errorf("DATABASE_URL is required")
	}
	return nil
}

// IsAdminEmail reports whether the normalized email is present in ADMIN_EMAILS.
func (c *Config) IsAdminEmail(email string) bool {
	if c == nil || len(c.AdminEmails) == 0 {
		return false
	}
	norm := strings.ToLower(strings.TrimSpace(email))
	if norm == "" {
		return false
	}
	_, ok := c.AdminEmails[norm]
	return ok
}

// RazorpayConfigured reports whether Razorpay API credentials are configured.
func (c *Config) RazorpayConfigured() bool {
	return c != nil && c.RazorpayKeyID != "" && c.RazorpayKeySecret != ""
}

// RazorpayPlanID returns the configured Razorpay Plan ID for a recurring tier and currency.
func (c *Config) RazorpayPlanID(tier, currency string) string {
	if c == nil {
		return ""
	}
	switch strings.ToLower(tier) + ":" + strings.ToUpper(currency) {
	case "monthly:INR":
		return c.RazorpayPlanMonthlyINR
	case "monthly:USD":
		return c.RazorpayPlanMonthlyUSD
	case "yearly:INR":
		return c.RazorpayPlanYearlyINR
	case "yearly:USD":
		return c.RazorpayPlanYearlyUSD
	default:
		return ""
	}
}

func loadDotEnvFile(path string) error {
	f, err := os.Open(path)
	if err != nil {
		if os.IsNotExist(err) {
			return nil
		}
		return fmt.Errorf("open env file %s: %w", path, err)
	}
	defer f.Close()

	scanner := bufio.NewScanner(f)
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		line = strings.TrimPrefix(line, "export ")
		idx := strings.IndexByte(line, '=')
		if idx <= 0 {
			continue
		}
		key := strings.TrimSpace(line[:idx])
		val := strings.TrimSpace(line[idx+1:])
		val = trimMatchingQuotes(val)
		if key == "" {
			continue
		}
		if _, exists := os.LookupEnv(key); !exists {
			_ = os.Setenv(key, val)
		}
	}
	if err := scanner.Err(); err != nil {
		return fmt.Errorf("read env file %s: %w", path, err)
	}
	return nil
}

func trimMatchingQuotes(s string) string {
	if len(s) >= 2 {
		if (s[0] == '"' && s[len(s)-1] == '"') || (s[0] == '\'' && s[len(s)-1] == '\'') {
			return s[1 : len(s)-1]
		}
	}
	return s
}

func envOrDefault(key, fallback string) string {
	v := strings.TrimSpace(os.Getenv(key))
	if v == "" {
		return fallback
	}
	return v
}

func firstNonEmpty(vals ...string) string {
	for _, v := range vals {
		t := strings.TrimSpace(v)
		if t != "" {
			return t
		}
	}
	return ""
}

func parseEmailSet(raw string) map[string]struct{} {
	set := make(map[string]struct{})
	for _, part := range strings.Split(raw, ",") {
		norm := strings.ToLower(strings.TrimSpace(part))
		if norm != "" {
			set[norm] = struct{}{}
		}
	}
	return set
}

func parseAllowedOrigins() []string {
	raw := strings.TrimSpace(os.Getenv("CORS_ALLOWED_ORIGINS"))
	seen := make(map[string]struct{})
	var out []string
	add := func(origin string) {
		o := strings.TrimRight(strings.TrimSpace(origin), "/")
		if o == "" {
			return
		}
		if _, exists := seen[o]; !exists {
			seen[o] = struct{}{}
			out = append(out, o)
		}
	}
	if raw != "" {
		for _, item := range strings.Split(raw, ",") {
			add(item)
		}
	}
	add(os.Getenv("NEXT_PUBLIC_APP_URL"))
	add(os.Getenv("BETTER_AUTH_URL"))
	if len(out) == 0 {
		add("http://localhost:3000")
		add("http://127.0.0.1:3000")
	}
	return out
}
