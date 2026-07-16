package pty

import (
	"errors"
	"io"
	"sync"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

// testTimeout bounds every channel-wait in this file so a bug that
// deadlocks the read loop fails the test instead of hanging CI forever.
const testTimeout = 2 * time.Second

// --- fakes: the injected exec boundary, no real process/claude binary ---

// fakeHandle is a fake ptyHandle. Tests push "process output" onto
// readCh, and Close() closes it (mirroring a real pty's Read returning
// io.EOF once the master fd is torn down).
type fakeHandle struct {
	mu sync.Mutex

	readCh        chan []byte
	closeReadOnce sync.Once

	written  [][]byte
	writeErr error

	resizes   []resizeCall
	resizeErr error

	waitErr    error
	waitCalled bool

	closed   bool
	closeErr error

	pid int
}

type resizeCall struct{ cols, rows int }

func newFakeHandle() *fakeHandle {
	return &fakeHandle{readCh: make(chan []byte, 16)}
}

func (f *fakeHandle) Read(p []byte) (int, error) {
	chunk, ok := <-f.readCh
	if !ok {
		return 0, io.EOF
	}
	n := copy(p, chunk)
	return n, nil
}

func (f *fakeHandle) Write(p []byte) (int, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.writeErr != nil {
		return 0, f.writeErr
	}
	cp := append([]byte(nil), p...)
	f.written = append(f.written, cp)
	return len(p), nil
}

func (f *fakeHandle) Resize(cols, rows int) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.resizes = append(f.resizes, resizeCall{cols, rows})
	return f.resizeErr
}

func (f *fakeHandle) Pid() int {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.pid
}

func (f *fakeHandle) Wait() error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.waitCalled = true
	return f.waitErr
}

func (f *fakeHandle) Close() error {
	f.mu.Lock()
	f.closed = true
	f.mu.Unlock()
	f.simulateExit()
	return f.closeErr
}

// simulateExit mimics the child process exiting on its own: the read
// side reaches EOF. Safe to call more than once, and safe to call both
// from a test (simulating an unprompted exit) and from Close (the
// normal teardown path) without double-closing readCh.
func (f *fakeHandle) simulateExit() {
	f.closeReadOnce.Do(func() { close(f.readCh) })
}

func (f *fakeHandle) snapshotWritten() [][]byte {
	f.mu.Lock()
	defer f.mu.Unlock()
	out := make([][]byte, len(f.written))
	copy(out, f.written)
	return out
}

func (f *fakeHandle) snapshotResizes() []resizeCall {
	f.mu.Lock()
	defer f.mu.Unlock()
	out := make([]resizeCall, len(f.resizes))
	copy(out, f.resizes)
	return out
}

// fakeStarter is a fake ptyStarter. It records what it was asked to
// start and returns a preconfigured handle (or error), never touching a
// real process.
type fakeStarter struct {
	handle ptyHandle
	err    error

	gotName string
	gotArgs []string
	gotDir  string
}

func (s *fakeStarter) Start(name string, args []string, dir string) (ptyHandle, error) {
	s.gotName, s.gotArgs, s.gotDir = name, args, dir
	if s.err != nil {
		return nil, s.err
	}
	return s.handle, nil
}

// --- tests ---

func TestNewPTY_StartsClaudeInGivenDir(t *testing.T) {
	starter := &fakeStarter{handle: newFakeHandle()}

	p, err := newPTY(starter, "/some/session/dir")
	require.NoError(t, err)
	t.Cleanup(func() { _ = p.Close() })

	require.Equal(t, claudeBinary, starter.gotName)
	require.Nil(t, starter.gotArgs)
	require.Equal(t, "/some/session/dir", starter.gotDir)
}

func TestNewPTY_PropagatesStartError(t *testing.T) {
	boom := errors.New("boom")
	starter := &fakeStarter{err: boom}

	p, err := newPTY(starter, "/tmp")
	require.Nil(t, p)
	require.Error(t, err)
	require.ErrorIs(t, err, boom)
}

func TestPTY_OutputStreamsData(t *testing.T) {
	h := newFakeHandle()
	p, err := newPTY(&fakeStarter{handle: h}, "/tmp")
	require.NoError(t, err)
	t.Cleanup(func() { _ = p.Close() })

	h.readCh <- []byte("hello")
	h.readCh <- []byte(" world")

	require.Equal(t, "hello", string(mustRecv(t, p.Output())))
	require.Equal(t, " world", string(mustRecv(t, p.Output())))
}

func TestPTY_Write_ForwardsToHandle(t *testing.T) {
	h := newFakeHandle()
	p, err := newPTY(&fakeStarter{handle: h}, "/tmp")
	require.NoError(t, err)
	t.Cleanup(func() { _ = p.Close() })

	n, err := p.Write([]byte("ls -la\n"))
	require.NoError(t, err)
	require.Equal(t, len("ls -la\n"), n)

	written := h.snapshotWritten()
	require.Len(t, written, 1)
	require.Equal(t, "ls -la\n", string(written[0]))
}

func TestPTY_Write_AfterCloseReturnsErrClosed(t *testing.T) {
	h := newFakeHandle()
	p, err := newPTY(&fakeStarter{handle: h}, "/tmp")
	require.NoError(t, err)

	require.NoError(t, p.Close())

	_, err = p.Write([]byte("x"))
	require.ErrorIs(t, err, ErrClosed)
}

func TestPTY_Pid_ForwardsFromHandle(t *testing.T) {
	h := newFakeHandle()
	h.pid = 4242
	p, err := newPTY(&fakeStarter{handle: h}, "/tmp")
	require.NoError(t, err)
	t.Cleanup(func() { _ = p.Close() })

	require.Equal(t, int32(4242), p.Pid())
}

func TestPTY_Resize_ForwardsToHandle(t *testing.T) {
	h := newFakeHandle()
	p, err := newPTY(&fakeStarter{handle: h}, "/tmp")
	require.NoError(t, err)
	t.Cleanup(func() { _ = p.Close() })

	require.NoError(t, p.Resize(120, 40))

	resizes := h.snapshotResizes()
	require.Equal(t, []resizeCall{{cols: 120, rows: 40}}, resizes)
}

func TestPTY_Resize_PropagatesHandleError(t *testing.T) {
	h := newFakeHandle()
	h.resizeErr = errors.New("resize failed")
	p, err := newPTY(&fakeStarter{handle: h}, "/tmp")
	require.NoError(t, err)
	t.Cleanup(func() { _ = p.Close() })

	err = p.Resize(80, 24)
	require.Error(t, err)
	require.ErrorIs(t, err, h.resizeErr)
}

func TestPTY_Resize_AfterCloseReturnsErrClosed(t *testing.T) {
	h := newFakeHandle()
	p, err := newPTY(&fakeStarter{handle: h}, "/tmp")
	require.NoError(t, err)

	require.NoError(t, p.Close())

	require.ErrorIs(t, p.Resize(80, 24), ErrClosed)
}

func TestPTY_Close_IsIdempotent(t *testing.T) {
	h := newFakeHandle()
	p, err := newPTY(&fakeStarter{handle: h}, "/tmp")
	require.NoError(t, err)

	require.NoError(t, p.Close())
	require.NoError(t, p.Close()) // second call must not panic or hang
}

func TestPTY_Close_ClosesOutputAndDoneChannels(t *testing.T) {
	h := newFakeHandle()
	p, err := newPTY(&fakeStarter{handle: h}, "/tmp")
	require.NoError(t, err)

	require.NoError(t, p.Close())

	select {
	case _, ok := <-p.Output():
		require.False(t, ok, "Output() channel should be closed after Close")
	case <-time.After(testTimeout):
		t.Fatal("timed out waiting for Output() to close")
	}

	select {
	case <-p.Done():
	case <-time.After(testTimeout):
		t.Fatal("timed out waiting for Done() to close")
	}
}

func TestPTY_Close_WhenOutputBufferIsFull_DoesNotDeadlock(t *testing.T) {
	h := newFakeHandle()
	p, err := newPTY(&fakeStarter{handle: h}, "/tmp")
	require.NoError(t, err)

	// Flood past the output buffer without draining Output(), so the
	// read loop parks trying to send. Close must still return promptly
	// (see PTY.stop) instead of hanging on <-p.done forever.
	for i := 0; i < outputBufferSize+4; i++ {
		select {
		case h.readCh <- []byte("x"):
		default:
			// buffered channel full; fine, read loop will drain some
		}
	}

	closeDone := make(chan error, 1)
	go func() { closeDone <- p.Close() }()

	select {
	case err := <-closeDone:
		require.NoError(t, err)
	case <-time.After(testTimeout):
		t.Fatal("Close deadlocked while output buffer was full and undrained")
	}
}

func TestPTY_ProcessExitWithoutExplicitClose_ClosesDoneAndRecordsErr(t *testing.T) {
	h := newFakeHandle()
	exitErr := errors.New("exit status 1")
	h.waitErr = exitErr

	p, err := newPTY(&fakeStarter{handle: h}, "/tmp")
	require.NoError(t, err)
	t.Cleanup(func() { _ = p.Close() })

	// Simulate the child process exiting on its own: the pty's read
	// side reaches EOF without anyone calling PTY.Close().
	h.simulateExit()

	select {
	case <-p.Done():
	case <-time.After(testTimeout):
		t.Fatal("timed out waiting for Done() after simulated process exit")
	}

	require.ErrorIs(t, p.Err(), exitErr)
}

func mustRecv(t *testing.T, ch <-chan []byte) []byte {
	t.Helper()
	select {
	case v := <-ch:
		return v
	case <-time.After(testTimeout):
		t.Fatal("timed out waiting for value on channel")
		return nil
	}
}
