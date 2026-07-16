package session

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"cmc/internal/config"
	"cmc/internal/store"
)

// SessionService is the bound-method service for session commands (D5 IPC
// pattern) — List/Launch/Write/Resize/Close. It owns the in-memory
// registry (single source of truth, §9.2) and persists through
// store.SessionDAO.
//
// Correction (2026-07-16, post-T6 review): Wails v2 does NOT inject
// context.Context into arbitrary bound methods — that's a v3 pattern. A
// bound method whose first parameter is context.Context gets it exposed
// as a real, caller-supplied argument in the generated TS bindings (an
// empty object the frontend can't meaningfully construct), confirmed by
// actually running `wails generate module` and inspecting the output.
// The correct v2 idiom (used by internal/app.App.Startup) is a context
// stored as a field, set once from the app-level Startup lifecycle hook.
// SessionService now follows that pattern: see ctx field + SetContext
// below. Background goroutines (forwardOutput, heartbeatLoop, etc.) still
// take ctx as a plain internal parameter — that part of the original
// design was fine, only the bound-method-parameter part was wrong.
type SessionService struct {
	ctx     context.Context
	dao     *store.SessionDAO
	reg     *registry
	factory ptyFactory
	emit    eventEmitter

	// heartbeatInterval/needsInputIdleThreshold/idleCheckInterval default
	// to the defaultXxx constants (lifecycle.go) in production; tests
	// shrink them to millisecond-scale (same-package white-box tests, per
	// internal/pty's own pattern of exercising unexported knobs directly)
	// so state-machine timing behavior can be asserted without real
	// wall-clock waits of several seconds per test.
	heartbeatInterval       time.Duration
	needsInputIdleThreshold time.Duration
	idleCheckInterval       time.Duration
}

// NewSessionService constructs the production SessionService, backed by
// the real internal/pty + gopsutil exec boundary and the real Wails
// runtime event emitter. ctx defaults to context.Background() until
// SetContext is called (from App.Startup, once Wails provides the real
// app-lifetime context) — safe because none of the DAO/event calls this
// package makes need cancellation before then; Launch can't be invoked
// from the frontend before Startup has run.
func NewSessionService(dao *store.SessionDAO) *SessionService {
	return newSessionService(dao, defaultPtyFactory{}, wailsEventEmitter{})
}

// newSessionService is NewSessionService with injectable ptyFactory and
// eventEmitter boundaries, so tests can drive Launch/Write/Resize/Close
// without spawning a real `claude` process or touching the real Wails
// runtime (mirrors internal/pty's own ptyStarter test pattern).
func newSessionService(dao *store.SessionDAO, factory ptyFactory, emit eventEmitter) *SessionService {
	return &SessionService{
		ctx:                     context.Background(),
		dao:                     dao,
		reg:                     newRegistry(),
		factory:                 factory,
		emit:                    emit,
		heartbeatInterval:       defaultHeartbeatInterval,
		needsInputIdleThreshold: defaultNeedsInputIdleThreshold,
		idleCheckInterval:       defaultIdleCheckInterval,
	}
}

// SetContext installs the real Wails app-lifetime context, called once
// from internal/app.App.Startup. Not itself a bound method — the
// frontend never calls this directly.
func (s *SessionService) SetContext(ctx context.Context) {
	s.ctx = ctx
}

// List returns every currently-registered session, most-recently-launched
// first. It is served entirely from the in-memory registry, never
// re-derived from the DB — the registry is the single source of truth for
// what's live (§9.2); the DB is for persistence/crash-reconciliation
// (D7, T8), not a second read path for current state.
func (s *SessionService) List() ([]SessionDTO, error) {
	entries := s.reg.list()

	dtos := make([]SessionDTO, 0, len(entries))
	for _, e := range entries {
		dtos = append(dtos, ToDTO(e.snapshot()))
	}

	sort.Slice(dtos, func(i, j int) bool { return dtos[i].LaunchTime > dtos[j].LaunchTime })

	return dtos, nil
}

// KnownPIDs returns the OS process IDs of every NON-finalized session in
// the registry — every session CMC itself has launched (or reconciled)
// whose process is still actually running. This is the minimal read-only
// accessor internal/discovery (T7, D8) needs to dedupe its
// process-enumeration scan against "CMC's own launch registry": a live
// process this package already knows about must never be double-counted
// as an externally-discovered one.
//
// Deliberately excludes finished/crashed sessions: since finalize (T6
// fix pass) stopped removing terminal-state entries from the registry
// (design.md requires them to persist, dimmed, until the user removes
// them — see finalize's doc comment), a finalized session's now-dead PID
// would otherwise stay "known" forever. If the OS later reuses that PID
// for a genuinely new external `claude` process, discovery must still
// detect it — filtering to only-live PIDs here is what keeps that case
// working. Read-only and safe for concurrent use (backed by
// registry.list's existing locking); does not expose anything else about
// a session.
func (s *SessionService) KnownPIDs() map[int32]struct{} {
	entries := s.reg.list()

	pids := make(map[int32]struct{}, len(entries))
	for _, e := range entries {
		snap := e.snapshot()
		if snap.Status == config.StatusFinished || snap.Status == config.StatusCrashed {
			continue
		}
		pids[snap.PID] = struct{}{}
	}
	return pids
}

// Launch starts a new Claude Code session: spawns a real PTY running
// `claude` in folder, persists it, registers it in the live registry, and
// starts its background output-forwarding/heartbeat/idle-detection
// goroutines. The returned DTO's card appears in the frontend with no
// manual refresh once the session:changed listener (or the caller itself)
// picks it up.
//
// folder is canonicalized and existence-checked before use
// (coding-standards.md Security musts — IPC boundary is a trust boundary,
// re-validate frontend-supplied paths even though the frontend already
// validates).
func (s *SessionService) Launch(folder, profile string) (SessionDTO, error) {
	ctx := s.ctx
	absFolder, err := validateFolder(folder)
	if err != nil {
		return SessionDTO{}, err
	}

	proc, err := s.factory.New(absFolder)
	if err != nil {
		return SessionDTO{}, fmt.Errorf("session: launch: starting claude in %q: %w", absFolder, err)
	}

	now := time.Now()
	pid := proc.Pid()

	data := store.Session{
		Title:             DefaultTitle(absFolder),
		FolderPath:        absFolder,
		Profile:           profile,
		LaunchTime:        now,
		PID:               pid,
		ProcessCreateTime: s.factory.ProcessCreateTime(pid),
		Cwd:               absFolder,
		// Running is the default post-launch state (T6 brief): by the
		// time this method returns, the PTY has already been spawned and
		// is live, so there's no user-visible "just launched" gap to
		// model as a separate status hop here. StatusJustLaunched is
		// reserved for T7's externally-discovered sessions (D8) — a
		// process CMC did not itself launch and hasn't attributed yet.
		Status:        config.StatusRunning,
		LastHeartbeat: now,
	}

	if err := s.dao.Create(ctx, &data); err != nil {
		_ = proc.Close()
		return SessionDTO{}, fmt.Errorf("session: launch: persisting session: %w", err)
	}

	e := newSessionEntry(data, proc)
	s.reg.add(e)

	go s.forwardOutput(ctx, e)
	go s.watchExit(ctx, e)
	go s.heartbeatLoop(ctx, e)
	go s.idleWatchLoop(ctx, e)

	return ToDTO(data), nil
}

// Write sends user input to a session's PTY stdin — typing it into the
// running `claude` process exactly as if the user had typed it in a real
// terminal (§10.3).
func (s *SessionService) Write(id, input string) error {
	e, ok := s.reg.get(id)
	if !ok {
		return fmt.Errorf("session: write: session %q not found", id)
	}

	if _, err := e.proc.Write([]byte(input)); err != nil {
		return fmt.Errorf("session: write: %w", err)
	}
	return nil
}

// Resize resizes a session's pseudo-terminal. Matches internal/pty's own
// Resize(cols, rows int) parameter order (D13) for consistency across the
// two layers — the frontend wrapper (lib/ipc/session.ts) is written to
// this order.
func (s *SessionService) Resize(id string, cols, rows int) error {
	e, ok := s.reg.get(id)
	if !ok {
		return fmt.Errorf("session: resize: session %q not found", id)
	}

	if err := e.proc.Resize(cols, rows); err != nil {
		return fmt.Errorf("session: resize: %w", err)
	}
	return nil
}

// Close tears down a session's pty/process explicitly (user-initiated,
// e.g. closing a card). The resulting exit is always reported as
// "finished", never "crashed" — watchExit tells the two apart via
// sessionEntry.userClosed, set here before the teardown that would
// otherwise make the process's own exit look abnormal (SIGHUP/kill).
// The actual finished transition + session:ended event happen
// asynchronously once watchExit observes the process has exited.
func (s *SessionService) Close(id string) error {
	e, ok := s.reg.get(id)
	if !ok {
		return fmt.Errorf("session: close: session %q not found", id)
	}

	e.userClosed.Store(true)
	if err := e.proc.Close(); err != nil {
		return fmt.Errorf("session: close: %w", err)
	}
	return nil
}

// validateFolder canonicalizes folder to an absolute path and confirms it
// exists and is a directory before any PTY is spawned in it.
func validateFolder(folder string) (string, error) {
	folder = strings.TrimSpace(folder)
	if folder == "" {
		return "", fmt.Errorf("session: launch: folder is required")
	}

	abs, err := filepath.Abs(folder)
	if err != nil {
		return "", fmt.Errorf("session: launch: resolving folder %q: %w", folder, err)
	}

	info, err := os.Stat(abs)
	if err != nil {
		if os.IsNotExist(err) {
			return "", fmt.Errorf("session: launch: folder does not exist: %s", abs)
		}
		return "", fmt.Errorf("session: launch: checking folder %q: %w", abs, err)
	}
	if !info.IsDir() {
		return "", fmt.Errorf("session: launch: not a directory: %s", abs)
	}

	return abs, nil
}
