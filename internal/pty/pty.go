package pty

import (
	"errors"
	"fmt"
	"io"
	"sync"
)

const (
	// claudeBinary is the executable name spawned inside every PTY. It is
	// resolved via PATH (exec.LookPath semantics, applied by the exec
	// boundary), matching how a user would type `claude` in a real
	// terminal — never a hardcoded absolute path.
	claudeBinary = "claude"

	// outputBufferSize is the Output() channel's buffer capacity. A small
	// buffer smooths out bursty writes (e.g. a fast `claude` response)
	// without the read loop blocking on every single chunk; it is not a
	// scrollback/memory bound — that lives in the frontend terminal
	// component (T12, D3 memory mitigation).
	outputBufferSize = 64

	// readChunkSize is the buffer size used for each Read off the
	// underlying pty. 4KiB matches typical terminal I/O chunk sizes.
	readChunkSize = 4096
)

// ErrClosed is returned by Write/Resize once the PTY has been closed.
var ErrClosed = errors.New("pty: closed")

// ptyStarter is the exec boundary (coding-standards.md "Test framework +
// how to run": "PTY... logic must have tests that don't depend on a real
// `claude` binary, inject the exec boundary via an interface"). It is the
// only place this package spawns a real OS process. Production code uses
// claudeStarter (exec.go), backed by aymanbagabas/go-pty; tests inject a
// fake.
type ptyStarter interface {
	// Start opens a new pseudo-terminal and starts name/args attached to
	// it with the given working directory, returning a handle for the
	// running pty+process pair.
	Start(name string, args []string, dir string) (ptyHandle, error)
}

// ptyHandle is the minimal surface PTY needs from a started pty+process
// pair: read/write the terminal stream, resize the pty, wait for the
// child process to exit, and tear both down.
type ptyHandle interface {
	io.Reader
	io.Writer

	// Resize resizes the pseudo-terminal.
	Resize(cols, rows int) error

	// Wait blocks until the started process exits and returns its exit
	// error (nil on a clean exit).
	Wait() error

	// Close tears down the pty and the underlying process.
	Close() error

	// Pid returns the OS process ID of the process running inside the
	// pty, or 0 if it is not available (should not happen once Start has
	// returned successfully).
	Pid() int
}

// PTY is a live pseudo-terminal running the `claude` CLI for one Claude
// Code session. Callers write user keystrokes via Write and consume
// terminal output from the channel returned by Output. internal/session
// (T6) is the intended owner: one *PTY per session, output forwarded to
// a Wails event named via config.PTYDataEvent(id).
//
// A *PTY is safe for concurrent use.
type PTY struct {
	dir    string
	handle ptyHandle

	output chan []byte
	done   chan struct{}
	// stop is closed by Close to unblock readLoop if it is currently
	// parked trying to send a chunk on output and nothing is draining it
	// (e.g. the caller stopped reading Output() before calling Close) —
	// without this, Close would wait on done forever in that case.
	stop chan struct{}

	closeOnce sync.Once
	mu        sync.Mutex
	closed    bool
	waitErr   error
}

// New creates a pseudo-terminal and starts the real `claude` CLI inside
// it with dir as the working directory (the session's folder). The
// returned PTY immediately begins streaming output — read it via
// Output() to avoid the internal read loop blocking once the output
// buffer fills.
func New(dir string) (*PTY, error) {
	return newPTY(claudeStarter{}, dir)
}

// newPTY is New with an injectable ptyStarter, so tests can construct a
// PTY without spawning a real process (see pty_test.go).
func newPTY(s ptyStarter, dir string) (*PTY, error) {
	h, err := s.Start(claudeBinary, nil, dir)
	if err != nil {
		return nil, fmt.Errorf("starting claude pty in %q: %w", dir, err)
	}

	p := &PTY{
		dir:    dir,
		handle: h,
		output: make(chan []byte, outputBufferSize),
		done:   make(chan struct{}),
		stop:   make(chan struct{}),
	}
	go p.readLoop()

	return p, nil
}

// Output returns the channel terminal output is streamed on, as raw
// byte chunks in the order they were read from the pty. The channel is
// closed once the underlying process exits or the PTY is closed — after
// which Err() reports the process's exit error (if any). Callers must
// keep draining Output() (or Close the PTY) to avoid the internal read
// loop blocking once its small buffer (outputBufferSize) fills.
func (p *PTY) Output() <-chan []byte {
	return p.output
}

// Done returns a channel that is closed once the PTY's read loop has
// fully stopped — either because the underlying `claude` process exited
// on its own, or because Close was called. After Done is closed, Err()
// holds the process's final wait error.
func (p *PTY) Done() <-chan struct{} {
	return p.done
}

// Err returns the underlying process's exit error. It is only
// meaningful after Done() has been closed; it returns nil beforehand
// (indistinguishable from "exited cleanly" — check Done() first).
func (p *PTY) Err() error {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.waitErr
}

// Pid returns the OS process ID of the `claude` process running inside
// the pty. internal/session (T6) records this at launch time alongside a
// matching process-creation timestamp for D7's crash-reconciliation
// liveness check (PID + process_create_time pair, guards against PID
// reuse across a restart).
func (p *PTY) Pid() int32 {
	return int32(p.handle.Pid())
}

// Write sends data to the pty's stdin, i.e. types it into the running
// `claude` process exactly as if a user had typed it in a real
// terminal. Returns ErrClosed once the PTY has been closed.
func (p *PTY) Write(data []byte) (int, error) {
	p.mu.Lock()
	if p.closed {
		p.mu.Unlock()
		return 0, ErrClosed
	}
	p.mu.Unlock()

	n, err := p.handle.Write(data)
	if err != nil {
		return n, fmt.Errorf("writing to pty: %w", err)
	}
	return n, nil
}

// Resize resizes the pseudo-terminal to cols x rows.
//
// IMPORTANT (project-context D3): on Windows there is no SIGWINCH
// equivalent — the OS gives the child process no signal-driven
// notification that the terminal size changed. Resize is therefore a
// plain, explicitly-called method rather than anything hooked to a
// signal handler. Callers (T6/frontend) MUST call Resize whenever the UI
// detects a size change (e.g. an xterm.js FitAddon resize), and on
// Windows should also consider a periodic poll as a fallback since no
// OS-level resize signal exists there. This keeps behavior identical
// across platforms: every resize is an explicit, caller-driven call.
func (p *PTY) Resize(cols, rows int) error {
	p.mu.Lock()
	if p.closed {
		p.mu.Unlock()
		return ErrClosed
	}
	p.mu.Unlock()

	if err := p.handle.Resize(cols, rows); err != nil {
		return fmt.Errorf("resizing pty to %dx%d: %w", cols, rows, err)
	}
	return nil
}

// Close tears down the pty and the process running inside it. Safe to
// call more than once (idempotent) and safe to call concurrently with
// Write/Resize/Output. Close blocks until the internal read loop has
// fully stopped, so Err() is safe to read immediately after Close
// returns.
//
// Known upstream limitation (project-context D3): on Windows, go-pty's
// ConPty-backed implementation does not always reliably terminate the
// full child process tree when the pty is torn down/canceled (open
// upstream issue in aymanbagabas/go-pty). Close does its part —
// tearing down the pty here, plus a best-effort direct-child kill in the
// exec boundary (see exec.go's claudeProcess.Close) — but cannot
// guarantee grandchild cleanup on Windows. This is flagged, not silently
// "fixed": a fragile workaround (e.g. racing the child's own cleanup) in
// this wrapper would be worse than the known, documented gap.
func (p *PTY) Close() error {
	var closeErr error
	p.closeOnce.Do(func() {
		p.mu.Lock()
		p.closed = true
		p.mu.Unlock()
		close(p.stop)
		closeErr = p.handle.Close()
	})
	<-p.done
	if closeErr != nil {
		return fmt.Errorf("closing pty: %w", closeErr)
	}
	return nil
}

// readLoop continuously reads pty output until the process exits or the
// pty is closed, forwarding each chunk on p.output. It then reaps the
// process via Wait, records the exit error, and signals completion via
// p.done. Exactly one readLoop runs per PTY, started by newPTY.
func (p *PTY) readLoop() {
	defer close(p.output)

	buf := make([]byte, readChunkSize)
readLoop:
	for {
		n, err := p.handle.Read(buf)
		if n > 0 {
			chunk := make([]byte, n)
			copy(chunk, buf[:n])
			select {
			case p.output <- chunk:
			case <-p.stop:
				break readLoop
			}
		}
		if err != nil {
			break
		}
	}

	waitErr := p.handle.Wait()
	p.mu.Lock()
	p.waitErr = waitErr
	p.mu.Unlock()
	close(p.done)
}
