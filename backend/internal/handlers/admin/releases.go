package admin

import (
	"net/http"

	"github.com/jackc/pgx/v5"

	"drift-backend/internal/github"
)

func (h *Handler) listReleases(w http.ResponseWriter, r *http.Request) {
	var release github.Release
	err := h.pool.QueryRow(r.Context(), `SELECT tag_name,version,name,body,dmg_url,dmg_size_bytes,download_count,published_at,fetched_at FROM github_releases_cache WHERE id=1`).Scan(&release.TagName, &release.Version, &release.Name, &release.Body, &release.DMGURL, &release.DMGSizeBytes, &release.DownloadCount, &release.PublishedAt, &release.FetchedAt)
	if err == pgx.ErrNoRows {
		writeJSON(w, http.StatusOK, map[string]any{"release": nil, "refresh_available": h.releases != nil})
		return
	}
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not load cached release"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"release": release})
}

func (h *Handler) refreshRelease(w http.ResponseWriter, r *http.Request) {
	if h.releases == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "release service unavailable"})
		return
	}
	release, err := h.releases.Refresh(r.Context())
	if err != nil {
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": "could not refresh GitHub release"})
		return
	}
	_, err = h.pool.Exec(r.Context(), `INSERT INTO github_releases_cache(id,tag_name,version,name,body,dmg_url,dmg_size_bytes,download_count,published_at,fetched_at) VALUES(1,$1,$2,$3,$4,$5,$6,$7,$8,now()) ON CONFLICT(id) DO UPDATE SET tag_name=excluded.tag_name,version=excluded.version,name=excluded.name,body=excluded.body,dmg_url=excluded.dmg_url,dmg_size_bytes=excluded.dmg_size_bytes,download_count=excluded.download_count,published_at=excluded.published_at,fetched_at=now()`, release.TagName, release.Version, release.Name, release.Body, release.DMGURL, release.DMGSizeBytes, release.DownloadCount, release.PublishedAt)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not save release cache"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"release": release})
}
