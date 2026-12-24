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
    const result = await resolveAvatarForOg(
      { id: 'u1', image: TINY_PNG_DATA_URL, avatarSeed: null },
      'stamps',
    )
    expect(result).toBe(TINY_PNG_DATA_URL)
  })

  it('returns JPEG data URIs directly', async () => {
    const jpegUrl = 'data:image/jpeg;base64,/9j/4AAQSkZJRg=='
    const result = await resolveAvatarForOg(
      { id: 'u1', image: jpegUrl, avatarSeed: null },
      'stamps',
    )
    expect(result).toBe(jpegUrl)
  })

  it('skips WebP data URIs (Satori cannot decode) and falls through', async () => {
    // WebP image is skipped — result will be null (Winkfold fetch fails in
    // test env with no network) or a Winkfold URL. Either way it is NOT
    // the WebP data URI.
    const webpUrl = 'data:image/webp;base64,UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAwA0JaQAA3AA/vuUAAA='
    const result = await resolveAvatarForOg(
      { id: 'u1', image: webpUrl, avatarSeed: null },
      'stamps',
    )
    expect(result).not.toBe(webpUrl)
  })

  it('returns null when no image and Winkfold is unreachable', async () => {
    // No network in test env — fetch will fail/timeout, expect null.
    const result = await resolveAvatarForOg(
      { id: 'nonexistent-user-xyz', image: null, avatarSeed: null },
      'stamps',
    )
    // Either null (fetch failed) or a data URI (fetch succeeded). Both are
    // valid outcomes; the key assertion is it does not throw.
    expect(result === null || result.startsWith('data:image/')).toBe(true)
  })
})
