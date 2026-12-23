import { describe, expect, it } from 'vitest'
import {
  MAX_AVATAR_BYTES,
  validateAvatarDataUrl,
} from '~/lib/avatar-upload'

/** Build a data URL from raw bytes + mime type. */
function makeDataUrl(mime: string, bytes: number[]): string {
  // Build in chunks to avoid call stack overflow on large payloads.
  const chunkSize = 8192
  let binary = ''
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.slice(i, i + chunkSize))
  }
  return `data:${mime};base64,${btoa(binary)}`
}

/** Minimal valid PNG header (8 bytes magic + padding). */
const PNG_BYTES = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]

/** Minimal valid JPEG header (3 bytes magic + padding). */
const JPEG_BYTES = [0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]

/** Minimal valid WebP header (RIFF....WEBP + padding). */
const WEBP_BYTES = [
  0x52, 0x49, 0x46, 0x46, // RIFF
  0, 0, 0, 0, // size placeholder
  0x57, 0x45, 0x42, 0x50, // WEBP
  0, 0, 0, 0,
]

describe('validateAvatarDataUrl', () => {
  it('accepts a valid PNG data URL', () => {
    const result = validateAvatarDataUrl(makeDataUrl('image/png', PNG_BYTES))
    expect(result.valid).toBe(true)
    expect(result.mimeType).toBe('image/png')
  })

  it('accepts a valid JPEG data URL', () => {
    const result = validateAvatarDataUrl(
      makeDataUrl('image/jpeg', JPEG_BYTES),
    )
    expect(result.valid).toBe(true)
    expect(result.mimeType).toBe('image/jpeg')
  })

  it('accepts a valid WebP data URL', () => {
    const result = validateAvatarDataUrl(
      makeDataUrl('image/webp', WEBP_BYTES),
    )
    expect(result.valid).toBe(true)
    expect(result.mimeType).toBe('image/webp')
  })

  it('rejects empty string', () => {
    const result = validateAvatarDataUrl('')
    expect(result.valid).toBe(false)
    expect(result.error).toBeTruthy()
  })

  it('rejects non-data-URL string', () => {
    const result = validateAvatarDataUrl('https://example.com/evil.svg')
    expect(result.valid).toBe(false)
  })

  it('rejects SVG mime type', () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>`
    const dataUrl = `data:image/svg+xml;base64,${btoa(svg)}`
    const result = validateAvatarDataUrl(dataUrl)
    expect(result.valid).toBe(false)
    expect(result.error).toContain('Unsupported image type')
  })

  it('rejects HTML mime type', () => {
    const html = `<script>alert(1)</script>`
    const dataUrl = `data:text/html;base64,${btoa(html)}`
    const result = validateAvatarDataUrl(dataUrl)
    expect(result.valid).toBe(false)
  })

  it('rejects PNG mime with non-PNG magic bytes (SVG payload)', () => {
    // Attacker declares image/png but sends SVG content.
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>`
    const bytes = Array.from(svg).map((c) => c.charCodeAt(0))
    const result = validateAvatarDataUrl(makeDataUrl('image/png', bytes))
    expect(result.valid).toBe(false)
    expect(result.error).toContain('magic bytes')
  })

  it('rejects JPEG mime with PNG magic bytes', () => {
    const result = validateAvatarDataUrl(
      makeDataUrl('image/jpeg', PNG_BYTES),
    )
    expect(result.valid).toBe(false)
    expect(result.error).toContain('magic bytes')
  })

  it('rejects WebP with wrong RIFF signature', () => {
    const badBytes = [0x00, 0x01, 0x02, 0x03, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]
    const result = validateAvatarDataUrl(
      makeDataUrl('image/webp', badBytes),
    )
    expect(result.valid).toBe(false)
  })

  it('rejects WebP with wrong WEBP signature at offset 8', () => {
    const badBytes = [
      0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x00, 0x00, 0x00, 0x00,
    ]
    const result = validateAvatarDataUrl(
      makeDataUrl('image/webp', badBytes),
    )
    expect(result.valid).toBe(false)
    expect(result.error).toContain('WebP')
  })

  it('rejects invalid base64 payload', () => {
    const result = validateAvatarDataUrl(
      'data:image/png;base64,!!!not-valid-base64!!!',
    )
    expect(result.valid).toBe(false)
  })

  it('rejects oversized payload (> 512 KB)', () => {
    // Create a payload larger than MAX_AVATAR_BYTES with valid PNG magic.
    const bigPayload = new Array(MAX_AVATAR_BYTES + 1).fill(0)
    // Set PNG magic bytes at the start.
    bigPayload[0] = 0x89
    bigPayload[1] = 0x50
    bigPayload[2] = 0x4e
    bigPayload[3] = 0x47
    const result = validateAvatarDataUrl(
      makeDataUrl('image/png', bigPayload),
    )
    expect(result.valid).toBe(false)
    expect(result.error).toContain('too large')
  })

  it('rejects empty decoded payload', () => {
    const result = validateAvatarDataUrl('data:image/png;base64,')
    expect(result.valid).toBe(false)
  })

  it('rejects data URL without base64 marker', () => {
    const result = validateAvatarDataUrl('data:image/png,rawdata')
    expect(result.valid).toBe(false)
  })
})
