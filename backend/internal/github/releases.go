package github

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"sync"
	"time"
)

const defaultGitHubAPIURL = "https://api.github.com"

// Release holds the cached data for the latest GitHub release.
type Release struct {
	TagName       string    `json:"tag_name"`
	Version       string    `json:"version"`
	Name          string    `json:"name"`
	Body          string    `json:"body"`
	DMGURL        string    `json:"dmg_url"`
	DMGSizeBytes  int64     `json:"dmg_size_bytes"`
	DownloadCount int       `json:"download_count"`
	PublishedAt   time.Time `json:"published_at"`
	FetchedAt     time.Time `json:"fetched_at"`
}

// Client fetches and caches the latest GitHub release for a given repo with a 5-minute TTL.
type Client struct {
	repo       string
	token      string
	baseURL    string
	httpClient *http.Client
	cacheTTL   time.Duration

	mu      sync.Mutex
	cached  *Release
	cacheAt time.Time
}

// NewClient constructs a GitHub Releases client.
func NewClient(repo, token string) *Client {
	return &Client{
		repo:       strings.TrimSpace(repo),
		token:      strings.TrimSpace(token),
		baseURL:    defaultGitHubAPIURL,
		httpClient: &http.Client{Timeout: 10 * time.Second},
		cacheTTL:   5 * time.Minute,
	}
}

// WithBaseURL overrides the GitHub API URL (used in tests).
func (c *Client) WithBaseURL(url string) *Client {
	c.baseURL = strings.TrimRight(strings.TrimSpace(url), "/")
	return c
}

// WithCacheTTL overrides the cache duration (used in tests).
func (c *Client) WithCacheTTL(d time.Duration) *Client {
	c.cacheTTL = d
	return c
}

// Latest returns the latest GitHub release, using a cached value when fresh.
func (c *Client) Latest(ctx context.Context) (*Release, error) {
	c.mu.Lock()
	defer c.mu.Unlock()

	if c.cached != nil && time.Since(c.cacheAt) < c.cacheTTL {
		return c.cached, nil
	}

	release, err := c.fetch(ctx)
	if err != nil {
		if c.cached != nil {
			slog.Warn("GitHub API error, serving stale cache", "err", err)
			return c.cached, nil
		}
		return nil, err
	}
	c.cached = release
	c.cacheAt = time.Now()
	return release, nil
}

// Refresh forces a re-fetch bypassing the cache.
func (c *Client) Refresh(ctx context.Context) (*Release, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	release, err := c.fetch(ctx)
	if err != nil {
		return nil, err
	}
	c.cached = release
	c.cacheAt = time.Now()
	return release, nil
}

func (c *Client) fetch(ctx context.Context) (*Release, error) {
	url := fmt.Sprintf("%s/repos/%s/releases/latest", c.baseURL, c.repo)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, fmt.Errorf("build github request: %w", err)
	}
	req.Header.Set("Accept", "application/vnd.github+json")
	req.Header.Set("X-GitHub-Api-Version", "2022-11-28")
	if c.token != "" {
		req.Header.Set("Authorization", "Bearer "+c.token)
	}

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("github request failed: %w", err)
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(io.LimitReader(resp.Body, 2<<20))
	if err != nil {
		return nil, fmt.Errorf("read github response: %w", err)
	}
	if resp.StatusCode == http.StatusNotFound {
		return nil, fmt.Errorf("github repo %q not found or no releases yet", c.repo)
	}
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("github API returned %d: %s", resp.StatusCode, strings.TrimSpace(string(body)))
	}

	var raw struct {
		TagName    string    `json:"tag_name"`
		Name       string    `json:"name"`
		Body       string    `json:"body"`
		PublishedAt time.Time `json:"published_at"`
		Assets     []struct {
			Name               string `json:"name"`
			BrowserDownloadURL string `json:"browser_download_url"`
			Size               int64  `json:"size"`
			DownloadCount      int    `json:"download_count"`
		} `json:"assets"`
	}
	if err := json.Unmarshal(body, &raw); err != nil {
		return nil, fmt.Errorf("parse github release: %w", err)
	}

	release := &Release{
		TagName:     raw.TagName,
		Version:     strings.TrimPrefix(raw.TagName, "v"),
		Name:        raw.Name,
		Body:        raw.Body,
		PublishedAt: raw.PublishedAt,
		FetchedAt:   time.Now(),
	}

	for _, asset := range raw.Assets {
		if strings.HasSuffix(asset.Name, ".dmg") {
			release.DMGURL = asset.BrowserDownloadURL
			release.DMGSizeBytes = asset.Size
			release.DownloadCount = asset.DownloadCount
			break
		}
	}

	return release, nil
}
