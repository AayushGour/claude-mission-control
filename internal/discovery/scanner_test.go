package discovery

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sync"
	"testing"
	"time"

	"cmc/internal/config"
	"cmc/internal/store"

	"github.com/stretchr/testify/require"
)

// --- fakes: the injected process-enumeration + launch-registry + event
// boundaries, no real OS process table, no real Wails runtime
// (coding-standards.md Test framework: "discovery... logic must have
// tests that don't depend on a real `claude` binary" — and, here, not on
// a real `claude` process running on the machine at all). Mirrors
// internal/session's fakePtyFactory/fakeEmitter and internal/reconcile's
// fakeChecker/fakeEmitter pattern. ---

// fakeProcessHandle is a fake processHandle. Every accessor can be made to
// error independently, so tests can exercise D8's "log and skip, don't
// abort the scan" degrade-gracefully behavior (the Windows PROCESS_VM_READ
// caveat) precisely.
type fakeProcessHandle struct {
	pid int32

	name    string
	nameErr error

	exe    string
	exeErr error

	username string
	userErr  error

	cwd    string
	cwdErr error

	createTime int64
	createErr  error

	env    []string
	envErr error
}

func (f fakeProcessHandle) Pid() int32                 { return f.pid }
func (f fakeProcessHandle) Name() (string, error)      { return f.name, f.nameErr }
func (f fakeProcessHandle) Exe() (string, error)       { return f.exe, f.exeErr }
func (f fakeProcessHandle) Username() (string, error)  { return f.username, f.userErr }
func (f fakeProcessHandle) Cwd() (string, error)       { return f.cwd, f.cwdErr }
func (f fakeProcessHandle) CreateTime() (int64, error) { return f.createTime, f.createErr }
func (f fakeProcessHandle) Environ() ([]string, error) { return f.env, f.envErr }

// claudeProcess builds a fakeProcessHandle that passes the basename +
// ownership checks by default — tests override individual fields to probe
// one part of D8's algorithm at a time.
func claudeProcess(pid int32, cwd, owner string) fakeProcessHandle {
	return fakeProcessHandle{
		pid:        pid,
		name:       claudeProcessName,
		username:   owner,
		cwd:        cwd,
		createTime: 1_700_000_000_000,
	}
}

// fakeProcessLister is a fake processLister.
type fakeProcessLister struct {
	procs []processHandle
	err   error
}

func (f fakeProcessLister) Processes() ([]processHandle, error) { return f.procs, f.err }

// fakeLaunchRegistry is a fake launchRegistry.
type fakeLaunchRegistry struct {
	known map[int32]struct{}
}

func (f fakeLaunchRegistry) KnownPIDs() map[int32]struct{} { return f.known }

// fakeEmitter is a fake eventEmitter — required because the real
// runtime.EventsEmit calls log.Fatalf/os.Exit against a non-Wails
// context (see emitter.go's doc comment), which would kill the test
// binary outright, not just fail an assertion.
type fakeEmitter struct {
	mu     sync.Mutex
	events []emittedEvent
}

type emittedEvent struct {
	name string
	data []interface{}
}

func (f *fakeEmitter) Emit(_ context.Context, name string, data ...interface{}) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.events = append(f.events, emittedEvent{name: name, data: data})
}

func (f *fakeEmitter) snapshot() []emittedEvent {
	f.mu.Lock()
	defer f.mu.Unlock()
	out := make([]emittedEvent, len(f.events))
	copy(out, f.events)
	return out
}

func (f *fakeEmitter) countByName(name string) int {
	n := 0
	for _, e := range f.snapshot() {
		if e.name == name {
			n++
		}
	}
	return n
}

// --- test setup helpers ---

func openTestDB(t *testing.T) *sql.DB {
	t.Helper()
	dsn := fmt.Sprintf("file:%s?mode=memory&cache=private", t.Name())
	db, err := store.Open(dsn)
	require.NoError(t, err)
	t.Cleanup(func() { _ = db.Close() })
	return db
}

const testCurrentUser = "test-user"

// newTestScanner builds a Scanner over a fresh in-memory DB, with
// currentUsername pinned to testCurrentUser (no real os/user.Current()
// call in tests).
func newTestScanner(t *testing.T, procs []processHandle, known map[int32]struct{}) (*Scanner, *store.SessionDAO, *fakeEmitter) {
	t.Helper()
	dao := store.NewSessionDAO(openTestDB(t))
	emitter := &fakeEmitter{}
	if known == nil {
		known = map[int32]struct{}{}
	}

	s := newScanner(dao, fakeLaunchRegistry{known: known}, fakeProcessLister{procs: procs}, emitter)
	s.currentUsername = func() (string, error) { return testCurrentUser, nil }

	return s, dao, emitter
}

func handles(procs ...fakeProcessHandle) []processHandle {
	out := make([]processHandle, len(procs))
	for i, p := range procs {
		out[i] = p
	}
	return out
}

// --- Scan: a genuinely new external claude process gets registered ---

func TestScan_RegistersNewClaudeProcess(t *testing.T) {
	proc := claudeProcess(4242, "/home/dev/myrepo", testCurrentUser)
	s, dao, emitter := newTestScanner(t, handles(proc), nil)

	res, err := s.Scan(context.Background())
	require.NoError(t, err)
	require.Equal(t, Result{Discovered: 1}, res)

	all, err := dao.List(context.Background())
	require.NoError(t, err)
	require.Len(t, all, 1)

	got := all[0]
	require.Equal(t, int32(4242), got.PID)
	require.Equal(t, int64(1_700_000_000_000), got.ProcessCreateTime)
	require.Equal(t, "/home/dev/myrepo", got.Cwd)
	require.Equal(t, "/home/dev/myrepo", got.FolderPath)
	require.Equal(t, config.StatusJustLaunched, got.Status)
	require.Contains(t, got.Title, "Untitled session")
	require.Contains(t, got.Title, "myrepo")

	require.Equal(t, 1, emitter.countByName(config.EventSessionDiscovered))
}

// --- Scan: D8's basename match, both Name() and Exe(), including the
// Windows claude.exe form ---

func TestScan_SkipsNonClaudeProcess(t *testing.T) {
	proc := claudeProcess(1, "/tmp", testCurrentUser)
	proc.name = "bash"
	s, dao, _ := newTestScanner(t, handles(proc), nil)

	res, err := s.Scan(context.Background())
	require.NoError(t, err)
	require.Equal(t, Result{}, res)

	all, err := dao.List(context.Background())
	require.NoError(t, err)
	require.Empty(t, all)
}

func TestScan_MatchesViaExeWhenNameDoesNot(t *testing.T) {
	proc := claudeProcess(1, "/tmp", testCurrentUser)
	proc.name = "node" // e.g. an npm-shim wrapper reporting a different Name()
	proc.exe = "/usr/local/bin/claude"
	s, dao, _ := newTestScanner(t, handles(proc), nil)

	res, err := s.Scan(context.Background())
	require.NoError(t, err)
	require.Equal(t, Result{Discovered: 1}, res)

	all, err := dao.List(context.Background())
	require.NoError(t, err)
	require.Len(t, all, 1)
}

func TestScan_MatchesWindowsExeBasename(t *testing.T) {
	proc := claudeProcess(1, `C:\repo`, testCurrentUser)
	proc.name = ""
	proc.nameErr = errors.New("name unavailable")
	proc.exe = `C:\Program Files\claude\claude.exe`
	s, dao, _ := newTestScanner(t, handles(proc), nil)

	res, err := s.Scan(context.Background())
	require.NoError(t, err)
	require.Equal(t, Result{Discovered: 1}, res)

	all, err := dao.List(context.Background())
	require.NoError(t, err)
	require.Len(t, all, 1)
}

// --- Scan: D8's current-user-only filter ---

func TestScan_SkipsDifferentOwner(t *testing.T) {
	proc := claudeProcess(1, "/tmp", "someone-else")
	s, dao, _ := newTestScanner(t, handles(proc), nil)

	res, err := s.Scan(context.Background())
	require.NoError(t, err)
	require.Equal(t, Result{}, res)

	all, err := dao.List(context.Background())
	require.NoError(t, err)
	require.Empty(t, all)
}

// --- Scan: D8's "not already in CMC's own launch registry" dedupe ---

func TestScan_SkipsPIDAlreadyInLaunchRegistry(t *testing.T) {
	proc := claudeProcess(4242, "/tmp", testCurrentUser)
	s, dao, emitter := newTestScanner(t, handles(proc), map[int32]struct{}{4242: {}})

	res, err := s.Scan(context.Background())
	require.NoError(t, err)
	require.Equal(t, Result{}, res)

	all, err := dao.List(context.Background())
	require.NoError(t, err)
	require.Empty(t, all)
	require.Empty(t, emitter.snapshot())
}

// --- Scan: a single process's read failure is logged and skipped, not
// fatal to the rest of the scan (D8's Windows PROCESS_VM_READ/AV-EDR
// caveat: "degrade gracefully rather than crash the scan") ---

func TestScan_UsernameErrorSkipsProcessButContinuesScan(t *testing.T) {
	broken := claudeProcess(1, "/tmp/broken", testCurrentUser)
	broken.userErr = errors.New("permission denied (PROCESS_VM_READ blocked)")

	ok := claudeProcess(2, "/tmp/ok", testCurrentUser)

	s, dao, emitter := newTestScanner(t, handles(broken, ok), nil)

	res, err := s.Scan(context.Background())
	require.NoError(t, err)
	require.Equal(t, Result{Discovered: 1}, res)

	all, err := dao.List(context.Background())
	require.NoError(t, err)
	require.Len(t, all, 1)
	require.Equal(t, "/tmp/ok", all[0].Cwd)
	require.Equal(t, 1, emitter.countByName(config.EventSessionDiscovered))
}

func TestScan_CwdErrorSkipsProcess(t *testing.T) {
	proc := claudeProcess(1, "", testCurrentUser)
	proc.cwdErr = errors.New("cwd unavailable")
	s, dao, _ := newTestScanner(t, handles(proc), nil)

	res, err := s.Scan(context.Background())
	require.NoError(t, err)
	require.Equal(t, Result{}, res)

	all, err := dao.List(context.Background())
	require.NoError(t, err)
	require.Empty(t, all)
}

func TestScan_CreateTimeErrorSkipsProcess(t *testing.T) {
	proc := claudeProcess(1, "/tmp", testCurrentUser)
	proc.createErr = errors.New("create time unavailable")
	s, dao, _ := newTestScanner(t, handles(proc), nil)

	res, err := s.Scan(context.Background())
	require.NoError(t, err)
	require.Equal(t, Result{}, res)

	all, err := dao.List(context.Background())
	require.NoError(t, err)
	require.Empty(t, all)
}

// --- Scan: profile derivation from CLAUDE_CONFIG_DIR (D8) ---

func TestScan_ProfileFromEnvVar(t *testing.T) {
	proc := claudeProcess(1, "/tmp/repo", testCurrentUser)
	proc.env = []string{"PATH=/usr/bin", "CLAUDE_CONFIG_DIR=/custom/claude-work", "HOME=/home/dev"}
	s, dao, _ := newTestScanner(t, handles(proc), nil)

	_, err := s.Scan(context.Background())
	require.NoError(t, err)

	all, err := dao.List(context.Background())
	require.NoError(t, err)
	require.Len(t, all, 1)
	require.Equal(t, "/custom/claude-work", all[0].Profile)
}

func TestScan_ProfileDefaultsToHomeClaudeWhenEnvVarMissing(t *testing.T) {
	proc := claudeProcess(1, "/tmp/repo", testCurrentUser)
	proc.env = []string{"PATH=/usr/bin"}
	s, dao, _ := newTestScanner(t, handles(proc), nil)

	_, err := s.Scan(context.Background())
	require.NoError(t, err)

	home, err := os.UserHomeDir()
	require.NoError(t, err)

	all, err := dao.List(context.Background())
	require.NoError(t, err)
	require.Len(t, all, 1)
	require.Equal(t, filepath.Join(home, ".claude"), all[0].Profile)
}

func TestScan_ProfileDefaultsWhenEnvironReadFails(t *testing.T) {
	proc := claudeProcess(1, "/tmp/repo", testCurrentUser)
	proc.envErr = errors.New("environ unavailable (blocked by AV/EDR)")
	s, dao, _ := newTestScanner(t, handles(proc), nil)

	res, err := s.Scan(context.Background())
	require.NoError(t, err)
	// A failure to read the environment degrades profile attribution to
	// the default, it does not skip the whole session (identity via
	// Cwd+CreateTime is still known).
	require.Equal(t, Result{Discovered: 1}, res)

	home, err := os.UserHomeDir()
	require.NoError(t, err)

	all, err := dao.List(context.Background())
	require.NoError(t, err)
	require.Len(t, all, 1)
	require.Equal(t, filepath.Join(home, ".claude"), all[0].Profile)
}

// --- Scan: scan-level (not single-process) failures ---

func TestScan_CurrentUsernameError_ReturnsError(t *testing.T) {
	s, _, _ := newTestScanner(t, nil, nil)
	s.currentUsername = func() (string, error) { return "", errors.New("boom") }

	_, err := s.Scan(context.Background())
	require.Error(t, err)
}

func TestScan_ProcessesListError_ReturnsError(t *testing.T) {
	dao := store.NewSessionDAO(openTestDB(t))
	emitter := &fakeEmitter{}
	s := newScanner(dao, fakeLaunchRegistry{}, fakeProcessLister{err: errors.New("boom")}, emitter)
	s.currentUsername = func() (string, error) { return testCurrentUser, nil }

	_, err := s.Scan(context.Background())
	require.Error(t, err)
}

func TestScan_NoProcesses_ReturnsEmptyResult(t *testing.T) {
	s, _, emitter := newTestScanner(t, nil, nil)

	res, err := s.Scan(context.Background())
	require.NoError(t, err)
	require.Equal(t, Result{}, res)
	require.Empty(t, emitter.snapshot())
}

// --- RunInBackground: runs asynchronously, panic-recovering ---

func TestRunInBackground_CompletesAndRegisters(t *testing.T) {
	proc := claudeProcess(4242, "/tmp/repo", testCurrentUser)
	s, dao, emitter := newTestScanner(t, handles(proc), nil)

	s.RunInBackground(context.Background())

	require.Eventually(t, func() bool {
		return emitter.countByName(config.EventSessionDiscovered) == 1
	}, 2*time.Second, time.Millisecond, "background scan did not complete")

	all, err := dao.List(context.Background())
	require.NoError(t, err)
	require.Len(t, all, 1)
}

// --- small helper unit tests ---

func TestMatchesClaudeBasename(t *testing.T) {
	cases := []struct {
		name string
		want bool
	}{
		{"claude", true},
		{"claude.exe", true},
		{"/usr/local/bin/claude", true},
		{`C:\tools\claude.exe`, true},
		{"claude-code", false},
		{"bash", false},
		{"", false},
	}
	for _, c := range cases {
		require.Equal(t, c.want, matchesClaudeBasename(c.name), "name=%q", c.name)
	}
}

func TestLookupEnv(t *testing.T) {
	env := []string{"PATH=/usr/bin", "CLAUDE_CONFIG_DIR=/custom", "EMPTY="}
	require.Equal(t, "/custom", lookupEnv(env, "CLAUDE_CONFIG_DIR"))
	require.Equal(t, "", lookupEnv(env, "EMPTY"))
	require.Equal(t, "", lookupEnv(env, "MISSING"))
	require.Equal(t, "", lookupEnv(nil, "CLAUDE_CONFIG_DIR"))
}

func TestEnvTokenPattern_ExtractsKeyValuePairs(t *testing.T) {
	line := "  1234 ??       S      0:00 /usr/local/bin/claude PATH=/usr/bin CLAUDE_CONFIG_DIR=/custom/dir HOME=/home/dev"
	got := envTokenPattern.FindAllString(line, -1)
	require.Equal(t, []string{"PATH=/usr/bin", "CLAUDE_CONFIG_DIR=/custom/dir", "HOME=/home/dev"}, got)
}
