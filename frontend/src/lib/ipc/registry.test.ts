/**
 * Unit tests for the event registry (D5 IPC pattern).
 *
 * Mocks Wails' runtime.EventsOn/EventsOff so tests don't depend on the
 * actual Wails webview environment.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import * as runtime from '../../../wailsjs/runtime'
import { eventRegistry } from './registry'
import { ptyDataEventName, fsysChangedEventName } from './events'

// Mock the Wails runtime module
vi.mock('../../../wailsjs/runtime', () => ({
  EventsOn: vi.fn(),
  EventsOff: vi.fn(),
  EventsOffAll: vi.fn(),
}))

describe('EventRegistry', () => {
  beforeEach(() => {
    // Reset mocks and registry before each test
    vi.clearAllMocks()
    eventRegistry.clear()
  })

  afterEach(() => {
    eventRegistry.clear()
  })

  describe('subscribeSessionChanged', () => {
    it('should subscribe to session:changed event', () => {
      const handler = vi.fn()
      const mockUnsubscribe = vi.fn()

      vi.mocked(runtime.EventsOn).mockReturnValue(mockUnsubscribe)

      const unsubscribe = eventRegistry.subscribeSessionChanged(handler)

      expect(runtime.EventsOn).toHaveBeenCalledWith('session:changed', handler)
      expect(unsubscribe).toBeDefined()
      expect(typeof unsubscribe).toBe('function')
    })

    it('should unsubscribe from session:changed event', () => {
      const handler = vi.fn()
      const mockUnsubscribe = vi.fn()

      vi.mocked(runtime.EventsOn).mockReturnValue(mockUnsubscribe)

      const unsubscribe = eventRegistry.subscribeSessionChanged(handler)
      unsubscribe()

      expect(mockUnsubscribe).toHaveBeenCalled()
    })
  })

  describe('subscribeSessionEnded', () => {
    it('should subscribe to session:ended event', () => {
      const handler = vi.fn()
      const mockUnsubscribe = vi.fn()

      vi.mocked(runtime.EventsOn).mockReturnValue(mockUnsubscribe)

      const unsubscribe = eventRegistry.subscribeSessionEnded(handler)

      expect(runtime.EventsOn).toHaveBeenCalledWith('session:ended', handler)
      expect(unsubscribe).toBeDefined()
    })
  })

  describe('subscribeSessionDiscovered', () => {
    it('should subscribe to session:discovered event', () => {
      const handler = vi.fn()
      const mockUnsubscribe = vi.fn()

      vi.mocked(runtime.EventsOn).mockReturnValue(mockUnsubscribe)

      const unsubscribe = eventRegistry.subscribeSessionDiscovered(handler)

      expect(runtime.EventsOn).toHaveBeenCalledWith('session:discovered', handler)
      expect(unsubscribe).toBeDefined()
    })
  })

  describe('subscribePTYData', () => {
    it('should subscribe to pty:data:<sessionID> event', () => {
      const sessionID = 'sess-12345'
      const handler = vi.fn()
      const mockUnsubscribe = vi.fn()

      vi.mocked(runtime.EventsOn).mockReturnValue(mockUnsubscribe)

      const unsubscribe = eventRegistry.subscribePTYData(sessionID, handler)

      const expectedEventName = ptyDataEventName(sessionID)
      expect(runtime.EventsOn).toHaveBeenCalledWith(expectedEventName, handler)
      expect(unsubscribe).toBeDefined()
    })

    it('should generate unique event names for different sessions', () => {
      const handler1 = vi.fn()
      const handler2 = vi.fn()
      const mockUnsubscribe = vi.fn()

      vi.mocked(runtime.EventsOn).mockReturnValue(mockUnsubscribe)

      eventRegistry.subscribePTYData('sess-1', handler1)
      eventRegistry.subscribePTYData('sess-2', handler2)

      expect(runtime.EventsOn).toHaveBeenNthCalledWith(1, 'pty:data:sess-1', handler1)
      expect(runtime.EventsOn).toHaveBeenNthCalledWith(2, 'pty:data:sess-2', handler2)
    })
  })

  describe('subscribeUpdateAvailable', () => {
    it('should subscribe to update:available event', () => {
      const handler = vi.fn()
      const mockUnsubscribe = vi.fn()

      vi.mocked(runtime.EventsOn).mockReturnValue(mockUnsubscribe)

      const unsubscribe = eventRegistry.subscribeUpdateAvailable(handler)

      expect(runtime.EventsOn).toHaveBeenCalledWith('update:available', handler)
      expect(unsubscribe).toBeDefined()
    })
  })

  describe('subscribeViewChanged', () => {
    it('should subscribe to view:changed event', () => {
      const handler = vi.fn()
      const mockUnsubscribe = vi.fn()

      vi.mocked(runtime.EventsOn).mockReturnValue(mockUnsubscribe)

      const unsubscribe = eventRegistry.subscribeViewChanged(handler)

      expect(runtime.EventsOn).toHaveBeenCalledWith('view:changed', handler)
      expect(unsubscribe).toBeDefined()
    })
  })

  describe('subscribeGroupChanged', () => {
    it('should subscribe to group:changed event', () => {
      const handler = vi.fn()
      const mockUnsubscribe = vi.fn()

      vi.mocked(runtime.EventsOn).mockReturnValue(mockUnsubscribe)

      const unsubscribe = eventRegistry.subscribeGroupChanged(handler)

      expect(runtime.EventsOn).toHaveBeenCalledWith('group:changed', handler)
      expect(unsubscribe).toBeDefined()
    })
  })

  describe('subscribeFsysChanged', () => {
    it('should subscribe to fsys:changed:<sessionID> event', () => {
      const sessionID = 'sess-12345'
      const handler = vi.fn()
      const mockUnsubscribe = vi.fn()

      vi.mocked(runtime.EventsOn).mockReturnValue(mockUnsubscribe)

      const unsubscribe = eventRegistry.subscribeFsysChanged(sessionID, handler)

      const expectedEventName = fsysChangedEventName(sessionID)
      expect(runtime.EventsOn).toHaveBeenCalledWith(expectedEventName, handler)
      expect(unsubscribe).toBeDefined()
    })

    it('should generate unique event names for different sessions', () => {
      const handler1 = vi.fn()
      const handler2 = vi.fn()
      const mockUnsubscribe = vi.fn()

      vi.mocked(runtime.EventsOn).mockReturnValue(mockUnsubscribe)

      eventRegistry.subscribeFsysChanged('sess-1', handler1)
      eventRegistry.subscribeFsysChanged('sess-2', handler2)

      expect(runtime.EventsOn).toHaveBeenNthCalledWith(1, 'fsys:changed:sess-1', handler1)
      expect(runtime.EventsOn).toHaveBeenNthCalledWith(2, 'fsys:changed:sess-2', handler2)
    })
  })

  describe('on (generic)', () => {
    it('should subscribe to any event', () => {
      const handler = vi.fn()
      const mockUnsubscribe = vi.fn()
      const eventName = 'custom:event'

      vi.mocked(runtime.EventsOn).mockReturnValue(mockUnsubscribe)

      const unsubscribe = eventRegistry.on(eventName, handler)

      expect(runtime.EventsOn).toHaveBeenCalledWith(eventName, handler)
      expect(unsubscribe).toBeDefined()
    })

    it('should allow multiple handlers for the same event', () => {
      const handler1 = vi.fn()
      const handler2 = vi.fn()
      const mockUnsubscribe1 = vi.fn()
      const mockUnsubscribe2 = vi.fn()

      vi.mocked(runtime.EventsOn)
        .mockReturnValueOnce(mockUnsubscribe1)
        .mockReturnValueOnce(mockUnsubscribe2)

      const unsub1 = eventRegistry.on('test:event', handler1)
      const unsub2 = eventRegistry.on('test:event', handler2)

      expect(runtime.EventsOn).toHaveBeenCalledTimes(2)

      unsub1()
      expect(mockUnsubscribe1).toHaveBeenCalled()

      unsub2()
      expect(mockUnsubscribe2).toHaveBeenCalled()
    })
  })

  describe('off', () => {
    it('should unsubscribe from a specific event', () => {
      const handler = vi.fn()
      const mockUnsubscribe = vi.fn()

      vi.mocked(runtime.EventsOn).mockReturnValue(mockUnsubscribe)

      eventRegistry.on('test:event', handler)
      eventRegistry.off('test:event')

      expect(runtime.EventsOff).toHaveBeenCalledWith('test:event')
    })
  })

  describe('offAll', () => {
    it('should unsubscribe from all events', () => {
      const handler1 = vi.fn()
      const handler2 = vi.fn()
      const mockUnsubscribe = vi.fn()

      vi.mocked(runtime.EventsOn).mockReturnValue(mockUnsubscribe)

      eventRegistry.on('event:1', handler1)
      eventRegistry.on('event:2', handler2)

      eventRegistry.offAll()

      expect(runtime.EventsOffAll).toHaveBeenCalled()
      expect(eventRegistry.countSubscriptions()).toBe(0)
    })
  })

  describe('countSubscriptions', () => {
    it('should track number of subscriptions', () => {
      const handler = vi.fn()
      const mockUnsubscribe = vi.fn()

      vi.mocked(runtime.EventsOn).mockReturnValue(mockUnsubscribe)

      expect(eventRegistry.countSubscriptions()).toBe(0)

      eventRegistry.subscribeSessionChanged(handler)
      expect(eventRegistry.countSubscriptions()).toBe(1)

      eventRegistry.subscribeSessionEnded(handler)
      expect(eventRegistry.countSubscriptions()).toBe(2)

      eventRegistry.subscribePTYData('sess-1', handler)
      expect(eventRegistry.countSubscriptions()).toBe(3)
    })

    it('should decrement count when unsubscribing', () => {
      const handler = vi.fn()
      const mockUnsubscribe = vi.fn()

      vi.mocked(runtime.EventsOn).mockReturnValue(mockUnsubscribe)

      const unsub = eventRegistry.subscribeSessionChanged(handler)
      expect(eventRegistry.countSubscriptions()).toBe(1)

      unsub()
      expect(eventRegistry.countSubscriptions()).toBe(0)
    })
  })

  describe('clear', () => {
    it('should clear all tracked subscriptions', () => {
      const handler = vi.fn()
      const mockUnsubscribe = vi.fn()

      vi.mocked(runtime.EventsOn).mockReturnValue(mockUnsubscribe)

      eventRegistry.subscribeSessionChanged(handler)
      eventRegistry.subscribeSessionEnded(handler)

      expect(eventRegistry.countSubscriptions()).toBe(2)

      eventRegistry.clear()

      expect(eventRegistry.countSubscriptions()).toBe(0)
    })
  })

  describe('ptyDataEventName', () => {
    it('should generate correct event name for a session ID', () => {
      expect(ptyDataEventName('sess-abc123')).toBe('pty:data:sess-abc123')
      expect(ptyDataEventName('my-session-id')).toBe('pty:data:my-session-id')
    })

    it('should match the Go PTYDataEvent pattern', () => {
      // The Go version concatenates prefix + sessionID directly.
      // Our TS version should produce the same result.
      const sessionID = 'test-session'
      const result = ptyDataEventName(sessionID)
      expect(result).toMatch(/^pty:data:.+$/)
      expect(result).toBe(`pty:data:${sessionID}`)
    })
  })

  describe('fsysChangedEventName', () => {
    it('should generate correct event name for a session ID', () => {
      expect(fsysChangedEventName('sess-abc123')).toBe('fsys:changed:sess-abc123')
      expect(fsysChangedEventName('my-session-id')).toBe('fsys:changed:my-session-id')
    })

    it('should match the Go FsysChangedEvent pattern', () => {
      // The Go version concatenates prefix + sessionID directly.
      // Our TS version should produce the same result.
      const sessionID = 'test-session'
      const result = fsysChangedEventName(sessionID)
      expect(result).toMatch(/^fsys:changed:.+$/)
      expect(result).toBe(`fsys:changed:${sessionID}`)
    })
  })
})
