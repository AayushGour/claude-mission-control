import { describe, it, expect } from 'vitest'
import {
  formatRelativeTime,
  formatAbsoluteTime,
  formatDuration,
  formatTokenCount,
  computeContextPercent,
} from './format'

describe('formatRelativeTime', () => {
  const now = 1_700_000_000_000

  it('renders "just now" under a minute', () => {
    expect(formatRelativeTime(now - 30_000, now)).toBe('just now')
  })

  it('renders minutes under an hour', () => {
    expect(formatRelativeTime(now - 12 * 60_000, now)).toBe('12m ago')
  })

  it('renders hours under a day', () => {
    expect(formatRelativeTime(now - 2 * 60 * 60_000, now)).toBe('2h ago')
  })

  it('renders days beyond a day', () => {
    expect(formatRelativeTime(now - 3 * 24 * 60 * 60_000, now)).toBe('3d ago')
  })

  it('never goes negative for a future/clock-skewed timestamp', () => {
    expect(formatRelativeTime(now + 60_000, now)).toBe('just now')
  })
})

describe('formatAbsoluteTime', () => {
  it('returns a non-empty locale string', () => {
    expect(formatAbsoluteTime(1_700_000_000_000).length).toBeGreaterThan(0)
  })
})

describe('formatDuration', () => {
  it('renders minutes-only under an hour', () => {
    expect(formatDuration(42 * 60_000)).toBe('42m')
  })

  it('rolls to "1h 04m" past an hour, zero-padded', () => {
    expect(formatDuration(64 * 60_000)).toBe('1h 04m')
  })

  it('handles zero duration', () => {
    expect(formatDuration(0)).toBe('0m')
  })

  it('never goes negative', () => {
    expect(formatDuration(-1000)).toBe('0m')
  })
})

describe('formatTokenCount', () => {
  it('renders sub-1000 counts as-is', () => {
    expect(formatTokenCount(100)).toBe('100')
  })

  it('abbreviates with one decimal when not a round thousand', () => {
    expect(formatTokenCount(82_400)).toBe('82.4K')
  })

  it('drops the decimal for a round thousand', () => {
    expect(formatTokenCount(128_000)).toBe('128K')
  })
})

describe('computeContextPercent', () => {
  it('computes a rounded percentage', () => {
    expect(computeContextPercent(82_400, 128_000)).toBe(64)
  })

  it('guards divide-by-zero when max is 0', () => {
    expect(computeContextPercent(0, 0)).toBe(0)
  })

  it('clamps to 100', () => {
    expect(computeContextPercent(200, 100)).toBe(100)
  })

  it('clamps negative inputs to 0', () => {
    expect(computeContextPercent(-5, 100)).toBe(0)
  })
})
