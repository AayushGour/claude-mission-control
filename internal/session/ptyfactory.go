package session

import (
	"fmt"

	"cmc/internal/pty"

	gopsutilprocess "github.com/shirou/gopsutil/v3/process"
)

// ptyProcess is the subset of *pty.PTY that SessionService depends on.
// Matching coding-standards.md's "Test framework" requirement (this
// package's own tests must not spawn a real `claude` binary), it's the
// exec boundary tests inject a fake against — mirrors the pattern
// internal/pty (T5) itself uses for its own exec boundary, one level up.
type ptyProcess interface {
	Output() <-chan []byte
	Write(data []byte) (int, error)
	Resize(cols, rows int) error
	Done() <-chan struct{}
	Err() error
	Close() error
	Pid() int32
}

// ptyFactory creates a ptyProcess for a session's working directory and
// resolves a launched process's creation timestamp. Both are behind one
// interface so tests can fully control session launch without touching a
// real pty or a real OS process table.
type ptyFactory interface {
	// New starts `claude` in a fresh pty rooted at dir.
	New(dir string) (ptyProcess, error)

	// ProcessCreateTime returns pid's process-creation time as unix
	// milliseconds, or 0 if it can't be determined (D12's "not yet known"
	// sentinel — a real PID is never 0). Used once, immediately after
	// launch, to populate the D7 reconciliation pair (pid,
	// process_create_time) with the exact value internal/reconcile (T8)
	// will independently re-query for the same PID later, via the same
	// library (D8 already locks discovery/reconcile onto gopsutil for
	// this reason — using it here too guarantees the two reads agree).
	ProcessCreateTime(pid int32) int64
}

// defaultPtyFactory is the production ptyFactory, backed by the real
// internal/pty package and shirou/gopsutil/v3.
type defaultPtyFactory struct{}

func (defaultPtyFactory) New(dir string) (ptyProcess, error) {
	p, err := pty.New(dir)
	if err != nil {
		return nil, fmt.Errorf("session: %w", err)
	}
	return p, nil
}

func (defaultPtyFactory) ProcessCreateTime(pid int32) int64 {
	if pid <= 0 {
		return 0
	}

	proc, err := gopsutilprocess.NewProcess(pid)
	if err != nil {
		return 0
	}

	createTime, err := proc.CreateTime()
	if err != nil {
		return 0
	}

	return createTime
}
