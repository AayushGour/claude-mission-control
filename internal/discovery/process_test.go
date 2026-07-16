package discovery

import (
	"testing"

	"github.com/stretchr/testify/require"
)

// TestGopsutilProcessLister_Processes_Smoke is a light integration check
// (not a D8-algorithm test — those all run against fakeProcessLister, see
// scanner_test.go) confirming the real gopsutilProcessLister/
// gopsutilProcessHandle adapter is actually wired up correctly against the
// real shirou/gopsutil/v3/process package. It does not depend on a real
// `claude` process running on the machine (coding-standards.md) — only on
// at least one process existing, which is guaranteed by the test binary
// itself being alive.
func TestGopsutilProcessLister_Processes_Smoke(t *testing.T) {
	procs, err := gopsutilProcessLister{}.Processes()
	require.NoError(t, err)
	require.NotEmpty(t, procs)

	// Every handle must satisfy processHandle without panicking; Pid() in
	// particular must never be the zero value for a real live process.
	foundNonZeroPid := false
	for _, p := range procs {
		if p.Pid() != 0 {
			foundNonZeroPid = true
			break
		}
	}
	require.True(t, foundNonZeroPid, "expected at least one process with a non-zero pid")
}
