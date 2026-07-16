import { describe, expect, it } from 'vitest'
import {
  applyViewFilters,
  countActiveFilters,
  EMPTY_VIEW_FILTERS,
  parseViewFilters,
  serializeViewFilters,
  type ViewFilters,
} from './filterSessions'
import type { SessionDTO } from '../../lib/ipc'

const base: SessionDTO = {
  id: 'id',
  title: 'title',
  folderPath: '/dev/cmc-backend',
  repo: 'cmc-backend',
  profile: 'work',
  launchTime: 0,
  status: 'running',
  contextCurrent: 0,
  contextMax: 100,
  branch: 'main',
  notificationState: '',
}

function session(overrides: Partial<SessionDTO>): SessionDTO {
  return { ...base, ...overrides }
}

describe('parseViewFilters', () => {
  it('returns EMPTY_VIEW_FILTERS for an empty string', () => {
    expect(parseViewFilters('')).toEqual(EMPTY_VIEW_FILTERS)
  })

  it('returns EMPTY_VIEW_FILTERS for malformed JSON, never throws', () => {
    expect(() => parseViewFilters('{not json')).not.toThrow()
    expect(parseViewFilters('{not json')).toEqual(EMPTY_VIEW_FILTERS)
  })

  it('parses a valid filters blob', () => {
    const filters: ViewFilters = { status: ['running'], profile: ['work'], folder: 'backend', branch: 'main' }
    expect(parseViewFilters(serializeViewFilters(filters))).toEqual(filters)
  })

  it('degrades individual malformed fields to their empty default rather than failing the whole blob', () => {
    expect(parseViewFilters(JSON.stringify({ status: 'not-an-array', folder: 42 }))).toEqual(
      EMPTY_VIEW_FILTERS,
    )
  })
})

describe('countActiveFilters', () => {
  it('is 0 for no filters', () => {
    expect(countActiveFilters(EMPTY_VIEW_FILTERS)).toBe(0)
  })

  it('counts each non-empty dimension once, not per-value', () => {
    expect(
      countActiveFilters({ status: ['running', 'crashed'], profile: ['work'], folder: '', branch: '' }),
    ).toBe(2)
  })

  it('ignores whitespace-only text filters', () => {
    expect(countActiveFilters({ status: [], profile: [], folder: '   ', branch: '' })).toBe(0)
  })
})

describe('applyViewFilters', () => {
  it('matches every session when no filters are set (documented deviation from a literal reading of §7.2)', () => {
    const sessions = [session({ id: '1' }), session({ id: '2', status: 'crashed' })]
    expect(applyViewFilters(sessions, EMPTY_VIEW_FILTERS)).toEqual(sessions)
  })

  it('filters by status (OR within the dimension)', () => {
    const sessions = [
      session({ id: '1', status: 'running' }),
      session({ id: '2', status: 'crashed' }),
      session({ id: '3', status: 'finished' }),
    ]
    const result = applyViewFilters(sessions, {
      ...EMPTY_VIEW_FILTERS,
      status: ['running', 'crashed'],
    })
    expect(result.map((s) => s.id)).toEqual(['1', '2'])
  })

  it('filters by profile', () => {
    const sessions = [session({ id: '1', profile: 'work' }), session({ id: '2', profile: 'personal' })]
    const result = applyViewFilters(sessions, { ...EMPTY_VIEW_FILTERS, profile: ['personal'] })
    expect(result.map((s) => s.id)).toEqual(['2'])
  })

  it('filters by folder substring, case-insensitive', () => {
    const sessions = [
      session({ id: '1', folderPath: '/dev/cmc-Backend' }),
      session({ id: '2', folderPath: '/dev/other' }),
    ]
    const result = applyViewFilters(sessions, { ...EMPTY_VIEW_FILTERS, folder: 'backend' })
    expect(result.map((s) => s.id)).toEqual(['1'])
  })

  it('filters by branch substring', () => {
    const sessions = [session({ id: '1', branch: 'feature/auth' }), session({ id: '2', branch: 'main' })]
    const result = applyViewFilters(sessions, { ...EMPTY_VIEW_FILTERS, branch: 'feature' })
    expect(result.map((s) => s.id)).toEqual(['1'])
  })

  it('combines dimensions with AND', () => {
    const sessions = [
      session({ id: '1', status: 'running', profile: 'work' }),
      session({ id: '2', status: 'running', profile: 'personal' }),
      session({ id: '3', status: 'crashed', profile: 'work' }),
    ]
    const result = applyViewFilters(sessions, {
      ...EMPTY_VIEW_FILTERS,
      status: ['running'],
      profile: ['work'],
    })
    expect(result.map((s) => s.id)).toEqual(['1'])
  })
})
