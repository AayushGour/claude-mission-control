package fsys

import "github.com/fsnotify/fsnotify"

// fsWatcher abstracts the single shared fsnotify.Watcher (D23) behind an
// interface, so watchManager's tests drive it with a fake in-memory
// channel pair instead of real OS watch descriptors — no test in this
// package touches a real inotify/kqueue/ReadDirectoryChangesW handle
// (T26 point 9's boundary-interface requirement). fsnotify.Event/Op
// themselves are left as-is (plain data structs, trivially constructed in
// tests) — only the OS-handle-owning parts (Add/Remove/Close, and the
// channel *source*) are behind the seam.
type fsWatcher interface {
	Add(path string) error
	Remove(path string) error
	Close() error
	Events() <-chan fsnotify.Event
	Errors() <-chan error
}

// realWatcher is the production fsWatcher, backed by a real
// *fsnotify.Watcher. Exactly ONE instance of this exists for the whole
// running app (constructed once in NewFileTreeService) — D23's mandatory
// "single shared fsnotify.Watcher for the whole app" strategy; every
// watched directory (however many sessions/workspaces reference it) is
// Add()'d to this one instance, never a second Watcher.
type realWatcher struct {
	w *fsnotify.Watcher
}

// newRealWatcher constructs the production fsWatcher.
func newRealWatcher() (fsWatcher, error) {
	w, err := fsnotify.NewWatcher()
	if err != nil {
		return nil, err
	}
	return &realWatcher{w: w}, nil
}

func (r *realWatcher) Add(path string) error         { return r.w.Add(path) }
func (r *realWatcher) Remove(path string) error      { return r.w.Remove(path) }
func (r *realWatcher) Close() error                  { return r.w.Close() }
func (r *realWatcher) Events() <-chan fsnotify.Event { return r.w.Events }
func (r *realWatcher) Errors() <-chan error          { return r.w.Errors }
