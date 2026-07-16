import { vi } from 'vitest'

/**
 * Shared xterm.js/IntersectionObserver/ResizeObserver test doubles for
 * every test that exercises `lib/terminal` (directly, via
 * `features/session-card`, or via `features/workspace`) — mounting a real
 * xterm instance under happy-dom needs canvas support it doesn't have, so
 * this is extracted once rather than duplicated per coding-standards.md
 * DRY. Test-only module; never imported from production code. (Moved from
 * `features/session-card/testHelpers.ts`, T12, now that a second feature
 * needs the same doubles, T32.)
 *
 * Deliberately does NOT import from `./terminalHost` (even though
 * `resetXtermTestDoubles` conceptually "belongs" alongside a registry
 * reset): test files that `vi.mock('@xterm/xterm', ...)` with a factory
 * that dynamically `import('./testHelpers')` (the standard hoisting-safe
 * pattern here) would otherwise create a real circular module load —
 * `testHelpers -> terminalHost -> (mocked) @xterm/xterm -> testHelpers` —
 * which deadlocks Vite's module runner instead of erroring. Callers that
 * need BOTH must call `__resetTerminalRegistryForTests` (from
 * `./terminalHost`, a separate import) alongside this in their own
 * `beforeEach` — see `terminalHost.test.ts`/`TerminalView.test.tsx` for
 * the pattern.
 */

export class MockTerminalInstance {
  static instances: MockTerminalInstance[] = []
  options: Record<string, unknown>
  cols = 80
  rows = 24
  writeCalls: string[] = []
  disposed = false
  blurred = false
  onDataHandler: ((data: string) => void) | null = null
  customKeyHandler: ((event: KeyboardEvent) => boolean) | null = null

  constructor(options: Record<string, unknown>) {
    this.options = options
    MockTerminalInstance.instances.push(this)
  }
  loadAddon() {}
  open() {}
  attachCustomKeyEventHandler(handler: (event: KeyboardEvent) => boolean) {
    this.customKeyHandler = handler
  }
  onData(handler: (data: string) => void) {
    this.onDataHandler = handler
    return { dispose: vi.fn() }
  }
  write(data: string) {
    this.writeCalls.push(data)
  }
  blur() {
    this.blurred = true
  }
  dispose() {
    this.disposed = true
  }
}

export class MockFitAddonInstance {
  fit = vi.fn()
}

export class MockIntersectionObserver {
  static instances: MockIntersectionObserver[] = []
  callback: IntersectionObserverCallback
  observe = vi.fn()
  unobserve = vi.fn()
  disconnect = vi.fn()
  takeRecords = vi.fn(() => [])
  root = null
  rootMargin = ''
  thresholds: ReadonlyArray<number> = []

  constructor(callback: IntersectionObserverCallback) {
    this.callback = callback
    MockIntersectionObserver.instances.push(this)
  }
  trigger(isIntersecting: boolean) {
    this.callback(
      [{ isIntersecting } as IntersectionObserverEntry],
      this as unknown as IntersectionObserver,
    )
  }
}

export class MockResizeObserver {
  static instances: MockResizeObserver[] = []
  callback: ResizeObserverCallback
  observe = vi.fn()
  unobserve = vi.fn()
  disconnect = vi.fn()

  constructor(callback: ResizeObserverCallback) {
    this.callback = callback
    MockResizeObserver.instances.push(this)
  }
  trigger() {
    this.callback([] as unknown as ResizeObserverEntry[], this as unknown as ResizeObserver)
  }
}

/** Reset per-test static instance trackers; call from `beforeEach`. Pair
 * with `__resetTerminalRegistryForTests()` (imported separately from
 * `./terminalHost`, see file doc comment above) in any test that actually
 * mounts a terminal, so a session ID reused across `it()` blocks always
 * gets a fresh xterm instance, never one left over from a previous test. */
export function resetXtermTestDoubles() {
  MockTerminalInstance.instances = []
  MockIntersectionObserver.instances = []
  MockResizeObserver.instances = []
}

/** Install the IntersectionObserver/ResizeObserver stubs as globals; call
 * from `beforeEach`, pair with `vi.unstubAllGlobals()` in `afterEach`. */
export function stubObserverGlobals() {
  vi.stubGlobal('IntersectionObserver', MockIntersectionObserver)
  vi.stubGlobal('ResizeObserver', MockResizeObserver)
}
