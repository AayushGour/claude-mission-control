package update

import (
	"context"
	"errors"
	"fmt"
	"log"
	"runtime/debug"
	"strconv"
	"time"

	"cmc/internal/config"
	"cmc/internal/store"
)

// checkInterval is §10.16's throttle window ("once per day") — a fresh
// GitHub Releases request is only made if this much time has passed since
// the last recorded check attempt (internal/config.AppStateKeyUpdateLastChecked).
const checkInterval = 24 * time.Hour

// UpdateAvailableDTO is the config.EventUpdateAvailable payload — the new
// version's info, per task-board.md T20 item 3. Field naming follows the
// same camelCase-JSON-tag convention as internal/session.SessionDTO (D5 IPC
// pattern), since this crosses the same Wails event bus to the frontend.
type UpdateAvailableDTO struct {
	CurrentVersion string `json:"currentVersion"`
	LatestVersion  string `json:"latestVersion"`
	ReleaseURL     string `json:"releaseUrl"`
}

// Result summarizes one Check's outcome, useful for startup logging and
// test assertions (mirrors internal/discovery.Result / internal/reconcile.Result).
type Result struct {
	// Checked is false when the check was skipped because it's throttled
	// (checked within the last checkInterval) — not an error.
	Checked bool
	// UpdateAvailable is true when LatestVersion is newer than
	// internal/config.AppVersion. Only meaningful when Checked is true.
	UpdateAvailable bool
	// LatestVersion is the normalized (no "v" prefix) latest published
	// release version. Only populated when Checked is true.
	LatestVersion string
}

// Checker implements §10.16's throttled startup update check.
type Checker struct {
	appState *store.AppStateDAO
	client   githubClient
	emit     eventEmitter
	now      func() time.Time
}

// New constructs the production Checker, backed by the real GitHub REST API
// and the real Wails event emitter.
func New(appState *store.AppStateDAO) *Checker {
	return newChecker(appState, newHTTPGitHubClient(), wailsEventEmitter{}, time.Now)
}

// newChecker is New with injectable githubClient/eventEmitter/clock
// boundaries, so tests can drive Check without making a real network call,
// touching the real Wails runtime, or waiting on a real 24h clock (mirrors
// internal/discovery's newScanner / internal/reconcile's newReconciler
// pattern).
func newChecker(appState *store.AppStateDAO, client githubClient, emit eventEmitter, now func() time.Time) *Checker {
	return &Checker{appState: appState, client: client, emit: emit, now: now}
}

// Check performs one throttled update-check pass: if a check was already
// attempted within checkInterval, it's skipped (Result.Checked=false, nil
// error — throttling is not a failure). Otherwise it fetches CMC's latest
// GitHub release, records the attempt (so a persistent network failure
// doesn't retry on every subsequent startup within the same day), and
// compares the result against internal/config.AppVersion — emitting
// config.EventUpdateAvailable if a newer version is published.
//
// A network/API failure is returned as an error (the caller — normally
// RunInBackground — logs and moves on per coding-standards.md's "log and
// skip, never crash" background-goroutine rule); it never panics.
//
// Check is synchronous and safe to call directly from tests;
// RunInBackground is the panic-recovering goroutine entry point
// internal/app.App.Startup actually wires up.
func (c *Checker) Check(ctx context.Context) (Result, error) {
	last, err := c.lastChecked(ctx)
	if err != nil {
		return Result{}, err
	}
	if !last.IsZero() && c.now().Sub(last) < checkInterval {
		return Result{}, nil
	}

	release, checkErr := c.client.LatestRelease(ctx)

	if err := c.recordChecked(ctx); err != nil {
		// Non-fatal: throttling degrades to "check every startup" rather
		// than the app failing outright over a persistence hiccup.
		log.Printf("update: recording last-checked timestamp: %v", err)
	}

	if checkErr != nil {
		return Result{}, fmt.Errorf("update: checking latest release: %w", checkErr)
	}

	latest := normalizeVersion(release.TagName)
	newer, err := isNewer(latest, config.AppVersion)
	if err != nil {
		return Result{}, fmt.Errorf("update: comparing versions: %w", err)
	}

	if newer {
		c.emit.Emit(ctx, config.EventUpdateAvailable, UpdateAvailableDTO{
			CurrentVersion: config.AppVersion,
			LatestVersion:  latest,
			ReleaseURL:     release.HTMLURL,
		})
	}

	return Result{Checked: true, UpdateAvailable: newer, LatestVersion: latest}, nil
}

// RunInBackground runs Check in its own goroutine with panic recovery
// (coding-standards.md Error handling — background goroutines must recover
// and log, never crash the whole app). This is the entry point
// internal/app.App.Startup calls; it runs independently of and concurrently
// with T7/T8's own startup goroutines — none of them depend on each
// other's completion.
func (c *Checker) RunInBackground(ctx context.Context) {
	go func() {
		defer recoverAndLog()

		res, err := c.Check(ctx)
		if err != nil {
			log.Printf("update: startup check failed: %v", err)
			return
		}
		if !res.Checked {
			log.Printf("update: startup check skipped (throttled)")
			return
		}
		if res.UpdateAvailable {
			log.Printf("update: newer version available: %s (current %s)", res.LatestVersion, config.AppVersion)
			return
		}
		log.Printf("update: up to date (current %s, latest %s)", config.AppVersion, res.LatestVersion)
	}()
}

// lastChecked returns the persisted last-check-attempt timestamp, or the
// zero time.Time if a check has never been attempted.
func (c *Checker) lastChecked(ctx context.Context) (time.Time, error) {
	val, err := c.appState.Get(ctx, config.AppStateKeyUpdateLastChecked)
	if errors.Is(err, store.ErrNotFound) {
		return time.Time{}, nil
	}
	if err != nil {
		return time.Time{}, fmt.Errorf("update: reading last-checked state: %w", err)
	}

	ms, err := strconv.ParseInt(val, 10, 64)
	if err != nil {
		return time.Time{}, fmt.Errorf("update: parsing last-checked state %q: %w", val, err)
	}
	return time.UnixMilli(ms), nil
}

// recordChecked persists c.now() as the new last-check-attempt timestamp.
func (c *Checker) recordChecked(ctx context.Context) error {
	value := strconv.FormatInt(c.now().UnixMilli(), 10)
	if err := c.appState.Set(ctx, config.AppStateKeyUpdateLastChecked, value); err != nil {
		return fmt.Errorf("update: writing last-checked state: %w", err)
	}
	return nil
}

// recoverAndLog is deferred at the top of RunInBackground's goroutine
// (coding-standards.md Error handling: background goroutines must recover
// from panics and log, never crash the whole app). Mirrors
// internal/discovery's and internal/reconcile's helper of the same name.
func recoverAndLog() {
	if r := recover(); r != nil {
		log.Printf("update: panic during startup check: %v\n%s", r, debug.Stack())
	}
}
