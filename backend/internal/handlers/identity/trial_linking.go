package identity

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
)

// linkAnonymousTrial associates a Mac's anonymous trial with the signed-in account.
// It uses the earliest start/expiry bounds by default and retains an explicit admin
// extension made on either trial.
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
	if err := tx.QueryRow(ctx, `SELECT COALESCE(email, '') FROM "user" WHERE id=$1`, userID).Scan(&email); err != nil {
		return err
	}
	var accountTrialID, accountStatus string
	var accountStart, accountEnd time.Time
	err = tx.QueryRow(ctx, `
		SELECT id::text, status, trial_started_at, trial_ends_at
		FROM trial_users WHERE user_id=$1 FOR UPDATE
	`, userID).Scan(&accountTrialID, &accountStatus, &accountStart, &accountEnd)
	if errors.Is(err, pgx.ErrNoRows) {
		if _, err := tx.Exec(ctx, `UPDATE trial_users SET user_id=$1,email=NULLIF($2, ''),updated_at=now() WHERE id=$3::uuid`, userID, email, anonymousID); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `
			INSERT INTO subscription_transitions(user_id,trial_user_id,from_state,to_state,trigger_source,metadata)
			VALUES($1,$2::uuid,'anonymous_trial','account_trial','device_trial_link',jsonb_build_object('machine_id',$3::text))
		`, userID, anonymousID, machineID)
		return err
	}
	if err != nil {
		return err
	}

	var accountExtended, anonymousExtended bool
	if err := tx.QueryRow(ctx, `
		SELECT EXISTS(SELECT 1 FROM subscription_transitions WHERE trial_user_id=$1::uuid AND trigger_source='admin_extend'),
		       EXISTS(SELECT 1 FROM subscription_transitions WHERE trial_user_id=$2::uuid AND trigger_source='admin_extend')
	`, accountTrialID, anonymousID).Scan(&accountExtended, &anonymousExtended); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO subscription_transitions(user_id,trial_user_id,from_state,to_state,trigger_source,metadata)
		VALUES($1,$2::uuid,$3,'merged','trial_link_merge',jsonb_build_object('merged_trial_id',$2::text,'machine_id',$4::text))
	`, userID, anonymousID, anonymousStatus, machineID); err != nil {
		return err
	}
	// Delete the duplicate before copying its unique fingerprint onto the canonical
	// account row. The audit row remains; its trial_user_id FK becomes NULL.
	if _, err := tx.Exec(ctx, `DELETE FROM trial_users WHERE id=$1::uuid`, anonymousID); err != nil {
		return err
	}
	if (accountStatus != "active" && accountStatus != "expired") || (anonymousStatus != "active" && anonymousStatus != "expired") {
		return nil
	}

	mergedStart := accountStart
	if anonymousStart.Before(mergedStart) {
		mergedStart = anonymousStart
	}
	mergedEnd := accountEnd
	switch {
	case accountExtended:
		// The existing account trial was explicitly extended by an admin.
	case anonymousExtended:
		mergedEnd = anonymousEnd
	case anonymousEnd.Before(mergedEnd):
		mergedEnd = anonymousEnd
	}
	var mergedStatus string
	err = tx.QueryRow(ctx, `
		UPDATE trial_users
		SET device_fingerprint=COALESCE(device_fingerprint,$2), email=COALESCE(email, NULLIF($3, '')),
		    trial_started_at=$4, trial_ends_at=$5,
		    status=CASE WHEN ($6='active' OR $7='active') AND $5>now() THEN 'active' ELSE 'expired' END,
		    updated_at=now()
		WHERE id=$1::uuid
		RETURNING status
	`, accountTrialID, fingerprint, email, mergedStart, mergedEnd, accountStatus, anonymousStatus).Scan(&mergedStatus)
	if err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `
		INSERT INTO subscription_transitions(user_id,trial_user_id,from_state,to_state,trigger_source,metadata)
		VALUES($1,$2::uuid,$3,$4,'trial_link_merge',jsonb_build_object('merged_trial_id',$5::text))
	`, userID, accountTrialID, accountStatus, mergedStatus, anonymousID)
	return err
}
