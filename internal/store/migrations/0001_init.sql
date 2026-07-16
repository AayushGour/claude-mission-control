-- 0001_init.sql — initial schema for CMC's SQLite store.
--
-- Timestamps are stored as INTEGER unix-millisecond values (not SQLite's
-- TEXT datetime) so they compare/sort natively and round-trip exactly
-- through Go's time.Time.UnixMilli()/time.UnixMilli(); this also matches
-- gopsutil's Process.CreateTime(), which already returns unix-ms — no
-- unit conversion needed when comparing a live process's create time
-- against the persisted process_create_time for D7 crash reconciliation.

CREATE TABLE IF NOT EXISTS sessions (
    id                  TEXT PRIMARY KEY,
    title               TEXT NOT NULL DEFAULT '',
    folder_path         TEXT NOT NULL,
    repo                TEXT NOT NULL DEFAULT '',
    profile             TEXT NOT NULL DEFAULT '',
    launch_time         INTEGER NOT NULL,
    -- pid/process_create_time: 0 means "not yet known" (e.g. a session
    -- record created before the PTY process is actually spawned). Once
    -- set they are the D7 reconciliation identity pair: a persisted
    -- status='running' session is only treated as still-alive on restart
    -- if a live process with this exact (pid, process_create_time) pair
    -- exists, guarding against PID reuse.
    pid                 INTEGER NOT NULL DEFAULT 0,
    process_create_time INTEGER NOT NULL DEFAULT 0,
    cwd                 TEXT NOT NULL DEFAULT '',
    status              TEXT NOT NULL,
    context_current     INTEGER NOT NULL DEFAULT 0,
    context_max         INTEGER NOT NULL DEFAULT 0,
    branch              TEXT NOT NULL DEFAULT '',
    notification_state  TEXT NOT NULL DEFAULT '',
    -- last_heartbeat is nullable: distinct from "heartbeated at time 0",
    -- a session that has never heartbeated has no last_heartbeat at all.
    last_heartbeat      INTEGER
);

CREATE INDEX IF NOT EXISTS idx_sessions_status ON sessions(status);

CREATE TABLE IF NOT EXISTS profiles (
    -- config_path is the natural key (a profile is identified by its
    -- CLAUDE_CONFIG_DIR, D8) — no surrogate id needed.
    config_path  TEXT PRIMARY KEY,
    name         TEXT NOT NULL,
    auth_status  TEXT NOT NULL DEFAULT '',
    usage_limits TEXT NOT NULL DEFAULT '',
    -- reset_time nullable: not every profile has a known usage-limit
    -- reset time (e.g. before the first usage fetch).
    reset_time   INTEGER
);

-- Simple key-value store for window state / recent projects / prefs
-- (§14). Deliberately schemaless so later phases can add new keys
-- without a breaking migration; values are opaque JSON blobs the caller
-- owns (see internal/config's AppStateKey* constants for the known
-- Phase 1 keys) — store never interprets them.
CREATE TABLE IF NOT EXISTS app_state (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL DEFAULT ''
);
