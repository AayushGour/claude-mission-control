package fsys

import "os"

// fsEntry is a minimal, test-friendly projection of a single directory
// entry — deliberately not os.DirEntry itself, so a fake fsAccessor
// (fsys_test.go) can be backed by a plain in-memory map instead of a real
// filesystem (T26 point 9: "boundary interface for the watcher/filesystem
// so unit tests don't touch the real filesystem/fsnotify", same
// exec/runtime-boundary pattern as internal/pty's ptyStarter,
// internal/session's ptyFactory, internal/discovery's processLister).
type fsEntry struct {
	Name  string
	IsDir bool
}

// fsAccessor abstracts the plain filesystem I/O FileTreeService needs
// (list a directory's immediate children, read a file, write a file).
// Production code uses osFS (real os.* calls); tests inject a fake backed
// by an in-memory map — no test in this package touches the real
// filesystem.
type fsAccessor interface {
	ReadDir(path string) ([]fsEntry, error)
	ReadFile(path string) ([]byte, error)
	WriteFile(path string, data []byte) error
}

// osFS is the production fsAccessor, backed by the real os package.
type osFS struct{}

func (osFS) ReadDir(path string) ([]fsEntry, error) {
	entries, err := os.ReadDir(path)
	if err != nil {
		return nil, err
	}

	out := make([]fsEntry, 0, len(entries))
	for _, e := range entries {
		out = append(out, fsEntry{Name: e.Name(), IsDir: e.IsDir()})
	}
	return out, nil
}

func (osFS) ReadFile(path string) ([]byte, error) {
	return os.ReadFile(path)
}

// fileWritePermissions matches the permissions a normal editor save
// leaves a regular file with — the write itself never changes an
// existing file's own permission bits (os.WriteFile only applies this
// mode when CREATING a new file, per os.WriteFile's documented
// semantics), so this only matters for brand-new files created directly
// through the workspace editor.
const fileWritePermissions = 0o644

func (osFS) WriteFile(path string, data []byte) error {
	return os.WriteFile(path, data, fileWritePermissions)
}
