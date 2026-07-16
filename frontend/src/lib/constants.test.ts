import { describe, it, expect } from 'vitest'
import { CONTEXT_THRESHOLDS, getContextBand } from './constants'

describe('CONTEXT_THRESHOLDS', () => {
  it('should define all four bands with correct ranges', () => {
    expect(CONTEXT_THRESHOLDS.GREEN).toEqual({ min: 0, max: 59 })
    expect(CONTEXT_THRESHOLDS.YELLOW).toEqual({ min: 60, max: 79 })
    expect(CONTEXT_THRESHOLDS.ORANGE).toEqual({ min: 80, max: 92 })
    expect(CONTEXT_THRESHOLDS.RED).toEqual({ min: 93, max: 100 })
  })
})

describe('getContextBand', () => {
  it('should return "green" for 0-59%', () => {
    expect(getContextBand(0)).toBe('green')
    expect(getContextBand(30)).toBe('green')
    expect(getContextBand(59)).toBe('green')
  })

  it('should return "yellow" for 60-79%', () => {
    expect(getContextBand(60)).toBe('yellow')
    expect(getContextBand(70)).toBe('yellow')
    expect(getContextBand(79)).toBe('yellow')
  })

  it('should return "orange" for 80-92%', () => {
    expect(getContextBand(80)).toBe('orange')
    expect(getContextBand(86)).toBe('orange')
    expect(getContextBand(92)).toBe('orange')
  })

  it('should return "red" for 93-100%', () => {
    expect(getContextBand(93)).toBe('red')
    expect(getContextBand(96)).toBe('red')
    expect(getContextBand(100)).toBe('red')
  })
})
