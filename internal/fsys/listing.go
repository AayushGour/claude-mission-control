package fsys

import (
	"path/filepath"
	"sort"
	"strings"

	"cmc/internal/git"
)

// gitStatusProvider is the subset of *git.GitService's real method set
// FileTreeService needs to merge git decorations into a directory
// listing (design.md §5.2a). *git.GitService already satisfies this
// interface structurally (Status/FileStatus, internal/git/git.go, T9/T25)
// — declared here (rather than depending on the concrete type directly)
// purely so this package's own tests can inject a fake without shelling
// out to a real `git` binary or touching a real repository, mirroring
// every other package's exec/runtime-boundary pattern.
type gitStatusProvider interface {
	Status(folder string) (git.GitStatusDTO, error)
	FileStatus(folder string) ([]git.FileStatusDTO, error)
}

// buildDirEntryDTOs projects folder's immediate children (already read via
// fsAccessor.ReadDir) into DirEntryDTOs, sorted directories-first then
// case-insensitively alphabetical — a conventional file-explorer order
// (design.md §5.2a doesn't mandate a specific ordering; this is the one
// senior-dev implementation call, documented here rather than left
// unspecified).
func buildDirEntryDTOs(folder string, entries []fsEntry) []DirEntryDTO {
	dtos := make([]DirEntryDTO, 0, len(entries))
	for _, e := range entries {
		dtos = append(dtos, DirEntryDTO{
			Name:  e.Name,
			Path:  filepath.Join(folder, e.Name),
			IsDir: e.IsDir,
		})
	}

	sort.Slice(dtos, func(i, j int) bool {
		if dtos[i].IsDir != dtos[j].IsDir {
			return dtos[i].IsDir
		}
		return strings.ToLower(dtos[i].Name) < strings.ToLower(dtos[j].Name)
	})

	return dtos
}

// mergeGitStatus decorates entries (already listed from folder) with
// internal/git's FileStatus output (design.md §5.2a: M/U/D/R letter
// badges on files, an aggregate "has changed descendant" dot on
// directories). This is entirely best-effort: if folder isn't a git repo,
// or either git query fails, entries is returned completely unmodified —
// a listing must never fail just because git decoration failed
// (internal/git's own Status/FileStatus already follow this
// "not-a-repo/failure is not an error" convention, T9/T25; this function
// preserves it one layer up).
//
// git.FileStatusDTO paths are always relative to the REPOSITORY ROOT,
// never to folder (verified empirically against the real git CLI: `git
// status --porcelain` reports root-relative paths regardless of which
// subdirectory it's invoked from) — so every status path is rejoined
// against provider.Status's RepoRoot before being compared against
// entries' own absolute Path.
func mergeGitStatus(entries []DirEntryDTO, folder string, provider gitStatusProvider) []DirEntryDTO {
	if provider == nil {
		return entries
	}

	repoStatus, err := provider.Status(folder)
	if err != nil || repoStatus.RepoRoot == "" {
		return entries
	}

	fileStatuses, err := provider.FileStatus(folder)
	if err != nil {
		return entries
	}

	statusByAbsPath := make(map[string]string, len(fileStatuses))
	for _, fs := range fileStatuses {
		abs := filepath.Join(repoStatus.RepoRoot, filepath.FromSlash(fs.Path))
		statusByAbsPath[abs] = fs.Status
	}

	for i := range entries {
		e := &entries[i]
		if e.IsDir {
			e.HasChangedDescendant = hasChangedDescendant(e.Path, statusByAbsPath)
			continue
		}
		if st, ok := statusByAbsPath[e.Path]; ok {
			e.GitStatus = st
		}
	}

	return entries
}

// hasChangedDescendant reports whether any changed absolute path in
// statusByAbsPath is nested inside (strictly under) dir.
func hasChangedDescendant(dir string, statusByAbsPath map[string]string) bool {
	for abs := range statusByAbsPath {
		if abs != dir && isWithin(dir, abs) {
			return true
		}
	}
	return false
}
