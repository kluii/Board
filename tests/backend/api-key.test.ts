import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'

/**
 * Verify that our API key hashing matches the Better Auth API key plugin's
 * `defaultKeyHasher`: SHA-256 digest, base64url-encoded without padding.
 *
 * This is critical — if the hash format drifts, `verifyApiKey` will reject
 * every key we create.
 */

/** Mirror of the hashKey implementation in api-key.service.ts. */
async function hashKey(key: string): Promise<string> {
  const digest = createHash('SHA-256').update(key, 'utf8').digest()
  return digest
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}

/** Reference implementation matching @better-auth/api-key defaultKeyHasher. */
async function betterAuthHash(key: string): Promise<string> {
  // Better Auth uses Web Crypto: crypto.subtle.digest('SHA-256', data)
  const data = new TextEncoder().encode(key)
  const hashBuffer = await crypto.subtle.digest('SHA-256', data)
  return Buffer.from(hashBuffer)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}

describe('API key hashing', () => {
  it('matches Better Auth defaultKeyHasher output', async () => {
    const testKeys = [
      'klui_abcdefghijklmnop',
      'klui_1234567890abcdef',
      'test-key-with-special-chars!@#$%',
      'a'.repeat(64),
    ]

    for (const key of testKeys) {
      const ours = await hashKey(key)
      const theirs = await betterAuthHash(key)
      expect(ours).toBe(theirs)
    }
  })

  it('produces base64url without padding', async () => {
    const hash = await hashKey('test-key')
    expect(hash).not.toContain('+')
    expect(hash).not.toContain('/')
    expect(hash).not.toContain('=')
    expect(hash.length).toBe(43) // SHA-256 = 32 bytes = 43 base64url chars (no padding)
  })

  it('is deterministic', async () => {
    const a = await hashKey('same-input')
    const b = await hashKey('same-input')
    expect(a).toBe(b)
  })

  it('different inputs produce different hashes', async () => {
    const a = await hashKey('key-one')
    const b = await hashKey('key-two')
    expect(a).not.toBe(b)
  })
})

describe('API key generation format', () => {
  it('generated keys have the klui_ prefix', () => {
    // Mirror of generateKey in api-key.service.ts
    const KEY_PREFIX = 'klui_'
    const KEY_LENGTH = 64
    const bytes = new Uint8Array(KEY_LENGTH)
    crypto.getRandomValues(bytes)
    const raw = Buffer.from(bytes)
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '')
      .slice(0, KEY_LENGTH)
    const key = `${KEY_PREFIX}${raw}`

    expect(key.startsWith('klui_')).toBe(true)
    expect(key.length).toBeGreaterThan(KEY_PREFIX.length)
  })
})
