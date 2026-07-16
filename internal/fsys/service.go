package fsys

import (
	"context"
	"fmt"
	"strings"
	"time"

	"cmc/internal/config"
	"cmc/internal/git"
	"cmc/internal/session"
)

// FileTreeService is the bound-method service (D5 IPC pattern) for
// task-board.md T26's Expanded Workspace file tree: List/Search/ReadFile/
// WriteFile/Watch/Unwatch. Like every other bound-facing service in this
// codebase, it takes NO context.Context parameter on any bound method
// (D15 — Wails v2 does not inject one; internal/app.App delegates to this
// service exactly as it already does for SessionService/GitService/
// ProfileService, and this service stores its own ctx field the same way,
// set once via SetContext from App.Startup).
type FileTreeService struct {
	ctx      context.Context
	sessions sessionFolders
	git      gitStatusProvider
	fs       fsAccessor
	watch    *watchManager
}

// NewFileTreeService constructs the production FileTreeService: real
// filesystem I/O (osFS), the real internal/git.GitService for status
// decoration, and ONE real shared fsnotify.Watcher (D23) backing the
// whole app's lazy-watch tree. sessions is normally
// *session.SessionService, passed through the sessionFolders interface
// (pathvalidate.go) so this package has no hard dependency on
// internal/session's concrete type for testing.
func NewFileTreeService(sessions *session.SessionService, gitSvc *git.GitService) (*FileTreeService, error) {
	w, err := newRealWatcher()
	if err != nil {
		return nil, fmt.Errorf("fsys: starting shared filesystem watcher: %w", err)
	}

	return newFileTreeService(
		sessions,
		gitSvc,
		osFS{},
		w,
		wailsEventEmitter{},
		config.MaxWatchedDirs,
		config.FsysDebounceWindow,
		config.FsysEchoSuppressWindow,
	), nil
}

// newFileTreeService is NewFileTreeService with every boundary injectable
// (sessionFolders/gitStatusProvider/fsAccessor/fsWatcher/eventEmitter),
// plus watch-cap/debounce/echo-window knobs, so tests can drive
// List/Search/ReadFile/WriteFile/Watch/Unwatch without touching a real
// filesystem, git binary, fsnotify watcher, or the real Wails runtime
// (T26 point 9). Mirrors internal/session's newSessionService /
// internal/discovery's newScanner injectable-constructor pattern.
func newFileTreeService(
	sessions sessionFolders,
	gitSvc gitStatusProvider,
	fs fsAccessor,
	w fsWatcher,
	emit eventEmitter,
	watchCap int,
	debounceWindow, echoWindow time.Duration,
) *FileTreeService {
	return &FileTreeService{
		ctx:      context.Background(),
		sessions: sessions,
		git:      gitSvc,
		fs:       fs,
		watch:    newWatchManager(w, emit, watchCap, debounceWindow, echoWindow),
	}
}

// SetContext installs the real Wails app-lifetime context, called once
// from internal/app.App.Startup (D15 pattern, matches SessionService).
// Not itself a bound method — the frontend never calls this directly.
func (s *FileTreeService) SetContext(ctx context.Context) {
	s.ctx = ctx
	s.watch.setContext(ctx)
}

// Close shuts down the shared fsnotify watcher and its dispatch
// goroutine — called once from internal/app.App.Shutdown, mirroring how
// Shutdown already closes the SQLite DB handle.
func (s *FileTreeService) Close() error {
	return s.watch.close()
}

// List returns folder's immediate children (non-recursive — D23's
// lazy-watch strategy pairs with a lazy-list strategy: the Explorer only
// ever asks for one directory level at a time, on expand), merged with
// internal/git's FileStatus decorations (design.md §5.2a). folder must
// resolve inside a currently-live session's own folder (T26 point 7) —
// see resolveOwners.
func (s *FileTreeService) List(folder string) ([]DirEntryDTO, error) {
	absFolder, _, err := s.resolveOwners(folder)
	if err != nil {
		return nil, err
	}

	raw, err := s.fs.ReadDir(absFolder)
	if err != nil {
		return nil, fmt.Errorf("fsys: listing %q: %w", absFolder, err)
	}

	entries := buildDirEntryDTOs(absFolder, raw)
	entries = mergeGitStatus(entries, absFolder, s.git)
	return entries, nil
}

// Search filters folder's already-fetched listing (List) by a
// case-insensitive substring match on filename (design.md §5.2a) — it is
// explicitly NOT a new filesystem walk (T26 point 5): the one ReadDir
// call List already makes is the only filesystem access this performs.
// An empty query returns the full listing unfiltered.
func (s *FileTreeService) Search(folder, query string) ([]DirEntryDTO, error) {
	entries, err := s.List(folder)
	if err != nil {
		return nil, err
	}

	query = strings.TrimSpace(query)
	if query == "" {
		return entries, nil
	}

	q := strings.ToLower(query)
	filtered := make([]DirEntryDTO, 0, len(entries))
	for _, e := range entries {
		if strings.Contains(strings.ToLower(e.Name), q) {
			filtered = append(filtered, e)
		}
	}
	return filtered, nil
}

// ReadFile returns path's full contents as a UTF-8 string (matches
// SessionService.Write/pty:data's existing string-not-[]byte convention,
// D14 point 6 — avoids forcing Monaco's editor content through Go's
// automatic []byte-to-base64 JSON encoding). path must resolve inside a
// currently-live session's own folder (T26 point 7).
func (s *FileTreeService) ReadFile(path string) (string, error) {
	absPath, _, err := s.resolveOwners(path)
	if err != nil {
		return "", err
	}

	data, err := s.fs.ReadFile(absPath)
	if err != nil {
		return "", fmt.Errorf("fsys: reading file %q: %w", absPath, err)
	}
	return string(data), nil
}

// WriteFile writes content to path immediately (design.md §5.2b
// "immediate-write-to-disk semantics" — the ~400ms keystroke-debounce
// design.md's D25 resolution calls for is a FRONTEND concern, applied
// before this method is ever called; WriteFile itself performs one
// synchronous write per call, no additional backend-side delay). path
// must resolve inside a currently-live session's own folder (T26 point
// 7). After a successful write, the path is recorded for echo-suppression
// (T26 point 6) so the fsnotify event this write itself generates does
// not get reported back to the frontend as an external change.
func (s *FileTreeService) WriteFile(path, content string) error {
	absPath, _, err := s.resolveOwners(path)
	if err != nil {
		return err
	}

	if err := s.fs.WriteFile(absPath, []byte(content)); err != nil {
		return fmt.Errorf("fsys: writing file %q: %w", absPath, err)
	}

	s.watch.recordSelfWrite(absPath)
	return nil
}

// Watch registers folder as actively fsnotify-watched (D23's lazy-watch —
// call this only when the user expands folder in the Explorer, never
// eagerly). folder must resolve inside a currently-live session's own
// folder (T26 point 7); the owning session ID(s) become the audience for
// this directory's future fsys:changed events. If the app-wide watch-cap
// (config.MaxWatchedDirs) is already reached, the least-recently-expanded
// OTHER directory is evicted to make room — folder itself is always
// watched by the time this call succeeds (see WatchStateDTO's doc
// comment); the evicted directory's owners are separately notified via a
// Paused fsys:changed event.
func (s *FileTreeService) Watch(folder string) (WatchStateDTO, error) {
	absFolder, owners, err := s.resolveOwners(folder)
	if err != nil {
		return WatchStateDTO{}, err
	}

	watching, err := s.watch.watch(absFolder, owners)
	if err != nil {
		return WatchStateDTO{}, fmt.Errorf("fsys: watching %q: %w", absFolder, err)
	}

	return WatchStateDTO{Folder: absFolder, Watching: watching}, nil
}

// Unwatch stops live-updating folder on behalf of whichever currently-live
// session(s) own it (mirrors Watch's owner resolution). A directory with
// no remaining owning session stops being fsnotify-watched entirely.
// Unwatching an already-unwatched directory is a no-op, not an error.
func (s *FileTreeService) Unwatch(folder string) error {
	absFolder, owners, err := s.resolveOwners(folder)
	if err != nil {
		return err
	}

	s.watch.unwatch(absFolder, owners)
	return nil
}
