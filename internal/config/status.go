package config

// SessionStatus is the Session lifecycle state machine enum (D7,
// design.md §2.2): just-launched -> running -> {needs-input <-> running}
// -> {finished | crashed}. Stored in SQLite as TEXT (the string values
// below), never as a raw literal outside this package.
type SessionStatus string

const (
	// StatusJustLaunched marks an externally-detected claude process not
	// yet claimed/attributed by CMC (D8), or a freshly-launched session
	// before its first PTY output.
	StatusJustLaunched SessionStatus = "just-launched"

	// StatusRunning is the default state while the PTY is active and
	// Claude is producing output.
	StatusRunning SessionStatus = "running"

	// StatusNeedsInput marks a session idle and waiting on a user prompt.
	StatusNeedsInput SessionStatus = "needs-input"

	// StatusFinished marks a process that exited 0.
	StatusFinished SessionStatus = "finished"

	// StatusCrashed marks a process that exited non-zero/abnormally, or
	// was reconciled as dead/PID-reused on startup (D7).
	StatusCrashed SessionStatus = "crashed"
)

// ValidSessionStatuses lists every valid SessionStatus, in state-machine
// order. Used for validation (store DAOs) and for iterating all states
// (e.g. building UI legends) without hardcoding the set a second time.
var ValidSessionStatuses = []SessionStatus{
	StatusJustLaunched,
	StatusRunning,
	StatusNeedsInput,
	StatusFinished,
	StatusCrashed,
}

// IsValid reports whether s is one of the known SessionStatus values.
func (s SessionStatus) IsValid() bool {
	for _, v := range ValidSessionStatuses {
		if s == v {
			return true
		}
	}
	return false
}

// String implements fmt.Stringer.
func (s SessionStatus) String() string {
	return string(s)
}
