package fsys

import (
	"errors"
	"path/filepath"
	"testing"

	"cmc/internal/session"

	"github.com/stretchr/testify/require"
)

type fakeSessionFolders struct {
	sessions []session.SessionDTO
	err      error
}

func (f *fakeSessionFolders) List() ([]session.SessionDTO, error) {
	if f.err != nil {
		return nil, f.err
	}
	return f.sessions, nil
}

func TestResolveOwners_PathWithinSessionFolder(t *testing.T) {
	tmp := t.TempDir()
	svc := &FileTreeService{sessions: &fakeSessionFolders{
		sessions: []session.SessionDTO{{ID: "s1", FolderPath: tmp}},
	}}

	target := filepath.Join(tmp, "sub", "file.txt")
	abs, owners, err := svc.resolveOwners(target)

	require.NoError(t, err)
	require.Equal(t, target, abs)
	require.Equal(t, []string{"s1"}, owners)
}

func TestResolveOwners_PathIsSessionFolderItself(t *testing.T) {
	tmp := t.TempDir()
	svc := &FileTreeService{sessions: &fakeSessionFolders{
		sessions: []session.SessionDTO{{ID: "s1", FolderPath: tmp}},
	}}

	abs, owners, err := svc.resolveOwners(tmp)

	require.NoError(t, err)
	require.Equal(t, tmp, abs)
	require.Equal(t, []string{"s1"}, owners)
}

func TestResolveOwners_RejectsPathOutsideEverySessionFolder(t *testing.T) {
	sessionDir := filepath.Join(t.TempDir(), "session")
	svc := &FileTreeService{sessions: &fakeSessionFolders{
		sessions: []session.SessionDTO{{ID: "s1", FolderPath: sessionDir}},
	}}

	// A sibling directory that shares a path *prefix* with sessionDir but
	// is not actually nested inside it (e.g. "/tmp/session-evil" vs
	// "/tmp/session") — a naive strings.HasPrefix check would wrongly
	// allow this; filepath.Rel-based isWithin must not.
	_, _, err := svc.resolveOwners(sessionDir + "-evil/secret.txt")
	require.Error(t, err)
}

func TestResolveOwners_RejectsDotDotEscape(t *testing.T) {
	sessionDir := filepath.Join(t.TempDir(), "session")
	svc := &FileTreeService{sessions: &fakeSessionFolders{
		sessions: []session.SessionDTO{{ID: "s1", FolderPath: sessionDir}},
	}}

	// Classic escape attempt: resolves outside sessionDir via "..".
	escaped := filepath.Join(sessionDir, "..", "..", "..", "etc", "passwd")
	_, _, err := svc.resolveOwners(escaped)
	require.Error(t, err)
	require.Contains(t, err.Error(), "outside every known session folder")
}

func TestResolveOwners_EmptyPathRejected(t *testing.T) {
	svc := &FileTreeService{sessions: &fakeSessionFolders{}}

	_, _, err := svc.resolveOwners("   ")
	require.Error(t, err)
}

func TestResolveOwners_MultipleOverlappingSessionsBothOwn(t *testing.T) {
	root := t.TempDir()
	nested := filepath.Join(root, "nested")

	svc := &FileTreeService{sessions: &fakeSessionFolders{
		sessions: []session.SessionDTO{
			{ID: "outer", FolderPath: root},
			{ID: "inner", FolderPath: nested},
		},
	}}

	target := filepath.Join(nested, "file.txt")
	_, owners, err := svc.resolveOwners(target)

	require.NoError(t, err)
	require.ElementsMatch(t, []string{"outer", "inner"}, owners)
}

func TestResolveOwners_NoLiveSessionsRejectsEverything(t *testing.T) {
	svc := &FileTreeService{sessions: &fakeSessionFolders{sessions: nil}}

	_, _, err := svc.resolveOwners(t.TempDir())
	require.Error(t, err)
}

func TestResolveOwners_SessionListErrorPropagates(t *testing.T) {
	wantErr := errors.New("registry unavailable")
	svc := &FileTreeService{sessions: &fakeSessionFolders{err: wantErr}}

	_, _, err := svc.resolveOwners(t.TempDir())
	require.Error(t, err)
	require.ErrorIs(t, err, wantErr)
}

func TestIsWithin(t *testing.T) {
	tests := []struct {
		name   string
		root   string
		target string
		want   bool
	}{
		{"same path", "/a/b", "/a/b", true},
		{"nested one level", "/a/b", "/a/b/c", true},
		{"nested deep", "/a/b", "/a/b/c/d/e.txt", true},
		{"sibling with shared prefix", "/a/b", "/a/b-evil", false},
		{"parent of root", "/a/b", "/a", false},
		{"unrelated", "/a/b", "/x/y", false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			require.Equal(t, tt.want, isWithin(tt.root, tt.target))
		})
	}
}
