import { describe, expect, it } from 'vitest'
import {
  initialRank,
  rankAfter,
  rankBefore,
  rankBetween,
} from '~/lib/lexorank'

describe('initialRank', () => {
  it('returns a non-empty string', () => {
    const r = initialRank()
    expect(typeof r).toBe('string')
    expect(r.length).toBeGreaterThan(0)
  })

  it('is deterministic', () => {
    expect(initialRank()).toBe(initialRank())
  })
})

describe('rankAfter', () => {
  it('returns a rank that sorts after the input', () => {
    const prev = initialRank()
    const next = rankAfter(prev)
    expect(next > prev).toBe(true)
  })

  it('is deterministic', () => {
    expect(rankAfter('i')).toBe(rankAfter('i'))
  })

  it('handles single character', () => {
    expect(rankAfter('a') > 'a').toBe(true)
  })

  it('carries on overflow of last char', () => {
    // 'z' is the max char; incrementing should carry
    const r = rankAfter('z')
    expect(r > 'z').toBe(true)
  })
})

describe('rankBefore', () => {
  it('returns a rank that sorts before the input', () => {
    const next = initialRank()
    const prev = rankBefore(next)
    expect(prev < next).toBe(true)
  })

  it('is deterministic', () => {
    expect(rankBefore('i')).toBe(rankBefore('i'))
  })
})

describe('rankBetween', () => {
  it('returns initialRank when both bounds are null', () => {
    expect(rankBetween(null, null)).toBe(initialRank())
  })

  it('returns a rank before next when prev is null', () => {
    const next = initialRank()
    const r = rankBetween(null, next)
    expect(r < next).toBe(true)
  })

  it('returns a rank after prev when next is null', () => {
    const prev = initialRank()
    const r = rankBetween(prev, null)
    expect(r > prev).toBe(true)
  })

  it('returns a rank strictly between two bounds', () => {
    const a = 'a'
    const z = 'z'
    const mid = rankBetween(a, z)
    expect(mid > a).toBe(true)
    expect(mid < z).toBe(true)
  })

  it('handles adjacent characters by deepening', () => {
    // 'a' and 'b' are adjacent in the alphabet
    const mid = rankBetween('a', 'b')
    expect(mid > 'a').toBe(true)
    expect(mid < 'b').toBe(true)
  })

  it('handles multi-char ranks with common prefix', () => {
    const mid = rankBetween('ai', 'ak')
    expect(mid > 'ai').toBe(true)
    expect(mid < 'ak').toBe(true)
  })

  it('throws when prev >= next', () => {
    expect(() => rankBetween('b', 'a')).toThrow()
    expect(() => rankBetween('a', 'a')).toThrow()
  })

  it('produces increasingly deep ranks for tight spaces', () => {
    // Repeatedly bisect the same interval — ranks should get longer
    let lo = 'a'
    let hi = 'b'
    let prevLen = 0
    for (let i = 0; i < 5; i++) {
      const mid = rankBetween(lo, hi)
      expect(mid > lo).toBe(true)
      expect(mid < hi).toBe(true)
      // Each bisection may need more characters
      expect(mid.length).toBeGreaterThanOrEqual(prevLen)
      prevLen = mid.length
      hi = mid
    }
  })

  it('is deterministic', () => {
    expect(rankBetween('a', 'z')).toBe(rankBetween('a', 'z'))
    expect(rankBetween('ai', 'ak')).toBe(rankBetween('ai', 'ak'))
  })

  it('maintains sort order across a sequence of inserts', () => {
    // Simulate inserting 20 items at the end
    const ranks: string[] = [initialRank()]
    for (let i = 0; i < 20; i++) {
      ranks.push(rankBetween(ranks[ranks.length - 1], null))
    }
    for (let i = 1; i < ranks.length; i++) {
      expect(ranks[i] > ranks[i - 1]).toBe(true)
    }
  })

  it('maintains sort order across a sequence of prepends', () => {
    const ranks: string[] = [initialRank()]
    for (let i = 0; i < 20; i++) {
      ranks.unshift(rankBetween(null, ranks[0]))
    }
    for (let i = 1; i < ranks.length; i++) {
      expect(ranks[i] > ranks[i - 1]).toBe(true)
    }
  })

  it('maintains sort order across interleaved inserts', () => {
    const ranks: string[] = [initialRank()]
    // Insert between every adjacent pair, deterministically
    for (let i = 0; i < 10; i++) {
      if (ranks.length < 2) {
        ranks.push(rankBetween(ranks[ranks.length - 1], null))
        continue
      }
      const idx = i % (ranks.length - 1)
      const mid = rankBetween(ranks[idx], ranks[idx + 1])
      ranks.splice(idx + 1, 0, mid)
    }
    for (let i = 1; i < ranks.length; i++) {
      expect(ranks[i] > ranks[i - 1]).toBe(true)
    }
  })
})
