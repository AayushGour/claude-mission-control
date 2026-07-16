/**
 * Central Wails event-subscription registry (D5 IPC pattern).
 *
 * Wraps Wails' runtime.EventsOn/EventsOff with a typed API so feature code
 * never directly calls runtime functions with raw string event names. All
 * subscriptions are tracked in a registry so they can be cleaned up uniformly.
 *
 * Usage:
 *   const unsubscribe = eventRegistry.subscribeSessionChanged((session) => {
 *     // handle updated session
 *   })
 *   // later:
 *   unsubscribe()
 *
 * Or the generic form (less common, mainly for tests/dynamic subscriptions):
 *   const unsubscribe = eventRegistry.on('session:changed', (payload) => { ... })
 */

import * as runtime from '../../../wailsjs/runtime'
import {
  EVENT_SESSION_CHANGED,
  EVENT_SESSION_ENDED,
  EVENT_SESSION_DISCOVERED,
  EVENT_UPDATE_AVAILABLE,
  EVENT_VIEW_CHANGED,
  EVENT_GROUP_CHANGED,
  ptyDataEventName,
  fsysChangedEventName,
} from './events'
import type { SessionDTO } from './session'
import type { UpdateAvailableDTO } from './update'
import type { FsysChangeDTO } from './fsys'

/**
 * Payload types for each event. Extended as more DTOs/services land.
 * These must match the Go DTO shapes exactly.
 *
 * SessionDTO itself lives in ./session.ts (T6) — the canonical,
 * single-source shape matching internal/session.SessionDTO's `json` tags
 * exactly; re-exported here for callers that only need the event registry.
 */
export type { SessionDTO } from './session'

/**
 * A function signature for session-changed event handlers.
 */
type SessionChangedHandler = (session: SessionDTO) => void

/**
 * A function signature for session-ended event handlers.
 */
type SessionEndedHandler = (session: SessionDTO) => void

/**
 * A function signature for session-discovered event handlers.
 */
type SessionDiscoveredHandler = (session: SessionDTO) => void

/**
 * A function signature for PTY data event handlers (per-session terminal output).
 */
type PTYDataHandler = (data: string) => void

/**
 * A function signature for update-available event handlers.
 */
type UpdateAvailableHandler = (info: UpdateAvailableDTO) => void

/**
 * View-change event payload: minimal {IDs} — consumers re-fetch via ListViews.
 */
interface ViewChangedPayload {
  IDs?: string[]
}

/**
 * A function signature for view:changed event handlers.
 */
type ViewChangedHandler = (payload: ViewChangedPayload) => void

/**
 * Group-change event payload: {ViewID, IDs} scoped to a View.
 */
interface GroupChangedPayload {
  ViewID?: string
  IDs?: string[]
}

/**
 * A function signature for group:changed event handlers.
 */
type GroupChangedHandler = (payload: GroupChangedPayload) => void

/**
 * A function signature for fsys:changed:<sessionID> event handlers.
 */
type FsysChangedHandler = (changes: FsysChangeDTO) => void

/**
 * Generic event handler for any untyped event subscription.
 */
type GenericHandler = (...args: unknown[]) => void

/**
 * Central registry for all Wails event subscriptions.
 * Provides typed, named subscription methods and a generic fallback.
 */
class EventRegistry {
  /**
   * Track all active subscriptions so they can be cleaned up uniformly.
   * Maps eventName -> unsubscribe function.
   */
  private subscriptions = new Map<string, () => void>()

  /**
   * Subscribe to session:changed event (a Session's fields were updated).
   * Returns an unsubscribe function.
   */
  subscribeSessionChanged(handler: SessionChangedHandler): () => void {
    return this.on(EVENT_SESSION_CHANGED, handler as GenericHandler)
  }

  /**
   * Subscribe to session:ended event (a Session moved to terminal state).
   * Returns an unsubscribe function.
   */
  subscribeSessionEnded(handler: SessionEndedHandler): () => void {
    return this.on(EVENT_SESSION_ENDED, handler as GenericHandler)
  }

  /**
   * Subscribe to session:discovered event (externally-launched claude found).
   * Returns an unsubscribe function.
   */
  subscribeSessionDiscovered(handler: SessionDiscoveredHandler): () => void {
    return this.on(EVENT_SESSION_DISCOVERED, handler as GenericHandler)
  }

  /**
   * Subscribe to pty:data:<sessionID> event (terminal output for one session).
   * Returns an unsubscribe function.
   */
  subscribePTYData(sessionID: string, handler: PTYDataHandler): () => void {
    return this.on(ptyDataEventName(sessionID), handler as GenericHandler)
  }

  /**
   * Subscribe to update:available event (new version detected).
   * Returns an unsubscribe function.
   */
  subscribeUpdateAvailable(handler: UpdateAvailableHandler): () => void {
    return this.on(EVENT_UPDATE_AVAILABLE, handler as GenericHandler)
  }

  /**
   * Subscribe to view:changed event (a View was created/renamed/deleted/reordered/layout-updated).
   * Returns an unsubscribe function.
   */
  subscribeViewChanged(handler: ViewChangedHandler): () => void {
    return this.on(EVENT_VIEW_CHANGED, handler as GenericHandler)
  }

  /**
   * Subscribe to group:changed event (a Group was created/renamed/deleted/reordered/members-changed).
   * Returns an unsubscribe function.
   */
  subscribeGroupChanged(handler: GroupChangedHandler): () => void {
    return this.on(EVENT_GROUP_CHANGED, handler as GenericHandler)
  }

  /**
   * Subscribe to fsys:changed:<sessionID> event (files changed in a watched directory).
   * Returns an unsubscribe function.
   */
  subscribeFsysChanged(sessionID: string, handler: FsysChangedHandler): () => void {
    return this.on(fsysChangedEventName(sessionID), handler as GenericHandler)
  }

  /**
   * Generic typed subscription for any event (less common — prefer the
   * specific methods above). Mainly for tests or dynamic subscriptions.
   */
  on(eventName: string, handler: GenericHandler): () => void {
    // Use Wails' EventsOn to register the handler.
    // EventsOn returns an unsubscribe function.
    const unsubscribe = runtime.EventsOn(eventName, handler)

    // Track this subscription in our registry.
    // Note: if the same eventName is subscribed multiple times, we store
    // only the last unsubscribe function. This is acceptable because:
    // 1. Each call to runtime.EventsOn creates a separate listener
    // 2. Each listener's unsubscribe function only removes that specific listener
    // 3. In practice, feature code should use the specific subscribe* methods
    //    which already bind eventName at the call site, reducing duplicates
    // If we need to track multiple subscriptions per event, use an array
    // instead of a single unsubscribe function.
    this.subscriptions.set(eventName, unsubscribe)

    // Return a wrapper that removes from our registry + calls Wails' unsubscribe
    return () => {
      unsubscribe()
      this.subscriptions.delete(eventName)
    }
  }

  /**
   * Unsubscribe from a single event by name. Unsubscribes all listeners
   * for that event (calls Wails' EventsOff).
   */
  off(eventName: string): void {
    runtime.EventsOff(eventName)
    this.subscriptions.delete(eventName)
  }

  /**
   * Unsubscribe from all events and clear the registry.
   * Called on app shutdown or cleanup.
   */
  offAll(): void {
    runtime.EventsOffAll()
    this.subscriptions.clear()
  }

  /**
   * Return the current number of tracked subscriptions (for testing/diagnostics).
   */
  countSubscriptions(): number {
    return this.subscriptions.size
  }

  /**
   * Clear all tracked subscriptions without calling EventsOff.
   * Mainly for testing; in production use offAll().
   */
  clear(): void {
    this.subscriptions.clear()
  }
}

/**
 * Singleton event registry instance.
 */
export const eventRegistry = new EventRegistry()
