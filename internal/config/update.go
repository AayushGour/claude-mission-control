package config

import "fmt"

// AppVersion is CMC's own running version (§10.16: internal/update compares
// this against the latest GitHub release tag). No release/tagging pipeline
// exists yet (that's devops T18/T19), so this is a deliberate placeholder —
// keep it in sync with the frontend status bar's own copy
// (frontend/src/features/dashboard/constants.ts's APP_VERSION, T14) until
// that dashboard reads it from the backend instead (see T14/D17, filed as a
// nice-to-have, not required for T20).
const AppVersion = "0.1.0"

// GitHubRepoOwner / GitHubRepoName identify CMC's own GitHub repository —
// the source of both release artifacts (D9, devops T18) and the version
// internal/update checks against on startup (§10.16). Read from `git remote
// -v` at T20 time; kept here (not inline in internal/update) per
// coding-standards.md's "config in one place."
const (
	GitHubRepoOwner = "AayushGour"
	GitHubRepoName  = "claude-mission-control"
)

// GitHubLatestReleaseURL returns the GitHub REST API endpoint internal/update
// polls for CMC's latest published release. Building the URL here (rather
// than in internal/update) keeps every literal that identifies "which
// GitHub repo is this app" in the one config module.
func GitHubLatestReleaseURL() string {
	return fmt.Sprintf("https://api.github.com/repos/%s/%s/releases/latest", GitHubRepoOwner, GitHubRepoName)
}
