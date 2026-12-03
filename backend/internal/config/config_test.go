package config

import (
	"os"
	"path/filepath"
	"testing"
)

func TestLoadFromEnvFileRespectsExistingEnv(t *testing.T) {
	dir := t.TempDir()
	envPath := filepath.Join(dir, ".env")
	content := `# Comment line
DATABASE_URL="postgresql://drift:drift@localhost:5432/drift"
ADMIN_EMAILS=Admin@Drift.local, founder@drift.dev
GO_BACKEND_PORT=9090
export GITHUB_REPO='getdownandcode/Nodo'
`
	if err := os.WriteFile(envPath, []byte(content), 0o600); err != nil {
		t.Fatalf("write temp env: %v", err)
	}

	t.Setenv("GO_BACKEND_PORT", "8181")
	t.Setenv("DATABASE_URL", "")
	// Ensure DATABASE_URL can be populated by Load if unset: unset it completely.
	_ = os.Unsetenv("DATABASE_URL")
	_ = os.Unsetenv("ADMIN_EMAILS")
	_ = os.Unsetenv("GITHUB_REPO")

	cfg, err := Load(envPath)
	if err != nil {
		t.Fatalf("Load returned error: %v", err)
	}

	if cfg.Port != "8181" {
		t.Fatalf("expected existing env GO_BACKEND_PORT=8181 to win, got %q", cfg.Port)
	}
	if cfg.DatabaseURL != "postgresql://drift:drift@localhost:5432/drift" {
		t.Fatalf("unexpected DatabaseURL: %q", cfg.DatabaseURL)
	}
	if !cfg.IsAdminEmail("admin@drift.local") {
		t.Fatalf("expected admin@drift.local to match case-insensitively")
	}
	if !cfg.IsAdminEmail(" founder@drift.dev ") {
		t.Fatalf("expected founder@drift.dev to match")
	}
	if cfg.IsAdminEmail("user@drift.local") {
		t.Fatalf("did not expect user@drift.local to be admin")
	}
	if cfg.GitHubRepo != "getdownandcode/Nodo" {
		t.Fatalf("unexpected GitHubRepo: %q", cfg.GitHubRepo)
	}
}

func TestLoadGracefullyHandlesMissingEnvFile(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgresql://test:test@localhost:5432/test")
	cfg, err := Load(filepath.Join(t.TempDir(), "does-not-exist.env"))
	if err != nil {
		t.Fatalf("expected missing env file to be ignored, got error: %v", err)
	}
	if cfg.Port != "8080" {
		t.Fatalf("expected default port 8080, got %q", cfg.Port)
	}
	if cfg.RazorpayConfigured() {
		t.Fatalf("expected RazorpayConfigured() to be false when keys are empty")
	}
}

func TestDerivesClerkJWKSAndIssuerFromPublishableKey(t *testing.T) {
	// Base64("example.clerk.accounts.dev$") == "ZXhhbXBsZS5jbGVyay5hY2NvdW50cy5kZXYk"
	t.Setenv("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY", "pk_test_ZXhhbXBsZS5jbGVyay5hY2NvdW50cy5kZXYk")
	t.Setenv("CLERK_JWKS_URL", "")
	t.Setenv("CLERK_ISSUER", "")
	t.Setenv("CLERK_AUDIENCE", "drift-api")

	cfg, err := Load(filepath.Join(t.TempDir(), "missing.env"))
	if err != nil {
		t.Fatalf("Load returned error: %v", err)
	}
	if cfg.Issuer() != "https://example.clerk.accounts.dev" {
		t.Fatalf("expected derived Clerk issuer, got %q", cfg.Issuer())
	}
	if cfg.JWKSURL() != "https://example.clerk.accounts.dev/.well-known/jwks.json" {
		t.Fatalf("expected derived Clerk JWKS URL, got %q", cfg.JWKSURL())
	}
	if cfg.Audience() != "drift-api" {
		t.Fatalf("expected CLERK_AUDIENCE drift-api, got %q", cfg.Audience())
	}
}

func TestExplicitClerkJWKSAndIssuerOverrideDerivedValues(t *testing.T) {
	t.Setenv("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY", "pk_live_ZXhhbXBsZS5jbGVyay5hY2NvdW50cy5kZXYk")
	t.Setenv("CLERK_JWKS_URL", "https://custom.example/.well-known/jwks.json")
	t.Setenv("CLERK_ISSUER", "https://custom.example")

	cfg, err := Load(filepath.Join(t.TempDir(), "missing.env"))
	if err != nil {
		t.Fatalf("Load returned error: %v", err)
	}
	if cfg.JWKSURL() != "https://custom.example/.well-known/jwks.json" {
		t.Fatalf("expected explicit CLERK_JWKS_URL to win, got %q", cfg.JWKSURL())
	}
	if cfg.Issuer() != "https://custom.example" {
		t.Fatalf("expected explicit CLERK_ISSUER to win, got %q", cfg.Issuer())
	}
}
