package discovery

import (
	"bytes"
	"fmt"
	"os/exec"
	"regexp"
	"runtime"
	"strconv"

	gopsutilprocess "github.com/shirou/gopsutil/v3/process"
)

// processHandle is the minimal per-process surface Scanner needs — an
// exec-boundary-style interface (coding-standards.md Test framework:
// discovery logic "must have tests that don't depend on a real `claude`
// binary" / "a real claude process running on the machine"), mirroring
// internal/pty's ptyHandle, internal/session's ptyProcess, and
// internal/reconcile's livenessChecker one level further down the stack —
// process *enumeration* itself, rather than a single spawned or
// PID-addressed process.
type processHandle interface {
	// Pid returns the process's OS process ID.
	Pid() int32
	// Name returns the process's executable name (D8: basename match
	// against "claude"/"claude.exe").
	Name() (string, error)
	// Exe returns the process's resolved executable path.
	Exe() (string, error)
	// Username returns the OS user the process runs as (D8: only
	// current-user-owned processes are considered).
	Username() (string, error)
	// Cwd returns the process's current working directory — half of D8's
	// session identity key (Cwd()+CreateTime()).
	Cwd() (string, error)
	// CreateTime returns the process's creation time, in unix
	// milliseconds — matching gopsutil's own convention, and every other
	// D8/D14 consumer of it in this codebase (internal/session,
	// internal/reconcile) — the other half of D8's identity key.
	CreateTime() (int64, error)
	// Environ returns the process's environment variables as "KEY=VALUE"
	// strings, used to read CLAUDE_CONFIG_DIR (D8) for profile
	// attribution. On macOS the production implementation falls back to
	// a `ps eww -p <pid>` shell-out internally (gopsutil's Environ() is
	// unimplemented on darwin) — callers never need to know which path
	// was taken.
	Environ() ([]string, error)
}

// processLister enumerates every running process. Production is backed by
// shirou/gopsutil/v3/process.Processes() (D8 — not raw `ps` parsing);
// tests inject a fake so no test depends on a real `claude` process
// running on the machine.
type processLister interface {
	Processes() ([]processHandle, error)
}

// gopsutilProcessLister is the production processLister, and the only
// type in this file that touches the real OS process table.
type gopsutilProcessLister struct{}

func (gopsutilProcessLister) Processes() ([]processHandle, error) {
	procs, err := gopsutilprocess.Processes()
	if err != nil {
		return nil, fmt.Errorf("discovery: enumerating processes: %w", err)
	}

	handles := make([]processHandle, 0, len(procs))
	for _, p := range procs {
		handles = append(handles, gopsutilProcessHandle{proc: p})
	}
	return handles, nil
}

// gopsutilProcessHandle adapts a *process.Process (the real gopsutil v3
// type) to processHandle.
type gopsutilProcessHandle struct {
	proc *gopsutilprocess.Process
}

func (h gopsutilProcessHandle) Pid() int32 { return h.proc.Pid }

func (h gopsutilProcessHandle) Name() (string, error) { return h.proc.Name() }

func (h gopsutilProcessHandle) Exe() (string, error) { return h.proc.Exe() }

func (h gopsutilProcessHandle) Username() (string, error) { return h.proc.Username() }

func (h gopsutilProcessHandle) Cwd() (string, error) { return h.proc.Cwd() }

func (h gopsutilProcessHandle) CreateTime() (int64, error) { return h.proc.CreateTime() }

// Environ reads the process's environment. gopsutil's own Environ() is
// UNIMPLEMENTED on macOS (confirmed, D8) — this falls back to shelling
// out to `ps eww -p <pid>` there specifically, using exec.Command with an
// argument slice (never sh -c, coding-standards.md Security musts).
// Elsewhere (Linux/Windows) it delegates straight to gopsutil.
func (h gopsutilProcessHandle) Environ() ([]string, error) {
	if runtime.GOOS == "darwin" {
		return psEwwEnviron(h.proc.Pid)
	}

	env, err := h.proc.Environ()
	if err != nil {
		return nil, fmt.Errorf("discovery: reading environment for pid %d: %w", h.proc.Pid, err)
	}
	return env, nil
}

// envTokenPattern matches a "KEY=..." token in `ps eww`'s free-form
// trailing output — the standard convention for locating individual
// environment-variable assignments in that command's output, since it has
// no other delimiter separating them from the command's own arguments.
// Known limitation: an env value containing whitespace is truncated at
// the first space. Acceptable here since CLAUDE_CONFIG_DIR (the only
// variable this package reads, D8) is a filesystem path, which
// practically never contains spaces.
var envTokenPattern = regexp.MustCompile(`\b[A-Za-z_][A-Za-z0-9_]*=\S*`)

// psEwwEnviron shells out to `ps eww -p <pid>` to read a process's
// environment variables — the macOS fallback for gopsutil's unimplemented
// Process.Environ() (D8). Uses exec.Command with an argument slice, never
// a shell string (coding-standards.md Security musts).
func psEwwEnviron(pid int32) ([]string, error) {
	cmd := exec.Command("ps", "eww", "-p", strconv.Itoa(int(pid)))
	var stdout bytes.Buffer
	cmd.Stdout = &stdout

	if err := cmd.Run(); err != nil {
		return nil, fmt.Errorf("discovery: ps eww -p %d: %w", pid, err)
	}

	return envTokenPattern.FindAllString(stdout.String(), -1), nil
}
