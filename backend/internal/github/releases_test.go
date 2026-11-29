package github

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestClientFetchesLatestRelease(t *testing.T) {
	releaseJSON := `{
		"tag_name": "v0.3.0",
		"name": "Drift 0.3.0",
		"body": "Bug fixes and improvements.",
		"published_at": "2026-11-01T12:00:00Z",
		"assets": [
			{
				"name": "Drift-0.3.0.dmg",
				"browser_download_url": "https://github.com/releases/Drift-0.3.0.dmg",
				"size": 54000000,
				"download_count": 1234
			}
		]
	}`

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Accept") != "application/vnd.github+json" {
			t.Errorf("expected github accept header")
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(releaseJSON))
	}))
	defer srv.Close()

	client := NewClient("getdownandcode/Nodo", "").WithBaseURL(srv.URL)
	release, err := client.Latest(context.Background())
	if err != nil {
		t.Fatalf("Latest() error: %v", err)
	}
	if release.TagName != "v0.3.0" {
		t.Fatalf("expected tag_name v0.3.0, got %q", release.TagName)
	}
	if release.Version != "0.3.0" {
		t.Fatalf("expected version 0.3.0, got %q", release.Version)
	}
	if release.DMGURL == "" {
		t.Fatalf("expected DMG URL to be parsed")
	}
	if release.DownloadCount != 1234 {
		t.Fatalf("expected download_count 1234, got %d", release.DownloadCount)
	}
}

func TestClientCachesFor5Minutes(t *testing.T) {
	callCount := 0
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		callCount++
		rel := struct {
			TagName     string    `json:"tag_name"`
			Name        string    `json:"name"`
			Body        string    `json:"body"`
			PublishedAt time.Time `json:"published_at"`
			Assets      []any     `json:"assets"`
		}{
			TagName:     "v1.0.0",
			Name:        "Drift 1.0.0",
			PublishedAt: time.Now(),
		}
		_ = json.NewEncoder(w).Encode(rel)
	}))
	defer srv.Close()

	client := NewClient("test/repo", "").WithBaseURL(srv.URL).WithCacheTTL(100 * time.Millisecond)

	_, _ = client.Latest(context.Background())
	_, _ = client.Latest(context.Background())

	if callCount != 1 {
		t.Fatalf("expected 1 HTTP call, got %d (cache not working)", callCount)
	}

	time.Sleep(150 * time.Millisecond)
	_, _ = client.Latest(context.Background())
	if callCount != 2 {
		t.Fatalf("expected 2 HTTP calls after TTL expiry, got %d", callCount)
	}
}
