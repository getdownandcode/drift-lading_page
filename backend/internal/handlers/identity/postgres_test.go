package identity

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"drift-backend/internal/auth"

	"github.com/jackc/pgx/v5/pgxpool"
)

type fixedVerifier struct{ claims *auth.Claims }

func (v fixedVerifier) Verify(context.Context, string) (*auth.Claims, error) { return v.claims, nil }

func testPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	dsn := os.Getenv("DRIFT_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set DRIFT_TEST_DATABASE_URL to run identity integration tests")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatalf("open test database: %v", err)
	}
	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		t.Fatalf("ping test database: %v", err)
	}
	t.Cleanup(pool.Close)
	return pool
}

func testUser(t *testing.T, pool *pgxpool.Pool) string {
	t.Helper()
	id := fmt.Sprintf("identity-test-%d", time.Now().UnixNano())
	if _, err := pool.Exec(context.Background(), `INSERT INTO "user" (id,name,email) VALUES ($1,'Identity Test',$2)`, id, id+"@example.test"); err != nil {
		t.Fatalf("insert test user: %v", err)
	}
	t.Cleanup(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_, _ = pool.Exec(ctx, `DELETE FROM subscription_transitions WHERE user_id=$1`, id)
		_, _ = pool.Exec(ctx, `DELETE FROM trial_users WHERE user_id=$1`, id)
		_, _ = pool.Exec(ctx, `DELETE FROM "user" WHERE id=$1`, id)
	})
	return id
}

func TestExchangeConsumesOneTimeCodeAndHashesDeviceToken(t *testing.T) {
	pool := testPool(t)
	userID := testUser(t, pool)
	code := fmt.Sprintf("auth-code-%d", time.Now().UnixNano())
	machine := "machine-one"
	if _, err := pool.Exec(context.Background(), `INSERT INTO trial_users(device_fingerprint,source,status,trial_ends_at) VALUES($1,'mac_app','active',now()+interval '14 days')`, machine); err != nil {
		t.Fatalf("insert anonymous trial: %v", err)
	}
	_, err := pool.Exec(context.Background(), `INSERT INTO mac_auth_codes (user_id,code_hash,machine_id,device_name,expires_at) VALUES ($1,$2,$3,'Test Mac',now()+interval '5 minutes')`, userID, hashSecret(code), machine)
	if err != nil {
		t.Fatal(err)
	}

	body := fmt.Sprintf(`{"code":%q,"machine_id":%q,"app_version":"1.0"}`, code, machine)
	request := httptest.NewRequest(http.MethodPost, "/v1/auth/device/exchange", strings.NewReader(body))
	recorder := httptest.NewRecorder()
	New(pool).ExchangeDevice(recorder, request)
	if recorder.Code != http.StatusOK {
		t.Fatalf("expected status 200, got %d: %s", recorder.Code, recorder.Body.String())
	}
	var payload struct {
		DeviceToken string `json:"device_token"`
		Entitlement struct {
			Status string `json:"status"`
		} `json:"entitlement"`
	}
	if err := json.Unmarshal(recorder.Body.Bytes(), &payload); err != nil || payload.DeviceToken == "" {
		t.Fatalf("expected device token in response: %v", err)
	}
	var storedHash string
	if err := pool.QueryRow(context.Background(), `SELECT token_hash FROM devices WHERE user_id=$1 AND machine_id=$2`, userID, machine).Scan(&storedHash); err != nil {
		t.Fatal(err)
	}
	if storedHash != auth.HashDeviceToken(payload.DeviceToken) {
		t.Fatal("database stored something other than the device token digest")
	}
	if payload.Entitlement.Status != "trial" {
		t.Fatalf("expected anonymous trial to follow the account, got status %q", payload.Entitlement.Status)
	}
	var linkedUserID string
	if err := pool.QueryRow(context.Background(), `SELECT user_id FROM trial_users WHERE device_fingerprint=$1`, machine).Scan(&linkedUserID); err != nil || linkedUserID != userID {
		t.Fatalf("expected anonymous trial to link to account %q, got %q (err %v)", userID, linkedUserID, err)
	}
	var linkTransitions int
	if err := pool.QueryRow(context.Background(), `SELECT count(*) FROM subscription_transitions WHERE user_id=$1 AND trigger_source='device_trial_link'`, userID).Scan(&linkTransitions); err != nil || linkTransitions != 1 {
		t.Fatalf("expected trial-link audit row, got %d (err %v)", linkTransitions, err)
	}

	reused := httptest.NewRecorder()
	New(pool).ExchangeDevice(reused, httptest.NewRequest(http.MethodPost, "/v1/auth/device/exchange", strings.NewReader(body)))
	if reused.Code != http.StatusUnauthorized {
		t.Fatalf("expected reused code to return 401, got %d", reused.Code)
	}
}

func TestExchangeMergesMacTrialIntoExistingWebTrialWithoutExtendingIt(t *testing.T) {
	pool := testPool(t)
	userID := testUser(t, pool)
	machine := fmt.Sprintf("machine-trial-merge-%d", time.Now().UnixNano())
	var existingTrialID string
	var existingEnd time.Time
	if err := pool.QueryRow(context.Background(), `
		INSERT INTO trial_users(user_id,source,status,trial_started_at,trial_ends_at)
		VALUES($1,'web','active',now()-interval '1 day',now()+interval '30 days')
		RETURNING id::text,trial_ends_at
	`, userID).Scan(&existingTrialID, &existingEnd); err != nil {
		t.Fatalf("insert linked web trial: %v", err)
	}
	if _, err := pool.Exec(context.Background(), `INSERT INTO subscription_transitions(user_id,trial_user_id,from_state,to_state,trigger_source) VALUES($1,$2::uuid,'active','active','admin_extend')`, userID, existingTrialID); err != nil {
		t.Fatalf("insert admin extension audit: %v", err)
	}
	if _, err := pool.Exec(context.Background(), `INSERT INTO trial_users(device_fingerprint,source,status,trial_started_at,trial_ends_at) VALUES($1,'mac_app','active',now()-interval '2 days',now()+interval '12 days')`, machine); err != nil {
		t.Fatalf("insert anonymous Mac trial: %v", err)
	}
	t.Cleanup(func() {
		_, _ = pool.Exec(context.Background(), `DELETE FROM subscription_transitions WHERE metadata->>'machine_id'=$1`, machine)
	})
	code := fmt.Sprintf("auth-code-%d", time.Now().UnixNano())
	if _, err := pool.Exec(context.Background(), `INSERT INTO mac_auth_codes(user_id,code_hash,machine_id,expires_at) VALUES($1,$2,$3,now()+interval '5 minutes')`, userID, hashSecret(code), machine); err != nil {
		t.Fatalf("insert one-time auth code: %v", err)
	}
	t.Cleanup(func() {
		_, _ = pool.Exec(context.Background(), `DELETE FROM trial_users WHERE device_fingerprint=$1 AND user_id IS NULL`, machine)
	})
	body := fmt.Sprintf(`{"code":%q,"machine_id":%q}`, code, machine)
	recorder := httptest.NewRecorder()
	New(pool).ExchangeDevice(recorder, httptest.NewRequest(http.MethodPost, "/v1/auth/device/exchange", strings.NewReader(body)))
	if recorder.Code != http.StatusOK {
		t.Fatalf("expected status 200, got %d: %s", recorder.Code, recorder.Body.String())
	}
	var count int
	if err := pool.QueryRow(context.Background(), `SELECT count(*) FROM trial_users WHERE user_id=$1`, userID).Scan(&count); err != nil {
		t.Fatal(err)
	}
	if count != 1 {
		t.Fatalf("expected one canonical account trial after merge, got %d", count)
	}
	var end time.Time
	if err := pool.QueryRow(context.Background(), `SELECT trial_ends_at FROM trial_users WHERE user_id=$1`, userID).Scan(&end); err != nil {
		t.Fatal(err)
	}
	if !end.Equal(existingEnd) {
		t.Fatalf("trial merge did not preserve the explicitly extended account expiry: got %s, want %s", end, existingEnd)
	}
	var anonymousCount int
	if err := pool.QueryRow(context.Background(), `SELECT count(*) FROM trial_users WHERE device_fingerprint=$1 AND user_id IS NULL`, machine).Scan(&anonymousCount); err != nil {
		t.Fatal(err)
	}
	if anonymousCount != 0 {
		t.Fatalf("expected anonymous trial row to be merged away, got %d", anonymousCount)
	}
	var mergeTransitions int
	if err := pool.QueryRow(context.Background(), `SELECT count(*) FROM subscription_transitions WHERE user_id=$1 AND trigger_source='trial_link_merge'`, userID).Scan(&mergeTransitions); err != nil || mergeTransitions != 2 {
		t.Fatalf("expected both merged-row and canonical-trial audit records, got %d (err %v)", mergeTransitions, err)
	}
}

func TestExchangePreservesAdminExtendedAnonymousTrialExpiry(t *testing.T) {
	pool := testPool(t)
	userID := testUser(t, pool)
	machine := fmt.Sprintf("machine-anon-extension-%d", time.Now().UnixNano())
	var accountEnd time.Time
	if err := pool.QueryRow(context.Background(), `
		INSERT INTO trial_users(user_id,source,status,trial_started_at,trial_ends_at)
		VALUES($1,'web','expired',now()-interval '15 days',now()-interval '1 day') RETURNING trial_ends_at
	`, userID).Scan(&accountEnd); err != nil {
		t.Fatalf("insert linked web trial: %v", err)
	}
	var anonymousID string
	var anonymousEnd time.Time
	if err := pool.QueryRow(context.Background(), `
		INSERT INTO trial_users(device_fingerprint,source,status,trial_started_at,trial_ends_at)
		VALUES($1,'mac_app','active',now()-interval '1 day',now()+interval '30 days') RETURNING id::text,trial_ends_at
	`, machine).Scan(&anonymousID, &anonymousEnd); err != nil {
		t.Fatalf("insert extended anonymous trial: %v", err)
	}
	if _, err := pool.Exec(context.Background(), `INSERT INTO subscription_transitions(user_id,trial_user_id,from_state,to_state,trigger_source) VALUES($1,$2::uuid,'active','active','admin_extend')`, userID, anonymousID); err != nil {
		t.Fatalf("insert anonymous admin-extension audit: %v", err)
	}
	t.Cleanup(func() {
		_, _ = pool.Exec(context.Background(), `DELETE FROM subscription_transitions WHERE metadata->>'machine_id'=$1`, machine)
	})
	code := fmt.Sprintf("auth-code-%d", time.Now().UnixNano())
	if _, err := pool.Exec(context.Background(), `INSERT INTO mac_auth_codes(user_id,code_hash,machine_id,expires_at) VALUES($1,$2,$3,now()+interval '5 minutes')`, userID, hashSecret(code), machine); err != nil {
		t.Fatalf("insert one-time auth code: %v", err)
	}
	t.Cleanup(func() {
		_, _ = pool.Exec(context.Background(), `DELETE FROM trial_users WHERE device_fingerprint=$1 AND user_id IS NULL`, machine)
	})
	body := fmt.Sprintf(`{"code":%q,"machine_id":%q}`, code, machine)
	recorder := httptest.NewRecorder()
	New(pool).ExchangeDevice(recorder, httptest.NewRequest(http.MethodPost, "/v1/auth/device/exchange", strings.NewReader(body)))
	if recorder.Code != http.StatusOK {
		t.Fatalf("expected status 200, got %d: %s", recorder.Code, recorder.Body.String())
	}
	var mergedEnd time.Time
	var mergedStatus string
	if err := pool.QueryRow(context.Background(), `SELECT trial_ends_at,status FROM trial_users WHERE user_id=$1`, userID).Scan(&mergedEnd, &mergedStatus); err != nil {
		t.Fatal(err)
	}
	if !mergedEnd.Equal(anonymousEnd) || !mergedEnd.After(accountEnd) {
		t.Fatalf("expected explicit anonymous trial extension %s to be retained after the account expiry %s; got %s", anonymousEnd, accountEnd, mergedEnd)
	}
	if mergedStatus != "active" {
		t.Fatalf("expected active Mac trial to restore the merged entitlement, got %q", mergedStatus)
	}
}

func TestExchangeEnforcesThreeDeviceLimit(t *testing.T) {
	pool := testPool(t)
	userID := testUser(t, pool)
	for i := 0; i < maxDevices; i++ {
		machine := fmt.Sprintf("existing-%d", i)
		_, err := pool.Exec(context.Background(), `INSERT INTO devices (user_id,machine_id,device_name,token_hash) VALUES ($1,$2,'Existing Mac',$3)`, userID, machine, fmt.Sprintf("%064x", i+10))
		if err != nil {
			t.Fatal(err)
		}
	}
	code := fmt.Sprintf("auth-code-%d", time.Now().UnixNano())
	_, err := pool.Exec(context.Background(), `INSERT INTO mac_auth_codes (user_id,code_hash,machine_id,expires_at) VALUES ($1,$2,'new-machine',now()+interval '5 minutes')`, userID, hashSecret(code))
	if err != nil {
		t.Fatal(err)
	}
	body := fmt.Sprintf(`{"code":%q,"machine_id":"new-machine"}`, code)
	recorder := httptest.NewRecorder()
	New(pool).ExchangeDevice(recorder, httptest.NewRequest(http.MethodPost, "/v1/auth/device/exchange", strings.NewReader(body)))
	if recorder.Code != http.StatusConflict {
		t.Fatalf("expected status 409, got %d: %s", recorder.Code, recorder.Body.String())
	}
	var consumed *time.Time
	if err := pool.QueryRow(context.Background(), `SELECT consumed_at FROM mac_auth_codes WHERE code_hash=$1`, hashSecret(code)).Scan(&consumed); err != nil {
		t.Fatal(err)
	}
	if consumed != nil {
		t.Fatal("code must remain unconsumed when device limit is reached")
	}
}

func TestLicenseRedemptionConvertsTrialIntoSeparateProRow(t *testing.T) {
	pool := testPool(t)
	userID := testUser(t, pool)
	_, err := pool.Exec(context.Background(), `INSERT INTO trial_users (user_id,source,status,trial_ends_at) VALUES ($1,'web','active',now()+interval '14 days')`, userID)
	if err != nil {
		t.Fatal(err)
	}
	key := fmt.Sprintf("DRIFT-TEST-%d", time.Now().UnixNano())
	_, err = pool.Exec(context.Background(), `INSERT INTO license_keys (key_code,plan_tier) VALUES ($1,'lifetime')`, key)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _, _ = pool.Exec(context.Background(), `DELETE FROM license_keys WHERE key_code=$1`, key) })
	input := fmt.Sprintf(`{"key_code":%q}`, key)
	request := httptest.NewRequest(http.MethodPost, "/v1/licenses/redeem", strings.NewReader(input))
	request.Header.Set("Authorization", "Bearer test")
	recorder := httptest.NewRecorder()
	auth.RequireUser(fixedVerifier{claims: &auth.Claims{UserID: userID, Email: userID + "@example.test", Role: "user"}})(http.HandlerFunc(New(pool).RedeemLicense)).ServeHTTP(recorder, request)
	if recorder.Code != http.StatusOK {
		t.Fatalf("expected status 200, got %d: %s", recorder.Code, recorder.Body.String())
	}
	var trialStatus, subStatus string
	if err := pool.QueryRow(context.Background(), `SELECT status FROM trial_users WHERE user_id=$1`, userID).Scan(&trialStatus); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(context.Background(), `SELECT status FROM pro_subscriptions WHERE user_id=$1`, userID).Scan(&subStatus); err != nil {
		t.Fatal(err)
	}
	if trialStatus != "converted" || subStatus != "active" {
		t.Fatalf("expected separate converted trial and active Pro rows, got %q / %q", trialStatus, subStatus)
	}
}

func TestReadEntitlementReturnsFoundersPackAddons(t *testing.T) {
	pool := testPool(t)
	userID := testUser(t, pool)
	if _, err := pool.Exec(context.Background(), `INSERT INTO pro_subscriptions(user_id,plan_tier,currency,status) VALUES($1,'founders_pack','USD','active')`, userID); err != nil {
		t.Fatal(err)
	}
	ent, err := readEntitlement(context.Background(), pool, userID)
	if err != nil {
		t.Fatal(err)
	}
	addons, _ := ent["unlocked_addons"].([]string)
	if ent["status"] != "licensed" || ent["plan_tier"] != "founders_pack" || len(addons) != 1 || addons[0] != "founders_skins" {
		t.Fatalf("unexpected founders_pack entitlement: %+v", ent)
	}
}

func TestRedeemLicenseViaDeviceTokenWithMachineID(t *testing.T) {
	pool := testPool(t)
	userID := testUser(t, pool)
	rawToken, err := auth.GenerateSecureToken()
	if err != nil {
		t.Fatal(err)
	}
	machineID := fmt.Sprintf("mac-redeem-%d", time.Now().UnixNano())
	if _, err := pool.Exec(context.Background(), `INSERT INTO devices (user_id,machine_id,device_name,token_hash) VALUES ($1,$2,'My Mac',$3)`, userID, machineID, auth.HashDeviceToken(rawToken)); err != nil {
		t.Fatal(err)
	}
	key := fmt.Sprintf("DRIFT-DEV-%d", time.Now().UnixNano())
	if _, err := pool.Exec(context.Background(), `INSERT INTO license_keys (key_code,plan_tier) VALUES ($1,'lifetime')`, key); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _, _ = pool.Exec(context.Background(), `DELETE FROM license_keys WHERE key_code=$1`, key) })

	handler := New(pool)
	body := fmt.Sprintf(`{"key_code":%q,"machine_id":%q}`, key, machineID)
	req := httptest.NewRequest(http.MethodPost, "/v1/licenses/redeem", strings.NewReader(body))
	req.Header.Set("Authorization", "Bearer "+rawToken)
	rec := httptest.NewRecorder()
	auth.RequireDevice(handler)(http.HandlerFunc(handler.RedeemLicense)).ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 redeeming license via device_token + machine_id, got %d: %s", rec.Code, rec.Body.String())
	}
}

func TestRegisterTrialMarksExpiredRow(t *testing.T) {
	pool := testPool(t)
	fp := fmt.Sprintf("fp-expired-test-%d", time.Now().UnixNano())
	if _, err := pool.Exec(context.Background(), `
		INSERT INTO trial_users(device_fingerprint,source,status,trial_started_at,trial_ends_at)
		VALUES($1,'mac_app','active',now()-interval '20 days',now()-interval '6 days')
	`, fp); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _, _ = pool.Exec(context.Background(), `DELETE FROM trial_users WHERE device_fingerprint=$1`, fp) })

	req := httptest.NewRequest(http.MethodPost, "/v1/trials/register", strings.NewReader(fmt.Sprintf(`{"device_fingerprint":%q,"app_version":"1.0.0"}`, fp)))
	rec := httptest.NewRecorder()
	New(pool).RegisterTrial(rec, req)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"status":"expired"`) {
		t.Fatalf("expected expired status for past-due trial, got %d: %s", rec.Code, rec.Body.String())
	}
}

func TestPhoneOnlyUserDeviceExchangeAndSyncWithoutEmail(t *testing.T) {
	pool := testPool(t)
	userID := fmt.Sprintf("phone-user-%d", time.Now().UnixNano())
	machine := fmt.Sprintf("mac-phone-%d", time.Now().UnixNano())
	if _, err := pool.Exec(context.Background(), `INSERT INTO "user" (id,name,email,phone) VALUES ($1,'SMS User',NULL,'+919876543210')`, userID); err != nil {
		t.Fatalf("insert phone-only user: %v", err)
	}
	t.Cleanup(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_, _ = pool.Exec(ctx, `DELETE FROM subscription_transitions WHERE user_id=$1`, userID)
		_, _ = pool.Exec(ctx, `DELETE FROM trial_users WHERE user_id=$1`, userID)
		_, _ = pool.Exec(ctx, `DELETE FROM "user" WHERE id=$1`, userID)
	})
	if _, err := pool.Exec(context.Background(), `INSERT INTO trial_users(device_fingerprint,source,status,trial_ends_at) VALUES($1,'mac_app','active',now()+interval '14 days')`, machine); err != nil {
		t.Fatalf("insert anonymous trial: %v", err)
	}
	code := fmt.Sprintf("phone-code-%d", time.Now().UnixNano())
	if _, err := pool.Exec(context.Background(), `INSERT INTO mac_auth_codes(user_id,code_hash,machine_id,device_name,expires_at) VALUES($1,$2,$3,'SMS Mac',now()+interval '5 minutes')`, userID, hashSecret(code), machine); err != nil {
		t.Fatalf("insert mac auth code: %v", err)
	}

	handler := New(pool)
	exRec := httptest.NewRecorder()
	handler.ExchangeDevice(exRec, httptest.NewRequest(http.MethodPost, "/v1/auth/device/exchange", strings.NewReader(fmt.Sprintf(`{"code":%q,"machine_id":%q}`, code, machine))))
	if exRec.Code != http.StatusOK {
		t.Fatalf("expected 200 on device exchange for phone-only user, got %d: %s", exRec.Code, exRec.Body.String())
	}
	var exPayload struct {
		DeviceToken string `json:"device_token"`
	}
	_ = json.Unmarshal(exRec.Body.Bytes(), &exPayload)

	syncReq := httptest.NewRequest(http.MethodPost, "/v1/devices/sync", nil)
	syncReq.Header.Set("Authorization", "Bearer "+exPayload.DeviceToken)
	syncRec := httptest.NewRecorder()
	auth.RequireDevice(handler)(http.HandlerFunc(handler.SyncDevice)).ServeHTTP(syncRec, syncReq)
	if syncRec.Code != http.StatusOK || !strings.Contains(syncRec.Body.String(), `"status":"trial"`) {
		t.Fatalf("expected 200 trial sync for phone-only user, got %d: %s", syncRec.Code, syncRec.Body.String())
	}
}
