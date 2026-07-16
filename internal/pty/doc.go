// Package pty wraps aymanbagabas/go-pty to create, write to, resize, and
// tear down a pseudo-terminal running the real `claude` CLI.
//
// The exec boundary — the single place a real OS process gets spawned —
// sits behind the unexported ptyStarter/ptyHandle interfaces (see
// pty.go). Production code uses claudeStarter (exec.go), backed by the
// real aymanbagabas/go-pty library; unit tests (pty_test.go) inject a
// fake starter/handle pair, so this package's tests never spawn a real
// process and never require the `claude` binary to be installed
// (coding-standards.md "Test framework + how to run").
//
// internal/session (T6) is the intended consumer: it owns a *PTY per
// live session, forwards Output() chunks to a Wails event named via
// config.PTYDataEvent(id), and forwards user keystrokes to Write.
package pty
