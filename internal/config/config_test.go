package config_test

import (
	"os"
	"path/filepath"
	"runtime"
	"testing"

	"cmc/internal/config"

	"github.com/stretchr/testify/require"
)

// sandboxUserConfigDir points os.UserConfigDir() at a temp dir for the
// duration of the test, so DataDir()/DBPath() tests never touch the real
// developer machine's config directory.
func sandboxUserConfigDir(t *testing.T) string {
	t.Helper()
	tmp := t.TempDir()

	switch runtime.GOOS {
	case "windows":
		t.Setenv("AppData", tmp)
	case "darwin":
		t.Setenv("HOME", tmp)
	default: // linux and other unix
		t.Setenv("XDG_CONFIG_HOME", tmp)
		t.Setenv("HOME", tmp)
	}

	return tmp
}

func TestDataDir_CreatesAppSubdir(t *testing.T) {
	base := sandboxUserConfigDir(t)

	dir, err := config.DataDir()
	require.NoError(t, err)
	require.Equal(t, config.AppDirName, filepath.Base(dir))
	require.True(t, filepath.IsAbs(dir))

	info, err := os.Stat(dir)
	require.NoError(t, err, "DataDir() must create the directory, not just return a path")
	require.True(t, info.IsDir())

	// Sanity: the dir really is under the sandboxed base, not the real
	// machine's config dir.
	require.Contains(t, dir, base)
}

func TestDBPath_UnderDataDir(t *testing.T) {
	sandboxUserConfigDir(t)

	dbPath, err := config.DBPath()
	require.NoError(t, err)
	require.Equal(t, config.DBFileName, filepath.Base(dbPath))

	dataDir, err := config.DataDir()
	require.NoError(t, err)
	require.Equal(t, dataDir, filepath.Dir(dbPath))
}

func TestPTYDataEvent(t *testing.T) {
	require.Equal(t, "pty:data:abc-123", config.PTYDataEvent("abc-123"))
	require.Equal(t, "pty:data:", config.PTYDataEvent(""))
}

func TestEventConstants_AreExactStrings(t *testing.T) {
	// Locks the exact event names against accidental rename — these must
	// stay string-for-string identical to the frontend's mirrored
	// constants (T4).
	require.Equal(t, "session:changed", config.EventSessionChanged)
	require.Equal(t, "session:ended", config.EventSessionEnded)
	require.Equal(t, "session:discovered", config.EventSessionDiscovered)
	require.Equal(t, "update:available", config.EventUpdateAvailable)
}

func TestSessionStatus_IsValid(t *testing.T) {
	for _, s := range config.ValidSessionStatuses {
		require.True(t, s.IsValid(), "status %q should be valid", s)
	}
	require.False(t, config.SessionStatus("bogus").IsValid())
	require.False(t, config.SessionStatus("").IsValid())
}

func TestContextBandForPercent(t *testing.T) {
	tests := []struct {
		pct  int
		want config.ContextBand
	}{
		{0, config.ContextBandGreen},
		{59, config.ContextBandGreen},
		{60, config.ContextBandYellow},
		{79, config.ContextBandYellow},
		{80, config.ContextBandOrange},
		{92, config.ContextBandOrange},
		{93, config.ContextBandRed},
		{100, config.ContextBandRed},
		{-5, config.ContextBandGreen},
		{150, config.ContextBandRed},
	}

	for _, tt := range tests {
		got := config.ContextBandForPercent(tt.pct)
		require.Equalf(t, tt.want, got, "pct=%d", tt.pct)
	}
}
