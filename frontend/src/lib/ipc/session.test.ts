/**
 * Unit tests for the SessionService lib/ipc wrapper (T6).
 *
 * Mocks the generated wailsjs SessionService bindings so tests never call
 * a real bound method (coding-standards.md Test framework: "Mock the
 * wailsjs bindings and event bus at the lib/ipc seam — never call real
 * bound methods in unit tests.").
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import * as SessionServiceBinding from '../../../wailsjs/go/app/App'
import {
  listSessions,
  launchSession,
  writeToSession,
  resizeSession,
  closeSession,
  type SessionDTO,
} from './session'

vi.mock('../../../wailsjs/go/app/App', () => ({
  List: vi.fn(),
  Launch: vi.fn(),
  Write: vi.fn(),
  Resize: vi.fn(),
  Close: vi.fn(),
}))

const sampleSession: SessionDTO = {
  id: 'sess-1',
  title: 'Untitled session — cmc-backend',
  folderPath: '/Users/dev/cmc-backend',
  repo: 'cmc-backend',
  profile: 'default',
  launchTime: 1_700_000_000_000,
  status: 'running',
  contextCurrent: 100,
  contextMax: 128000,
  branch: 'main',
  notificationState: '',
}

describe('lib/ipc/session', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('listSessions', () => {
    it('delegates to SessionService.List', async () => {
      vi.mocked(SessionServiceBinding.List).mockResolvedValue([sampleSession])

      const result = await listSessions()

      expect(SessionServiceBinding.List).toHaveBeenCalledWith()
      expect(result).toEqual([sampleSession])
    })
  })

  describe('launchSession', () => {
    it('delegates to SessionService.Launch with (folder, profile)', async () => {
      vi.mocked(SessionServiceBinding.Launch).mockResolvedValue(sampleSession)

      const result = await launchSession('/Users/dev/cmc-backend', 'default')

      expect(SessionServiceBinding.Launch).toHaveBeenCalledWith('/Users/dev/cmc-backend', 'default')
      expect(result).toEqual(sampleSession)
    })
  })

  describe('writeToSession', () => {
    it('delegates to SessionService.Write with (sessionID, input)', async () => {
      vi.mocked(SessionServiceBinding.Write).mockResolvedValue(undefined)

      await writeToSession('sess-1', 'ls -la\n')

      expect(SessionServiceBinding.Write).toHaveBeenCalledWith('sess-1', 'ls -la\n')
    })
  })

  describe('resizeSession', () => {
    it('delegates to SessionService.Resize with (sessionID, cols, rows)', async () => {
      vi.mocked(SessionServiceBinding.Resize).mockResolvedValue(undefined)

      await resizeSession('sess-1', 120, 40)

      expect(SessionServiceBinding.Resize).toHaveBeenCalledWith('sess-1', 120, 40)
    })
  })

  describe('closeSession', () => {
    it('delegates to SessionService.Close with (sessionID)', async () => {
      vi.mocked(SessionServiceBinding.Close).mockResolvedValue(undefined)

      await closeSession('sess-1')

      expect(SessionServiceBinding.Close).toHaveBeenCalledWith('sess-1')
    })

    it('propagates a rejected promise as a thrown error', async () => {
      vi.mocked(SessionServiceBinding.Close).mockRejectedValue(
        new Error('session: close: session "sess-1" not found'),
      )

      await expect(closeSession('sess-1')).rejects.toThrow('not found')
    })
  })
})
