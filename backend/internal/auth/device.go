package auth

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"net/http"
	"strings"
	"time"
)

// DeviceClaims holds data about the authenticated device.
type DeviceClaims struct {
	DeviceID  string
	UserID    string
	MachineID string
}

type deviceContextKey string

const contextKeyDevice deviceContextKey = "deviceClaims"

// DeviceStore is the minimum interface for looking up and updating devices.
type DeviceStore interface {
	LookupActiveDevice(ctx context.Context, tokenHash string) (*DeviceClaims, error)
	UpdateDeviceLastSeen(ctx context.Context, deviceID string, at time.Time) error
}

// DeviceClaimsFromContext retrieves DeviceClaims from request context.
func DeviceClaimsFromContext(r *http.Request) *DeviceClaims {
	v, _ := r.Context().Value(contextKeyDevice).(*DeviceClaims)
	return v
}

// HashDeviceToken computes the SHA-256 hex digest of a device token.
func HashDeviceToken(token string) string {
	h := sha256.Sum256([]byte(strings.TrimSpace(token)))
	return hex.EncodeToString(h[:])
}

// RequireDevice middleware verifies the Authorization: Bearer <device_token> against
// the devices table (revoked_at IS NULL) and updates last_seen_at.
func RequireDevice(store DeviceStore) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			token, err := extractBearerToken(r)
			if err != nil {
				http.Error(w, "Unauthorized", http.StatusUnauthorized)
				return
			}

			tokenHash := HashDeviceToken(token)
			claims, err := store.LookupActiveDevice(r.Context(), tokenHash)
			if err != nil {
				http.Error(w, "Unauthorized", http.StatusUnauthorized)
				return
			}

			_ = store.UpdateDeviceLastSeen(r.Context(), claims.DeviceID, time.Now())

			ctx := context.WithValue(r.Context(), contextKeyDevice, claims)
			next.ServeHTTP(w, r.WithContext(ctx))
		})
	}
}

// GenerateSecureToken generates a cryptographically random 32-byte URL-safe hex token.
func GenerateSecureToken() (string, error) {
	b := make([]byte, 32)
	_, err := cryptoRead(b)
	if err != nil {
		return "", fmt.Errorf("generate token: %w", err)
	}
	return hex.EncodeToString(b), nil
}

// GenerateSecureCode generates a shorter (16-byte) random code for single-use auth codes.
func GenerateSecureCode() (string, error) {
	b := make([]byte, 16)
	_, err := cryptoRead(b)
	if err != nil {
		return "", fmt.Errorf("generate code: %w", err)
	}
	return hex.EncodeToString(b), nil
}

// cryptoRead is a package-level variable for crypto/rand.Read to allow mocking.
var cryptoRead = rand.Read
