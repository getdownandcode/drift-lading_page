package auth

import (
	"context"
	"fmt"
	"log/slog"
	"strings"
	"time"

	"github.com/MicahParks/keyfunc/v3"
	"github.com/golang-jwt/jwt/v5"
)

// JWKSVerifier implements TokenVerifier using a cached remote JWKS endpoint.
type JWKSVerifier struct {
	jwks     keyfunc.Keyfunc
	issuer   string
	audience string
	cancel   context.CancelFunc
}

// NewJWKSVerifier constructs a TokenVerifier backed by a remote JWKS URL with
// automatic 5-minute background key refresh. Call Close() when done.
func NewJWKSVerifier(ctx context.Context, jwksURL, issuer, audience string) (*JWKSVerifier, error) {
	jwksURL = strings.TrimSpace(jwksURL)
	if jwksURL == "" {
		return nil, fmt.Errorf("CLERK_JWKS_URL is required")
	}

	refreshCtx, cancel := context.WithCancel(ctx)

	noErrFirst := true
	kf, err := keyfunc.NewDefaultOverrideCtx(refreshCtx, []string{jwksURL}, keyfunc.Override{
		RefreshInterval:           5 * time.Minute,
		NoErrorReturnFirstHTTPReq: &noErrFirst,
		ValidationSkipAll:         false,
		RefreshErrorHandlerFunc: func(url string) func(ctx context.Context, err error) {
			return func(ctx context.Context, err error) {
				slog.Error("JWKS refresh error", "url", url, "err", err)
			}
		},
	})
	if err != nil {
		cancel()
		return nil, fmt.Errorf("create keyfunc: %w", err)
	}

	return &JWKSVerifier{
		jwks:     kf,
		issuer:   strings.TrimSpace(issuer),
		audience: strings.TrimSpace(audience),
		cancel:   cancel,
	}, nil
}

// Close stops the background JWKS refresh goroutine.
func (v *JWKSVerifier) Close() {
	if v != nil && v.cancel != nil {
		v.cancel()
	}
}

// Verify parses and validates the JWT, returning extracted claims.
func (v *JWKSVerifier) Verify(_ context.Context, tokenStr string) (*Claims, error) {
	parseOpts := []jwt.ParserOption{
		jwt.WithExpirationRequired(),
		jwt.WithIssuedAt(),
		jwt.WithLeeway(30 * time.Second),
	}
	if v.issuer != "" {
		parseOpts = append(parseOpts, jwt.WithIssuer(v.issuer))
	}
	if v.audience != "" {
		parseOpts = append(parseOpts, jwt.WithAudience(v.audience))
	}

	token, err := jwt.Parse(tokenStr, v.jwks.Keyfunc, parseOpts...)
	if err != nil {
		return nil, fmt.Errorf("jwt parse/verify failed: %w", err)
	}
	if !token.Valid {
		return nil, fmt.Errorf("token is not valid")
	}
	return ParseClaims(token)
}
