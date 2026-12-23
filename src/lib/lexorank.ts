/**
 * Deterministic fractional ranking.
 *
 * Ranks are strings over a base-36 alphabet (`0-9a-z`), compared
 * lexicographically. The scheme is based on fractional indexing: between any
 * two distinct ranks there is always another rank, so items can be reordered
 * by updating a single row.
 *
 * Invariant: a valid rank never ends with the zero digit (`0`). This keeps
 * the ordering dense — there is always room to bisect further.
 *
 * Algorithm (after https://observablehq.com/@dgreensp/implementing-fractional-indexing):
 * 1. Strip the longest common prefix of the two bounds.
 * 2. If the first differing digits have a gap > 1, emit the midpoint digit.
 * 3. If they are consecutive, descend into the lower bound's suffix.
 */

const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz'
const BASE = ALPHABET.length // 36
const ZERO = ALPHABET[0] // '0'

/** Lookup table: char code -> digit index. */
const DIGIT_INDEX = new Uint8Array(256)
for (let i = 0; i < ALPHABET.length; i++) {
  DIGIT_INDEX[ALPHABET.charCodeAt(i)] = i
}

function digitValue(char: string | undefined): number {
  if (char === undefined) return 0
  return DIGIT_INDEX[char.charCodeAt(0)]
}

/**
 * Compute a rank that sorts strictly between `a` and `b`.
 *
 * Preconditions:
 * - `a < b` lexicographically (when both are non-null)
 * - Neither `a` nor `b` ends with the zero digit
 * - `a` may be null (meaning "negative infinity")
 * - `b` may be null (meaning "positive infinity")
 *
 * @param a - Lower bound, or null for "beginning of list".
 * @param b - Upper bound, or null for "end of list".
 * @returns A rank string that sorts strictly between the bounds.
 */
function midpoint(a: string | null, b: string | null): string {
  if (b !== null && a !== null && a >= b) {
    throw new Error(`midpoint: a ("${a}") >= b ("${b}")`)
  }
  if (a !== null && a.endsWith(ZERO)) {
    throw new Error(`midpoint: a ("${a}") has trailing zero`)
  }
  if (b !== null && b.endsWith(ZERO)) {
    throw new Error(`midpoint: b ("${b}") has trailing zero`)
  }

  // Strip the longest common prefix. Pad `a` with zeros as we go — `b` cannot
  // end before `a` while traversing the common prefix.
  if (b !== null) {
    let n = 0
    const aStr = a ?? ''
    while (n < b.length && (aStr[n] ?? ZERO) === b[n]) n++
    if (n > 0) {
      return b.slice(0, n) + midpoint(aStr.slice(n), b.slice(n))
    }
  }

  // First digits (or lack of digit) are different.
  const digitA = a !== null && a.length > 0 ? digitValue(a[0]) : 0
  const digitB = b !== null && b.length > 0 ? digitValue(b[0]) : BASE

  if (digitB - digitA > 1) {
    const midDigit = Math.round(0.5 * (digitA + digitB))
    return ALPHABET[midDigit]
  }

  // First digits are consecutive.
  if (b !== null && b.length > 1) {
    // `b` has more digits — its first digit alone sorts between a and b.
    return b[0]
  }

  // `b` is null or a single digit. Descend into `a`'s suffix.
  // digitA is the digit just below b's digit (or the last digit if b is null).
  const nextA = a !== null ? a.slice(1) : ''
  return ALPHABET[digitA] + midpoint(nextA === '' ? null : nextA, null)
}

/**
 * Return the initial rank for the first item in a list.
 * The midpoint of the entire alphabet space, leaving room on both sides.
 */
export function initialRank(): string {
  return midpoint(null, null)
}

/**
 * Return a rank that sorts strictly after `prev`.
 * Use when appending to the end of a list.
 *
 * @param prev - The current last rank in the list.
 */
export function rankAfter(prev: string): string {
  return midpoint(prev, null)
}

/**
 * Return a rank that sorts strictly before `next`.
 * Use when prepending to the beginning of a list.
 *
 * @param next - The current first rank in the list.
 */
export function rankBefore(next: string): string {
  return midpoint(null, next)
}

/**
 * Return a rank that sorts strictly between `prev` and `next`.
 * Both bounds are exclusive. Pass null for an open bound.
 *
 * @param prev - Rank of the preceding item, or null for "beginning".
 * @param next - Rank of the following item, or null for "end".
 * @throws {Error} When both bounds are non-null and `prev >= next`.
 *
 * @example
 *   rankBetween('a', 'c')   // 'b'
 *   rankBetween('a', null)  // 'ai' (something after 'a')
 *   rankBetween(null, 'b')  // '9' (something before 'b')
 *   rankBetween(null, null) // 'i' (midpoint of the whole space)
 */
export function rankBetween(
  prev: string | null,
  next: string | null,
): string {
  return midpoint(prev, next)
}

/** Maximum accepted length for a caller-supplied rank. */
export const MAX_RANK_LENGTH = 256

/**
 * Check whether a string is a valid fractional rank.
 *
 * A valid rank is 1-256 chars over the base-36 alphabet and never ends
 * with the zero digit (the density invariant). Used to validate
 * caller-supplied `position` values before they reach the database.
 *
 * @param rank - The candidate rank string.
 */
export function isValidRank(rank: string): boolean {
  return (
    typeof rank === 'string' &&
    rank.length > 0 &&
    rank.length <= MAX_RANK_LENGTH &&
    /^[0-9a-z]*[1-9a-z]$/.test(rank)
  )
}

/**
 * Compare two ranks with plain ASCII order — the same ordering
 * `midpoint` assumes. `localeCompare` must NOT be used for ranks: it
 * orders punctuation and case differently and can disagree with the
 * algorithm.
 */
export function compareRanks(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}
