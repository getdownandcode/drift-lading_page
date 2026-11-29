package identity

import (
	"context"
	"encoding/json"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"
)

type queryRower interface {
	QueryRow(context.Context, string, ...any) pgx.Row
}

func scanOptionalRow(r *http.Request, q queryRower, query string, args ...any) (map[string]any, error) {
	var raw []byte
	if err := q.QueryRow(r.Context(), query, args...).Scan(&raw); err != nil {
		if err == pgx.ErrNoRows {
			return nil, nil
		}
		return nil, err
	}
	var result map[string]any
	if err := json.Unmarshal(raw, &result); err != nil {
		return nil, err
	}
	return result, nil
}

func readTransitions(r *http.Request, h *Handler, userID string) ([]map[string]any, error) {
	rows, err := h.pool.Query(r.Context(), `
		SELECT id::text, from_state, to_state, trigger_source, metadata, created_at
		FROM subscription_transitions WHERE user_id=$1 ORDER BY created_at DESC LIMIT 20
	`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := make([]map[string]any, 0, 20)
	for rows.Next() {
		var id, from, to, source string
		var metadata []byte
		var created time.Time
		if err := rows.Scan(&id, &from, &to, &source, &metadata, &created); err != nil {
			return nil, err
		}
		var values map[string]any
		if err := json.Unmarshal(metadata, &values); err != nil {
			return nil, err
		}
		items = append(items, map[string]any{"id": id, "from_state": from, "to_state": to, "trigger_source": source, "metadata": values, "created_at": created})
	}
	return items, rows.Err()
}
