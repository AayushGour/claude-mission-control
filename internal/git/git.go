package git

import (
	"bytes"
	"context"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
)

// GitStatusDTO holds the result of a git status query on a folder. When
// the folder is not a git repository, both Branch and RepoRoot are empty
// strings — no error is returned (coding-standards.md pattern: "not a repo"
// is not a crash, just an absence; the frontend shows "—" for empty fields).
type GitStatusDTO struct {
	// Branch is the current branch name (e.g. "main", "feature/foo"), or
	// empty string if the folder is not a git repo or the branch name
	// cannot be determined.
	Branch string `json:"branch"`

	// RepoRoot is the absolute path to the root of the git repository
	// (e.g. "/Users/foo/dev/my-project"), or empty string if the folder
	// is not a git repo.
	RepoRoot string `json:"repoRoot"`
}

// FileStatusDTO represents the status of a single file in the working directory.
// The Status field holds UI-level decoration letters (M, U, D, R), not raw git
// porcelain codes. See design.md §5.2a for the mapping:
//   - M: Modified
//   - U: Untracked or Added (porcelain ? or A both map to UI "U")
//   - D: Deleted
//   - R: Renamed
type FileStatusDTO struct {
	// Path is the file path relative to the repository root.
	Path string `json:"path"`

	// Status is the UI-level decoration letter: M, U, D, or R.
	Status string `json:"status"`
}

// DiffStatDTO holds the aggregate insertions/deletions across a repo's
// working tree (design.md §5.2d's Expanded Workspace metadata bar "+N −N"
// chip, T32). Both fields are 0 (not an error) when folder isn't a git
// repo or has no uncommitted changes — same "absence, not a crash"
// convention as GitStatusDTO/FileStatusDTO.
type DiffStatDTO struct {
	Added   int `json:"added"`
	Removed int `json:"removed"`
}

// GitService is the bound-method service for git queries (D5 — Wails will
// generate TypeScript bindings for this). It shells out to the system git
// CLI using exec.Command with argument slices (never string-concatenate
// commands, coding-standards.md Security musts).
type GitService struct{}

// NewGitService constructs a GitService.
func NewGitService() *GitService {
	return &GitService{}
}

// Status returns the git branch and repository root for a given folder.
// If the folder is not a git repository, both fields of the DTO are empty
// strings — no error is returned. This is intentional: the frontend should
// display "—" for missing git metadata, not crash with an error banner.
//
// folder: a file system path (may be relative or absolute).
func (s *GitService) Status(folder string) (GitStatusDTO, error) {
	// Normalize the path so all subsequent operations are consistent.
	absPath, err := filepath.Abs(folder)
	if err != nil {
		// If we can't normalize the path, return an error (not a "not a
		// repo" signal — this is a real I/O or permissions error).
		return GitStatusDTO{}, fmt.Errorf("git: normalizing path %q: %w", folder, err)
	}

	// Check if the path exists; if not, return empty fields (treat missing
	// folders same as non-repos — the frontend shows "—").
	if _, err := os.Stat(absPath); err != nil {
		if os.IsNotExist(err) {
			return GitStatusDTO{}, nil
		}
		// Real stat error (permission denied, etc.). Return an error.
		return GitStatusDTO{}, fmt.Errorf("git: stat %q: %w", absPath, err)
	}

	// Query the repository root. If git fails here (not in a repo, git not
	// installed, etc.), return empty fields.
	repoRoot, err := queryRepoRoot(absPath)
	if err != nil {
		// Not a repo or git not available — return empty fields, not an error.
		return GitStatusDTO{}, nil
	}

	// Query the current branch. If git fails here, return empty branch but
	// keep the repo root (one is better than none).
	branch, err := queryBranch(absPath)
	if err != nil {
		// Branch query failed. Return the repo root we found, but empty branch.
		return GitStatusDTO{RepoRoot: repoRoot}, nil
	}

	return GitStatusDTO{
		Branch:   branch,
		RepoRoot: repoRoot,
	}, nil
}

// FileStatus returns the status of all files in the working directory for a given
// folder. It uses `git status --porcelain -z` for reliable parsing of filenames
// with special characters (spaces, unicode, etc.). Files are returned as FileStatusDTO
// with status codes mapped to UI-level letters (M, U, D, R) as defined in design.md §5.2a.
//
// If the folder is not a git repository, an empty slice is returned with no error
// (consistent with Status behavior for non-repos).
//
// folder: a file system path (may be relative or absolute).
func (s *GitService) FileStatus(folder string) ([]FileStatusDTO, error) {
	// Normalize the path so all subsequent operations are consistent.
	absPath, err := filepath.Abs(folder)
	if err != nil {
		return nil, fmt.Errorf("git: normalizing path %q: %w", folder, err)
	}

	// Check if the path exists; if not, return empty slice (not a repo).
	if _, err := os.Stat(absPath); err != nil {
		if os.IsNotExist(err) {
			return []FileStatusDTO{}, nil
		}
		// Real stat error (permission denied, etc.). Return an error.
		return nil, fmt.Errorf("git: stat %q: %w", absPath, err)
	}

	// Verify this is a git repo by checking if we can get the root.
	// If not a repo, return empty slice (not a repo is not an error).
	if _, err := queryRepoRoot(absPath); err != nil {
		return []FileStatusDTO{}, nil
	}

	return queryFileStatus(absPath)
}

// DiffStat returns the aggregate insertions/deletions across folder's
// working tree — every uncommitted change (staged + unstaged) relative to
// HEAD, matching the same "current working state" scope as FileStatus's
// porcelain listing (not an arbitrary commit-range diff). Both fields are
// 0 (not an error) when folder isn't a git repo or has no changes.
//
// folder: a file system path (may be relative or absolute).
func (s *GitService) DiffStat(folder string) (DiffStatDTO, error) {
	absPath, err := filepath.Abs(folder)
	if err != nil {
		return DiffStatDTO{}, fmt.Errorf("git: normalizing path %q: %w", folder, err)
	}

	if _, err := os.Stat(absPath); err != nil {
		if os.IsNotExist(err) {
			return DiffStatDTO{}, nil
		}
		return DiffStatDTO{}, fmt.Errorf("git: stat %q: %w", absPath, err)
	}

	if _, err := queryRepoRoot(absPath); err != nil {
		// Not a repo (or git unavailable) — zero stat, not an error.
		return DiffStatDTO{}, nil
	}

	return queryDiffStat(absPath), nil
}

// queryDiffStat runs `git diff --shortstat HEAD` (falling back to a bare
// `git diff --shortstat` against the index when HEAD doesn't exist yet —
// e.g. a brand-new repo with no commits) and parses the resulting
// human-readable summary line. Never returns an error: any failure just
// means "no changes to report" (0/0), consistent with Status/FileStatus's
// own degrade-gracefully convention.
func queryDiffStat(folder string) DiffStatDTO {
	ctx, cancel := context.WithTimeout(context.Background(), defaultGitTimeout)
	defer cancel()

	cmd := exec.CommandContext(ctx, "git", "diff", "--shortstat", "HEAD")
	cmd.Dir = folder
	var stdout bytes.Buffer
	cmd.Stdout = &stdout

	if err := cmd.Run(); err != nil {
		// Likely an unborn HEAD (no commits yet) — fall back to diffing
		// the working tree against the index only (unstaged changes),
		// which works even with zero commits.
		stdout.Reset()
		fallback := exec.CommandContext(ctx, "git", "diff", "--shortstat")
		fallback.Dir = folder
		fallback.Stdout = &stdout
		if err := fallback.Run(); err != nil {
			return DiffStatDTO{}
		}
	}

	return parseShortstat(stdout.String())
}

// diffStatInsertionsRe/diffStatDeletionsRe extract the insertion/deletion
// counts from `git diff --shortstat`'s human-readable summary line, e.g.
// " 3 files changed, 12 insertions(+), 4 deletions(-)" (either clause may
// be absent, e.g. an insertions-only or deletions-only change; git also
// singularizes "insertion(+)"/"deletion(-)" at count 1).
var (
	diffStatInsertionsRe = regexp.MustCompile(`(\d+) insertions?\(\+\)`)
	diffStatDeletionsRe  = regexp.MustCompile(`(\d+) deletions?\(-\)`)
)

// parseShortstat parses a `git diff --shortstat` summary line into a
// DiffStatDTO. An empty or unrecognized line (no changes) yields {0, 0}.
func parseShortstat(line string) DiffStatDTO {
	var stat DiffStatDTO
	if m := diffStatInsertionsRe.FindStringSubmatch(line); m != nil {
		if n, err := strconv.Atoi(m[1]); err == nil {
			stat.Added = n
		}
	}
	if m := diffStatDeletionsRe.FindStringSubmatch(line); m != nil {
		if n, err := strconv.Atoi(m[1]); err == nil {
			stat.Removed = n
		}
	}
	return stat
}

// queryFileStatus runs `git status --porcelain -z` and parses the output into
// FileStatusDTO slice. The -z flag uses NUL delimiters instead of newlines,
// which safely handles filenames with spaces, newlines, and other special chars.
func queryFileStatus(folder string) ([]FileStatusDTO, error) {
	ctx, cancel := context.WithTimeout(context.Background(), defaultGitTimeout)
	defer cancel()

	// Use argument slices, never shell commands (security requirement).
	// --porcelain: machine-readable format (XY PATH)
	// -z: NUL-delimited output (handles filenames with spaces/special chars)
	cmd := exec.CommandContext(ctx, "git", "status", "--porcelain", "-z")
	cmd.Dir = folder

	var stdout bytes.Buffer
	cmd.Stdout = &stdout
	// Suppress stderr to avoid noise when running in non-repo contexts.

	if err := cmd.Run(); err != nil {
		return nil, fmt.Errorf("git status --porcelain -z: %w", err)
	}

	return parsePortcelainZ(stdout.Bytes()), nil
}

// parsePortcelainZ parses the NUL-delimited output from `git status --porcelain -z`.
//
// Porcelain format (--porcelain -z):
//   - Staged/index status in column 1 (space, M, A, D, R, C)
//   - Working tree status in column 2 (space, M, D, ?)
//   - Space separator
//   - Filename (NUL-delimited)
//   - For renames only: old filename (NUL-delimited)
//
// Maps to UI-level status codes per design.md §5.2a:
//   - Porcelain M/D → UI M/D (directly)
//   - Porcelain A or ? → UI U (Untracked/Added — both map to "U")
//   - Porcelain R → UI R (Renamed)
func parsePortcelainZ(data []byte) []FileStatusDTO {
	if len(data) == 0 {
		return []FileStatusDTO{}
	}

	results := []FileStatusDTO{}
	// Split on NUL byte to get individual entries.
	entries := bytes.Split(data, []byte{0})

	for _, entry := range entries {
		if len(entry) == 0 {
			// Empty entry (trailing NUL or consecutive NULs); skip.
			continue
		}

		// Entry format: "XY filename"
		// X = index status (we only care about the combined status)
		// Y = working tree status
		// Need at least 3 bytes: "XY " + at least 1 char filename
		if len(entry) < 4 {
			continue
		}

		// Extract status codes (first 2 chars) and filename (after the space).
		x := entry[0]
		y := entry[1]
		spacer := entry[2]

		if spacer != ' ' {
			// Not a valid porcelain line; skip.
			continue
		}

		// Filename starts at index 3.
		filename := string(entry[3:])

		// Map porcelain codes to UI-level status.
		// Porcelain format: XY where X=staged status, Y=working tree status.
		// For most cases, we prioritize the index status (X).
		// For untracked files, X='?' and Y='?'.
		var uiStatus string

		switch x {
		case 'R':
			// Renamed in index (staged).
			uiStatus = "R"
		case 'M':
			// Modified in index (staged).
			uiStatus = "M"
		case 'A':
			// Added to index (staged).
			uiStatus = "U"
		case 'D':
			// Deleted from index (staged).
			uiStatus = "D"
		case '?':
			// Untracked file (X='?', Y='?').
			if y == '?' {
				uiStatus = "U"
			} else {
				// Unexpected combination; skip.
				continue
			}
		case ' ':
			// No staged change; check working tree (Y).
			switch y {
			case 'M':
				// Modified in working tree.
				uiStatus = "M"
			case 'D':
				// Deleted from working tree.
				uiStatus = "D"
			default:
				// Shouldn't happen in valid porcelain output; skip.
				continue
			}
		default:
			// Unknown status; skip.
			continue
		}

		results = append(results, FileStatusDTO{
			Path:   filename,
			Status: uiStatus,
		})
	}

	return results
}

// queryRepoRoot calls `git rev-parse --show-toplevel` to find the
// repository root. Returns an error if the folder is not in a git repo
// or if the git command fails (e.g., git not installed).
func queryRepoRoot(folder string) (string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), defaultGitTimeout)
	defer cancel()

	// Use argument slices, never shell commands (security requirement).
	cmd := exec.CommandContext(ctx, "git", "rev-parse", "--show-toplevel")
	cmd.Dir = folder

	var stdout bytes.Buffer
	cmd.Stdout = &stdout
	// Suppress stderr to avoid noise in logs when not in a repo.

	if err := cmd.Run(); err != nil {
		return "", fmt.Errorf("git rev-parse --show-toplevel: %w", err)
	}

	return strings.TrimSpace(stdout.String()), nil
}

// queryBranch calls `git rev-parse --abbrev-ref HEAD` to find the current
// branch name. Returns an error if the query fails (e.g., not in a repo,
// or git not installed).
func queryBranch(folder string) (string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), defaultGitTimeout)
	defer cancel()

	// Use argument slices, never shell commands (security requirement).
	cmd := exec.CommandContext(ctx, "git", "rev-parse", "--abbrev-ref", "HEAD")
	cmd.Dir = folder

	var stdout bytes.Buffer
	cmd.Stdout = &stdout
	// Suppress stderr to avoid noise in logs when not in a repo.

	if err := cmd.Run(); err != nil {
		return "", fmt.Errorf("git rev-parse --abbrev-ref HEAD: %w", err)
	}

	return strings.TrimSpace(stdout.String()), nil
}

// defaultGitTimeout is the maximum time allowed for a single git command.
// Most git operations (especially on local repos) complete in <100ms; we
// use a generous 5s to allow for slow filesystems or large repos without
// timing out on legitimate operations.
const defaultGitTimeout = 5 * 1e9 // 5 seconds, in nanoseconds
