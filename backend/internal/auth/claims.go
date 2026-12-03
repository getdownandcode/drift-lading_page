package auth

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"

	"github.com/golang-jwt/jwt/v5"
)

// contextKey is used for storing auth claims in request context.
type contextKey string

const (
	contextKeyUserID contextKey = "userID"
	contextKeyEmail  contextKey = "email"
	contextKeyRole   contextKey = "role"
)

// Claims represents extracted JWT claims from Clerk or Better Auth tokens.
type Claims struct {
	UserID string
	Email  string
	Role   string
}

// TokenVerifier is an interface that allows injecting mock verifiers in unit tests.
type TokenVerifier interface {
	Verify(ctx context.Context, tokenStr string) (*Claims, error)
}

// ClaimsEnricher populates missing Email/Role claims from Postgres or Clerk when
// session JWTs only include `sub` and `iss`.
type ClaimsEnricher interface {
	Enrich(ctx context.Context, claims *Claims) (*Claims, error)
}

// contextClaims returns Claims from request context (set by RequireUser middleware).
func contextClaims(r *http.Request) *Claims {
	userID, _ := r.Context().Value(contextKeyUserID).(string)
	email, _ := r.Context().Value(contextKeyEmail).(string)
	role, _ := r.Context().Value(contextKeyRole).(string)
	if userID == "" {
		return nil
	}
	return &Claims{UserID: userID, Email: email, Role: role}
}

// ClaimsFromContext retrieves Claims from request context.
func ClaimsFromContext(r *http.Request) *Claims {
	return contextClaims(r)
}

// contextWithClaims injects the given claims into the request context.
func contextWithClaims(ctx context.Context, claims *Claims) context.Context {
	ctx = context.WithValue(ctx, contextKeyUserID, claims.UserID)
	ctx = context.WithValue(ctx, contextKeyEmail, claims.Email)
	ctx = context.WithValue(ctx, contextKeyRole, claims.Role)
	return ctx
}

// extractBearerToken extracts the token from the Authorization: Bearer <token> header.
func extractBearerToken(r *http.Request) (string, error) {
	h := strings.TrimSpace(r.Header.Get("Authorization"))
	if h == "" {
		return "", errors.New("missing Authorization header")
	}
	if !strings.HasPrefix(h, "Bearer ") {
		return "", errors.New("Authorization header must use Bearer scheme")
	}
	token := strings.TrimSpace(strings.TrimPrefix(h, "Bearer "))
	if token == "" {
		return "", errors.New("empty bearer token")
	}
	return token, nil
}

// RequireUser middleware verifies a JWT and injects Claims into the request context.
func RequireUser(verifier TokenVerifier) func(http.Handler) http.Handler {
	return RequireUserWithEnricher(verifier, nil)
}

// RequireUserWithEnricher verifies a JWT, optionally enriches Email/Role from Postgres/Clerk,
// and injects Claims into the request context.
func RequireUserWithEnricher(verifier TokenVerifier, enricher ClaimsEnricher) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			token, err := extractBearerToken(r)
			if err != nil {
				http.Error(w, "Unauthorized", http.StatusUnauthorized)
				return
			}
			claims, err := verifier.Verify(r.Context(), token)
			if err != nil {
				http.Error(w, "Unauthorized", http.StatusUnauthorized)
				return
			}
			if enricher != nil {
				enriched, enrichErr := enricher.Enrich(r.Context(), claims)
				if enrichErr == nil && enriched != nil {
					claims = enriched
				}
			}
			r = r.WithContext(contextWithClaims(r.Context(), claims))
			next.ServeHTTP(w, r)
		})
	}
}

// AdminEmailChecker checks whether an email is allowlisted for admin access.
type AdminEmailChecker interface {
	IsAdminEmail(email string) bool
}

// RequireAdmin enforces admin role and email allowlist.
func RequireAdmin(checker AdminEmailChecker) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			claims := contextClaims(r)
			if claims == nil {
				http.Error(w, "Forbidden", http.StatusForbidden)
				return
			}
			if strings.ToLower(strings.TrimSpace(claims.Role)) != "admin" {
				http.Error(w, "Forbidden", http.StatusForbidden)
				return
			}
			if !checker.IsAdminEmail(claims.Email) {
				http.Error(w, "Forbidden", http.StatusForbidden)
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

// ParseClaims extracts Drift-specific claims from a parsed Clerk or Better Auth JWT token.
func ParseClaims(token *jwt.Token) (*Claims, error) {
	mapClaims, ok := token.Claims.(jwt.MapClaims)
	if !ok {
		return nil, fmt.Errorf("unexpected claims type")
	}
	sub, _ := mapClaims["sub"].(string)
	sub = strings.TrimSpace(sub)
	if sub == "" {
		return nil, fmt.Errorf("missing sub claim")
	}

	email, _ := mapClaims["email"].(string)
	role := extractRoleClaim(mapClaims)

	return &Claims{
		UserID: sub,
		Email:  strings.TrimSpace(email),
		Role:   role,
	}, nil
}

func extractRoleClaim(claims jwt.MapClaims) string {
	if r, _ := claims["role"].(string); strings.TrimSpace(r) != "" {
		return strings.TrimSpace(r)
	}
	for _, key := range []string{"public_metadata", "metadata"} {
		if meta, ok := claims[key].(map[string]any); ok {
			if r, _ := meta["role"].(string); strings.TrimSpace(r) != "" {
				return strings.TrimSpace(r)
			}
		}
	}
	return "user"
}
