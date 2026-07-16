package fsys

import (
	"errors"
	"path/filepath"
	"sync"
	"testing"
	"time"

	"cmc/internal/git"
	"cmc/internal/session"

	"github.com/fsnotify/fsnotify"
	"github.com/stretchr/testify/require"
)

// fakeFS is an in-memory fsAccessor — no test in this file touches the
// real filesystem (T26 point 9).
type fakeFS struct {
	mu sync.Mutex

	dirs         map[string][]fsEntry
	files        map[string][]byte
	readDirErr   map[string]error
	readFileErr  map[string]error
	writeFileErr map[string]error
	writes       []struct {
		path string
		data []byte
	}
}

func newFakeFS() *fakeFS {
	return &fakeFS{
		dirs:         make(map[string][]fsEntry),
		files:        make(map[string][]byte),
		readDirErr:   make(map[string]error),
		readFileErr:  make(map[string]error),
		writeFileErr: make(map[string]error),
	}
}

func (f *fakeFS) ReadDir(path string) ([]fsEntry, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if err, ok := f.readDirErr[path]; ok {
		return nil, err
	}
	return f.dirs[path], nil
}

func (f *fakeFS) ReadFile(path string) ([]byte, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if err, ok := f.readFileErr[path]; ok {
		return nil, err
	}
	data, ok := f.files[path]
	if !ok {
		return nil, errors.New("fakeFS: no such file")
	}
	return data, nil
}

func (f *fakeFS) WriteFile(path string, data []byte) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	if err, ok := f.writeFileErr[path]; ok {
		return err
	}
	f.files[path] = data
	f.writes = append(f.writes, struct {
		path string
		data []byte
	}{path, data})
	return nil
}

func newTestService(t *testing.T, sessions []session.SessionDTO, fs *fakeFS, w fsWatcher, emit eventEmitter, watchCap int) *FileTreeService {
	t.Helper()
	svc := newFileTreeService(
		&fakeSessionFolders{sessions: sessions},
		&fakeGitStatusProvider{}, // not a repo by default (RepoRoot == "")
		fs, w, emit,
		watchCap, 20*time.Millisecond, time.Second,
	)
	t.Cleanup(func() { _ = svc.Close() })
	return svc
}

func TestFileTreeService_List_MergesGitDecorations(t *testing.T) {
	folder := filepath.Join(string(filepath.Separator), "session")
	fs := newFakeFS()
	fs.dirs[folder] = []fsEntry{
		{Name: "main.go", IsDir: false},
		{Name: "src", IsDir: true},
	}

	svc := newFileTreeService(
		&fakeSessionFolders{sessions: []session.SessionDTO{{ID: "s1", FolderPath: folder}}},
		&fakeGitStatusProvider{
			status: git.GitStatusDTO{RepoRoot: folder},
			fileStatuses: []git.FileStatusDTO{
				{Path: "main.go", Status: "M"},
			},
		},
		fs, newFakeWatcher(), &fakeEmitter{},
		10, 20*time.Millisecond, time.Second,
	)
	t.Cleanup(func() { _ = svc.Close() })

	entries, err := svc.List(folder)

	require.NoError(t, err)
	require.Len(t, entries, 2)
	byName := map[string]DirEntryDTO{}
	for _, e := range entries {
		byName[e.Name] = e
	}
	require.Equal(t, "M", byName["main.go"].GitStatus)
}

func TestFileTreeService_List_RejectsPathOutsideSessionFolder(t *testing.T) {
	fs := newFakeFS()
	svc := newTestService(t, []session.SessionDTO{{ID: "s1", FolderPath: filepath.Join(t.TempDir(), "session")}}, fs, newFakeWatcher(), &fakeEmitter{}, 10)

	_, err := svc.List(string(filepath.Separator) + "etc")

	require.Error(t, err)
}

func TestFileTreeService_Search_FiltersCaseInsensitiveSubstring(t *testing.T) {
	folder := filepath.Join(string(filepath.Separator), "session")
	fs := newFakeFS()
	fs.dirs[folder] = []fsEntry{
		{Name: "Middleware.ts", IsDir: false},
		{Name: "auth.test.ts", IsDir: false},
		{Name: "README.md", IsDir: false},
	}
	svc := newTestService(t, []session.SessionDTO{{ID: "s1", FolderPath: folder}}, fs, newFakeWatcher(), &fakeEmitter{}, 10)

	got, err := svc.Search(folder, "auth")

	require.NoError(t, err)
	require.Len(t, got, 1)
	require.Equal(t, "auth.test.ts", got[0].Name)
}

func TestFileTreeService_Search_EmptyQueryReturnsFullListing(t *testing.T) {
	folder := filepath.Join(string(filepath.Separator), "session")
	fs := newFakeFS()
	fs.dirs[folder] = []fsEntry{{Name: "a.txt"}, {Name: "b.txt"}}
	svc := newTestService(t, []session.SessionDTO{{ID: "s1", FolderPath: folder}}, fs, newFakeWatcher(), &fakeEmitter{}, 10)

	got, err := svc.Search(folder, "")

	require.NoError(t, err)
	require.Len(t, got, 2)
}

func TestFileTreeService_ReadFile_RoundTripsWrittenContent(t *testing.T) {
	folder := filepath.Join(string(filepath.Separator), "session")
	path := filepath.Join(folder, "note.txt")
	fs := newFakeFS()
	svc := newTestService(t, []session.SessionDTO{{ID: "s1", FolderPath: folder}}, fs, newFakeWatcher(), &fakeEmitter{}, 10)

	require.NoError(t, svc.WriteFile(path, "hello workspace"))

	got, err := svc.ReadFile(path)
	require.NoError(t, err)
	require.Equal(t, "hello workspace", got)
}

func TestFileTreeService_ReadFile_RejectsEscapedPath(t *testing.T) {
	sessionDir := filepath.Join(t.TempDir(), "session")
	fs := newFakeFS()
	svc := newTestService(t, []session.SessionDTO{{ID: "s1", FolderPath: sessionDir}}, fs, newFakeWatcher(), &fakeEmitter{}, 10)

	_, err := svc.ReadFile(filepath.Join(sessionDir, "..", "..", "..", "etc", "passwd"))

	require.Error(t, err)
}

func TestFileTreeService_WriteFile_RejectsEscapedPath(t *testing.T) {
	sessionDir := filepath.Join(t.TempDir(), "session")
	fs := newFakeFS()
	svc := newTestService(t, []session.SessionDTO{{ID: "s1", FolderPath: sessionDir}}, fs, newFakeWatcher(), &fakeEmitter{}, 10)

	err := svc.WriteFile(filepath.Join(sessionDir, "..", "outside.txt"), "evil")

	require.Error(t, err)
	require.Empty(t, fs.writes, "an escaped write must never reach the filesystem accessor")
}

func TestFileTreeService_Watch_RegistersWithSharedWatcher(t *testing.T) {
	folder := filepath.Join(string(filepath.Separator), "session")
	fs := newFakeFS()
	w := newFakeWatcher()
	svc := newTestService(t, []session.SessionDTO{{ID: "s1", FolderPath: folder}}, fs, w, &fakeEmitter{}, 10)

	state, err := svc.Watch(folder)

	require.NoError(t, err)
	require.True(t, state.Watching)
	require.Equal(t, folder, state.Folder)
	require.Equal(t, []string{folder}, w.addedPaths())
}

func TestFileTreeService_Unwatch_RemovesFromSharedWatcher(t *testing.T) {
	folder := filepath.Join(string(filepath.Separator), "session")
	fs := newFakeFS()
	w := newFakeWatcher()
	svc := newTestService(t, []session.SessionDTO{{ID: "s1", FolderPath: folder}}, fs, w, &fakeEmitter{}, 10)

	_, err := svc.Watch(folder)
	require.NoError(t, err)

	require.NoError(t, svc.Unwatch(folder))
	require.Equal(t, []string{folder}, w.removedPaths())
}

func TestFileTreeService_WatchCap_EvictsAndSurfacesPausedState(t *testing.T) {
	sessionA := filepath.Join(string(filepath.Separator), "a")
	sessionB := filepath.Join(string(filepath.Separator), "b")
	fs := newFakeFS()
	w := newFakeWatcher()
	emit := &fakeEmitter{}
	svc := newTestService(t, []session.SessionDTO{
		{ID: "session-a", FolderPath: sessionA},
		{ID: "session-b", FolderPath: sessionB},
	}, fs, w, emit, 1) // cap of 1 forces eviction on the second Watch

	_, err := svc.Watch(sessionA)
	require.NoError(t, err)
	_, err = svc.Watch(sessionB)
	require.NoError(t, err)

	require.Equal(t, []string{sessionA}, w.removedPaths())

	calls := emit.snapshot()
	require.Len(t, calls, 1)
	require.Equal(t, "fsys:changed:session-a", calls[0].name)
	dto := calls[0].data[0].(FsysChangeDTO)
	require.True(t, dto.Paused)
	require.Equal(t, sessionA, dto.Folder)
}

func TestFileTreeService_WriteFile_EchoSuppressesItsOwnFsnotifyEvent(t *testing.T) {
	folder := filepath.Join(string(filepath.Separator), "session")
	path := filepath.Join(folder, "main.go")
	fs := newFakeFS()
	w := newFakeWatcher()
	emit := &fakeEmitter{}
	svc := newTestService(t, []session.SessionDTO{{ID: "s1", FolderPath: folder}}, fs, w, emit, 10)

	_, err := svc.Watch(folder)
	require.NoError(t, err)

	require.NoError(t, svc.WriteFile(path, "package main"))
	// Simulate the fsnotify event CMC's own write would generate.
	w.events <- fsnotify.Event{Name: path, Op: fsnotify.Write}

	time.Sleep(80 * time.Millisecond)
	require.Empty(t, emit.snapshot(), "a self-write must not surface as an external fsys:changed event")
}

func TestFileTreeService_ExternalChange_StillEmitsAfterAnUnrelatedSelfWrite(t *testing.T) {
	folder := filepath.Join(string(filepath.Separator), "session")
	selfPath := filepath.Join(folder, "self.go")
	externalPath := filepath.Join(folder, "external.go")
	fs := newFakeFS()
	w := newFakeWatcher()
	emit := &fakeEmitter{}
	svc := newTestService(t, []session.SessionDTO{{ID: "s1", FolderPath: folder}}, fs, w, emit, 10)

	_, err := svc.Watch(folder)
	require.NoError(t, err)
	require.NoError(t, svc.WriteFile(selfPath, "package main"))

	w.events <- fsnotify.Event{Name: externalPath, Op: fsnotify.Write}

	waitFor(t, time.Second, func() bool { return len(emit.snapshot()) >= 1 })
	calls := emit.snapshot()
	require.Len(t, calls, 1)
	require.Equal(t, "fsys:changed:s1", calls[0].name)
}
