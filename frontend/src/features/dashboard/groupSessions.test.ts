import { describe, expect, it } from 'vitest'
import {
  groupSessions,
  groupSessionsByBranch,
  groupSessionsByCustom,
  groupSessionsByFolder,
  groupSessionsByProfile,
  groupSessionsByRepository,
  groupSessionsByStatus,
  sessionGroupKey,
  sortSessionsWithinGroup,
} from './groupSessions'
import type { GroupDTO, SessionDTO } from '../../lib/ipc'
import { UNGROUPED_LABEL } from './constants'

const base: SessionDTO = {
  id: 'id',
  title: 'title',
  folderPath: '',
  repo: '',
  profile: '',
  launchTime: 0,
  status: 'running',
  contextCurrent: 0,
  contextMax: 100,
  branch: '',
  notificationState: '',
}

function session(overrides: Partial<SessionDTO>): SessionDTO {
  return { ...base, ...overrides }
}

describe('groupSessionsByFolder', () => {
  it('groups sessions with the same folder path together', () => {
    const groups = groupSessionsByFolder([
      session({ id: '1', folderPath: '/dev/cmc-backend' }),
      session({ id: '2', folderPath: '/dev/cmc-backend' }),
      session({ id: '3', folderPath: '/dev/side-project' }),
    ])

    expect(groups).toHaveLength(2)
    expect(groups[0]).toMatchObject({ label: 'cmc-backend/' })
    expect(groups[0].sessions.map((s) => s.id)).toEqual(['1', '2'])
    expect(groups[1]).toMatchObject({ label: 'side-project/' })
  })

  it('sorts groups alphabetically by label', () => {
    const groups = groupSessionsByFolder([
      session({ id: '1', folderPath: '/dev/zeta' }),
      session({ id: '2', folderPath: '/dev/alpha' }),
    ])

    expect(groups.map((g) => g.label)).toEqual(['alpha/', 'zeta/'])
  })

  it('buckets sessions with no folder path under UNGROUPED_LABEL, sorted last', () => {
    const groups = groupSessionsByFolder([
      session({ id: '1', folderPath: '' }),
      session({ id: '2', folderPath: '/dev/alpha' }),
    ])

    expect(groups.map((g) => g.label)).toEqual(['alpha/', UNGROUPED_LABEL])
  })

  it('returns an empty array for an empty session list', () => {
    expect(groupSessionsByFolder([])).toEqual([])
  })
})

describe('groupSessionsByRepository', () => {
  it('groups by repo, distinct from folder', () => {
    const groups = groupSessionsByRepository([
      session({ id: '1', repo: 'cmc-backend', folderPath: '/dev/cmc-backend/apps/api' }),
      session({ id: '2', repo: 'cmc-backend', folderPath: '/dev/cmc-backend/apps/web' }),
      session({ id: '3', repo: '', folderPath: '/dev/scratch' }),
    ])

    expect(groups.map((g) => g.label)).toEqual(['cmc-backend', UNGROUPED_LABEL])
    expect(groups[0].sessions.map((s) => s.id)).toEqual(['1', '2'])
    expect(groups[1].isUngrouped).toBe(true)
  })
})

describe('groupSessionsByProfile', () => {
  it('groups by profile, alphabetical, ungrouped-last for missing profile', () => {
    const groups = groupSessionsByProfile([
      session({ id: '1', profile: 'work' }),
      session({ id: '2', profile: 'personal' }),
      session({ id: '3', profile: '' }),
    ])

    expect(groups.map((g) => g.label)).toEqual(['personal', 'work', UNGROUPED_LABEL])
  })
})

describe('groupSessionsByBranch', () => {
  it('groups by branch, non-repo folders fall into Ungrouped', () => {
    const groups = groupSessionsByBranch([
      session({ id: '1', branch: 'main' }),
      session({ id: '2', branch: '' }),
    ])

    expect(groups.map((g) => g.label)).toEqual(['main', UNGROUPED_LABEL])
  })
})

describe('groupSessionsByStatus', () => {
  it('orders groups by urgency, not alphabetically', () => {
    const groups = groupSessionsByStatus([
      session({ id: '1', status: 'finished' }),
      session({ id: '2', status: 'running' }),
      session({ id: '3', status: 'crashed' }),
      session({ id: '4', status: 'needs-input' }),
      session({ id: '5', status: 'just-launched' }),
    ])

    expect(groups.map((g) => g.label)).toEqual([
      'Needs Input',
      'Crashed',
      'Just Launched',
      'Running',
      'Finished',
    ])
  })

  it('has no Ungrouped bucket (every session has a known status)', () => {
    const groups = groupSessionsByStatus([session({ id: '1', status: 'running' })])
    expect(groups.every((g) => !g.isUngrouped)).toBe(true)
  })
})

describe('groupSessionsByCustom', () => {
  const groupA: GroupDTO = {
    id: 'group-a',
    viewId: 'view-1',
    name: 'Group A',
    position: 0,
    collapsed: false,
    members: ['/dev/one'],
  }
  const groupB: GroupDTO = {
    id: 'group-b',
    viewId: 'view-1',
    name: 'Group B',
    position: 1,
    collapsed: true,
    members: [],
  }

  it('assigns sessions to their custom group by folderPath (session_key, D26)', () => {
    const groups = groupSessionsByCustom(
      [session({ id: '1', folderPath: '/dev/one' }), session({ id: '2', folderPath: '/dev/two' })],
      [groupA, groupB],
    )

    expect(groups).toHaveLength(3) // Group A, Group B, Ungrouped
    expect(groups[0]).toMatchObject({ label: 'Group A', groupId: 'group-a', collapsed: false })
    expect(groups[0].sessions.map((s) => s.id)).toEqual(['1'])
    expect(groups[1]).toMatchObject({ label: 'Group B', groupId: 'group-b', collapsed: true })
    expect(groups[1].sessions).toEqual([])
    expect(groups[2]).toMatchObject({ label: UNGROUPED_LABEL, isUngrouped: true })
    expect(groups[2].sessions.map((s) => s.id)).toEqual(['2'])
  })

  it('renders an implicit Ungrouped bucket even with zero custom groups', () => {
    const groups = groupSessionsByCustom([session({ id: '1' })], [])
    expect(groups).toHaveLength(1)
    expect(groups[0].isUngrouped).toBe(true)
  })
})

describe('groupSessions (dispatcher)', () => {
  it('routes to the folder grouping by default and for "folder"', () => {
    const sessions = [session({ id: '1', folderPath: '/dev/alpha' })]
    expect(groupSessions(sessions, 'folder')).toEqual(groupSessionsByFolder(sessions))
  })

  it('routes "status" to groupSessionsByStatus', () => {
    const sessions = [session({ id: '1', status: 'crashed' })]
    expect(groupSessions(sessions, 'status')).toEqual(groupSessionsByStatus(sessions))
  })

  it('routes "custom" to groupSessionsByCustom with the given groups', () => {
    const sessions = [session({ id: '1', folderPath: '/dev/one' })]
    const groups = [groupA()]
    expect(groupSessions(sessions, 'custom', groups)).toEqual(groupSessionsByCustom(sessions, groups))
  })

  function groupA(): GroupDTO {
    return { id: 'g1', viewId: 'view-1', name: 'G1', position: 0, collapsed: false, members: [] }
  }
})

describe('sessionGroupKey', () => {
  it('uses the real groupId for custom groups', () => {
    const group = { label: 'Group A', sessions: [], groupId: 'group-a', collapsed: false }
    expect(sessionGroupKey('custom', group)).toBe('custom:group-a')
  })

  it('uses <mode>:<label> for derived groups', () => {
    const group = { label: 'cmc-backend/', sessions: [], collapsed: false }
    expect(sessionGroupKey('folder', group)).toBe('folder:cmc-backend/')
  })
})

describe('sortSessionsWithinGroup', () => {
  const sessions = [
    session({ id: '1', title: 'Zeta task', launchTime: 100, status: 'running' }),
    session({ id: '2', title: 'Alpha task', launchTime: 300, status: 'crashed' }),
    session({ id: '3', title: 'Mid task', launchTime: 200, status: 'needs-input' }),
  ]

  it('recent: newest launchTime first (default)', () => {
    expect(sortSessionsWithinGroup(sessions, 'recent').map((s) => s.id)).toEqual(['2', '3', '1'])
  })

  it('name: alphabetical by title', () => {
    expect(sortSessionsWithinGroup(sessions, 'name').map((s) => s.id)).toEqual(['2', '3', '1'])
  })

  it('status: urgency order (needs-input, crashed, ... )', () => {
    expect(sortSessionsWithinGroup(sessions, 'status').map((s) => s.id)).toEqual(['3', '2', '1'])
  })

  it('duration: longest-running (earliest launchTime) first', () => {
    expect(sortSessionsWithinGroup(sessions, 'duration').map((s) => s.id)).toEqual(['1', '3', '2'])
  })

  it('does not mutate the input array', () => {
    const copy = [...sessions]
    sortSessionsWithinGroup(sessions, 'name')
    expect(sessions).toEqual(copy)
  })
})
