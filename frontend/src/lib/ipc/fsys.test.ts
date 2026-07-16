/**
 * Unit tests for the FileTreeService lib/ipc wrapper (T26).
 *
 * Mocks the generated wailsjs App bindings so tests never call
 * a real bound method (coding-standards.md Test framework).
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import * as AppBinding from '../../../wailsjs/go/app/App'
import {
  listFiles,
  searchFiles,
  readFile,
  writeFile,
  watchFiles,
  unwatchFiles,
  type DirEntryDTO,
  type WatchStateDTO,
} from './fsys'

vi.mock('../../../wailsjs/go/app/App', () => ({
  ListFiles: vi.fn(),
  SearchFiles: vi.fn(),
  ReadFile: vi.fn(),
  WriteFile: vi.fn(),
  WatchFiles: vi.fn(),
  UnwatchFiles: vi.fn(),
}))

const sampleDirEntry: DirEntryDTO = {
  name: 'main.go',
  path: '/Users/dev/project/main.go',
  isDir: false,
  gitStatus: 'M',
  hasChangedDescendant: undefined,
}

const sampleDirectory: DirEntryDTO = {
  name: 'src',
  path: '/Users/dev/project/src',
  isDir: true,
  gitStatus: undefined,
  hasChangedDescendant: true,
}

const sampleWatchState: WatchStateDTO = {
  folder: '/Users/dev/project',
  watching: true,
}

describe('lib/ipc/fsys', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('listFiles', () => {
    it('delegates to App.ListFiles with folder path', async () => {
      const entries = [sampleDirEntry, sampleDirectory]
      vi.mocked(AppBinding.ListFiles).mockResolvedValue(entries)

      const result = await listFiles('/Users/dev/project')

      expect(AppBinding.ListFiles).toHaveBeenCalledWith('/Users/dev/project')
      expect(result).toEqual(entries)
    })

    it('includes git decorations in results', async () => {
      const entries = [
        { name: 'added.go', path: '/p/added.go', isDir: false, gitStatus: 'A-U' },
        { name: 'deleted.go', path: '/p/deleted.go', isDir: false, gitStatus: 'D' },
      ]
      vi.mocked(AppBinding.ListFiles).mockResolvedValue(entries)

      const result = await listFiles('/Users/dev/project')

      expect(result[0].gitStatus).toBe('A-U')
      expect(result[1].gitStatus).toBe('D')
    })
  })

  describe('searchFiles', () => {
    it('delegates to App.SearchFiles with (folder, query)', async () => {
      const entries = [sampleDirEntry]
      vi.mocked(AppBinding.SearchFiles).mockResolvedValue(entries)

      const result = await searchFiles('/Users/dev/project', 'main')

      expect(AppBinding.SearchFiles).toHaveBeenCalledWith('/Users/dev/project', 'main')
      expect(result).toEqual(entries)
    })

    it('returns filtered results for substring match', async () => {
      const entries = [
        { name: 'config.go', path: '/p/config.go', isDir: false },
        { name: 'config.yaml', path: '/p/config.yaml', isDir: false },
      ]
      vi.mocked(AppBinding.SearchFiles).mockResolvedValue(entries)

      const result = await searchFiles('/Users/dev/project', 'config')

      expect(result).toHaveLength(2)
    })

    it('returns empty array when no matches', async () => {
      vi.mocked(AppBinding.SearchFiles).mockResolvedValue([])

      const result = await searchFiles('/Users/dev/project', 'nonexistent')

      expect(result).toEqual([])
    })
  })

  describe('readFile', () => {
    it('delegates to App.ReadFile with file path', async () => {
      const content = '#!/usr/bin/env node\nconsole.log("hello")'
      vi.mocked(AppBinding.ReadFile).mockResolvedValue(content)

      const result = await readFile('/Users/dev/project/main.js')

      expect(AppBinding.ReadFile).toHaveBeenCalledWith('/Users/dev/project/main.js')
      expect(result).toBe(content)
    })

    it('propagates a rejected promise as a thrown error', async () => {
      vi.mocked(AppBinding.ReadFile).mockRejectedValue(new Error('fsys: read: permission denied'))

      await expect(readFile('/Users/dev/project/secret')).rejects.toThrow('permission denied')
    })
  })

  describe('writeFile', () => {
    it('delegates to App.WriteFile with (filePath, content)', async () => {
      vi.mocked(AppBinding.WriteFile).mockResolvedValue(undefined)

      const content = 'updated content'
      await writeFile('/Users/dev/project/file.txt', content)

      expect(AppBinding.WriteFile).toHaveBeenCalledWith('/Users/dev/project/file.txt', content)
    })

    it('handles empty content', async () => {
      vi.mocked(AppBinding.WriteFile).mockResolvedValue(undefined)

      await writeFile('/Users/dev/project/empty.txt', '')

      expect(AppBinding.WriteFile).toHaveBeenCalledWith('/Users/dev/project/empty.txt', '')
    })
  })

  describe('watchFiles', () => {
    it('delegates to App.WatchFiles with folder path', async () => {
      vi.mocked(AppBinding.WatchFiles).mockResolvedValue(sampleWatchState)

      const result = await watchFiles('/Users/dev/project')

      expect(AppBinding.WatchFiles).toHaveBeenCalledWith('/Users/dev/project')
      expect(result).toEqual(sampleWatchState)
      expect(result.watching).toBe(true)
    })

    it('returns WatchStateDTO with folder and watching status', async () => {
      const watchState: WatchStateDTO = {
        folder: '/Users/dev/subdir',
        watching: true,
      }
      vi.mocked(AppBinding.WatchFiles).mockResolvedValue(watchState)

      const result = await watchFiles('/Users/dev/subdir')

      expect(result.folder).toBe('/Users/dev/subdir')
      expect(result.watching).toBe(true)
    })
  })

  describe('unwatchFiles', () => {
    it('delegates to App.UnwatchFiles with folder path', async () => {
      vi.mocked(AppBinding.UnwatchFiles).mockResolvedValue(undefined)

      await unwatchFiles('/Users/dev/project')

      expect(AppBinding.UnwatchFiles).toHaveBeenCalledWith('/Users/dev/project')
    })

    it('succeeds even if folder was not previously watched', async () => {
      vi.mocked(AppBinding.UnwatchFiles).mockResolvedValue(undefined)

      // Should not throw
      await unwatchFiles('/Users/dev/project')

      expect(AppBinding.UnwatchFiles).toHaveBeenCalled()
    })
  })
})
