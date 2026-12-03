package admin

import (
	"encoding/json"
	"net/http"
	"strings"
	"time"
)

func (h *Handler) listDiscounts(w http.ResponseWriter, r *http.Request) {
	rows, err := h.pool.Query(r.Context(), `
		SELECT d.id,d.code,d.description,d.discount_type,d.percent_off,d.amount_minor,d.currency,d.razorpay_offer_id,d.max_redemptions,d.redemptions_count,d.is_active,d.expires_at,d.created_at,
		       COALESCE((SELECT sum(dr.amount_saved_minor) FROM discount_redemptions dr WHERE dr.discount_id=d.id),0)::bigint,
		       COALESCE((SELECT jsonb_agg(recent.payload ORDER BY recent.redeemed_at DESC) FROM (
		         SELECT jsonb_build_object('user_id',dr.user_id,'email',u.email,'subscription_id',dr.pro_subscription_id,'amount_saved_minor',dr.amount_saved_minor,'currency',dr.currency,'redeemed_at',dr.redeemed_at) AS payload, dr.redeemed_at
		         FROM discount_redemptions dr LEFT JOIN "user" u ON u.id=dr.user_id
		         WHERE dr.discount_id=d.id ORDER BY dr.redeemed_at DESC LIMIT 10
		       ) recent), '[]'::jsonb)
		FROM discounts d ORDER BY d.created_at DESC LIMIT $1
	`, parseLimit(r))
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not list discounts"})
		return
	}
	defer rows.Close()
	type item struct {
		ID                string          `json:"id"`
		Code              string          `json:"code"`
		Description       string          `json:"description"`
		DiscountType      string          `json:"discount_type"`
		PercentOff        *int            `json:"percent_off"`
		AmountMinor       *int            `json:"amount_minor"`
		Currency          *string         `json:"currency"`
		OfferID           *string         `json:"razorpay_offer_id"`
		MaxRedemptions    *int            `json:"max_redemptions"`
		RedemptionsCount  int             `json:"redemptions_count"`
		IsActive          bool            `json:"is_active"`
		ExpiresAt         *time.Time      `json:"expires_at"`
		CreatedAt         time.Time       `json:"created_at"`
		AmountSavedMinor  int64           `json:"amount_saved_minor_total"`
		RecentRedemptions json.RawMessage `json:"recent_redemptions"`
	}
	items := make([]item, 0)
	for rows.Next() {
		var x item
		if err := rows.Scan(&x.ID, &x.Code, &x.Description, &x.DiscountType, &x.PercentOff, &x.AmountMinor, &x.Currency, &x.OfferID, &x.MaxRedemptions, &x.RedemptionsCount, &x.IsActive, &x.ExpiresAt, &x.CreatedAt, &x.AmountSavedMinor, &x.RecentRedemptions); err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not list discounts"})
			return
		}
		items = append(items, x)
	}
	if err := rows.Err(); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not list discounts"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"discounts": items})
}

type createDiscountRequest struct {
	Code            string     `json:"code"`
	Description     string     `json:"description"`
	DiscountType    string     `json:"discount_type"`
	PercentOff      *int       `json:"percent_off"`
	AmountMinor     *int       `json:"amount_minor"`
	Currency        *string    `json:"currency"`
	RazorpayOfferID *string    `json:"razorpay_offer_id"`
	MaxRedemptions  *int       `json:"max_redemptions"`
	ExpiresAt       *time.Time `json:"expires_at"`
}

func (h *Handler) createDiscount(w http.ResponseWriter, r *http.Request) {
	var input createDiscountRequest
	if !decodeJSON(w, r, &input) {
		return
	}
	input.Code = strings.ToUpper(strings.TrimSpace(input.Code))
	if len(input.Code) < 3 || len(input.Code) > 32 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "code must be 3-32 characters"})
		return
	}
	if input.DiscountType == "percent" {
		if input.PercentOff == nil || *input.PercentOff < 1 || *input.PercentOff > 100 || input.AmountMinor != nil || input.Currency != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid percentage discount"})
			return
		}
	} else if input.DiscountType == "fixed" {
		if input.AmountMinor == nil || *input.AmountMinor < 1 || input.Currency == nil || (*input.Currency != "INR" && *input.Currency != "USD") || input.PercentOff != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid fixed discount"})
			return
		}
	} else {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "discount_type must be percent or fixed"})
		return
	}
	if input.MaxRedemptions != nil && *input.MaxRedemptions < 1 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "max_redemptions must be positive"})
		return
	}
	if input.RazorpayOfferID != nil {
		trimmed := strings.TrimSpace(*input.RazorpayOfferID)
		if trimmed == "" {
			input.RazorpayOfferID = nil
		} else {
			input.RazorpayOfferID = &trimmed
		}
	}
	var id string
	err := h.pool.QueryRow(r.Context(), `INSERT INTO discounts(code,description,discount_type,percent_off,amount_minor,currency,razorpay_offer_id,max_redemptions,expires_at,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`, input.Code, strings.TrimSpace(input.Description), input.DiscountType, input.PercentOff, input.AmountMinor, input.Currency, input.RazorpayOfferID, input.MaxRedemptions, input.ExpiresAt, adminUserID(r)).Scan(&id)
	if err != nil {
		writeJSON(w, http.StatusConflict, map[string]string{"error": "could not create discount; code or offer may already exist"})
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"id": id, "code": input.Code, "is_active": true})
}
func (h *Handler) toggleDiscount(w http.ResponseWriter, r *http.Request) {
	var input activeRequest
	if !decodeJSON(w, r, &input) {
		return
	}
	if input.IsActive == nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "is_active is required"})
		return
	}
	var id string
	err := h.pool.QueryRow(r.Context(), `UPDATE discounts SET is_active=$2 WHERE id=$1 RETURNING id`, pathID(r), *input.IsActive).Scan(&id)
	if err != nil {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "discount not found"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"id": id, "is_active": *input.IsActive})
}
