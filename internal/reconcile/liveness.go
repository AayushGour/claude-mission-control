package reconcile

import (
	gopsutilprocess "github.com/shirou/gopsutil/v3/process"
)

// livenessChecker abstracts PID liveness + creation-time lookup behind an
// interface — the exec/exec-boundary-style seam this package's tests
// inject against (coding-standards.md Test framework: "PTY, discovery,
// and reconcile logic must have tests that don't depend on a real claude
// binary [or, here, a real OS process]"). Mirrors internal/session's
// ptyFactory and internal/pty's ptyStarter pattern.
type livenessChecker interface {
	// Check reports whether pid currently identifies a live OS process
	// and, if so, that process's creation time in unix milliseconds
	// (matching gopsutil's process.Process.CreateTime() convention used
	// everywhere else in this codebase for this exact reason, D12/D14) —
	// so callers can directly integer-compare it against a persisted
	// store.Session.ProcessCreateTime to detect PID reuse (D7). alive is
	// false if pid doesn't currently identify a live process, or if
	// liveness/create-time couldn't be determined (treated the same way
	// reconciliation-wise: a PID CMC can't positively confirm is still
	// the original session is not treated as alive).
	Check(pid int32) (createTimeMillis int64, alive bool)
}

// gopsutilChecker is the production livenessChecker, backed by
// shirou/gopsutil/v3/process — the same library D8 already locks
// internal/discovery onto, so a PID's create-time as read here always
// agrees with however internal/session (D14) originally captured it at
// launch.
type gopsutilChecker struct{}

func (gopsutilChecker) Check(pid int32) (int64, bool) {
	if pid <= 0 {
		// D12: 0 is the "not yet known" sentinel, never a real PID.
		return 0, false
	}

	exists, err := gopsutilprocess.PidExists(pid)
	if err != nil || !exists {
		return 0, false
	}

	proc, err := gopsutilprocess.NewProcess(pid)
	if err != nil {
		return 0, false
	}

	createTime, err := proc.CreateTime()
	if err != nil {
		return 0, false
	}

	return createTime, true
}
