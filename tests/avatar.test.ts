import { describe, expect, it } from 'vitest'
import { avatarUrlForUser, buildAvatarUrl } from '~/lib/avatar'

describe('buildAvatarUrl', () => {
  it('returns a data:image/svg+xml;utf8 URI', () => {
    const url = buildAvatarUrl('user123')
    expect(url.startsWith('data:image/svg+xml;utf8,')).toBe(true)
  })

  it('encodes the SVG with encodeURIComponent', () => {
    const url = buildAvatarUrl('user123')
    const encoded = url.replace('data:image/svg+xml;utf8,', '')
    const decoded = decodeURIComponent(encoded)
    expect(decoded).toContain('<svg')
    expect(decoded).toContain('</svg>')
  })

  it('is deterministic — same seed produces same output', () => {
    const a = buildAvatarUrl('seed-a')
    const b = buildAvatarUrl('seed-a')
    expect(a).toBe(b)
  })

  it('produces different output for different seeds', () => {
    const a = buildAvatarUrl('seed-a')
    const b = buildAvatarUrl('seed-b')
    expect(a).not.toBe(b)
  })

  it('handles special characters in seed', () => {
    const url = buildAvatarUrl('hello world&foo=bar')
    expect(url.startsWith('data:image/svg+xml;utf8,')).toBe(true)
    const decoded = decodeURIComponent(
      url.replace('data:image/svg+xml;utf8,', ''),
    )
    expect(decoded).toContain('<svg')
  })

  it('handles email-like seeds', () => {
    const url = buildAvatarUrl('user@example.com')
    expect(url.startsWith('data:image/svg+xml;utf8,')).toBe(true)
  })
})

describe('avatarUrlForUser', () => {
  it('generates minidenticon when no image is set', () => {
    const url = avatarUrlForUser({ id: 'id-1', email: 'a@b.c' })
    expect(url.startsWith('data:image/svg+xml;utf8,')).toBe(true)
  })

  it('uses avatarSeed when present', () => {
    const withSeed = avatarUrlForUser({
      id: 'id-1',
      email: 'a@b.c',
      avatarSeed: 'custom-seed',
    })
    const withId = avatarUrlForUser({
      id: 'id-1',
      email: 'a@b.c',
      avatarSeed: null,
    })
    expect(withSeed).not.toBe(withId)
    // Verify it matches building directly from the seed
    expect(withSeed).toBe(buildAvatarUrl('custom-seed'))
  })

  it('falls back to id when avatarSeed is null', () => {
    const url = avatarUrlForUser({
      id: 'id-1',
      email: 'a@b.c',
      avatarSeed: null,
    })
    expect(url).toBe(buildAvatarUrl('id-1'))
  })

  it('falls back to id when avatarSeed is undefined', () => {
    const url = avatarUrlForUser({ id: 'id-1', email: 'a@b.c' })
    expect(url).toBe(buildAvatarUrl('id-1'))
  })

  it('preserves custom uploaded PFP data URLs', () => {
    const dataUrl = 'data:image/png;base64,iVBORw0KGgo='
    const url = avatarUrlForUser({
      id: 'id-1',
      email: 'a@b.c',
      image: dataUrl,
    })
    expect(url).toBe(dataUrl)
  })

  it('preserves WebP data URLs', () => {
    const dataUrl = 'data:image/webp;base64,UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAwA0JaQAA3AA/vuUAAA='
    const url = avatarUrlForUser({
      id: 'id-1',
      email: 'a@b.c',
      image: dataUrl,
    })
    expect(url).toBe(dataUrl)
  })

  it('preserves Klui Hub SSO HTTPS avatar URLs', () => {
    const ssoUrl = 'https://auth.klui.fr/api/avatar/user_123'
    const url = avatarUrlForUser({
      id: 'id-1',
      email: 'a@b.c',
      image: ssoUrl,
    })
    expect(url).toBe(ssoUrl)
  })

  it('preserves SSO URLs with query params', () => {
    const ssoUrl = 'https://auth.klui.fr/api/avatar/user_123?size=256'
    const url = avatarUrlForUser({
      id: 'id-1',
      email: 'a@b.c',
      image: ssoUrl,
    })
    expect(url).toBe(ssoUrl)
  })

  it('custom PFP takes priority over avatarSeed', () => {
    const dataUrl = 'data:image/png;base64,iVBORw0KGgo='
    const url = avatarUrlForUser({
      id: 'id-1',
      email: 'a@b.c',
      image: dataUrl,
      avatarSeed: 'custom-seed',
    })
    expect(url).toBe(dataUrl)
  })

  it('SSO URL takes priority over avatarSeed', () => {
    const ssoUrl = 'https://auth.klui.fr/api/avatar/user_123'
    const url = avatarUrlForUser({
      id: 'id-1',
      email: 'a@b.c',
      image: ssoUrl,
      avatarSeed: 'custom-seed',
    })
    expect(url).toBe(ssoUrl)
  })

  it('ignores non-avatar HTTPS URLs and falls back to minidenticon', () => {
    const url = avatarUrlForUser({
      id: 'id-1',
      email: 'a@b.c',
      image: 'https://example.com/some/other/image.png',
    })
    expect(url.startsWith('data:image/svg+xml;utf8,')).toBe(true)
  })
})
