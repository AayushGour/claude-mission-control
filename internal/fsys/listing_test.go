package fsys

import (
	"errors"
	"path/filepath"
	"testing"

	"cmc/internal/git"

	"github.com/stretchr/testify/require"
)

type fakeGitStatusProvider struct {
	status        git.GitStatusDTO
	statusErr     error
	fileStatuses  []git.FileStatusDTO
	fileStatusErr error
}

func (f *fakeGitStatusProvider) Status(string) (git.GitStatusDTO, error) {
	return f.status, f.statusErr
}

func (f *fakeGitStatusProvider) FileStatus(string) ([]git.FileStatusDTO, error) {
	return f.fileStatuses, f.fileStatusErr
}

func TestBuildDirEntryDTOs_SortsDirsFirstThenAlphabetical(t *testing.T) {
	folder := "/repo"
	entries := []fsEntry{
		{Name: "zeta.txt", IsDir: false},
		{Name: "Beta", IsDir: true},
		{Name: "alpha.txt", IsDir: false},
		{Name: "Alpha", IsDir: true},
	}

	dtos := buildDirEntryDTOs(folder, entries)

	require.Len(t, dtos, 4)
	// Directories first (Alpha, Beta — case-insensitive alpha order),
	// then files (alpha.txt, zeta.txt).
	require.Equal(t, []string{"Alpha", "Beta", "alpha.txt", "zeta.txt"}, []string{
		dtos[0].Name, dtos[1].Name, dtos[2].Name, dtos[3].Name,
	})
	require.True(t, dtos[0].IsDir)
	require.True(t, dtos[1].IsDir)
	require.False(t, dtos[2].IsDir)
	require.False(t, dtos[3].IsDir)
	require.Equal(t, filepath.Join(folder, "Alpha"), dtos[0].Path)
}

func TestMergeGitStatus_NotARepo_ReturnsEntriesUnchanged(t *testing.T) {
	entries := []DirEntryDTO{{Name: "a.txt", Path: "/repo/a.txt"}}
	provider := &fakeGitStatusProvider{status: git.GitStatusDTO{RepoRoot: ""}}

	got := mergeGitStatus(entries, "/repo", provider)

	require.Equal(t, entries, got)
}

func TestMergeGitStatus_StatusError_ReturnsEntriesUnchanged(t *testing.T) {
	entries := []DirEntryDTO{{Name: "a.txt", Path: "/repo/a.txt"}}
	provider := &fakeGitStatusProvider{statusErr: errors.New("git not installed")}

	got := mergeGitStatus(entries, "/repo", provider)

	require.Equal(t, entries, got)
}

func TestMergeGitStatus_FileStatusError_ReturnsEntriesUnchanged(t *testing.T) {
	entries := []DirEntryDTO{{Name: "a.txt", Path: "/repo/a.txt"}}
	provider := &fakeGitStatusProvider{
		status:        git.GitStatusDTO{RepoRoot: "/repo"},
		fileStatusErr: errors.New("boom"),
	}

	got := mergeGitStatus(entries, "/repo", provider)

	require.Equal(t, entries, got)
}

func TestMergeGitStatus_NilProvider_ReturnsEntriesUnchanged(t *testing.T) {
	entries := []DirEntryDTO{{Name: "a.txt", Path: "/repo/a.txt"}}

	got := mergeGitStatus(entries, "/repo", nil)

	require.Equal(t, entries, got)
}

func TestMergeGitStatus_DecoratesFilesAndAggregatesDirectories(t *testing.T) {
	repoRoot := filepath.FromSlash("/repo")
	entries := []DirEntryDTO{
		{Name: "modified.txt", Path: filepath.Join(repoRoot, "modified.txt"), IsDir: false},
		{Name: "untouched.txt", Path: filepath.Join(repoRoot, "untouched.txt"), IsDir: false},
		{Name: "sub", Path: filepath.Join(repoRoot, "sub"), IsDir: true},
		{Name: "clean-dir", Path: filepath.Join(repoRoot, "clean-dir"), IsDir: true},
	}
	provider := &fakeGitStatusProvider{
		status: git.GitStatusDTO{RepoRoot: repoRoot},
		fileStatuses: []git.FileStatusDTO{
			{Path: "modified.txt", Status: "M"},
			{Path: "sub/nested.txt", Status: "U"},
		},
	}

	got := mergeGitStatus(entries, repoRoot, provider)

	byName := map[string]DirEntryDTO{}
	for _, e := range got {
		byName[e.Name] = e
	}

	require.Equal(t, "M", byName["modified.txt"].GitStatus)
	require.Equal(t, "", byName["untouched.txt"].GitStatus)
	require.True(t, byName["sub"].HasChangedDescendant)
	require.False(t, byName["clean-dir"].HasChangedDescendant)
}

func TestMergeGitStatus_UsesForwardSlashGitPathsCrossPlatform(t *testing.T) {
	repoRoot := filepath.FromSlash("/repo")
	entries := []DirEntryDTO{
		{Name: "file.txt", Path: filepath.Join(repoRoot, "deep", "nested", "file.txt"), IsDir: false},
	}
	provider := &fakeGitStatusProvider{
		status: git.GitStatusDTO{RepoRoot: repoRoot},
		fileStatuses: []git.FileStatusDTO{
			// Git always reports forward-slash paths regardless of host
			// OS (verified against the real CLI, see listing.go's doc
			// comment) — this must still match after filepath.FromSlash.
			{Path: "deep/nested/file.txt", Status: "D"},
		},
	}

	got := mergeGitStatus(entries, filepath.Join(repoRoot, "deep", "nested"), provider)

	require.Equal(t, "D", got[0].GitStatus)
}
