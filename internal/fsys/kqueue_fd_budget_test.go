package fsys

import (
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"testing"

	"cmc/internal/config"

	"github.com/stretchr/testify/require"
)

// --- T36 tester: real-hardware fd-budget approximation (macOS kqueue) ---
//
// task-board.md T36 flags fsys fd budget "under real scale on Linux inotify
// + macOS kqueue" as a real-hardware verification gap, but also notes macOS
// kqueue IS this dev machine, so a meaningful approximation is worth
// attempting here (unlike the Linux inotify case, genuinely untestable on
// this machine, and unlike Monaco/WebKitGTK/react-grid-layout FPS, which
// need a real Linux/WebKitGTK renderer this sandbox cannot provide).
//
// This bypasses watchManager's fakeFsWatcher test double entirely (every
// other test in this package deliberately does NOT touch a real OS watch
// descriptor, per watcher.go's own doc comment) and drives the REAL
// newRealWatcher() — a genuine *fsnotify.Watcher backed by macOS kqueue —
// up to config.MaxWatchedDirs (2000) real, distinct, on-disk directories,
// proving the app's own configured watch-cap is something this machine's
// kqueue/fd budget can actually sustain, not just a number picked in a doc
// comment. It intentionally does NOT go through watchManager's LRU-eviction
// logic (that's already unit-tested against the fake in watchmanager_test.go)
// — this test's only job is the OS-resource question: can 2000 real kqueue
// watches actually be opened on this hardware without EMFILE/ENOSPC.
//
// Explicitly NOT a substitute for a real Linux inotify test (inotify has
// its own, materially different limits — fs.inotify.max_user_watches/
// max_user_instances — not exercised by kqueue at all) or for testing
// behavior under a LOWERED ulimit -n (this machine's default is very high;
// a resource-constrained target machine is a different scenario this test
// does not simulate). Skipped outside darwin so it can't be misread as
// having validated inotify.
func TestRealHardware_KqueueSustainsConfiguredWatchCap(t *testing.T) {
	if runtime.GOOS != "darwin" {
		t.Skip("this is specifically a macOS kqueue fd-budget approximation (task-board.md T36) — not meaningful on other platforms")
	}
	if testing.Short() {
		t.Skip("opens config.MaxWatchedDirs (2000) real OS watch descriptors — skipped in -short")
	}

	root := t.TempDir()
	dirs := make([]string, 0, config.MaxWatchedDirs)
	for i := 0; i < config.MaxWatchedDirs; i++ {
		d := filepath.Join(root, "d"+strconv.Itoa(i))
		require.NoError(t, os.Mkdir(d, 0o755))
		dirs = append(dirs, d)
	}

	w, err := newRealWatcher()
	require.NoError(t, err, "constructing the real fsnotify(kqueue) watcher must not fail on this hardware")
	t.Cleanup(func() { _ = w.Close() })

	for i, d := range dirs {
		require.NoErrorf(t, w.Add(d),
			"adding real kqueue watch #%d/%d failed — this machine's fd budget cannot actually sustain config.MaxWatchedDirs (%d); the configured cap may be optimistic for constrained deployments",
			i+1, len(dirs), config.MaxWatchedDirs,
		)
	}

	// Confirm the watches are live, not just accepted: touching one file
	// produces a real kqueue event on its channel.
	target := filepath.Join(dirs[len(dirs)/2], "probe.txt")
	require.NoError(t, os.WriteFile(target, []byte("x"), 0o644))

	select {
	case ev := <-w.Events():
		require.Contains(t, ev.Name, "probe.txt")
	case err := <-w.Errors():
		t.Fatalf("real kqueue watcher reported an error instead of an event: %v", err)
	}
}
