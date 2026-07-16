// Package update implements §10.16's startup update CHECK: throttled
// (once per day, persisted via internal/store's AppStateDAO) polling of
// CMC's own GitHub Releases "latest" endpoint, compared against
// internal/config.AppVersion, emitting config.EventUpdateAvailable when a
// newer version is published. Per project-context.md Decision D9, there is
// no update *action* here — the actual update is the user re-running the
// install script (devops T19); this package only checks and notifies.
//
// Entry point: Checker.RunInBackground, called once from
// internal/app.App.Startup, matching internal/discovery's and
// internal/reconcile's own startup-goroutine pattern — a slow/failed GitHub
// API call must never block the UI becoming interactive (§15 <2s startup
// budget).
package update
