package identity

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestHashSecretIsDeterministicAndNotPlaintext(t *testing.T) {
	first := hashSecret("single-use-code")
	if first != hashSecret("single-use-code") {
		t.Fatal("same code must produce the same digest")
	}
	if first == "single-use-code" || len(first) != 64 {
		t.Fatalf("expected a SHA-256 hex digest, got %q", first)
	}
}

func TestCreateDeviceCodeRequiresUser(t *testing.T) {
	recorder := httptest.NewRecorder()
	request := httptest.NewRequest(http.MethodPost, "/v1/auth/device/code", strings.NewReader(`{"machine_id":"machine-1234567890"}`))
	New(nil).CreateDeviceCode(recorder, request)
	if recorder.Code != http.StatusUnauthorized {
		t.Fatalf("expected status 401, got %d", recorder.Code)
	}
}

func TestSyncDeviceRequiresDeviceContext(t *testing.T) {
	recorder := httptest.NewRecorder()
	request := httptest.NewRequest(http.MethodPost, "/v1/devices/sync", nil)
	New(nil).SyncDevice(recorder, request)
	if recorder.Code != http.StatusUnauthorized {
		t.Fatalf("expected status 401, got %d", recorder.Code)
	}
}

func TestRedeemLicenseRejectsMalformedRequestBeforeDatabase(t *testing.T) {
	recorder := httptest.NewRecorder()
	request := httptest.NewRequest(http.MethodPost, "/v1/licenses/redeem", strings.NewReader(`{"unknown":true}`))
	New(nil).RedeemLicense(recorder, request)
	if recorder.Code != http.StatusBadRequest {
		t.Fatalf("expected status 400, got %d", recorder.Code)
	}
}
