import { describe, expect, it } from 'vitest'
import {
  initialRank,
  rankAfter,
  rankBefore,
  rankBetween,
} from '~/lib/lexorank'

/**
 * Lexorank integration tests for move operations.
 *
 * Verifies that the fractional ranking used by moveCard and moveColumn
 * produces correct ordering for common move scenarios.
 */

describe('moveCard position computation', () => {
  it('append to empty column uses initialRank', () => {
    const pos = initialRank()
    expect(typeof pos).toBe('string')
    expect(pos.length).toBeGreaterThan(0)
  })

  it('append after last card produces increasing rank', () => {
    const first = initialRank()
    const second = rankAfter(first)
    const third = rankAfter(second)
    expect(first < second).toBe(true)
    expect(second < third).toBe(true)
  })

  it('prepend before first card produces decreasing rank', () => {
    const first = initialRank()
    const prepended = rankBefore(first)
    expect(prepended < first).toBe(true)
  })

  it('insert between two cards produces intermediate rank', () => {
    const a = initialRank()
    const c = rankAfter(a)
    const b = rankBetween(a, c)
    expect(a < b).toBe(true)
    expect(b < c).toBe(true)
  })

  it('move to end of target column appends after last', () => {
    // Simulate: column has cards at ranks [r1, r2, r3]
    const r1 = initialRank()
    const r2 = rankAfter(r1)
    const r3 = rankAfter(r2)
    // Moving a new card to the end:
    const newRank = rankAfter(r3)
    expect(newRank > r3).toBe(true)
  })

  it('handles repeated bisection without running out of space', () => {
    let lo = 'a'
    let hi = 'b'
    for (let i = 0; i < 20; i++) {
      const mid = rankBetween(lo, hi)
      expect(mid > lo).toBe(true)
      expect(mid < hi).toBe(true)
      // Alternate which bound we replace to stress both sides.
      if (i % 2 === 0) hi = mid
      else lo = mid
    }
  })
})

describe('moveColumn position computation', () => {
  it('same lexorank functions apply to columns', () => {
    const col1 = initialRank()
    const col2 = rankAfter(col1)
    const col3 = rankAfter(col2)
    expect(col1 < col2).toBe(true)
    expect(col2 < col3).toBe(true)

    // Move col3 between col1 and col2:
    const moved = rankBetween(col1, col2)
    expect(col1 < moved).toBe(true)
    expect(moved < col2).toBe(true)
  })
})
