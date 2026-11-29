package identity

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
)

// linkAnonymousTrial associates a Mac's anonymous trial with the signed-in account.
// If web sign-up already created a trial, it keeps that row and merges the earlier
// start/expiry bounds so linking cannot extend the original 14-day window.
func linkAnonymousTrial(ctx context.Context, tx pgx.Tx, userID, machineID string) error {
	var anonymousID, anonymousStatus, fingerprint string
	var anonymousStart, anonymousEnd time.Time
	err := tx.QueryRow(ctx, `
		SELECT id::text, status, device_fingerprint, trial_started_at, trial_ends_at
		FROM trial_users WHERE device_fingerprint=$1 AND user_id IS NULL FOR UPDATE
	`, machineID).Scan(&anonymousID, &anonymousStatus, &fingerprint, &anonymousStart, &anonymousEnd)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}

	var email string
	if err := tx.QueryRow(ctx, `SELECT email FROM "user" WHERE id=$1`, userID).Scan(&email); err != nil {
		return err
	}
	var accountTrialID, accountStatus string
	err = tx.QueryRow(ctx, `SELECT id::text, status FROM trial_users WHERE user_id=$1 FOR UPDATE`, userID).Scan(&accountTrialID, &accountStatus)
	if errors.Is(err, pgx.ErrNoRows) {
		_, err = tx.Exec(ctx, `UPDATE trial_users SET user_id=$1,email=$2,updated_at=now() WHERE id=$3::uuid`, userID, email, anonymousID)
		return err
	}
	if err != nil {
		return err
	}

	// Delete the duplicate row before copying its unique fingerprint onto the
	// canonical account row. All references to the merged row are set NULL by FK.
	if _, err := tx.Exec(ctx, `DELETE FROM trial_users WHERE id=$1::uuid`, anonymousID); err != nil {
		return err
	}
	if (accountStatus != "active" && accountStatus != "expired") || (anonymousStatus != "active" && anonymousStatus != "expired") {
		return nil
	}

	var mergedStatus string
	err = tx.QueryRow(ctx, `
		UPDATE trial_users
		SET device_fingerprint=COALESCE(device_fingerprint,$2), email=COALESCE(email,$3),
		    trial_started_at=LEAST(trial_started_at,$4), trial_ends_at=LEAST(trial_ends_at,$5),
		    status=CASE WHEN status='active' AND LEAST(trial_ends_at,$5)>now() THEN 'active' ELSE 'expired' END,
		    updated_at=now()
		WHERE id=$1::uuid
		RETURNING status
	`, accountTrialID, fingerprint, email, anonymousStart, anonymousEnd).Scan(&mergedStatus)
	if err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `
		INSERT INTO subscription_transitions(user_id,trial_user_id,from_state,to_state,trigger_source,metadata)
		VALUES($1,$2::uuid,$3,$4,'trial_link_merge',jsonb_build_object('merged_trial_id',$5::text))
	`, userID, accountTrialID, accountStatus, mergedStatus, anonymousID)
	return err
}
