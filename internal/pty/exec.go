package pty

import (
	"fmt"

	gopty "github.com/aymanbagabas/go-pty"
)

// claudeStarter is the production ptyStarter, backed by the real
// aymanbagabas/go-pty library. This is the only file in the package that
// touches gopty or spawns a real OS process — the exec boundary required
// by coding-standards.md's Test framework section. Tests use a fake
// ptyStarter instead (see pty_test.go).
type claudeStarter struct{}

// Start opens a real pseudo-terminal and starts name/args inside it with
// dir as the working directory.
func (claudeStarter) Start(name string, args []string, dir string) (ptyHandle, error) {
	p, err := gopty.New()
	if err != nil {
		return nil, fmt.Errorf("opening pty: %w", err)
	}

	cmd := p.Command(name, args...)
	cmd.Dir = dir

	if err := cmd.Start(); err != nil {
		_ = p.Close()
		return nil, fmt.Errorf("starting %s: %w", name, err)
	}

	return &claudeProcess{pty: p, cmd: cmd}, nil
}

// claudeProcess adapts a gopty.Pty + gopty.Cmd pair (the real go-pty
// types) to the package-internal ptyHandle interface.
type claudeProcess struct {
	pty gopty.Pty
	cmd *gopty.Cmd
}

func (c *claudeProcess) Read(p []byte) (int, error)  { return c.pty.Read(p) }
func (c *claudeProcess) Write(p []byte) (int, error) { return c.pty.Write(p) }

func (c *claudeProcess) Resize(cols, rows int) error {
	return c.pty.Resize(cols, rows)
}

func (c *claudeProcess) Wait() error {
	return c.cmd.Wait()
}

func (c *claudeProcess) Pid() int {
	if c.cmd.Process == nil {
		return 0
	}
	return c.cmd.Process.Pid
}

// Close tears down the pty and the process running inside it.
//
// Known upstream limitation (project-context D3): on Windows, go-pty's
// ConPty-backed implementation has an open bug where a process spawned
// under the pty does not always reliably terminate when the pty is
// closed/canceled — child processes can be left running. Closing the pty
// (below) is the documented teardown path; on Unix it closes the master
// fd, and the kernel delivers SIGHUP to the controlling process group,
// which reliably terminates the foreground process. Windows has no
// equivalent OS-level guarantee. As a mitigation (not a fix — the
// underlying bug lives in go-pty/ConPty) we also best-effort kill the
// directly-tracked child process; we deliberately do NOT attempt a more
// invasive workaround (e.g. manual process-tree walking/job-object
// assignment) here, since a fragile reimplementation of process-tree
// cleanup in this wrapper would be worse than the known, documented gap.
func (c *claudeProcess) Close() error {
	if c.cmd.Process != nil {
		_ = c.cmd.Process.Kill() // best-effort; process may have already exited
	}
	if err := c.pty.Close(); err != nil {
		return fmt.Errorf("closing pty: %w", err)
	}
	return nil
}
