// Package app owns the Wails App struct, bound-service wiring, and event
// emission helpers — the glue between cmd-level bootstrap and the
// internal/{session,discovery,reconcile,git,profile,update} packages.
// Business logic itself lives in those packages, not here (coding-standards.md
// Folder/module layout).
package app

import (
	"context"
	"database/sql"
	"errors"
	"fmt"

	"cmc/internal/config"
	"cmc/internal/discovery"
	"cmc/internal/fsys"
	"cmc/internal/git"
	"cmc/internal/profile"
	"cmc/internal/reconcile"
	"cmc/internal/session"
	"cmc/internal/store"
	"cmc/internal/update"
	"cmc/internal/view"
)

// App is the Wails application struct and the sole bound instance passed
// to wails.Run's options.App.Bind (main.go) — Wails generates TypeScript
// bindings for every exported method on whatever's in that list, so App's
// own exported methods below are thin delegations to the internal
// services (SessionService now; ProfileService/GitService/SystemService/...
// as later tasks land) rather than binding those services directly. That
// keeps service-internal-only methods (e.g. SessionService.SetContext,
// which takes a context.Context — not something a JS frontend can
// construct) out of the generated bindings entirely.
type App struct {
	ctx context.Context
	db  *sql.DB

	Session   *session.SessionService
	Profile   *profile.ProfileService
	Git       *git.GitService
	Reconcile *reconcile.Reconciler
	Discovery *discovery.Scanner
	Update    *update.Checker
	View      *view.ViewService
	Files     *fsys.FileTreeService
	AppState  *store.AppStateDAO
}

// New constructs the App: opens (and migrates) CMC's SQLite database and
// wires the DAOs into their owning services. Returns an error instead of
// panicking so main.go can fail startup cleanly if the DB can't be opened.
func New() (*App, error) {
	dbPath, err := config.DBPath()
	if err != nil {
		return nil, fmt.Errorf("app: resolving db path: %w", err)
	}

	db, err := store.Open(dbPath)
	if err != nil {
		return nil, fmt.Errorf("app: opening store: %w", err)
	}

	sessionDAO := store.NewSessionDAO(db)
	profileDAO := store.NewProfileDAO(db)
	appStateDAO := store.NewAppStateDAO(db)
	viewDAO := store.NewViewDAO(db)
	groupDAO := store.NewGroupDAO(db)

	// sessionService is kept as a local var (rather than only living on
	// App.Session) so it can also be passed to discovery.NewScanner as the
	// launchRegistry interface (T7, D8's "not already in CMC's own launch
	// registry" dedupe) — *session.SessionService satisfies that interface
	// structurally, no adapter needed. Same reasoning for internal/fsys's
	// sessionFolders interface (T26): FileTreeService validates every
	// path argument against sessionService.List()'s live FolderPath set
	// (see internal/fsys/pathvalidate.go), so it needs the same instance
	// too, not a second query path.
	sessionService := session.NewSessionService(sessionDAO)
	gitService := git.NewGitService()

	filesService, err := fsys.NewFileTreeService(sessionService, gitService)
	if err != nil {
		_ = db.Close()
		return nil, fmt.Errorf("app: starting file tree service: %w", err)
	}

	return &App{
		db:        db,
		Session:   sessionService,
		Profile:   profile.New(profileDAO),
		Git:       gitService,
		Reconcile: reconcile.New(sessionDAO),
		Discovery: discovery.NewScanner(sessionDAO, sessionService),
		Update:    update.New(appStateDAO),
		View:      view.NewViewService(viewDAO, groupDAO),
		Files:     filesService,
		AppState:  appStateDAO,
	}, nil
}

// Startup is called by Wails when the app starts. The context is saved for
// any future service (e.g. a SystemService.PickFolder native dialog) that
// needs the app-lifetime Wails context outside of a bound-method call, and
// is forwarded to SessionService via SetContext — Wails v2 does NOT inject
// context.Context into arbitrary bound methods (that's a v3 pattern;
// confirmed by running `wails generate module` and inspecting the actual
// output, which exposed context.Context as a real caller-supplied
// argument in the generated TS — not usable from a JS frontend). Storing
// it once here and handing it to services that need it is the correct v2
// idiom.
//
// Reconcile.RunInBackground (D7, T8), Discovery.RunInBackground (D8, T7),
// and Update.RunInBackground (§10.16, T20) are all kicked off here as their
// own panic-recovering goroutines — startup crash/orphan reconciliation,
// external-session discovery, and the throttled GitHub Releases update
// check must not block the UI becoming interactive (§15 <2s startup
// budget). They run independently of each other over the same session
// store; none depends on another's completion.
func (a *App) Startup(ctx context.Context) {
	a.ctx = ctx
	a.Session.SetContext(ctx)
	a.View.SetContext(ctx)
	a.Files.SetContext(ctx)
	a.Reconcile.RunInBackground(ctx)
	a.Discovery.RunInBackground(ctx)
	a.Update.RunInBackground(ctx)
}

// Shutdown is called by Wails on a graceful app quit. It closes the DB
// handle and the shared fsnotify watcher (internal/fsys, T26); it
// deliberately does NOT kill any live session's PTY (D7 — never auto-kill
// a user's running Claude process). When the OS process exits, the OS
// itself tears down the pty master fds, which is what actually ends each
// child `claude` process — identical to closing a terminal emulator
// killing its shell.
func (a *App) Shutdown(_ context.Context) {
	if a.Files != nil {
		_ = a.Files.Close()
	}
	if a.db != nil {
		_ = a.db.Close()
	}
}

// --- SessionService delegation (D5 IPC pattern) ---
//
// Each method below is a direct passthrough to a.Session's real
// implementation (internal/session) — App itself holds no session logic,
// only the Wails-facing signature. See the type doc comment for why this
// indirection exists instead of binding a.Session directly.

// List returns every currently-registered session.
func (a *App) List() ([]session.SessionDTO, error) {
	return a.Session.List()
}

// Launch starts a new Claude Code session in folder under profile.
func (a *App) Launch(folder, profile string) (session.SessionDTO, error) {
	return a.Session.Launch(folder, profile)
}

// Write sends input to a session's PTY stdin.
func (a *App) Write(id, input string) error {
	return a.Session.Write(id, input)
}

// Resize resizes a session's pseudo-terminal.
func (a *App) Resize(id string, cols, rows int) error {
	return a.Session.Resize(id, cols, rows)
}

// Close tears down a session's pty/process explicitly.
func (a *App) Close(id string) error {
	return a.Session.Close(id)
}

// --- Reconciler delegation ---

// MarkSessionEnded manually marks an orphaned session (badged
// just-launched by startup reconciliation, D7) as ended in CMC's own
// bookkeeping. It never signals the underlying OS process — re-attaching
// or killing an orphaned session's PTY is out of scope by design (D7);
// this only updates CMC's persisted state once a user has otherwise
// confirmed the process is done. The actual UI affordance to call this
// lands in a later phase (task-board.md T8); this delegation exists now
// so the backend capability is already in the D15-compliant bound-method
// shape (no context.Context parameter) once that UI work lands.
func (a *App) MarkSessionEnded(id string) error {
	return a.Reconcile.MarkEnded(a.ctxOrBackground(), id)
}

// ctxOrBackground returns a.ctx, falling back to context.Background() for
// the same theoretical pre-Startup/test-call scenario documented above:
// Startup (which sets a.ctx) always runs before Wails serves any real
// bound-method call, so this only guards a direct/pre-Startup Go call.
func (a *App) ctxOrBackground() context.Context {
	if a.ctx != nil {
		return a.ctx
	}
	return context.Background()
}

// --- ProfileService delegation ---

// ListProfiles returns the discovered Claude profile(s) (Phase 1: single
// default profile only — see internal/profile).
func (a *App) ListProfiles() ([]*profile.ProfileDTO, error) {
	return a.Profile.List()
}

// --- GitService delegation ---

// GitStatus returns folder's current branch + repo root, or empty fields
// if folder isn't a git repository (not an error — see internal/git).
func (a *App) GitStatus(folder string) (git.GitStatusDTO, error) {
	return a.Git.Status(folder)
}

// GitDiffStat returns folder's aggregate insertions/deletions across its
// working tree (design.md §5.2d's Expanded Workspace metadata bar "+N −N"
// chip, T32), or zero fields if folder isn't a git repository or has no
// uncommitted changes (not an error — see internal/git).
func (a *App) GitDiffStat(folder string) (git.DiffStatDTO, error) {
	return a.Git.DiffStat(folder)
}

// --- ViewService delegation (T27, D25/D26) ---
//
// Every method below is a direct passthrough to a.View's real
// implementation (internal/view) — App itself holds no View/Group logic,
// only the Wails-facing signature (same indirection reasoning as the
// SessionService delegation above). Names are disambiguated on this flat
// App binding namespace against SessionService's own List/Create-shaped
// methods (e.g. ListViews, not List) — the same "GitStatus"/"ListProfiles"
// precedent GitService/ProfileService's delegations already established,
// not a new convention.

// ListViews returns every View, each with its own custom Groups (and
// their members) attached.
func (a *App) ListViews() ([]view.ViewDTO, error) {
	return a.View.List()
}

// CreateView creates a new View named name.
func (a *App) CreateView(name string) (view.ViewDTO, error) {
	return a.View.Create(name)
}

// RenameView renames View id to name.
func (a *App) RenameView(id, name string) error {
	return a.View.Rename(id, name)
}

// DeleteView removes View id. Per §9.4/§9.6, this never touches a Session
// or History row and never signals any running session's process — only
// the View's own row (and its own groups/group_members, cascaded) is
// removed. Sessions shown in the deleted View keep running untouched.
func (a *App) DeleteView(id string) error {
	return a.View.Delete(id)
}

// ReorderViews sets every named View's position to its index in ids.
func (a *App) ReorderViews(ids []string) error {
	return a.View.Reorder(ids)
}

// UpdateViewLayout persists layoutJSON as View id's layout blob — the
// commit-on-drag-end write (D24): the frontend calls this once per
// drag/resize gesture end, never per frame.
func (a *App) UpdateViewLayout(id, layoutJSON string) error {
	return a.View.UpdateLayout(id, layoutJSON)
}

// UpdateViewGrouping persists View id's grouping mode. Re-cluster
// COMPUTATION happens client-side (D25).
func (a *App) UpdateViewGrouping(id string, mode config.GroupingMode) error {
	return a.View.UpdateGrouping(id, mode)
}

// UpdateViewSort persists View id's sort mode. Sort COMPUTATION happens
// client-side (D25).
func (a *App) UpdateViewSort(id string, mode config.SortMode) error {
	return a.View.UpdateSort(id, mode)
}

// UpdateViewFilters persists filtersJSON as View id's filters blob. Filter
// COMPUTATION happens client-side (D25).
func (a *App) UpdateViewFilters(id, filtersJSON string) error {
	return a.View.UpdateFilters(id, filtersJSON)
}

// CreateGroup creates a new custom group named name inside View viewID
// (design.md §8.2).
func (a *App) CreateGroup(viewID, name string) (view.GroupDTO, error) {
	return a.View.CreateGroup(viewID, name)
}

// RenameGroup renames group id to name.
func (a *App) RenameGroup(id, name string) error {
	return a.View.RenameGroup(id, name)
}

// DeleteGroup removes group id. Its members simply become Ungrouped in
// that View — no Session or History row is ever touched.
func (a *App) DeleteGroup(id string) error {
	return a.View.DeleteGroup(id)
}

// ReorderGroups sets every named group's position (scoped to viewID) to
// its index in ids.
func (a *App) ReorderGroups(viewID string, ids []string) error {
	return a.View.ReorderGroups(viewID, ids)
}

// SetGroupCollapsed persists group id's collapse UI-state (design.md
// §6.4/§8.3). Custom groups only — see view.ViewService.SetGroupCollapsed.
func (a *App) SetGroupCollapsed(id string, collapsed bool) error {
	return a.View.SetGroupCollapsed(id, collapsed)
}

// MoveToGroup moves session sessionKey (its folder_path, D26) into group
// groupID within View viewID; groupID == "" moves it to Ungrouped.
func (a *App) MoveToGroup(viewID, sessionKey, groupID string) error {
	return a.View.MoveToGroup(viewID, sessionKey, groupID)
}

// --- FileTreeService delegation (T26, D23/D25) ---
//
// Each method below is a direct passthrough to a.Files's real
// implementation (internal/fsys) — App itself holds no filesystem logic,
// only the Wails-facing signature (same indirection reasoning as every
// other delegation above). Names are disambiguated on this flat App
// binding namespace against SessionService's existing List/Write/Close
// (e.g. ListFiles, not List) — the same GitStatus/ListProfiles/ListViews
// precedent, not a new convention. FileTreeService.Close (shuts down the
// shared fsnotify watcher) is intentionally NOT delegated here — it's an
// internal lifecycle method called directly from App.Shutdown, never a
// frontend-facing operation.

// ListFiles returns folder's immediate children merged with git status
// decorations. folder must resolve inside a currently-live session's own
// folder (IPC trust boundary, internal/fsys/pathvalidate.go).
func (a *App) ListFiles(folder string) ([]fsys.DirEntryDTO, error) {
	return a.Files.List(folder)
}

// SearchFiles filters folder's already-fetched listing by a
// case-insensitive substring match on filename — never a new filesystem
// walk.
func (a *App) SearchFiles(folder, query string) ([]fsys.DirEntryDTO, error) {
	return a.Files.Search(folder, query)
}

// ReadFile returns path's full contents as a UTF-8 string. path must
// resolve inside a currently-live session's own folder.
func (a *App) ReadFile(path string) (string, error) {
	return a.Files.ReadFile(path)
}

// WriteFile writes content to path immediately (design.md §5.2b). path
// must resolve inside a currently-live session's own folder; the write is
// echo-suppressed so it never storms back as a spurious fsys:changed
// event.
func (a *App) WriteFile(path, content string) error {
	return a.Files.WriteFile(path, content)
}

// WatchFiles registers folder as actively fsnotify-watched (D23's
// lazy-watch — call only on user-expand, never eagerly).
func (a *App) WatchFiles(folder string) (fsys.WatchStateDTO, error) {
	return a.Files.Watch(folder)
}

// UnwatchFiles stops live-updating folder on behalf of the calling
// session(s).
func (a *App) UnwatchFiles(folder string) error {
	return a.Files.Unwatch(folder)
}

// --- Workspace split-pane persistence (T32, D25 point 5 / D26) ---
//
// The frontend only ever deals with "this session's split ratios" — App is
// the sole place that knows about the per-session-with-global-default-
// fallback resolution rule (D25 point 5) and the two underlying
// internal/config app_state keys (D26) that implement it; the frontend
// never touches those keys directly.

// GetWorkspaceSplit returns sessionID's own persisted split-pane ratio
// JSON blob if one has been saved, else the global default blob (the
// last ratio saved by ANY session, D25 point 5/design.md §5.2e), else ""
// if neither has ever been set — the frontend falls back to its own
// built-in default clamp values in that case.
func (a *App) GetWorkspaceSplit(sessionID string) (string, error) {
	ctx := a.ctxOrBackground()

	value, err := a.AppState.Get(ctx, config.WorkspaceSplitKeyForSession(sessionID))
	if err == nil {
		return value, nil
	}
	if !errors.Is(err, store.ErrNotFound) {
		return "", err
	}

	value, err = a.AppState.Get(ctx, config.AppStateKeyWorkspaceSplitDefault)
	if err == nil {
		return value, nil
	}
	if errors.Is(err, store.ErrNotFound) {
		return "", nil
	}
	return "", err
}

// SetWorkspaceSplit persists sessionID's own split-pane ratio JSON blob
// AND updates the global default (design.md §5.2e: "the user's last-used
// ratio becomes the default for the next workspace opened") so a session
// whose panes have never been resized still starts from the most recent
// preference rather than a hardcoded value.
func (a *App) SetWorkspaceSplit(sessionID, splitJSON string) error {
	ctx := a.ctxOrBackground()
	if err := a.AppState.Set(ctx, config.WorkspaceSplitKeyForSession(sessionID), splitJSON); err != nil {
		return err
	}
	return a.AppState.Set(ctx, config.AppStateKeyWorkspaceSplitDefault, splitJSON)
}
