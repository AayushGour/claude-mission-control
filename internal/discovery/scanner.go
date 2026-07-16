package discovery

import (
	"context"
	"fmt"
	"log"
	"os/user"
	"runtime/debug"
	"strings"
	"time"

	"cmc/internal/config"
	"cmc/internal/profile"
	"cmc/internal/session"
	"cmc/internal/store"
)

// claudeProcessName / claudeProcessNameWindows are the basenames a
// process's Name()/Exe() must match to be considered a Claude Code
// session (D8) — claude.exe on Windows, claude everywhere else.
const (
	claudeProcessName        = "claude"
	claudeProcessNameWindows = "claude.exe"
)

// launchRegistry is the minimal read-only accessor Scanner needs from
// internal/session's live registry (§9.2 single source of truth) to
// dedupe against sessions CMC itself launched or has already reconciled
// (D8: "not already in CMC's own launch registry"). *session.SessionService
// satisfies this interface structurally (see SessionService.KnownPIDs) —
// the interface exists purely so Scanner's own tests can inject a fake
// without constructing a real SessionService/DB/pty stack, mirroring
// internal/reconcile's livenessChecker/internal/session's ptyFactory
// pattern.
type launchRegistry interface {
	KnownPIDs() map[int32]struct{}
}

// currentUsernameFunc resolves the current OS user's username, injectable
// for tests (mirrors this package's other exec/runtime-boundary seams).
type currentUsernameFunc func() (string, error)

// Scanner implements D8's external-session-detection algorithm: enumerate
// every running process, keep the ones that look like a `claude` binary
// owned by the current OS user and not already known to CMC's own launch
// registry, and register each as a new persisted Session with
// config.StatusJustLaunched — emitting config.EventSessionDiscovered so
// the frontend can badge it "Just Launched" (§10.1) with no manual
// refresh.
//
// Scanner has no frontend-facing surface, so — unlike SessionService — it
// is never itself wired into Wails' Bind list (D5/D15); internal/app just
// calls RunInBackground once at startup (task-board.md T7 item 9),
// matching the §15 <2s discovery budget: a single gopsutil-backed
// enumeration pass, no polling/retries/sleeps.
type Scanner struct {
	dao      *store.SessionDAO
	registry launchRegistry
	lister   processLister
	emit     eventEmitter

	currentUsername currentUsernameFunc
}

// NewScanner constructs the production Scanner, backed by real
// gopsutil-based process enumeration and the real Wails runtime event
// emitter. registry is normally *session.SessionService, passed as the
// launchRegistry interface so this package doesn't need a hard dependency
// on internal/session's concrete type for testing purposes.
func NewScanner(dao *store.SessionDAO, registry launchRegistry) *Scanner {
	return newScanner(dao, registry, gopsutilProcessLister{}, wailsEventEmitter{})
}

// newScanner is NewScanner with injectable processLister/eventEmitter
// boundaries, so tests can drive Scan without touching the real OS
// process table or the real Wails runtime (mirrors internal/pty's
// ptyStarter / internal/session's ptyFactory+eventEmitter /
// internal/reconcile's livenessChecker+eventEmitter test pattern).
func newScanner(dao *store.SessionDAO, registry launchRegistry, lister processLister, emit eventEmitter) *Scanner {
	return &Scanner{
		dao:             dao,
		registry:        registry,
		lister:          lister,
		emit:            emit,
		currentUsername: defaultCurrentUsername,
	}
}

// Result summarizes one Scan's outcome, useful for startup logging and
// test assertions (mirrors internal/reconcile.Result's role).
type Result struct {
	// Discovered counts newly-registered external sessions.
	Discovered int
}

// Scan performs one external-session-detection pass: enumerate every
// running process, keep the ones matching D8's algorithm, and
// register/emit each newly-found one. A single process's failure to
// evaluate (a Username/Cwd/CreateTime/Environ read error) is logged and
// that process is skipped, not fatal to the rest of the scan — required
// to degrade gracefully when Windows blocks PROCESS_VM_READ (AV/EDR, D8's
// own caveat) or any other single-process introspection call fails for a
// reason unrelated to the rest of the scan.
//
// Scan is synchronous and safe to call directly from tests;
// RunInBackground is the panic-recovering goroutine entry point
// internal/app.App.Startup actually wires up.
func (s *Scanner) Scan(ctx context.Context) (Result, error) {
	username, err := s.currentUsername()
	if err != nil {
		return Result{}, fmt.Errorf("discovery: resolving current OS user: %w", err)
	}

	procs, err := s.lister.Processes()
	if err != nil {
		return Result{}, fmt.Errorf("discovery: enumerating processes: %w", err)
	}

	known := s.registry.KnownPIDs()

	var res Result
	for _, p := range procs {
		if s.evaluate(ctx, p, username, known) {
			res.Discovered++
		}
	}

	return res, nil
}

// RunInBackground runs Scan in its own goroutine with panic recovery
// (coding-standards.md Error handling — background goroutines must
// recover and log, never crash the whole app: "a stuck/misbehaving Claude
// process must not take CMC down with it"). This is the entry point
// internal/app.App.Startup calls; it runs independently of and
// concurrently with internal/reconcile's own startup pass — neither
// depends on the other's completion.
func (s *Scanner) RunInBackground(ctx context.Context) {
	go func() {
		defer recoverAndLog()

		res, err := s.Scan(ctx)
		if err != nil {
			log.Printf("discovery: startup scan failed: %v", err)
			return
		}
		log.Printf("discovery: startup scan complete: %d discovered", res.Discovered)
	}()
}

// evaluate applies D8's algorithm to a single process, registering it if
// it qualifies. Returns true iff a new session was registered.
func (s *Scanner) evaluate(ctx context.Context, p processHandle, currentUser string, known map[int32]struct{}) bool {
	pid := p.Pid()
	if _, ok := known[pid]; ok {
		return false
	}

	if !isClaudeProcess(p) {
		return false
	}

	owner, err := p.Username()
	if err != nil {
		log.Printf("discovery: reading owner of pid %d: %v", pid, err)
		return false
	}
	if owner != currentUser {
		return false
	}

	cwd, err := p.Cwd()
	if err != nil {
		log.Printf("discovery: reading cwd of pid %d: %v", pid, err)
		return false
	}

	createTime, err := p.CreateTime()
	if err != nil {
		log.Printf("discovery: reading create time of pid %d: %v", pid, err)
		return false
	}

	return s.register(ctx, pid, cwd, createTime, s.resolveProfile(p, pid))
}

// isClaudeProcess reports whether p looks like a `claude` binary, per D8:
// Exe()/Name() basename == "claude" ("claude.exe" on Windows). Either
// source matching is enough — Name() is usually already just the
// executable's basename, Exe() is the full resolved path; checking both
// tolerates whichever one a given OS/gopsutil backend populates reliably.
func isClaudeProcess(p processHandle) bool {
	if name, err := p.Name(); err == nil && matchesClaudeBasename(name) {
		return true
	}
	if exe, err := p.Exe(); err == nil && matchesClaudeBasename(exe) {
		return true
	}
	return false
}

func matchesClaudeBasename(name string) bool {
	return basename(name) == claudeProcessName || basename(name) == claudeProcessNameWindows
}

// basename extracts the final path segment of name, treating both '/'
// (Unix) and '\' (Windows) as valid separators regardless of the host OS
// this code is currently running on. path/filepath.Base is deliberately
// NOT used here: it only recognizes the *build target's* own separator,
// so a Windows-style backslash path passed to it on a non-Windows build
// (or vice versa) would not be split correctly — this package's own
// D8-mandated behavior (matching claude.exe's basename) must be exercised
// by unit tests regardless of the OS those tests happen to run on.
func basename(path string) string {
	if i := strings.LastIndexAny(path, `/\`); i >= 0 {
		return path[i+1:]
	}
	return path
}

// resolveProfile derives a discovered process's profile from its
// CLAUDE_CONFIG_DIR environment variable (D8), falling back to the same
// ~/.claude default internal/profile uses when the variable isn't set
// (profile.ResolveConfigDir — shared, not re-derived, coding-standards.md
// DRY). A failure to read the process's environment at all (e.g. blocked
// by AV/EDR on Windows, or the macOS ps-eww fallback failing) degrades to
// the default profile path rather than failing discovery of that session
// entirely — profile attribution is best-effort, unlike identity
// (Cwd+CreateTime), which is required.
func (s *Scanner) resolveProfile(p processHandle, pid int32) string {
	env, err := p.Environ()
	if err != nil {
		log.Printf("discovery: reading environment for pid %d: %v", pid, err)
		env = nil
	}

	path, err := profile.ResolveConfigDir(lookupEnv(env, config.ClaudeConfigDirEnvVar))
	if err != nil {
		log.Printf("discovery: resolving profile dir for pid %d: %v", pid, err)
		return ""
	}
	return path
}

// lookupEnv returns the value of key within env (a "KEY=VALUE" slice, the
// shape both gopsutil's Environ() and the macOS ps-eww fallback return),
// or "" if not present.
func lookupEnv(env []string, key string) string {
	prefix := key + "="
	for _, kv := range env {
		if strings.HasPrefix(kv, prefix) {
			return strings.TrimPrefix(kv, prefix)
		}
	}
	return ""
}

// register persists a newly-discovered external session
// (config.StatusJustLaunched, D8) and emits config.EventSessionDiscovered
// so the frontend can badge it "Just Launched" with no manual refresh
// (§10.1). Returns false (without treating it as a scan-fatal error) if
// persistence fails — matches internal/reconcile's "log and skip, don't
// abort the pass" convention for a single session's failure.
func (s *Scanner) register(ctx context.Context, pid int32, cwd string, createTimeMillis int64, prof string) bool {
	data := store.Session{
		Title:             session.DefaultTitle(cwd),
		FolderPath:        cwd,
		Profile:           prof,
		LaunchTime:        time.UnixMilli(createTimeMillis),
		PID:               pid,
		ProcessCreateTime: createTimeMillis,
		Cwd:               cwd,
		Status:            config.StatusJustLaunched,
		LastHeartbeat:     time.Now(),
	}

	if err := s.dao.Create(ctx, &data); err != nil {
		log.Printf("discovery: persisting discovered session (pid %d): %v", pid, err)
		return false
	}

	s.emit.Emit(ctx, config.EventSessionDiscovered, session.ToDTO(data))
	return true
}

// defaultCurrentUsername is the production currentUsernameFunc, backed by
// os/user.
func defaultCurrentUsername() (string, error) {
	u, err := user.Current()
	if err != nil {
		return "", fmt.Errorf("resolving current OS user: %w", err)
	}
	return u.Username, nil
}

// recoverAndLog mirrors internal/session's and internal/reconcile's
// helper of the same name (coding-standards.md Error handling:
// background goroutines must recover from panics and log, never crash
// the whole app).
func recoverAndLog() {
	if r := recover(); r != nil {
		log.Printf("discovery: panic during startup scan: %v\n%s", r, debug.Stack())
	}
}
