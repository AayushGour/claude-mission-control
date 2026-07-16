package fsys

import (
	"fmt"
	"path/filepath"
	"strings"

	"cmc/internal/session"
)

// sessionFolders is the minimal read-only accessor FileTreeService needs
// from internal/session's live registry (§9.2 single source of truth) to
// establish every fsys request's IPC trust boundary (coding-standards.md
// Security musts: "the frontend is a webview; bound methods must not
// assume frontend-supplied ... paths are already validated ... re-validate
// on the Go side"). *session.SessionService's EXISTING List method already
// returns every live session's FolderPath — reused as-is (DRY, no new
// internal/session accessor needed) rather than adding a
// FolderPath(id)-style method the way T7's KnownPIDs did: a path is
// "within the session's own folder" (task-board.md T26 point 7) if it
// resolves inside ANY currently-live session's FolderPath tree, and the
// matching session ID(s) double as exactly the set FsysChangedEvent needs
// to scope fsys:changed:<sessionID> to (T26 point 8) — one lookup
// satisfies both requirements, so no sessionID parameter is threaded
// through List/Search/ReadFile/WriteFile/Watch/Unwatch.
type sessionFolders interface {
	List() ([]session.SessionDTO, error)
}

// resolveOwners canonicalizes path to an absolute form and returns every
// live session ID whose FolderPath is path itself or an ancestor
// directory of it. An empty/error result means path does not resolve
// inside any known session's folder and MUST be rejected before any
// filesystem access — this is the IPC trust-boundary check (T26 point 7):
// a compromised/buggy frontend cannot read/write/watch anything outside a
// folder CMC itself launched or discovered a session in. A
// "../../../etc/passwd"-style escape attempt resolves (via filepath.Abs)
// to a real absolute path that (baring the extraordinarily unlikely case
// of /etc/passwd itself being a session's folder) no live session owns,
// so it is rejected here regardless of what string the frontend sent —
// this is what closes the escape, not string-pattern-matching "..".
func (s *FileTreeService) resolveOwners(path string) (absPath string, owners []string, err error) {
	if strings.TrimSpace(path) == "" {
		return "", nil, fmt.Errorf("fsys: path is required")
	}

	absPath, err = filepath.Abs(path)
	if err != nil {
		return "", nil, fmt.Errorf("fsys: resolving path %q: %w", path, err)
	}

	sessions, err := s.sessions.List()
	if err != nil {
		return "", nil, fmt.Errorf("fsys: listing sessions for path validation: %w", err)
	}

	for _, sess := range sessions {
		root, rootErr := filepath.Abs(sess.FolderPath)
		if rootErr != nil {
			continue
		}
		if isWithin(root, absPath) {
			owners = append(owners, sess.ID)
		}
	}

	if len(owners) == 0 {
		return "", nil, fmt.Errorf("fsys: path %q is outside every known session folder", path)
	}

	return absPath, owners, nil
}

// isWithin reports whether target is root itself or nested inside root.
// Both arguments must already be absolute+cleaned (filepath.Abs does
// this); filepath.Rel resolves any ".." segments before the prefix check
// runs, so this is not fooled by a target string that merely contains the
// substring "..".
func isWithin(root, target string) bool {
	rel, err := filepath.Rel(root, target)
	if err != nil {
		return false
	}
	if rel == "." {
		return true
	}
	return rel != ".." && !strings.HasPrefix(rel, ".."+string(filepath.Separator))
}
