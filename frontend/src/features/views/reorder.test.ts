import { describe, expect, it } from 'vitest'
import { moveItem } from './reorder'

describe('moveItem', () => {
  it('moves an item up (direction -1)', () => {
    expect(moveItem(['a', 'b', 'c'], 1, -1)).toEqual(['b', 'a', 'c'])
  })

  it('moves an item down (direction +1)', () => {
    expect(moveItem(['a', 'b', 'c'], 1, 1)).toEqual(['a', 'c', 'b'])
  })

  it('is a no-op (same reference) when moving the first item up', () => {
    const items = ['a', 'b', 'c']
    const result = moveItem(items, 0, -1)
    expect(result).toBe(items)
  })

  it('is a no-op (same reference) when moving the last item down', () => {
    const items = ['a', 'b', 'c']
    const result = moveItem(items, 2, 1)
    expect(result).toBe(items)
  })

  it('is a no-op for an out-of-range index', () => {
    const items = ['a', 'b', 'c']
    expect(moveItem(items, 5, -1)).toBe(items)
    expect(moveItem(items, -1, 1)).toBe(items)
  })

  it('does not mutate the input array', () => {
    const items = ['a', 'b', 'c']
    const copy = [...items]
    moveItem(items, 1, -1)
    expect(items).toEqual(copy)
  })
})
