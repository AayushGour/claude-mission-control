-- 0002_views_groups.sql — Phase 2 Views/Groups persistence (D25, T24).
--
-- session_key choice (group_members.session_key, NOT sessions.id): a
-- Session row's id is a fresh UUID generated on every launch
-- (store.SessionDAO.Create, D12) — so a session that crashes/is closed and
-- relaunched in the same folder gets a brand-new id, which would silently
-- orphan any custom-group membership tied to the old id the moment that
-- happened. Custom groups are a durable user organization decision ("I
-- keep my three backend sessions in one group"), not a liveness-scoped one
-- (unlike D7/D8's pid+process_create_time identity, which is deliberately
-- liveness-scoped and MUST change across restarts). Resolved: session_key
-- = the session's folder_path (cwd) — the same natural "which session is
-- this, conceptually" identity already used by the default folder-based
-- grouping (D17's groupSessionsByFolder) and half of D8's discovery
-- identity (Cwd()+CreateTime(), minus the volatile CreateTime component —
-- dropping exactly that piece is what makes the key durable across
-- relaunches instead of liveness-scoped). Known, accepted tradeoff: two
-- concurrent sessions in the identical folder cannot be distinguished by
-- this key and are treated as the same custom-group member; this mirrors
-- the same limitation the folder-grouping default already has, not a new
-- one introduced here.

CREATE TABLE IF NOT EXISTS views (
    id            TEXT PRIMARY KEY,
    name          TEXT NOT NULL,
    position      INTEGER NOT NULL DEFAULT 0,
    grouping_mode TEXT NOT NULL DEFAULT 'folder',
    sort_mode     TEXT NOT NULL DEFAULT 'recent',
    -- filters_json/layout_json: opaque JSON blobs, store never interprets
    -- them (same "schemaless blob" convention as app_state, D12 point 3).
    -- layout_json is the react-grid-layout layout-array blob, written ONCE
    -- per drag/resize gesture end (D24 commit-on-drag-end), never a
    -- per-frame write.
    filters_json  TEXT NOT NULL DEFAULT '{}',
    layout_json   TEXT NOT NULL DEFAULT '[]'
);

CREATE INDEX IF NOT EXISTS idx_views_position ON views(position);

CREATE TABLE IF NOT EXISTS groups (
    id        TEXT PRIMARY KEY,
    view_id   TEXT NOT NULL REFERENCES views(id) ON DELETE CASCADE,
    -- Only meaningful for grouping_mode='custom' (design.md §8.2). Derived
    -- groupings (folder/repository/profile/branch/status) are computed
    -- client-side (D25) and never get a row here — only their
    -- collapse/order UI-state would, which Phase 2 keeps in-memory-only
    -- for the running session (D25 point 2), so this table is
    -- custom-groups-only for now.
    name      TEXT NOT NULL,
    position  INTEGER NOT NULL DEFAULT 0,
    collapsed INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_groups_view_id ON groups(view_id);

CREATE TABLE IF NOT EXISTS group_members (
    group_id    TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    session_key TEXT NOT NULL,
    PRIMARY KEY (group_id, session_key)
);

CREATE INDEX IF NOT EXISTS idx_group_members_session_key ON group_members(session_key);

-- Seed the default "All Sessions" View on first run. This INSERT lives
-- inside the migration itself, not a separate seed step in store.Open,
-- because the migration mechanism (D12) already guarantees "runs exactly
-- once, ever, per database" via schema_migrations — reusing that
-- guarantee is simpler and more consistent than adding a second
-- has-this-already-run check elsewhere in store.Open. id/name must match
-- internal/config.DefaultViewID/DefaultViewName exactly (kept in lockstep
-- manually since a .sql migration file can't import Go constants — same
-- cross-language literal-duplication pattern already accepted in D21).
INSERT INTO views (id, name, position, grouping_mode, sort_mode, filters_json, layout_json)
VALUES ('default', 'All Sessions', 0, 'folder', 'recent', '{}', '[]');
