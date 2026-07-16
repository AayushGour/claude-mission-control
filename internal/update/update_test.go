package update

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"sync"
	"testing"
	"time"

	"cmc/internal/config"
	"cmc/internal/store"

	"github.com/stretchr/testify/require"
)

// --- fakes: the injected githubClient/eventEmitter/clock boundaries, no
// real network call, no real Wails runtime, no real 24h wait
// (coding-standards.md Test framework: "no test should make a real network
// call"). Mirrors internal/reconcile's fakeChecker/fakeEmitter pattern. ---

// fakeGithubClient is a fake githubClient. Set rel/err to control what
// LatestRelease returns; calls counts every invocation, so throttling tests
// can assert the network boundary was never touched.
type fakeGithubClient struct {
	mu    sync.Mutex
	rel   githubRelease
	err   error
	calls int
}

func (f *fakeGithubClient) LatestRelease(_ context.Context) (githubRelease, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.calls++
	if f.err != nil {
		return githubRelease{}, f.err
	}
	return f.rel, nil
}

func (f *fakeGithubClient) callCount() int {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.calls
}

// fakeEmitter is a fake eventEmitter — required because the real
// runtime.EventsEmit calls log.Fatalf/os.Exit against a non-Wails context
// (see emitter.go's doc comment), which would kill the test binary
// outright, not just fail an assertion.
type fakeEmitter struct {
	mu     sync.Mutex
	events []emittedEvent
}

type emittedEvent struct {
	name string
	data []interface{}
}

func (f *fakeEmitter) Emit(_ context.Context, name string, data ...interface{}) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.events = append(f.events, emittedEvent{name: name, data: data})
}

func (f *fakeEmitter) snapshot() []emittedEvent {
	f.mu.Lock()
	defer f.mu.Unlock()
	out := make([]emittedEvent, len(f.events))
	copy(out, f.events)
	return out
}

func (f *fakeEmitter) countByName(name string) int {
	n := 0
	for _, e := range f.snapshot() {
		if e.name == name {
			n++
		}
	}
	return n
}

// --- test setup helpers ---

func openTestDB(t *testing.T) *sql.DB {
	t.Helper()
	dsn := fmt.Sprintf("file:%s?mode=memory&cache=private", t.Name())
	db, err := store.Open(dsn)
	require.NoError(t, err)
	t.Cleanup(func() { _ = db.Close() })
	return db
}

// fixedClock returns a now func() time.Time that always returns t.
func fixedClock(t time.Time) func() time.Time {
	return func() time.Time { return t }
}

func newTestChecker(t *testing.T, client githubClient, emit eventEmitter, now func() time.Time) (*Checker, *store.AppStateDAO) {
	t.Helper()
	dao := store.NewAppStateDAO(openTestDB(t))
	return newChecker(dao, client, emit, now), dao
}

// --- throttling ---

func TestCheck_NeverCheckedBefore_PerformsCheck(t *testing.T) {
	client := &fakeGithubClient{rel: githubRelease{TagName: "v0.1.0", HTMLURL: "https://example.com/v0.1.0"}}
	emitter := &fakeEmitter{}
	c, _ := newTestChecker(t, client, emitter, fixedClock(time.Now()))

	res, err := c.Check(context.Background())
	require.NoError(t, err)
	require.True(t, res.Checked)
	require.Equal(t, 1, client.callCount())
}

func TestCheck_CheckedRecently_SkipsNetworkCall(t *testing.T) {
	client := &fakeGithubClient{rel: githubRelease{TagName: "v9.9.9"}}
	emitter := &fakeEmitter{}
	now := time.Now()
	c, dao := newTestChecker(t, client, emitter, fixedClock(now))

	// Simulate a check attempted 1 hour ago — well within the 24h throttle
	// window.
	require.NoError(t, dao.Set(context.Background(), config.AppStateKeyUpdateLastChecked,
		fmt.Sprintf("%d", now.Add(-time.Hour).UnixMilli())))

	res, err := c.Check(context.Background())
	require.NoError(t, err)
	require.False(t, res.Checked, "should be throttled")
	require.Equal(t, 0, client.callCount(), "must not make a network call while throttled")
	require.Empty(t, emitter.snapshot())
}

func TestCheck_CheckedOverADayAgo_PerformsCheck(t *testing.T) {
	client := &fakeGithubClient{rel: githubRelease{TagName: "v0.1.0"}}
	emitter := &fakeEmitter{}
	now := time.Now()
	c, dao := newTestChecker(t, client, emitter, fixedClock(now))

	require.NoError(t, dao.Set(context.Background(), config.AppStateKeyUpdateLastChecked,
		fmt.Sprintf("%d", now.Add(-25*time.Hour).UnixMilli())))

	res, err := c.Check(context.Background())
	require.NoError(t, err)
	require.True(t, res.Checked)
	require.Equal(t, 1, client.callCount())
}

func TestCheck_RecordsLastCheckedTimestamp(t *testing.T) {
	client := &fakeGithubClient{rel: githubRelease{TagName: "v0.1.0"}}
	emitter := &fakeEmitter{}
	now := time.Now()
	c, dao := newTestChecker(t, client, emitter, fixedClock(now))

	_, err := c.Check(context.Background())
	require.NoError(t, err)

	got, err := dao.Get(context.Background(), config.AppStateKeyUpdateLastChecked)
	require.NoError(t, err)
	require.Equal(t, fmt.Sprintf("%d", now.UnixMilli()), got)
}

// --- version comparison ---

func TestCheck_NewerVersionAvailable_UpdateAvailableTrue(t *testing.T) {
	client := &fakeGithubClient{rel: githubRelease{TagName: "v9.9.9", HTMLURL: "https://example.com/releases/v9.9.9"}}
	emitter := &fakeEmitter{}
	c, _ := newTestChecker(t, client, emitter, fixedClock(time.Now()))

	res, err := c.Check(context.Background())
	require.NoError(t, err)
	require.True(t, res.Checked)
	require.True(t, res.UpdateAvailable)
	require.Equal(t, "9.9.9", res.LatestVersion)
}

func TestCheck_SameVersion_UpdateAvailableFalse(t *testing.T) {
	client := &fakeGithubClient{rel: githubRelease{TagName: "v" + config.AppVersion}}
	emitter := &fakeEmitter{}
	c, _ := newTestChecker(t, client, emitter, fixedClock(time.Now()))

	res, err := c.Check(context.Background())
	require.NoError(t, err)
	require.True(t, res.Checked)
	require.False(t, res.UpdateAvailable)
}

func TestCheck_OlderVersion_UpdateAvailableFalse(t *testing.T) {
	client := &fakeGithubClient{rel: githubRelease{TagName: "v0.0.1"}}
	emitter := &fakeEmitter{}
	c, _ := newTestChecker(t, client, emitter, fixedClock(time.Now()))

	res, err := c.Check(context.Background())
	require.NoError(t, err)
	require.True(t, res.Checked)
	require.False(t, res.UpdateAvailable)
}

func TestIsNewer(t *testing.T) {
	tests := []struct {
		latest, current string
		want            bool
	}{
		{"1.2.3", "1.2.2", true},
		{"2.0.0", "1.9.9", true},
		{"1.2.3", "1.2.3", false},
		{"1.2.2", "1.2.3", false},
		{"v1.2.3", "1.2.3", false},
		{"v1.3.0", "1.2.9", true},
		{"1.2", "1.2.0", false},
		{"1.2.3-beta.1", "1.2.3", false},
	}

	for _, tt := range tests {
		got, err := isNewer(tt.latest, tt.current)
		require.NoError(t, err)
		require.Equalf(t, tt.want, got, "isNewer(%q, %q)", tt.latest, tt.current)
	}
}

func TestIsNewer_InvalidVersion_ReturnsError(t *testing.T) {
	_, err := isNewer("not-a-version", "1.0.0")
	require.Error(t, err)
}

func TestNormalizeVersion(t *testing.T) {
	require.Equal(t, "1.2.3", normalizeVersion("v1.2.3"))
	require.Equal(t, "1.2.3", normalizeVersion("1.2.3"))
	require.Equal(t, "1.2.3", normalizeVersion("  v1.2.3  "))
}

// --- event emission ---

func TestCheck_NewerVersionAvailable_EmitsEventWithPayload(t *testing.T) {
	client := &fakeGithubClient{rel: githubRelease{TagName: "v9.9.9", HTMLURL: "https://example.com/releases/v9.9.9"}}
	emitter := &fakeEmitter{}
	c, _ := newTestChecker(t, client, emitter, fixedClock(time.Now()))

	_, err := c.Check(context.Background())
	require.NoError(t, err)

	require.Equal(t, 1, emitter.countByName(config.EventUpdateAvailable))
	events := emitter.snapshot()
	require.Len(t, events, 1)
	require.Equal(t, config.EventUpdateAvailable, events[0].name)
	require.Len(t, events[0].data, 1)

	payload, ok := events[0].data[0].(UpdateAvailableDTO)
	require.True(t, ok, "payload should be an UpdateAvailableDTO")
	require.Equal(t, config.AppVersion, payload.CurrentVersion)
	require.Equal(t, "9.9.9", payload.LatestVersion)
	require.Equal(t, "https://example.com/releases/v9.9.9", payload.ReleaseURL)
}

func TestCheck_NoNewerVersion_DoesNotEmitEvent(t *testing.T) {
	client := &fakeGithubClient{rel: githubRelease{TagName: "v" + config.AppVersion}}
	emitter := &fakeEmitter{}
	c, _ := newTestChecker(t, client, emitter, fixedClock(time.Now()))

	_, err := c.Check(context.Background())
	require.NoError(t, err)
	require.Empty(t, emitter.snapshot())
}

// --- network failure: log and skip, never crash ---

func TestCheck_NetworkFailure_ReturnsErrorNoEventNoPanic(t *testing.T) {
	client := &fakeGithubClient{err: errors.New("connection refused")}
	emitter := &fakeEmitter{}
	c, _ := newTestChecker(t, client, emitter, fixedClock(time.Now()))

	require.NotPanics(t, func() {
		_, err := c.Check(context.Background())
		require.Error(t, err)
	})
	require.Empty(t, emitter.snapshot())
}

func TestCheck_NetworkFailure_StillRecordsAttempt(t *testing.T) {
	// A persistent network failure must not retry on every subsequent
	// startup within the same throttle window — the attempt is still
	// recorded even though the check itself failed.
	client := &fakeGithubClient{err: errors.New("timeout")}
	emitter := &fakeEmitter{}
	now := time.Now()
	c, dao := newTestChecker(t, client, emitter, fixedClock(now))

	_, err := c.Check(context.Background())
	require.Error(t, err)

	got, err := dao.Get(context.Background(), config.AppStateKeyUpdateLastChecked)
	require.NoError(t, err)
	require.Equal(t, fmt.Sprintf("%d", now.UnixMilli()), got)
}

// --- RunInBackground: runs asynchronously, never crashes the process ---

func TestRunInBackground_NewerVersion_EmitsEvent(t *testing.T) {
	client := &fakeGithubClient{rel: githubRelease{TagName: "v9.9.9"}}
	emitter := &fakeEmitter{}
	c, _ := newTestChecker(t, client, emitter, fixedClock(time.Now()))

	c.RunInBackground(context.Background())

	require.Eventually(t, func() bool {
		return emitter.countByName(config.EventUpdateAvailable) == 1
	}, 2*time.Second, time.Millisecond, "background check did not complete")
}

func TestRunInBackground_NetworkFailure_DoesNotCrash(t *testing.T) {
	client := &fakeGithubClient{err: errors.New("connection refused")}
	emitter := &fakeEmitter{}
	c, _ := newTestChecker(t, client, emitter, fixedClock(time.Now()))

	require.NotPanics(t, func() {
		c.RunInBackground(context.Background())
		require.Eventually(t, func() bool {
			return client.callCount() == 1
		}, 2*time.Second, time.Millisecond, "background check did not complete")
	})
	require.Empty(t, emitter.snapshot())
}
