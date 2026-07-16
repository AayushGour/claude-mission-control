import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { getRecentFolders, addRecentFolder, clearRecentFolders } from './recentFolders'

describe('recentFolders', () => {
  beforeEach(() => {
    clearRecentFolders()
  })

  afterEach(() => {
    clearRecentFolders()
  })

  it('returns empty array when no recent folders stored', () => {
    expect(getRecentFolders()).toEqual([])
  })

  it('adds a single folder', () => {
    addRecentFolder('~/dev/project')
    expect(getRecentFolders()).toEqual(['~/dev/project'])
  })

  it('keeps most-recent folder at the front', () => {
    addRecentFolder('~/dev/project1')
    addRecentFolder('~/dev/project2')
    expect(getRecentFolders()).toEqual(['~/dev/project2', '~/dev/project1'])
  })

  it('deduplicates: moving existing folder to front', () => {
    addRecentFolder('~/dev/project1')
    addRecentFolder('~/dev/project2')
    addRecentFolder('~/dev/project1') // Add again
    expect(getRecentFolders()).toEqual(['~/dev/project1', '~/dev/project2'])
  })

  it('limits to 5 most-recent folders', () => {
    for (let i = 1; i <= 7; i++) {
      addRecentFolder(`~/dev/project${i}`)
    }
    const recent = getRecentFolders()
    expect(recent).toHaveLength(5)
    expect(recent[0]).toBe('~/dev/project7') // Most recent
    expect(recent[4]).toBe('~/dev/project3') // Oldest (within limit)
  })

  it('ignores empty or whitespace-only folders', () => {
    addRecentFolder('~/dev/project1')
    addRecentFolder('')
    addRecentFolder('  ')
    expect(getRecentFolders()).toEqual(['~/dev/project1'])
  })

  it('handles localStorage unavailability gracefully', () => {
    const originalGetItem = Storage.prototype.getItem
    const originalSetItem = Storage.prototype.setItem
    const originalRemoveItem = Storage.prototype.removeItem

    Storage.prototype.getItem = () => {
      throw new Error('localStorage unavailable')
    }
    Storage.prototype.setItem = () => {
      throw new Error('localStorage unavailable')
    }
    Storage.prototype.removeItem = () => {
      throw new Error('localStorage unavailable')
    }

    // Should not throw
    expect(() => {
      addRecentFolder('~/dev/project')
      getRecentFolders()
      clearRecentFolders()
    }).not.toThrow()

    Storage.prototype.getItem = originalGetItem
    Storage.prototype.setItem = originalSetItem
    Storage.prototype.removeItem = originalRemoveItem
  })
})
