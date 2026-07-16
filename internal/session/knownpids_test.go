package session

import (
	"context"
	"errors"
	"testing"

	"cmc/internal/config"

	"github.com/stretchr/testify/require"
)

// --- T17 tester: closes a real coverage gap around the O1 fix ---
//
// T16's review flagged (O1) that finalize used to remove finished/crashed
// sessions from the registry, leaving zero visible trace of a crash; the
// main-thread fix (project-context.md, "T16-fix") stopped removing them
// and, as a documented second-order consequence, changed KnownPIDs to
// exclude finished/crashed entries so a finalized session's now-dead PID
// doesn't stay "known" (and therefore permanently un-rediscoverable by
// internal/discovery, T7) forever. That KnownPIDs behavior had zero
// direct test coverage anywhere in the tree -- internal/discovery's own
// tests only ever exercise a fully fake launchRegistry
// (scanner_test.go's fakeLaunchRegistry), never the real
// SessionService.KnownPIDs implementation. This file closes that gap.
func TestKnownPIDs_ExcludesFinishedAndCrashedSessions(t *testing.T) {
	svc, _, factory, emitter := newTestService(t)
	ctx := context.Background()

	// A: explicitly closed -> finished.
	procA := newFakeProc(101)
	factory.proc = procA
	dtoA, err := svc.Launch(t.TempDir(), "default")
	require.NoError(t, err)
	closeAndWait(t, svc, emitter, ctx, dtoA.ID)

	// B: process dies on its own -> crashed.
	procB := newFakeProc(102)
	factory.proc = procB
	_, err = svc.Launch(t.TempDir(), "default")
	require.NoError(t, err)
	before := emitter.countByName(config.EventSessionEnded)
	procB.simulateExit(errors.New("exit status 1"))
	emitter.waitForCount(t, config.EventSessionEnded, before+1)

	// C: still running.
	procC := newFakeProc(103)
	factory.proc = procC
	dtoC, err := svc.Launch(t.TempDir(), "default")
	require.NoError(t, err)
	t.Cleanup(func() { closeAndWait(t, svc, emitter, ctx, dtoC.ID) })

	known := svc.KnownPIDs()

	_, aKnown := known[101]
	_, bKnown := known[102]
	_, cKnown := known[103]

	require.False(t, aKnown, "a finished session's PID must not stay known forever (O1 second-order fix), or its OS PID could never be rediscovered as a new external session by internal/discovery if reused")
	require.False(t, bKnown, "a crashed session's PID must not stay known forever, same reasoning")
	require.True(t, cKnown, "a still-running session's PID must remain known, so internal/discovery never double-counts CMC's own live session as an external one")
}
