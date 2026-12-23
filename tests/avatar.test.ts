import { describe, expect, it } from 'vitest'
import {
  DEFAULT_WINKFOLD_STYLE,
  WINKFOLD_STYLES,
  avatarUrlForUser,
  buildAvatarUrl,
  parseWinkfoldStyle,
} from '~/lib/avatar'

describe('parseWinkfoldStyle', () => {
  it('returns default for undefined', () => {
    expect(parseWinkfoldStyle(undefined)).toBe(DEFAULT_WINKFOLD_STYLE)
  })

  it('returns default for null', () => {
    expect(parseWinkfoldStyle(null)).toBe(DEFAULT_WINKFOLD_STYLE)
  })

  it('returns default for empty string', () => {
    expect(parseWinkfoldStyle('')).toBe(DEFAULT_WINKFOLD_STYLE)
  })

  it('returns the style when valid', () => {
    for (const style of WINKFOLD_STYLES) {
      expect(parseWinkfoldStyle(style)).toBe(style)
    }
  })

  it('normalizes case and whitespace', () => {
    expect(parseWinkfoldStyle('  STAMPS  ')).toBe('stamps')
    expect(parseWinkfoldStyle('Pixels')).toBe('pixels')
  })

  it('returns default for unknown style', () => {
    expect(parseWinkfoldStyle('nonexistent')).toBe(DEFAULT_WINKFOLD_STYLE)
    expect(parseWinkfoldStyle('foobar')).toBe(DEFAULT_WINKFOLD_STYLE)
  })
})

describe('buildAvatarUrl', () => {
  it('builds the correct base URL', () => {
    const url = buildAvatarUrl('user123', 'stamps')
    expect(url.startsWith('https://winkfold.akoder.xyz/api/avatar?')).toBe(true)
  })

  it('includes name and pack query params', () => {
    const url = buildAvatarUrl('user123', 'stamps')
    expect(url).toContain('name=user123')
    expect(url).toContain('pack=stamps')
  })

  it('URL-encodes the seed', () => {
    const url = buildAvatarUrl('user@example.com', 'stamps')
    expect(url).toContain('name=user%40example.com')
  })

  it('URL-encodes special characters in seed', () => {
    const url = buildAvatarUrl('hello world&foo=bar', 'stamps')
    expect(url).toContain('name=hello%20world%26foo%3Dbar')
  })

  it('defaults to the default style when pack is omitted', () => {
    const url = buildAvatarUrl('seed')
    expect(url).toContain(`pack=${DEFAULT_WINKFOLD_STYLE}`)
  })

  it('produces different URLs for different seeds', () => {
    const a = buildAvatarUrl('seed-a', 'stamps')
    const b = buildAvatarUrl('seed-b', 'stamps')
    expect(a).not.toBe(b)
  })

  it('produces different URLs for different packs', () => {
    const a = buildAvatarUrl('seed', 'stamps')
    const b = buildAvatarUrl('seed', 'pixels')
    expect(a).not.toBe(b)
  })
})

describe('avatarUrlForUser', () => {
  it('uses avatarSeed when present', () => {
    const url = avatarUrlForUser({
      id: 'id-1',
      email: 'a@b.c',
      avatarSeed: 'custom-seed',
    })
    expect(url).toContain('name=custom-seed')
  })

  it('falls back to id when avatarSeed is null', () => {
    const url = avatarUrlForUser({
      id: 'id-1',
      email: 'a@b.c',
      avatarSeed: null,
    })
    expect(url).toContain('name=id-1')
  })

  it('falls back to id when avatarSeed is undefined', () => {
    const url = avatarUrlForUser({
      id: 'id-1',
      email: 'a@b.c',
    })
    expect(url).toContain('name=id-1')
  })

  it('respects the pack argument', () => {
    const url = avatarUrlForUser(
      { id: 'id-1', email: 'a@b.c', avatarSeed: null },
      'bloom',
    )
    expect(url).toContain('pack=bloom')
  })
})

describe('WINKFOLD_STYLES', () => {
  it('contains exactly the 8 expected styles', () => {
    expect(WINKFOLD_STYLES).toHaveLength(8)
    expect(WINKFOLD_STYLES).toEqual([
      'all',
      'doodles',
      'blocks',
      'profiles',
      'bloom',
      'stamps',
      'pixels',
      'blots',
    ])
  })

  it('default style is in the list', () => {
    expect(WINKFOLD_STYLES).toContain(DEFAULT_WINKFOLD_STYLE)
  })
})
