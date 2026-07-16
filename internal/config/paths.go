package config

import (
	"fmt"
	"os"
	"path/filepath"
)

// AppDirName is the CMC subdirectory created under the OS user-config
// directory (per-OS: macOS `~/Library/Application Support`, Windows
// `%AppData%`, Linux `~/.config`, all resolved via os.UserConfigDir()).
// This is the one place that name is spelled — nothing else hardcodes it.
const AppDirName = "cmc"

// DBFileName is the SQLite database filename inside the app's data
// directory.
const DBFileName = "cmc.db"

// DataDir returns CMC's per-OS user-config data directory
// (<os.UserConfigDir()>/cmc), creating it (and any missing parents) if it
// does not already exist. Every package that needs a CMC-owned on-disk
// location (store, profile, future log files, ...) must derive its path
// from this function rather than re-deriving os.UserConfigDir() itself.
func DataDir() (string, error) {
	base, err := os.UserConfigDir()
	if err != nil {
		return "", fmt.Errorf("resolving user config dir: %w", err)
	}

	dir := filepath.Join(base, AppDirName)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "", fmt.Errorf("creating app data dir %q: %w", dir, err)
	}

	return dir, nil
}

// DBPath returns the full path to CMC's SQLite database file, ensuring the
// containing directory exists. internal/store is the only package that
// should call this — everything else talks to the DB through store's DAOs.
func DBPath() (string, error) {
	dir, err := DataDir()
	if err != nil {
		return "", err
	}

	return filepath.Join(dir, DBFileName), nil
}
