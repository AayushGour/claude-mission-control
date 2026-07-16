package update

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"time"

	"cmc/internal/config"
)

// requestTimeout bounds a single GitHub API call — this is a startup
// background check (§15 <2s startup budget is for the UI becoming
// interactive, not this goroutine, but it still must not hang forever on a
// stalled connection).
const requestTimeout = 10 * time.Second

// githubRelease is the subset of GitHub's "get the latest release" REST
// response (GET /repos/{owner}/{repo}/releases/latest) this package needs.
type githubRelease struct {
	TagName string `json:"tag_name"`
	HTMLURL string `json:"html_url"`
}

// githubClient abstracts the GitHub Releases API call behind an interface —
// the exec/HTTP-boundary-style seam every other package in this codebase
// uses for an untestable-in-process dependency (mirrors internal/pty's
// ptyStarter, internal/discovery's processLister, internal/reconcile's
// livenessChecker). Production code uses httpGitHubClient; tests inject a
// fake so no test ever makes a real network call.
type githubClient interface {
	LatestRelease(ctx context.Context) (githubRelease, error)
}

// httpGitHubClient is the production githubClient, backed by net/http
// against internal/config.GitHubLatestReleaseURL().
type httpGitHubClient struct {
	httpClient *http.Client
	url        string
}

// newHTTPGitHubClient constructs the production githubClient.
func newHTTPGitHubClient() *httpGitHubClient {
	return &httpGitHubClient{
		httpClient: &http.Client{Timeout: requestTimeout},
		url:        config.GitHubLatestReleaseURL(),
	}
}

// LatestRelease fetches and decodes CMC's latest published GitHub release.
func (c *httpGitHubClient) LatestRelease(ctx context.Context) (githubRelease, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, c.url, nil)
	if err != nil {
		return githubRelease{}, fmt.Errorf("building request: %w", err)
	}
	req.Header.Set("Accept", "application/vnd.github+json")

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return githubRelease{}, fmt.Errorf("requesting %s: %w", c.url, err)
	}
	defer func() { _ = resp.Body.Close() }()

	if resp.StatusCode != http.StatusOK {
		return githubRelease{}, fmt.Errorf("unexpected status %d from %s", resp.StatusCode, c.url)
	}

	var rel githubRelease
	if err := json.NewDecoder(resp.Body).Decode(&rel); err != nil {
		return githubRelease{}, fmt.Errorf("decoding response from %s: %w", c.url, err)
	}
	if rel.TagName == "" {
		return githubRelease{}, fmt.Errorf("release response from %s missing tag_name", c.url)
	}

	return rel, nil
}
