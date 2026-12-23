import { describe, expect, it } from 'vitest'
import { slugify, uniqueSlug } from '~/lib/slug'

describe('slugify', () => {
  it('converts uppercase to lowercase', () => {
    expect(slugify('UPPERCASE')).toBe('uppercase')
    expect(slugify('Hello World')).toBe('hello-world')
  })

  it('strips diacritics from accented characters', () => {
    expect(slugify('Déjà Vu')).toBe('deja-vu')
    expect(slugify('Crème Brûlée')).toBe('creme-brulee')
    expect(slugify('naïve')).toBe('naive')
  })

  it('replaces emoji and punctuation with hyphens', () => {
    expect(slugify('emoji 🎉🎊 party')).toBe('emoji-party')
    expect(slugify('hello!!!world???')).toBe('hello-world')
    expect(slugify('foo...bar---baz')).toBe('foo-bar-baz')
  })

  it('trims leading and trailing hyphens', () => {
    expect(slugify('---hello---')).toBe('hello')
    expect(slugify('!!!hello!!!')).toBe('hello')
  })

  it('collapses consecutive non-alphanumeric runs into single hyphens', () => {
    expect(slugify('a   b')).toBe('a-b')
    expect(slugify('a---b')).toBe('a-b')
    expect(slugify('a!!!???b')).toBe('a-b')
  })

  it('falls back to "item" when result is empty', () => {
    expect(slugify('!!!')).toBe('item')
    expect(slugify('')).toBe('item')
    expect(slugify('🎉🎊')).toBe('item')
  })

  it('uses custom fallback when provided', () => {
    expect(slugify('!!!', 'user')).toBe('user')
    expect(slugify('', 'board')).toBe('board')
  })

  it('caps at 64 characters', () => {
    const long = 'a'.repeat(100)
    const result = slugify(long)
    expect(result.length).toBe(64)
    expect(result).toBe('a'.repeat(64))
  })

  it('handles the example from the spec', () => {
    expect(slugify('Klui Roadmap V1')).toBe('klui-roadmap-v1')
    expect(slugify('Demo User')).toBe('demo-user')
  })
})

describe('uniqueSlug', () => {
  it('returns base when no collision', async () => {
    const result = await uniqueSlug('roadmap', async () => false)
    expect(result).toBe('roadmap')
  })

  it('appends -2 on first collision', async () => {
    const taken = new Set(['roadmap'])
    const result = await uniqueSlug('roadmap', async (s) => taken.has(s))
    expect(result).toBe('roadmap-2')
  })

  it('appends -3 when -2 is also taken', async () => {
    const taken = new Set(['roadmap', 'roadmap-2'])
    const result = await uniqueSlug('roadmap', async (s) => taken.has(s))
    expect(result).toBe('roadmap-3')
  })

  it('increments until finding an unused candidate', async () => {
    const taken = new Set(['roadmap', 'roadmap-2', 'roadmap-3', 'roadmap-4'])
    const result = await uniqueSlug('roadmap', async (s) => taken.has(s))
    expect(result).toBe('roadmap-5')
  })
})
