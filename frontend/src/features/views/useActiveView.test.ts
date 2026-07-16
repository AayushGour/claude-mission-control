import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, renderHook } from '@testing-library/react'
import { useActiveView } from './useActiveView'
import { useViewStore } from '../../stores'
import type { ViewDTO } from '../../lib/ipc'

function view(overrides: Partial<ViewDTO> = {}): ViewDTO {
  return {
    id: 'default',
    name: 'All Sessions',
    position: 0,
    groupingMode: 'folder',
    sortMode: 'recent',
    filtersJson: '',
    layoutJson: '',
    groups: [],
    ...overrides,
  }
}

function resetStore() {
  useViewStore.setState({ activeViewId: null, openDropdown: null, collapsedDerivedGroups: new Set() })
}

describe('useActiveView', () => {
  afterEach(() => {
    cleanup()
    resetStore()
  })

  it('initializes to the default View on first load', () => {
    const { result } = renderHook(() => useActiveView([view(), view({ id: 'v2', name: 'Other' })]))
    expect(result.current?.id).toBe('default')
    expect(useViewStore.getState().activeViewId).toBe('default')
  })

  it('falls back to the first View if no default-id View exists', () => {
    const { result } = renderHook(() => useActiveView([view({ id: 'v1', name: 'First' })]))
    expect(result.current?.id).toBe('v1')
  })

  it('returns undefined and sets nothing while the Views list is still empty (loading)', () => {
    const { result } = renderHook(() => useActiveView([]))
    expect(result.current).toBeUndefined()
    expect(useViewStore.getState().activeViewId).toBeNull()
  })

  it('does NOT revert a just-set activeViewId that is momentarily absent from a stale views list (race fix)', () => {
    useViewStore.getState().setActiveViewId('view-not-yet-in-cache')
    const { result, rerender } = renderHook(({ views }) => useActiveView(views), {
      initialProps: { views: [view()] }, // stale cache — doesn't include the new id yet
    })

    // Falls back to default for RENDERING while the id isn't resolvable yet...
    expect(result.current?.id).toBe('default')
    // ...but must NOT have overwritten the store's activeViewId.
    expect(useViewStore.getState().activeViewId).toBe('view-not-yet-in-cache')

    // Once the cache catches up, it resolves correctly without any extra action.
    rerender({ views: [view(), view({ id: 'view-not-yet-in-cache', name: 'New' })] })
    expect(result.current?.id).toBe('view-not-yet-in-cache')
    expect(useViewStore.getState().activeViewId).toBe('view-not-yet-in-cache')
  })

  it('respects an explicitly-set activeViewId that does exist in the list', () => {
    useViewStore.getState().setActiveViewId('v2')
    const { result } = renderHook(() => useActiveView([view(), view({ id: 'v2', name: 'Other' })]))
    expect(result.current?.id).toBe('v2')
  })
})
