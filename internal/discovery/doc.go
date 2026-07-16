// Package discovery detects externally-launched `claude` sessions (ones not
// started via CMC) using shirou/gopsutil/v3/process enumeration per
// Decision D8 in project-context.md: basename match on the process
// executable, owned by the current OS user, not already in CMC's launch
// registry (internal/session); identity = Cwd()+CreateTime(); profile
// derived from the CLAUDE_CONFIG_DIR env var (gopsutil Environ() on
// Linux/Windows, a `ps eww -p <pid>` shell-out fallback on macOS, where
// gopsutil's Environ() is unimplemented).
//
// Entry point: Scanner.Scan (synchronous, testable) / Scanner.RunInBackground
// (the panic-recovering goroutine internal/app.App.Startup actually calls),
// mirroring internal/reconcile's Run/RunInBackground split — both run as
// independent startup goroutines over the same session store, neither
// depending on the other's completion.
package discovery
