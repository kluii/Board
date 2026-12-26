import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  renderBoardOgImage,
  renderDefaultOgImage,
  resolveAvatarForOg,
} from '~/lib/og'

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

function assertValidPng(png: Uint8Array) {
  expect(png.length).toBeGreaterThan(5000)
  for (let i = 0; i < PNG_MAGIC.length; i++) {
    expect(png[i]).toBe(PNG_MAGIC[i])
  }
}

/** Tiny valid PNG (1x1) as a data URI for avatar tests. */
const TINY_PNG_DATA_URL = (() => {
  const path = join(process.cwd(), 'public', 'logos', 'klui-white.png')
  const buf = readFileSync(path)
  return `data:image/png;base64,${buf.toString('base64')}`
})()

describe('renderDefaultOgImage', () => {
  it('returns a valid non-empty PNG', async () => {
    const png = await renderDefaultOgImage()
    assertValidPng(png)
  })
})

describe('renderBoardOgImage', () => {
  it('returns a valid PNG with null avatar (initials fallback)', async () => {
    const png = await renderBoardOgImage({
      boardTitle: 'My Board',
      ownerName: 'John Doe',
      ownerAvatarDataUrl: null,
    })
    assertValidPng(png)
  })

  it('returns a valid PNG with an embedded PNG data-URL avatar', async () => {
    const png = await renderBoardOgImage({
      boardTitle: 'Project Phoenix',
      ownerName: 'Alice Wonder',
      ownerAvatarDataUrl: TINY_PNG_DATA_URL,
    })
    assertValidPng(png)
  })

  it('handles very long board titles without crashing', async () => {
    const png = await renderBoardOgImage({
      boardTitle:
        'This is an extremely long board title that keeps going and going and should be cleanly truncated or wrapped to at most two lines without overflowing or crashing the Satori renderer at all',
      ownerName: 'Jane Smith',
      ownerAvatarDataUrl: null,
    })
    assertValidPng(png)
  })

  it('handles single-character names and empty-ish input gracefully', async () => {
    const png = await renderBoardOgImage({
      boardTitle: 'X',
      ownerName: 'A',
      ownerAvatarDataUrl: null,
    })
    assertValidPng(png)
  })
})

describe('resolveAvatarForOg', () => {
  it('returns PNG data URIs directly', async () => {
    const result = await resolveAvatarForOg({
      id: 'u1',
      image: TINY_PNG_DATA_URL,
      avatarSeed: null,
    })
    expect(result).toBe(TINY_PNG_DATA_URL)
  })

  it('returns JPEG data URIs directly', async () => {
    const jpegUrl = 'data:image/jpeg;base64,/9j/4AAQSkZJRg=='
    const result = await resolveAvatarForOg({
      id: 'u1',
      image: jpegUrl,
      avatarSeed: null,
    })
    expect(result).toBe(jpegUrl)
  })

  it('skips WebP data URIs (Satori cannot decode) and falls through to minidenticon', async () => {
    const webpUrl =
      'data:image/webp;base64,UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAwA0JaQAA3AA/vuUAAA='
    const result = await resolveAvatarForOg({
      id: 'u1',
      image: webpUrl,
      avatarSeed: null,
    })
    expect(result).not.toBe(webpUrl)
    // Falls through to a minidenticon SVG data URI.
    expect(result?.startsWith('data:image/svg+xml;utf8,')).toBe(true)
  })

  it('returns a minidenticon SVG data URI when no image is set', async () => {
    const result = await resolveAvatarForOg({
      id: 'nonexistent-user-xyz',
      image: null,
      avatarSeed: null,
    })
    expect(result?.startsWith('data:image/svg+xml;utf8,')).toBe(true)
  })

  it('uses avatarSeed for minidenticon generation', async () => {
    const result = await resolveAvatarForOg({
      id: 'u1',
      image: null,
      avatarSeed: 'custom-seed',
    })
    const expected = await resolveAvatarForOg({
      id: 'custom-seed',
      image: null,
      avatarSeed: null,
    })
    expect(result).toBe(expected)
  })

  it('returns null for SSO HTTPS avatar URLs when fetch fails (no network)', async () => {
    // No network in test env — fetch will fail, expect null.
    const result = await resolveAvatarForOg({
      id: 'u1',
      image: 'https://auth.klui.fr/api/avatar/user_123',
      avatarSeed: null,
    })
    expect(result).toBeNull()
  })
})
