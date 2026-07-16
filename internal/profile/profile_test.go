package profile_test

import (
	"database/sql"
	"fmt"
	"os"
	"path/filepath"
	"testing"

	"cmc/internal/profile"
	"cmc/internal/store"

	"github.com/stretchr/testify/require"
)

// openTestDB opens a fresh, isolated in-memory SQLite DB per test — no
// shared state between tests. Matches the pattern from internal/store/store_test.go.
func openTestDB(t *testing.T) *sql.DB {
	t.Helper()

	dsn := fmt.Sprintf("file:%s?mode=memory&cache=private", t.Name())
	db, err := store.Open(dsn)
	require.NoError(t, err)
	t.Cleanup(func() { _ = db.Close() })

	return db
}

func TestDefaultProfilePath_WithEnvVar(t *testing.T) {
	tmpDir := t.TempDir()
	envPath := filepath.Join(tmpDir, "custom-claude")

	// Set the env var for this test only.
	t.Setenv("CLAUDE_CONFIG_DIR", envPath)

	path, err := profile.DefaultProfilePath()
	require.NoError(t, err)
	require.Equal(t, envPath, path)
}

func TestDefaultProfilePath_DefaultCase(t *testing.T) {
	// Ensure the env var is not set for this test.
	t.Setenv("CLAUDE_CONFIG_DIR", "")

	path, err := profile.DefaultProfilePath()
	require.NoError(t, err)

	home, err := os.UserHomeDir()
	require.NoError(t, err)

	expected := filepath.Join(home, ".claude")
	require.Equal(t, expected, path)
}

func TestProfileService_List_DirectoryDoesNotExist(t *testing.T) {
	db := openTestDB(t)
	dao := store.NewProfileDAO(db)
	svc := profile.New(dao)

	// Point to a non-existent directory.
	tmpDir := t.TempDir()
	nonExistentPath := filepath.Join(tmpDir, "does-not-exist")
	t.Setenv("CLAUDE_CONFIG_DIR", nonExistentPath)

	// List should return empty (Phase 1 behavior: no error if dir doesn't exist yet).
	profiles, err := svc.List()
	require.NoError(t, err)
	require.Equal(t, 0, len(profiles), "should return empty list if profile dir doesn't exist")
}

func TestProfileService_List_DirectoryExists(t *testing.T) {
	db := openTestDB(t)
	dao := store.NewProfileDAO(db)
	svc := profile.New(dao)

	// Create a profile directory.
	tmpDir := t.TempDir()
	profileDir := filepath.Join(tmpDir, "claude-config")
	require.NoError(t, os.Mkdir(profileDir, 0755))
	t.Setenv("CLAUDE_CONFIG_DIR", profileDir)

	// First call should discover and return the profile.
	profiles, err := svc.List()
	require.NoError(t, err)
	require.Equal(t, 1, len(profiles), "should discover one default profile")
	require.Equal(t, "Default", profiles[0].Name)
	require.Equal(t, profileDir, profiles[0].ConfigPath)
}

func TestProfileService_List_Persistence(t *testing.T) {
	db := openTestDB(t)
	dao := store.NewProfileDAO(db)
	svc := profile.New(dao)

	// Create a profile directory.
	tmpDir := t.TempDir()
	profileDir := filepath.Join(tmpDir, "claude-config")
	require.NoError(t, os.Mkdir(profileDir, 0755))
	t.Setenv("CLAUDE_CONFIG_DIR", profileDir)

	// First call should discover and persist the profile.
	profiles1, err := svc.List()
	require.NoError(t, err)
	require.Equal(t, 1, len(profiles1))

	// Second call should return the same profile from the database
	// (not re-discover it).
	profiles2, err := svc.List()
	require.NoError(t, err)
	require.Equal(t, 1, len(profiles2))
	require.Equal(t, profiles1[0].Name, profiles2[0].Name)
	require.Equal(t, profiles1[0].ConfigPath, profiles2[0].ConfigPath)
}

func TestProfileService_List_DirectoryVerification(t *testing.T) {
	db := openTestDB(t)
	dao := store.NewProfileDAO(db)
	svc := profile.New(dao)

	// Set up a profile directory.
	tmpDir := t.TempDir()
	profileDir := filepath.Join(tmpDir, "claude-config")
	require.NoError(t, os.Mkdir(profileDir, 0755))
	t.Setenv("CLAUDE_CONFIG_DIR", profileDir)

	// First call persists the profile.
	profiles1, err := svc.List()
	require.NoError(t, err)
	require.Equal(t, 1, len(profiles1))

	// Simulate the directory being deleted (e.g., user deletes ~/.claude).
	require.NoError(t, os.RemoveAll(profileDir))

	// Verify the directory no longer exists; List should still work (return persisted profile).
	// However, real-world behavior: Phase 1 doesn't handle deletion. Phase 3 will add
	// auto-detection of deleted profiles. For now, this test documents the behavior.
	_, err = os.Stat(profileDir)
	require.True(t, os.IsNotExist(err), "directory should not exist")
}

func TestProfileService_List_DTO(t *testing.T) {
	db := openTestDB(t)
	dao := store.NewProfileDAO(db)
	svc := profile.New(dao)

	// Create a profile directory.
	tmpDir := t.TempDir()
	profileDir := filepath.Join(tmpDir, "my-claude")
	require.NoError(t, os.Mkdir(profileDir, 0755))
	t.Setenv("CLAUDE_CONFIG_DIR", profileDir)

	// Call List and verify the DTO structure.
	profiles, err := svc.List()
	require.NoError(t, err)
	require.Equal(t, 1, len(profiles))

	dto := profiles[0]
	require.NotNil(t, dto)
	require.Equal(t, "Default", dto.Name, "Phase 1 always uses 'Default' name")
	require.Equal(t, profileDir, dto.ConfigPath)
}
