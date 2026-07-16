import { afterEach, describe, expect, it } from 'vitest'
import { useViewStore } from './useViewStore'

function resetStore() {
  useViewStore.setState({
    activeViewId: null,
    openDropdown: null,
    collapsedDerivedGroups: new Set(),
  })
}

describe('useViewStore', () => {
  afterEach(() => {
    resetStore()
  })

  it('defaults to no active View and no open dropdown', () => {
    const state = useViewStore.getState()
    expect(state.activeViewId).toBeNull()
    expect(state.openDropdown).toBeNull()
  })

  it('setActiveViewId updates the active View', () => {
    useViewStore.getState().setActiveViewId('view-1')
    expect(useViewStore.getState().activeViewId).toBe('view-1')
  })

  it('setOpenDropdown tracks at most one open dropdown at a time', () => {
    useViewStore.getState().setOpenDropdown('group')
    expect(useViewStore.getState().openDropdown).toBe('group')

    useViewStore.getState().setOpenDropdown('sort')
    expect(useViewStore.getState().openDropdown).toBe('sort')

    useViewStore.getState().setOpenDropdown(null)
    expect(useViewStore.getState().openDropdown).toBeNull()
  })

  it('toggleDerivedGroupCollapsed toggles collapse state for a derived-group key', () => {
    const key = 'folder:cmc-backend/'
    expect(useViewStore.getState().isDerivedGroupCollapsed(key)).toBe(false)

    useViewStore.getState().toggleDerivedGroupCollapsed(key)
    expect(useViewStore.getState().isDerivedGroupCollapsed(key)).toBe(true)

    useViewStore.getState().toggleDerivedGroupCollapsed(key)
    expect(useViewStore.getState().isDerivedGroupCollapsed(key)).toBe(false)
  })

  it('tracks multiple derived-group collapse keys independently', () => {
    useViewStore.getState().toggleDerivedGroupCollapsed('folder:a/')
    expect(useViewStore.getState().isDerivedGroupCollapsed('folder:a/')).toBe(true)
    expect(useViewStore.getState().isDerivedGroupCollapsed('folder:b/')).toBe(false)
  })
})
