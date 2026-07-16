/**
 * Unit tests for the ViewService lib/ipc wrapper (T27).
 *
 * Mocks the generated wailsjs App bindings so tests never call
 * a real bound method (coding-standards.md Test framework).
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import * as AppBinding from '../../../wailsjs/go/app/App'
import {
  listViews,
  createView,
  renameView,
  deleteView,
  reorderViews,
  updateViewLayout,
  updateViewGrouping,
  updateViewSort,
  updateViewFilters,
  createGroup,
  renameGroup,
  deleteGroup,
  reorderGroups,
  setGroupCollapsed,
  moveToGroup,
  type ViewDTO,
  type GroupDTO,
  type GroupingMode,
  type SortMode,
} from './view'

vi.mock('../../../wailsjs/go/app/App', () => ({
  ListViews: vi.fn(),
  CreateView: vi.fn(),
  RenameView: vi.fn(),
  DeleteView: vi.fn(),
  ReorderViews: vi.fn(),
  UpdateViewLayout: vi.fn(),
  UpdateViewGrouping: vi.fn(),
  UpdateViewSort: vi.fn(),
  UpdateViewFilters: vi.fn(),
  CreateGroup: vi.fn(),
  RenameGroup: vi.fn(),
  DeleteGroup: vi.fn(),
  ReorderGroups: vi.fn(),
  SetGroupCollapsed: vi.fn(),
  MoveToGroup: vi.fn(),
}))

const sampleGroup: GroupDTO = {
  id: 'group-1',
  viewId: 'view-1',
  name: 'My Group',
  position: 0,
  collapsed: false,
  members: ['/Users/dev/project1'],
}

const sampleView: ViewDTO = {
  id: 'view-1',
  name: 'All Sessions',
  position: 0,
  groupingMode: 'folder',
  sortMode: 'recent',
  filtersJson: '{}',
  layoutJson: '{}',
  groups: [sampleGroup],
}

describe('lib/ipc/view', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('listViews', () => {
    it('delegates to App.ListViews and returns View list', async () => {
      vi.mocked(AppBinding.ListViews).mockResolvedValue([sampleView])

      const result = await listViews()

      expect(AppBinding.ListViews).toHaveBeenCalledWith()
      expect(result).toEqual([sampleView])
      expect(result[0].groups).toHaveLength(1)
    })
  })

  describe('createView', () => {
    it('delegates to App.CreateView with name', async () => {
      vi.mocked(AppBinding.CreateView).mockResolvedValue(sampleView)

      const result = await createView('New View')

      expect(AppBinding.CreateView).toHaveBeenCalledWith('New View')
      expect(result).toEqual(sampleView)
    })
  })

  describe('renameView', () => {
    it('delegates to App.RenameView with (viewID, newName)', async () => {
      vi.mocked(AppBinding.RenameView).mockResolvedValue(undefined)

      await renameView('view-1', 'Updated Name')

      expect(AppBinding.RenameView).toHaveBeenCalledWith('view-1', 'Updated Name')
    })
  })

  describe('deleteView', () => {
    it('delegates to App.DeleteView with viewID', async () => {
      vi.mocked(AppBinding.DeleteView).mockResolvedValue(undefined)

      await deleteView('view-1')

      expect(AppBinding.DeleteView).toHaveBeenCalledWith('view-1')
    })
  })

  describe('reorderViews', () => {
    it('delegates to App.ReorderViews with array of viewIDs', async () => {
      vi.mocked(AppBinding.ReorderViews).mockResolvedValue(undefined)

      await reorderViews(['view-2', 'view-1', 'view-3'])

      expect(AppBinding.ReorderViews).toHaveBeenCalledWith(['view-2', 'view-1', 'view-3'])
    })
  })

  describe('updateViewLayout', () => {
    it('delegates to App.UpdateViewLayout with (viewID, layoutJson)', async () => {
      vi.mocked(AppBinding.UpdateViewLayout).mockResolvedValue(undefined)

      const layoutJson = '{"col": 1, "row": 2}'
      await updateViewLayout('view-1', layoutJson)

      expect(AppBinding.UpdateViewLayout).toHaveBeenCalledWith('view-1', layoutJson)
    })
  })

  describe('updateViewGrouping', () => {
    it('delegates to App.UpdateViewGrouping with (viewID, mode)', async () => {
      vi.mocked(AppBinding.UpdateViewGrouping).mockResolvedValue(undefined)

      const mode: GroupingMode = 'repository'
      await updateViewGrouping('view-1', mode)

      expect(AppBinding.UpdateViewGrouping).toHaveBeenCalledWith('view-1', mode)
    })
  })

  describe('updateViewSort', () => {
    it('delegates to App.UpdateViewSort with (viewID, mode)', async () => {
      vi.mocked(AppBinding.UpdateViewSort).mockResolvedValue(undefined)

      const mode: SortMode = 'name'
      await updateViewSort('view-1', mode)

      expect(AppBinding.UpdateViewSort).toHaveBeenCalledWith('view-1', mode)
    })
  })

  describe('updateViewFilters', () => {
    it('delegates to App.UpdateViewFilters with (viewID, filtersJson)', async () => {
      vi.mocked(AppBinding.UpdateViewFilters).mockResolvedValue(undefined)

      const filtersJson = '{"status": "running"}'
      await updateViewFilters('view-1', filtersJson)

      expect(AppBinding.UpdateViewFilters).toHaveBeenCalledWith('view-1', filtersJson)
    })
  })

  describe('createGroup', () => {
    it('delegates to App.CreateGroup with (viewID, name)', async () => {
      vi.mocked(AppBinding.CreateGroup).mockResolvedValue(sampleGroup)

      const result = await createGroup('view-1', 'New Group')

      expect(AppBinding.CreateGroup).toHaveBeenCalledWith('view-1', 'New Group')
      expect(result).toEqual(sampleGroup)
    })
  })

  describe('renameGroup', () => {
    it('delegates to App.RenameGroup with (groupID, newName)', async () => {
      vi.mocked(AppBinding.RenameGroup).mockResolvedValue(undefined)

      await renameGroup('group-1', 'Renamed Group')

      expect(AppBinding.RenameGroup).toHaveBeenCalledWith('group-1', 'Renamed Group')
    })
  })

  describe('deleteGroup', () => {
    it('delegates to App.DeleteGroup with groupID', async () => {
      vi.mocked(AppBinding.DeleteGroup).mockResolvedValue(undefined)

      await deleteGroup('group-1')

      expect(AppBinding.DeleteGroup).toHaveBeenCalledWith('group-1')
    })
  })

  describe('reorderGroups', () => {
    it('delegates to App.ReorderGroups with (viewID, groupIDs)', async () => {
      vi.mocked(AppBinding.ReorderGroups).mockResolvedValue(undefined)

      await reorderGroups('view-1', ['group-2', 'group-1'])

      expect(AppBinding.ReorderGroups).toHaveBeenCalledWith('view-1', ['group-2', 'group-1'])
    })
  })

  describe('setGroupCollapsed', () => {
    it('delegates to App.SetGroupCollapsed with (groupID, collapsed)', async () => {
      vi.mocked(AppBinding.SetGroupCollapsed).mockResolvedValue(undefined)

      await setGroupCollapsed('group-1', true)

      expect(AppBinding.SetGroupCollapsed).toHaveBeenCalledWith('group-1', true)
    })
  })

  describe('moveToGroup', () => {
    it('delegates to App.MoveToGroup with (viewID, sessionKey, groupID)', async () => {
      vi.mocked(AppBinding.MoveToGroup).mockResolvedValue(undefined)

      await moveToGroup('view-1', '/Users/dev/project1', 'group-1')

      expect(AppBinding.MoveToGroup).toHaveBeenCalledWith(
        'view-1',
        '/Users/dev/project1',
        'group-1',
      )
    })

    it('supports moving to Ungrouped (empty groupID)', async () => {
      vi.mocked(AppBinding.MoveToGroup).mockResolvedValue(undefined)

      await moveToGroup('view-1', '/Users/dev/project1', '')

      expect(AppBinding.MoveToGroup).toHaveBeenCalledWith('view-1', '/Users/dev/project1', '')
    })
  })
})
