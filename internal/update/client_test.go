package update

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/stretchr/testify/require"
)

// These tests exercise httpGitHubClient against a local httptest server —
// not a real network call to api.github.com — so the "no test should make
// a real network call" rule (coding-standards.md) still holds while still
// covering the actual net/http wiring (request construction, status
// handling, JSON decoding), which the fakeGithubClient-based tests in
// update_test.go deliberately bypass.

func newTestHTTPClient(t *testing.T, handler http.HandlerFunc) *httpGitHubClient {
	t.Helper()
	srv := httptest.NewServer(handler)
	t.Cleanup(srv.Close)
	return &httpGitHubClient{httpClient: srv.Client(), url: srv.URL}
}

func TestHTTPGitHubClient_LatestRelease_Success(t *testing.T) {
	c := newTestHTTPClient(t, func(w http.ResponseWriter, r *http.Request) {
		require.Equal(t, http.MethodGet, r.Method)
		require.Equal(t, "application/vnd.github+json", r.Header.Get("Accept"))
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"tag_name":"v1.2.3","html_url":"https://example.com/v1.2.3"}`))
	})

	rel, err := c.LatestRelease(context.Background())
	require.NoError(t, err)
	require.Equal(t, "v1.2.3", rel.TagName)
	require.Equal(t, "https://example.com/v1.2.3", rel.HTMLURL)
}

func TestHTTPGitHubClient_LatestRelease_NonOKStatus_ReturnsError(t *testing.T) {
	c := newTestHTTPClient(t, func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusNotFound)
	})

	_, err := c.LatestRelease(context.Background())
	require.Error(t, err)
}

func TestHTTPGitHubClient_LatestRelease_MissingTagName_ReturnsError(t *testing.T) {
	c := newTestHTTPClient(t, func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"html_url":"https://example.com"}`))
	})

	_, err := c.LatestRelease(context.Background())
	require.Error(t, err)
}

func TestHTTPGitHubClient_LatestRelease_MalformedJSON_ReturnsError(t *testing.T) {
	c := newTestHTTPClient(t, func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte(`not json`))
	})

	_, err := c.LatestRelease(context.Background())
	require.Error(t, err)
}

func TestNewHTTPGitHubClient_UsesConfigURL(t *testing.T) {
	c := newHTTPGitHubClient()
	require.Contains(t, c.url, "api.github.com/repos/")
	require.NotZero(t, c.httpClient.Timeout)
}
