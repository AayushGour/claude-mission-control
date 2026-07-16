package profile

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"time"

	"cmc/internal/config"
	"cmc/internal/store"
)

// ProfileDTO is the Phase 1 subset of a Claude profile: name and the
// config_path (CLAUDE_CONFIG_DIR, D8). Multi-profile discovery + usage/limits
// is Phase 3 (project-context.md T10).
type ProfileDTO struct {
	Name       string `json:"name"`
	ConfigPath string `json:"configPath"`
}

// ProfileService discovers and manages Claude profiles. Phase 1 scope is the
// single default-profile subset only; multi-profile discovery is Phase 3.
type ProfileService struct {
	profileDAO *store.ProfileDAO
}

// New constructs a ProfileService over an already-open, migrated DB.
func New(profileDAO *store.ProfileDAO) *ProfileService {
	return &ProfileService{
		profileDAO: profileDAO,
	}
}

// List returns the default Claude profile discovered from the config
// directory (~/.claude or CLAUDE_CONFIG_DIR env var). Phase 1 returns a
// single profile; Phase 3 will expand to all ~/.claude* variants.
//
// No context.Context parameter — Wails v2 does not special-case one on
// bound methods (it becomes a real, uncallable-from-JS argument in the
// generated bindings instead; see project-context.md Decision D15). This
// method only needs a context for its DAO calls, which context.Background()
// satisfies fine (no cancellation/deadline requirement here, unlike
// SessionService's need for the real Wails runtime context to emit events).
func (s *ProfileService) List() ([]*ProfileDTO, error) {
	ctx := context.Background()

	configPath, err := DefaultProfilePath()
	if err != nil {
		return nil, fmt.Errorf("discovering default profile: %w", err)
	}

	// Phase 1: assume the default profile exists if the directory exists.
	// Future phases will check auth_status, usage, etc.
	if _, err := os.Stat(configPath); err != nil {
		if os.IsNotExist(err) {
			// Profile directory doesn't exist yet. Return empty list for
			// Phase 1 (the user hasn't set up Claude yet).
			return []*ProfileDTO{}, nil
		}
		return nil, fmt.Errorf("checking profile directory: %w", err)
	}

	// Upsert the profile into the database so it persists across restarts.
	// For Phase 1, we always use "Default" as the name; Phase 3 will derive
	// it from the directory name (e.g., "~/.claude" -> "Default",
	// "~/.claude-work" -> "Work").
	profile := &store.Profile{
		ConfigPath:  configPath,
		Name:        "Default",
		AuthStatus:  "", // Phase 3 will populate this
		UsageLimits: "",
		ResetTime:   time.Time{},
	}

	// Try to get the profile first. If it exists, update it; otherwise create.
	existing, err := s.profileDAO.Get(ctx, configPath)
	if err != nil && !errors.Is(err, store.ErrNotFound) {
		return nil, fmt.Errorf("checking profile: %w", err)
	}

	if existing != nil {
		// Profile exists; update it (in case Phase 3 has refreshed auth_status, etc.)
		if err := s.profileDAO.Update(ctx, profile); err != nil {
			return nil, fmt.Errorf("persisting profile: %w", err)
		}
	} else {
		// Profile doesn't exist; create it.
		if err := s.profileDAO.Create(ctx, profile); err != nil {
			return nil, fmt.Errorf("persisting profile: %w", err)
		}
	}

	return []*ProfileDTO{
		{
			Name:       profile.Name,
			ConfigPath: profile.ConfigPath,
		},
	}, nil
}

// DefaultProfilePath returns the path to the default Claude config directory,
// respecting the CLAUDE_CONFIG_DIR environment variable if set. Falls back
// to ~/.claude if the env var is not set. This matches D8's env-var-reading
// logic for profile discovery.
func DefaultProfilePath() (string, error) {
	return ResolveConfigDir(os.Getenv(config.ClaudeConfigDirEnvVar))
}

// ResolveConfigDir applies D8's CLAUDE_CONFIG_DIR-else-~/.claude fallback
// to an already-read env var value. Factored out of DefaultProfilePath so
// internal/discovery (T7) can apply the exact same fallback to a value it
// reads from a *different* process's environment (gopsutil/ps eww) without
// duplicating the "empty means default to ~/.claude" logic a second time
// (coding-standards.md DRY).
func ResolveConfigDir(envValue string) (string, error) {
	if envValue != "" {
		return envValue, nil
	}

	home, err := os.UserHomeDir()
	if err != nil {
		return "", fmt.Errorf("resolving home directory: %w", err)
	}

	return filepath.Join(home, ".claude"), nil
}
