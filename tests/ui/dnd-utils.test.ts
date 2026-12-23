import { describe, expect, it } from 'vitest'
import {
  computeMoveRank,
  computeCrossColumnRank,
  reorderList,
  filterCardsByTags,
} from '~/hooks/dnd-utils'

describe('computeMoveRank', () => {
  it('returns a rank after the last item when overId is null', () => {
    const items = [
      { id: 'a', position: 'a' },
      { id: 'b', position: 'c' },
    ]
    const rank = computeMoveRank(items, 'a', null)
    expect(rank > 'c').toBe(true)
  })

  it('returns initialRank for empty list', () => {
    const rank = computeMoveRank([], 'x', null)
    expect(typeof rank).toBe('string')
    expect(rank.length).toBeGreaterThan(0)
  })

  it('computes rank between two items when moving down', () => {
    const items = [
      { id: 'a', position: 'a' },
      { id: 'b', position: 'i' },
      { id: 'c', position: 'z' },
    ]
    // Move 'a' after 'b' (between 'i' and 'z')
    const rank = computeMoveRank(items, 'a', 'b')
    expect(rank > 'i').toBe(true)
    expect(rank < 'z').toBe(true)
  })

  it('computes rank before first item when moving up', () => {
    const items = [
      { id: 'a', position: 'i' },
      { id: 'b', position: 'r' },
      { id: 'c', position: 'z' },
    ]
    // Move 'c' before 'a'
    const rank = computeMoveRank(items, 'c', 'a')
    expect(rank < 'i').toBe(true)
  })

  it('computes rank between two items when moving up', () => {
    const items = [
      { id: 'a', position: 'a' },
      { id: 'b', position: 'i' },
      { id: 'c', position: 'z' },
    ]
    // Move 'c' before 'b' (between 'a' and 'i')
    const rank = computeMoveRank(items, 'c', 'b')
    expect(rank > 'a').toBe(true)
    expect(rank < 'i').toBe(true)
  })
})

describe('computeCrossColumnRank', () => {
  it('returns initialRank for empty target column', () => {
    const rank = computeCrossColumnRank([], null)
    expect(typeof rank).toBe('string')
    expect(rank.length).toBeGreaterThan(0)
  })

  it('returns rank after last card when overCardId is null', () => {
    const target = [
      { id: 'x', position: 'a' },
      { id: 'y', position: 'z' },
    ]
    const rank = computeCrossColumnRank(target, null)
    expect(rank > 'z').toBe(true)
  })

  it('returns rank before first card when hovering first', () => {
    const target = [
      { id: 'x', position: 'i' },
      { id: 'y', position: 'z' },
    ]
    const rank = computeCrossColumnRank(target, 'x')
    expect(rank < 'i').toBe(true)
  })

  it('returns rank between two cards when hovering middle', () => {
    const target = [
      { id: 'x', position: 'a' },
      { id: 'y', position: 'i' },
      { id: 'z', position: 'z' },
    ]
    const rank = computeCrossColumnRank(target, 'y')
    expect(rank > 'a').toBe(true)
    expect(rank < 'i').toBe(true)
  })
})

describe('reorderList', () => {
  it('moves item to end when overId is null', () => {
    const items = [
      { id: 'a', position: 'a' },
      { id: 'b', position: 'i' },
      { id: 'c', position: 'z' },
    ]
    const result = reorderList(items, 'a', null)
    expect(result.map((i) => i.id)).toEqual(['b', 'c', 'a'])
  })

  it('moves item down past another', () => {
    const items = [
      { id: 'a', position: 'a' },
      { id: 'b', position: 'i' },
      { id: 'c', position: 'z' },
    ]
    const result = reorderList(items, 'a', 'b')
    expect(result.map((i) => i.id)).toEqual(['b', 'a', 'c'])
  })

  it('moves item up before another', () => {
    const items = [
      { id: 'a', position: 'a' },
      { id: 'b', position: 'i' },
      { id: 'c', position: 'z' },
    ]
    const result = reorderList(items, 'c', 'a')
    expect(result.map((i) => i.id)).toEqual(['c', 'a', 'b'])
  })

  it('returns sorted list when activeId not found', () => {
    const items = [
      { id: 'b', position: 'i' },
      { id: 'a', position: 'a' },
    ]
    const result = reorderList(items, 'x', null)
    expect(result.map((i) => i.id)).toEqual(['a', 'b'])
  })
})

describe('filterCardsByTags', () => {
  const cards = [
    { id: '1', tags: [{ id: 'tag-a' }, { id: 'tag-b' }] },
    { id: '2', tags: [{ id: 'tag-a' }] },
    { id: '3', tags: [{ id: 'tag-b' }] },
    { id: '4', tags: [] },
    { id: '5' }, // no tags property
  ]

  it('returns all cards when no tags active', () => {
    const result = filterCardsByTags(cards, new Set())
    expect(result).toHaveLength(5)
  })

  it('filters by single tag (AND semantics)', () => {
    const result = filterCardsByTags(cards, new Set(['tag-a']))
    expect(result.map((c) => c.id)).toEqual(['1', '2'])
  })

  it('filters by multiple tags (AND semantics)', () => {
    const result = filterCardsByTags(cards, new Set(['tag-a', 'tag-b']))
    expect(result.map((c) => c.id)).toEqual(['1'])
  })

  it('returns empty when no cards match', () => {
    const result = filterCardsByTags(cards, new Set(['tag-x']))
    expect(result).toHaveLength(0)
  })

  it('handles cards with no tags property', () => {
    const result = filterCardsByTags(cards, new Set(['tag-a']))
    expect(result.find((c) => c.id === '5')).toBeUndefined()
  })
})
