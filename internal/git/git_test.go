package git

import (
	"bytes"
	"os"
	"os/exec"
	"path/filepath"
	"testing"

	"github.com/stretchr/testify/require"
)

// TestStatusInGitRepo tests that Status correctly identifies a git repository
// and returns the branch name and repo root.
func TestStatusInGitRepo(t *testing.T) {
	tempDir := t.TempDir()
	initGitRepo(t, tempDir, "main")

	svc := NewGitService()
	status, err := svc.Status(tempDir)

	require.NoError(t, err)
	require.Equal(t, "main", status.Branch)
	// Normalize both paths to handle macOS symlink (/var -> /private/var).
	require.Equal(t, normPath(t, tempDir), normPath(t, status.RepoRoot))
}

// TestStatusInGitRepoAlternativeBranch tests Status with a non-default branch.
func TestStatusInGitRepoAlternativeBranch(t *testing.T) {
	tempDir := t.TempDir()
	repoPath := initGitRepo(t, tempDir, "feature/test-branch")

	svc := NewGitService()
	status, err := svc.Status(repoPath)

	require.NoError(t, err)
	require.Equal(t, "feature/test-branch", status.Branch)
	// Normalize both paths to handle macOS symlink (/var -> /private/var).
	require.Equal(t, normPath(t, repoPath), normPath(t, status.RepoRoot))
}

// TestStatusNotAGitRepo tests that Status returns empty fields (not an error)
// when the folder is not a git repository.
func TestStatusNotAGitRepo(t *testing.T) {
	tempDir := t.TempDir()
	// Don't initialize a git repo; just use the raw temp directory.

	svc := NewGitService()
	status, err := svc.Status(tempDir)

	require.NoError(t, err)
	require.Equal(t, "", status.Branch)
	require.Equal(t, "", status.RepoRoot)
}

// TestStatusNonexistentPath tests that Status returns empty fields (not an
// error) when the path does not exist.
func TestStatusNonexistentPath(t *testing.T) {
	nonexistentPath := filepath.Join(t.TempDir(), "does-not-exist")

	svc := NewGitService()
	status, err := svc.Status(nonexistentPath)

	require.NoError(t, err)
	require.Equal(t, "", status.Branch)
	require.Equal(t, "", status.RepoRoot)
}

// TestStatusNestedInGitRepo tests that Status finds the repo root even when
// called on a subdirectory within the repo.
func TestStatusNestedInGitRepo(t *testing.T) {
	tempDir := t.TempDir()
	initGitRepo(t, tempDir, "develop")

	// Create a subdirectory and query from there.
	subdir := filepath.Join(tempDir, "src", "package")
	require.NoError(t, os.MkdirAll(subdir, 0755))

	svc := NewGitService()
	status, err := svc.Status(subdir)

	require.NoError(t, err)
	require.Equal(t, "develop", status.Branch)
	// Normalize both paths to handle macOS symlink (/var -> /private/var).
	require.Equal(t, normPath(t, tempDir), normPath(t, status.RepoRoot))
}

// TestStatusRelativePath tests that Status normalizes relative paths correctly.
func TestStatusRelativePath(t *testing.T) {
	tempDir := t.TempDir()
	initGitRepo(t, tempDir, "main")

	// Change to the temp directory and use a relative path.
	oldCwd, err := os.Getwd()
	require.NoError(t, err)
	require.NoError(t, os.Chdir(tempDir))
	defer func() { _ = os.Chdir(oldCwd) }()

	svc := NewGitService()
	status, err := svc.Status(".")

	require.NoError(t, err)
	require.Equal(t, "main", status.Branch)
	// RepoRoot should be the absolute path, matching tempDir.
	// Normalize both paths to handle macOS symlink (/var -> /private/var).
	require.Equal(t, normPath(t, tempDir), normPath(t, status.RepoRoot))
}

// TestStatusDetachedHead tests Status when the repository is in a detached
// HEAD state (e.g., checked out to a commit hash instead of a branch).
// git rev-parse --abbrev-ref HEAD returns "HEAD" in this case.
func TestStatusDetachedHead(t *testing.T) {
	tempDir := t.TempDir()
	repoPath := initGitRepo(t, tempDir, "main")

	// Check out the HEAD commit directly (detached state).
	cmd := exec.Command("git", "checkout", "HEAD^0")
	cmd.Dir = repoPath
	var stderr bytes.Buffer
	cmd.Stderr = &stderr

	// It's OK if this fails (e.g., only one commit exists); we'll just stay
	// on main. The important thing is that queryBranch handles "HEAD" gracefully.
	_ = cmd.Run()

	svc := NewGitService()
	status, err := svc.Status(repoPath)

	require.NoError(t, err)
	// In detached HEAD state, the branch name is "HEAD".
	require.Equal(t, "HEAD", status.Branch)
	// Normalize both paths to handle macOS symlink (/var -> /private/var).
	require.Equal(t, normPath(t, repoPath), normPath(t, status.RepoRoot))
}

// initGitRepo initializes a git repository in tempDir with an initial commit
// on the specified branch name. Returns the repository path.
func initGitRepo(t *testing.T, tempDir, branch string) string {
	// Initialize the git repo.
	cmd := exec.Command("git", "init")
	cmd.Dir = tempDir
	require.NoError(t, cmd.Run(), "git init failed")

	// Configure git user (required for commits on some systems).
	configCmds := [][]string{
		{"git", "config", "user.name", "Test User"},
		{"git", "config", "user.email", "test@example.com"},
	}
	for _, args := range configCmds {
		cmd := exec.Command(args[0], args[1:]...)
		cmd.Dir = tempDir
		require.NoError(t, cmd.Run(), "git config failed")
	}

	// Create an initial commit.
	testFile := filepath.Join(tempDir, "test.txt")
	require.NoError(t, os.WriteFile(testFile, []byte("test"), 0644))

	cmd = exec.Command("git", "add", "test.txt")
	cmd.Dir = tempDir
	require.NoError(t, cmd.Run(), "git add failed")

	cmd = exec.Command("git", "commit", "-m", "initial commit")
	cmd.Dir = tempDir
	require.NoError(t, cmd.Run(), "git commit failed")

	// Create and check out the desired branch (if it's not "master" or "main").
	// First, rename the default branch if needed.
	defaultBranch := getCurrentBranch(t, tempDir)
	if defaultBranch != branch {
		cmd := exec.Command("git", "branch", "-M", branch)
		cmd.Dir = tempDir
		require.NoError(t, cmd.Run(), "git branch -M failed")
	}

	// Verify we're on the right branch.
	currentBranch := getCurrentBranch(t, tempDir)
	require.Equal(t, branch, currentBranch)

	return tempDir
}

// getCurrentBranch returns the current branch name of the repo at repoDir.
func getCurrentBranch(t *testing.T, repoDir string) string {
	cmd := exec.Command("git", "rev-parse", "--abbrev-ref", "HEAD")
	cmd.Dir = repoDir

	var out bytes.Buffer
	cmd.Stdout = &out

	require.NoError(t, cmd.Run())
	return string(bytes.TrimSpace(out.Bytes()))
}

// normPath normalizes a path by resolving symlinks, so that path
// comparisons work reliably across systems (e.g., macOS where /var is a
// symlink to /private/var).
func normPath(t *testing.T, path string) string {
	resolved, err := filepath.EvalSymlinks(path)
	require.NoError(t, err)
	return resolved
}

// TestParsePortcelainZ tests the parsing of git status --porcelain -z output.
// These tests use fixture data directly (no real git repo required).
func TestParsePortcelainZ_Modified(t *testing.T) {
	// Fixture: " M file.txt\0" (modified in working tree)
	fixture := []byte{' ', 'M', ' ', 'f', 'i', 'l', 'e', '.', 't', 'x', 't', 0}
	result := parsePortcelainZ(fixture)

	require.Len(t, result, 1)
	require.Equal(t, "file.txt", result[0].Path)
	require.Equal(t, "M", result[0].Status)
}

func TestParsePortcelainZ_Untracked(t *testing.T) {
	// Fixture: "?? newfile.txt\0" (untracked file)
	fixture := []byte{'?', '?', ' ', 'n', 'e', 'w', 'f', 'i', 'l', 'e', '.', 't', 'x', 't', 0}
	result := parsePortcelainZ(fixture)

	require.Len(t, result, 1)
	require.Equal(t, "newfile.txt", result[0].Path)
	require.Equal(t, "U", result[0].Status)
}

func TestParsePortcelainZ_Deleted(t *testing.T) {
	// Fixture: " D deleted.txt\0" (deleted in working tree)
	fixture := []byte{' ', 'D', ' ', 'd', 'e', 'l', 'e', 't', 'e', 'd', '.', 't', 'x', 't', 0}
	result := parsePortcelainZ(fixture)

	require.Len(t, result, 1)
	require.Equal(t, "deleted.txt", result[0].Path)
	require.Equal(t, "D", result[0].Status)
}

func TestParsePortcelainZ_Added(t *testing.T) {
	// Fixture: "A  added.txt\0" (added to index)
	fixture := []byte{'A', ' ', ' ', 'a', 'd', 'd', 'e', 'd', '.', 't', 'x', 't', 0}
	result := parsePortcelainZ(fixture)

	require.Len(t, result, 1)
	require.Equal(t, "added.txt", result[0].Path)
	require.Equal(t, "U", result[0].Status)
}

func TestParsePortcelainZ_Renamed(t *testing.T) {
	// Fixture: "R  newname.txt\0 oldname.txt\0" (renamed in index)
	// In -z format, rename is: "R  newname\0oldname\0"
	fixture := append(
		[]byte{'R', ' ', ' ', 'n', 'e', 'w', 'n', 'a', 'm', 'e', '.', 't', 'x', 't', 0},
		[]byte{'o', 'l', 'd', 'n', 'a', 'm', 'e', '.', 't', 'x', 't', 0}...,
	)
	result := parsePortcelainZ(fixture)

	require.Len(t, result, 1)
	require.Equal(t, "newname.txt", result[0].Path)
	require.Equal(t, "R", result[0].Status)
}

func TestParsePortcelainZ_FilenamesWithSpaces(t *testing.T) {
	// Fixture: " M file with spaces.txt\0"
	fixture := []byte{' ', 'M', ' ', 'f', 'i', 'l', 'e', ' ', 'w', 'i', 't', 'h', ' ', 's', 'p', 'a', 'c', 'e', 's', '.', 't', 'x', 't', 0}
	result := parsePortcelainZ(fixture)

	require.Len(t, result, 1)
	require.Equal(t, "file with spaces.txt", result[0].Path)
	require.Equal(t, "M", result[0].Status)
}

func TestParsePortcelainZ_Multiple(t *testing.T) {
	// Fixture with multiple files: " M file1.txt\0?? file2.txt\0 D file3.txt\0"
	fixture := append(
		[]byte{' ', 'M', ' ', 'f', 'i', 'l', 'e', '1', '.', 't', 'x', 't', 0},
		[]byte{'?', '?', ' ', 'f', 'i', 'l', 'e', '2', '.', 't', 'x', 't', 0}...,
	)
	fixture = append(fixture, []byte{' ', 'D', ' ', 'f', 'i', 'l', 'e', '3', '.', 't', 'x', 't', 0}...)

	result := parsePortcelainZ(fixture)

	require.Len(t, result, 3)
	require.Equal(t, "file1.txt", result[0].Path)
	require.Equal(t, "M", result[0].Status)
	require.Equal(t, "file2.txt", result[1].Path)
	require.Equal(t, "U", result[1].Status)
	require.Equal(t, "file3.txt", result[2].Path)
	require.Equal(t, "D", result[2].Status)
}

func TestParsePortcelainZ_Empty(t *testing.T) {
	// Empty porcelain output (clean working tree).
	result := parsePortcelainZ([]byte{})
	require.Len(t, result, 0)
}

func TestParsePortcelainZ_EmptyAfterTrailingNul(t *testing.T) {
	// Just a trailing NUL (no actual files).
	result := parsePortcelainZ([]byte{0})
	require.Len(t, result, 0)
}

func TestParsePortcelainZ_IgnoresInvalidLines(t *testing.T) {
	// Mix of valid and invalid entries.
	// Valid: " M file.txt\0"
	// Invalid: "X" (only 1 byte)
	fixture := append(
		[]byte{' ', 'M', ' ', 'f', 'i', 'l', 'e', '.', 't', 'x', 't', 0},
		[]byte{'X', 0}...,
	)
	result := parsePortcelainZ(fixture)

	require.Len(t, result, 1)
	require.Equal(t, "file.txt", result[0].Path)
	require.Equal(t, "M", result[0].Status)
}

func TestParsePortcelainZ_StagedModified(t *testing.T) {
	// Fixture: "M  staged_modified.txt\0" (modified in index, not working tree)
	fixture := []byte{'M', ' ', ' ', 's', 't', 'a', 'g', 'e', 'd', '_', 'm', 'o', 'd', 'i', 'f', 'i', 'e', 'd', '.', 't', 'x', 't', 0}
	result := parsePortcelainZ(fixture)

	require.Len(t, result, 1)
	require.Equal(t, "staged_modified.txt", result[0].Path)
	require.Equal(t, "M", result[0].Status)
}

// TestFileStatusInGitRepo tests FileStatus with a real git repository.
func TestFileStatusInGitRepo(t *testing.T) {
	tempDir := t.TempDir()
	repoPath := initGitRepo(t, tempDir, "main")

	// initGitRepo creates test.txt, so we have a tracked file to work with.
	// 1. Modify the tracked file (test.txt from init).
	modifiedFile := filepath.Join(repoPath, "test.txt")
	require.NoError(t, os.WriteFile(modifiedFile, []byte("modified content"), 0644))

	// 2. Create a file to delete (track it first, then delete).
	deletedFile := filepath.Join(repoPath, "deleted.txt")
	require.NoError(t, os.WriteFile(deletedFile, []byte("will be deleted"), 0644))
	cmd := exec.Command("git", "add", "deleted.txt")
	cmd.Dir = repoPath
	require.NoError(t, cmd.Run())
	cmd = exec.Command("git", "commit", "-m", "add deleted.txt")
	cmd.Dir = repoPath
	require.NoError(t, cmd.Run())
	// Now remove it.
	require.NoError(t, os.Remove(deletedFile))

	// 3. Create an untracked file.
	untrackedFile := filepath.Join(repoPath, "untracked.txt")
	require.NoError(t, os.WriteFile(untrackedFile, []byte("untracked"), 0644))

	svc := NewGitService()
	results, err := svc.FileStatus(repoPath)

	require.NoError(t, err)
	require.Greater(t, len(results), 0)

	// Verify we have the expected statuses.
	statusMap := make(map[string]string)
	for _, r := range results {
		statusMap[r.Path] = r.Status
	}

	require.Equal(t, "M", statusMap["test.txt"])
	require.Equal(t, "D", statusMap["deleted.txt"])
	require.Equal(t, "U", statusMap["untracked.txt"])
}

func TestFileStatusNotAGitRepo(t *testing.T) {
	tempDir := t.TempDir()
	// Don't initialize a git repo.

	svc := NewGitService()
	results, err := svc.FileStatus(tempDir)

	require.NoError(t, err)
	require.Empty(t, results)
}

func TestFileStatusNonexistentPath(t *testing.T) {
	nonexistentPath := filepath.Join(t.TempDir(), "does-not-exist")

	svc := NewGitService()
	results, err := svc.FileStatus(nonexistentPath)

	require.NoError(t, err)
	require.Empty(t, results)
}

// TestParseShortstat tests parsing of `git diff --shortstat` summary lines.
// These tests use fixture strings directly (no real git repo required),
// matching TestParsePortcelainZ_*'s precedent.
func TestParseShortstat_InsertionsAndDeletions(t *testing.T) {
	stat := parseShortstat(" 3 files changed, 12 insertions(+), 4 deletions(-)\n")
	require.Equal(t, DiffStatDTO{Added: 12, Removed: 4}, stat)
}

func TestParseShortstat_InsertionsOnly(t *testing.T) {
	stat := parseShortstat(" 1 file changed, 2 insertions(+)\n")
	require.Equal(t, DiffStatDTO{Added: 2, Removed: 0}, stat)
}

func TestParseShortstat_DeletionsOnly(t *testing.T) {
	stat := parseShortstat(" 1 file changed, 1 deletion(-)\n")
	require.Equal(t, DiffStatDTO{Added: 0, Removed: 1}, stat)
}

func TestParseShortstat_SingularInsertion(t *testing.T) {
	stat := parseShortstat(" 1 file changed, 1 insertion(+)\n")
	require.Equal(t, DiffStatDTO{Added: 1, Removed: 0}, stat)
}

func TestParseShortstat_Empty(t *testing.T) {
	stat := parseShortstat("")
	require.Equal(t, DiffStatDTO{}, stat)
}

// TestDiffStatInGitRepo exercises the real `DiffStat` bound method against
// a real temp git repo (initGitRepo helper) with an uncommitted change.
func TestDiffStatInGitRepo(t *testing.T) {
	tempDir := t.TempDir()
	initGitRepo(t, tempDir, "main")

	// initGitRepo commits "test" with no trailing newline — rewriting it as
	// "test\nmore\n" changes that first line too (git counts the "no
	// newline at EOF" -> "has a newline" transition as a removed+re-added
	// line) in addition to the genuinely new "more" line: 2 insertions, 1
	// deletion. Asserting the real, verified `git diff --shortstat` output
	// here rather than a naively "expected" one line added/zero removed.
	testFile := filepath.Join(tempDir, "test.txt")
	require.NoError(t, os.WriteFile(testFile, []byte("test\nmore\n"), 0644))

	svc := NewGitService()
	stat, err := svc.DiffStat(tempDir)

	require.NoError(t, err)
	require.Equal(t, 2, stat.Added)
	require.Equal(t, 1, stat.Removed)
}

func TestDiffStatInGitRepo_NoChanges(t *testing.T) {
	tempDir := t.TempDir()
	initGitRepo(t, tempDir, "main")

	svc := NewGitService()
	stat, err := svc.DiffStat(tempDir)

	require.NoError(t, err)
	require.Equal(t, DiffStatDTO{}, stat)
}

func TestDiffStatInGitRepo_UnbornHEAD(t *testing.T) {
	tempDir := t.TempDir()
	cmd := exec.Command("git", "init")
	cmd.Dir = tempDir
	require.NoError(t, cmd.Run(), "git init failed")

	testFile := filepath.Join(tempDir, "new.txt")
	require.NoError(t, os.WriteFile(testFile, []byte("line1\nline2\n"), 0644))
	addCmd := exec.Command("git", "add", "new.txt")
	addCmd.Dir = tempDir
	require.NoError(t, addCmd.Run(), "git add failed")

	svc := NewGitService()
	stat, err := svc.DiffStat(tempDir)

	// No commits exist yet (unborn HEAD) — falls back to diffing against
	// the index, which for a freshly-added-but-uncommitted file reports no
	// diff (the index already matches the working tree exactly); the key
	// assertion is that this degrades gracefully (no error), not a
	// specific stat value.
	require.NoError(t, err)
	require.Equal(t, DiffStatDTO{}, stat)
}

func TestDiffStatNotAGitRepo(t *testing.T) {
	tempDir := t.TempDir()

	svc := NewGitService()
	stat, err := svc.DiffStat(tempDir)

	require.NoError(t, err)
	require.Equal(t, DiffStatDTO{}, stat)
}

func TestDiffStatNonexistentPath(t *testing.T) {
	nonexistentPath := filepath.Join(t.TempDir(), "does-not-exist")

	svc := NewGitService()
	stat, err := svc.DiffStat(nonexistentPath)

	require.NoError(t, err)
	require.Equal(t, DiffStatDTO{}, stat)
}
