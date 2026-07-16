import { describe, it, expect } from 'vitest'
import { buildVisibleRows, isFocusableRow, type DirState } from './fileTree'
import type { DirEntryDTO } from '../../lib/ipc'

const ROOT = '/repo'

function loaded(entries: DirEntryDTO[]): DirState {
  return { status: 'loaded', entries, watching: true, paused: false }
}

function entry(overrides: Partial<DirEntryDTO> & { name: string; isDir: boolean }): DirEntryDTO {
  return {
    path: `${ROOT}/${overrides.name}`,
    gitStatus: undefined,
    hasChangedDescendant: false,
    ...overrides,
  }
}

describe('buildVisibleRows', () => {
  it('renders only root-level rows when nothing is expanded', () => {
    const tree = new Map<string, DirState>([
      [
        ROOT,
        loaded([entry({ name: 'src', isDir: true }), entry({ name: 'index.ts', isDir: false })]),
      ],
      [
        `${ROOT}/src`,
        loaded([entry({ name: 'nested.ts', isDir: false, path: `${ROOT}/src/nested.ts` })]),
      ],
    ])

    const rows = buildVisibleRows({
      rootPath: ROOT,
      tree,
      expandedPaths: new Set(),
      filterQuery: '',
    })

    expect(rows).toHaveLength(2)
    expect(rows.map((r) => (r.kind === 'entry' ? r.name : r.kind))).toEqual(['src', 'index.ts'])
  })

  it('recurses into an expanded directory, indenting by depth', () => {
    const tree = new Map<string, DirState>([
      [ROOT, loaded([entry({ name: 'src', isDir: true })])],
      [
        `${ROOT}/src`,
        loaded([entry({ name: 'nested.ts', isDir: false, path: `${ROOT}/src/nested.ts` })]),
      ],
    ])

    const rows = buildVisibleRows({
      rootPath: ROOT,
      tree,
      expandedPaths: new Set([`${ROOT}/src`]),
      filterQuery: '',
    })

    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({ kind: 'entry', name: 'src', depth: 0, expanded: true })
    expect(rows[1]).toMatchObject({ kind: 'entry', name: 'nested.ts', depth: 1 })
  })

  it('does not recurse into a directory absent from expandedPaths even if its listing is cached', () => {
    const tree = new Map<string, DirState>([
      [ROOT, loaded([entry({ name: 'src', isDir: true })])],
      [
        `${ROOT}/src`,
        loaded([entry({ name: 'nested.ts', isDir: false, path: `${ROOT}/src/nested.ts` })]),
      ],
    ])

    const rows = buildVisibleRows({
      rootPath: ROOT,
      tree,
      expandedPaths: new Set(),
      filterQuery: '',
    })

    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ kind: 'entry', name: 'src', expanded: false })
  })

  it('emits a loading placeholder row for a directory whose fetch is in flight', () => {
    const tree = new Map<string, DirState>([
      [ROOT, loaded([entry({ name: 'src', isDir: true })])],
      [`${ROOT}/src`, { status: 'loading', watching: false, paused: false }],
    ])

    const rows = buildVisibleRows({
      rootPath: ROOT,
      tree,
      expandedPaths: new Set([`${ROOT}/src`]),
      filterQuery: '',
    })

    expect(rows).toHaveLength(2)
    expect(rows[1]).toMatchObject({ kind: 'loading', parentPath: `${ROOT}/src`, depth: 1 })
  })

  it('emits an error placeholder row with the stored message for an inaccessible directory', () => {
    const tree = new Map<string, DirState>([
      [
        ROOT,
        { status: 'error', watching: false, paused: false, errorMessage: 'permission denied' },
      ],
    ])

    const rows = buildVisibleRows({
      rootPath: ROOT,
      tree,
      expandedPaths: new Set(),
      filterQuery: '',
    })

    expect(rows).toEqual([
      {
        kind: 'error',
        key: `${ROOT}::error`,
        parentPath: ROOT,
        depth: 0,
        message: 'permission denied',
      },
    ])
  })

  it('falls back to a default error message when none was stored', () => {
    const tree = new Map<string, DirState>([
      [ROOT, { status: 'error', watching: false, paused: false }],
    ])
    const rows = buildVisibleRows({
      rootPath: ROOT,
      tree,
      expandedPaths: new Set(),
      filterQuery: '',
    })
    expect(rows[0]).toMatchObject({ message: 'This folder is no longer accessible.' })
  })

  it('emits an empty placeholder row for a genuinely empty directory', () => {
    const tree = new Map<string, DirState>([[ROOT, loaded([])]])
    const rows = buildVisibleRows({
      rootPath: ROOT,
      tree,
      expandedPaths: new Set(),
      filterQuery: '',
    })
    expect(rows).toEqual([
      {
        kind: 'empty',
        key: `${ROOT}::empty`,
        parentPath: ROOT,
        depth: 0,
        message: 'No files in this folder',
      },
    ])
  })

  it('produces nothing for a directory that has not been fetched yet (idle)', () => {
    const tree = new Map<string, DirState>([
      [ROOT, { status: 'idle', watching: false, paused: false }],
    ])
    const rows = buildVisibleRows({
      rootPath: ROOT,
      tree,
      expandedPaths: new Set(),
      filterQuery: '',
    })
    expect(rows).toEqual([])
  })

  it('carries gitStatus/hasChangedDescendant/paused through onto entry rows', () => {
    const tree = new Map<string, DirState>([
      [
        ROOT,
        loaded([
          entry({ name: 'auth', isDir: true, hasChangedDescendant: true }),
          entry({ name: 'middleware.ts', isDir: false, gitStatus: 'M' }),
        ]),
      ],
      [`${ROOT}/auth`, { status: 'loaded', entries: [], watching: false, paused: true }],
    ])

    const rows = buildVisibleRows({
      rootPath: ROOT,
      tree,
      expandedPaths: new Set([`${ROOT}/auth`]),
      filterQuery: '',
    })

    const authRow = rows.find((r) => r.kind === 'entry' && r.name === 'auth')
    expect(authRow).toMatchObject({ hasChangedDescendant: true, paused: true })

    const fileRow = rows.find((r) => r.kind === 'entry' && r.name === 'middleware.ts')
    expect(fileRow).toMatchObject({ gitStatus: 'M' })
  })

  describe('search filtering', () => {
    const tree = new Map<string, DirState>([
      [
        ROOT,
        loaded([
          entry({ name: 'auth', isDir: true }),
          entry({ name: 'routes', isDir: true }),
          entry({ name: 'README.md', isDir: false }),
        ]),
      ],
      [
        `${ROOT}/auth`,
        loaded([
          entry({ name: 'middleware.ts', isDir: false, path: `${ROOT}/auth/middleware.ts` }),
          entry({ name: 'test.ts', isDir: false, path: `${ROOT}/auth/test.ts` }),
        ]),
      ],
      [
        `${ROOT}/routes`,
        loaded([entry({ name: 'index.ts', isDir: false, path: `${ROOT}/routes/index.ts` })]),
      ],
    ])

    it('hides non-matching entries and directories with no matching loaded descendant', () => {
      const rows = buildVisibleRows({
        rootPath: ROOT,
        tree,
        expandedPaths: new Set(),
        filterQuery: 'middleware',
      })

      // "auth" matches (contains middleware.ts), "routes" doesn't (its only
      // loaded child is index.ts), README.md doesn't match.
      const names = rows.filter((r) => r.kind === 'entry').map((r) => r.name)
      expect(names).toEqual(['auth', 'middleware.ts'])
    })

    it('auto-force-expands an ancestor directory containing a match, overriding expandedPaths', () => {
      const rows = buildVisibleRows({
        rootPath: ROOT,
        tree,
        expandedPaths: new Set(), // nothing manually expanded
        filterQuery: 'test.ts',
      })

      const authRow = rows.find((r) => r.kind === 'entry' && r.name === 'auth')
      expect(authRow).toMatchObject({ expanded: true })
      const testRow = rows.find((r) => r.kind === 'entry' && r.name === 'test.ts')
      expect(testRow).toBeDefined()
    })

    it('matches a directory by its own name too, without requiring a descendant match', () => {
      const rows = buildVisibleRows({
        rootPath: ROOT,
        tree,
        expandedPaths: new Set(),
        filterQuery: 'routes',
      })
      const names = rows.filter((r) => r.kind === 'entry').map((r) => r.name)
      expect(names).toEqual(['routes'])
    })

    it('is case-insensitive', () => {
      const rows = buildVisibleRows({
        rootPath: ROOT,
        tree,
        expandedPaths: new Set(),
        filterQuery: 'README',
      })
      const names = rows.filter((r) => r.kind === 'entry').map((r) => r.name)
      expect(names).toEqual(['README.md'])
    })

    it('produces a zero-match empty row with the query in the message when nothing matches', () => {
      const rows = buildVisibleRows({
        rootPath: ROOT,
        tree,
        expandedPaths: new Set(),
        filterQuery: 'nonexistent-xyz',
      })
      expect(rows).toEqual([
        {
          kind: 'empty',
          key: `${ROOT}::empty`,
          parentPath: ROOT,
          depth: 0,
          message: "No files match 'nonexistent-xyz'",
        },
      ])
    })

    it('cannot find a match inside a directory that was never loaded (documented scoping limit)', () => {
      const treeWithUnloaded = new Map<string, DirState>([
        [ROOT, loaded([entry({ name: 'unexpanded', isDir: true })])],
        // no entry for `${ROOT}/unexpanded` in the map at all — never fetched
      ])
      const rows = buildVisibleRows({
        rootPath: ROOT,
        tree: treeWithUnloaded,
        expandedPaths: new Set(),
        filterQuery: 'anything-inside',
      })
      expect(rows).toEqual([
        {
          kind: 'empty',
          key: `${ROOT}::empty`,
          parentPath: ROOT,
          depth: 0,
          message: "No files match 'anything-inside'",
        },
      ])
    })

    it('empty filterQuery (or whitespace-only) behaves identically to no filter at all', () => {
      const rows = buildVisibleRows({
        rootPath: ROOT,
        tree,
        expandedPaths: new Set(),
        filterQuery: '   ',
      })
      const names = rows.filter((r) => r.kind === 'entry').map((r) => r.name)
      expect(names).toEqual(['auth', 'routes', 'README.md'])
    })
  })
})

describe('isFocusableRow', () => {
  it('is true only for entry rows', () => {
    expect(
      isFocusableRow({
        kind: 'entry',
        key: 'k',
        path: '/a',
        parentPath: '/',
        name: 'a',
        isDir: false,
        depth: 0,
        hasChangedDescendant: false,
        expanded: false,
        paused: false,
      }),
    ).toBe(true)
    expect(isFocusableRow({ kind: 'loading', key: 'k', parentPath: '/', depth: 0 })).toBe(false)
    expect(isFocusableRow({ kind: 'empty', key: 'k', parentPath: '/', depth: 0 })).toBe(false)
    expect(
      isFocusableRow({ kind: 'error', key: 'k', parentPath: '/', depth: 0, message: 'x' }),
    ).toBe(false)
  })
})
