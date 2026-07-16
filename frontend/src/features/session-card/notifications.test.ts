import { describe, it, expect } from 'vitest'
import { parseNotificationTriggers, triggerIconKind, primaryRingColorClass } from './notifications'

describe('parseNotificationTriggers', () => {
  it('returns an empty array for an empty string', () => {
    expect(parseNotificationTriggers('')).toEqual([])
  })

  it('parses a single trigger', () => {
    expect(parseNotificationTriggers('needs-input')).toEqual(['needs-input'])
  })

  it('parses multiple comma-separated triggers, trimming whitespace', () => {
    expect(parseNotificationTriggers('needs-input, context-limit')).toEqual([
      'needs-input',
      'context-limit',
    ])
  })

  it('de-duplicates repeated triggers, preserving first-seen order', () => {
    expect(parseNotificationTriggers('crashed,crashed,needs-input')).toEqual([
      'crashed',
      'needs-input',
    ])
  })

  it('drops unknown/garbage tokens defensively', () => {
    expect(parseNotificationTriggers('needs-input,bogus-trigger')).toEqual(['needs-input'])
  })
})

describe('triggerIconKind', () => {
  it('classifies context-limit as bolt', () => {
    expect(triggerIconKind('context-limit')).toBe('bolt')
  })

  it.each(['needs-input', 'finished', 'crashed'] as const)('classifies %s as bell', (trigger) => {
    expect(triggerIconKind(trigger)).toBe('bell')
  })
})

describe('primaryRingColorClass', () => {
  it('returns undefined when there are no triggers', () => {
    expect(primaryRingColorClass([])).toBeUndefined()
  })

  it('prioritizes crashed over needs-input', () => {
    expect(primaryRingColorClass(['needs-input', 'crashed'])).toBe('ring-status-crashed')
  })

  it('prioritizes needs-input over context-limit', () => {
    expect(primaryRingColorClass(['context-limit', 'needs-input'])).toBe('ring-status-needsInput')
  })

  it('falls back to finished when it is the only trigger', () => {
    expect(primaryRingColorClass(['finished'])).toBe('ring-status-finished')
  })
})
