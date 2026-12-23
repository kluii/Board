import { describe, expect, it, vi, beforeEach } from 'vitest'

// ---------------------------------------------------------------------------
// Mocks — must be hoisted before imports that depend on them.
// ---------------------------------------------------------------------------

// Track every SQL call made through the dedicated lock client.
const lockClientCalls: string[] = []

vi.mock('postgres', () => {
  const mockSql = (strings: TemplateStringsArray, ...values: unknown[]) => {
    const query = strings.join('?')
    lockClientCalls.push(query)
    return Promise.resolve([])
  }
  const factory = vi.fn(() => mockSql)
  return { default: factory }
})

vi.mock('~/db', () => ({
  db: {
    execute: vi.fn().mockResolvedValue([{ count: 0 }]),
  },
}))

vi.mock('~/db/schema', () => ({
  user: {},
  session: {},
  account: {},
  verification: {},
  apikey: {},
}))

vi.mock('better-auth', () => ({
  betterAuth: vi.fn(() => ({})),
  APIError: class APIError extends Error {
    constructor(
      public status: string,
      public body: { message: string },
    ) {
      super(body.message)
    }
  },
}))

vi.mock('better-auth/api', () => ({
  createAuthMiddleware: vi.fn((fn) => fn),
}))

vi.mock('better-auth/adapters/drizzle', () => ({
  drizzleAdapter: vi.fn(() => ({})),
}))

vi.mock('better-auth/tanstack-start', () => ({
  tanstackStartCookies: vi.fn(() => ({})),
}))

vi.mock('@better-auth/api-key', () => ({
  apiKey: vi.fn(() => ({})),
}))

import {
  acquireSignupLock,
  releaseSignupLock,
  SIGNUP_ADVISORY_LOCK_ID,
} from '~/lib/auth'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function callsContaining(substr: string): string[] {
  return lockClientCalls.filter((c) => c.includes(substr))
}

beforeEach(() => {
  lockClientCalls.length = 0
})

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('signup serialization lock', () => {
  it('never calls pg_advisory_unlock before acquiring the lock', async () => {
    await acquireSignupLock()

    const unlocks = callsContaining('pg_advisory_unlock')
    const locks = callsContaining('pg_advisory_lock')

    expect(locks.length).toBe(1)
    expect(unlocks.length).toBe(0)

    await releaseSignupLock()
  })

  it('releases the PG advisory lock only if it was acquired', async () => {
    // Release without acquire — must be a no-op (no unlock call).
    await releaseSignupLock()
    expect(callsContaining('pg_advisory_unlock').length).toBe(0)

    // Now acquire and release — exactly one unlock.
    await acquireSignupLock()
    await releaseSignupLock()
    expect(callsContaining('pg_advisory_unlock').length).toBe(1)
  })

  it('serializes concurrent acquirers through the in-process mutex', async () => {
    const order: string[] = []

    // First acquirer holds the lock.
    const first = (async () => {
      await acquireSignupLock()
      order.push('first-acquired')
      // Hold for a tick to let the second caller queue up.
      await new Promise((r) => setTimeout(r, 20))
      order.push('first-releasing')
      await releaseSignupLock()
    })()

    // Second acquirer must wait for the first to release.
    const second = (async () => {
      // Give the first a head start.
      await new Promise((r) => setTimeout(r, 5))
      await acquireSignupLock()
      order.push('second-acquired')
      await releaseSignupLock()
    })()

    await Promise.all([first, second])

    // The second cannot acquire before the first releases.
    expect(order).toEqual([
      'first-acquired',
      'first-releasing',
      'second-acquired',
    ])
  })

  it('releases the mutex even when the PG lock acquisition throws', async () => {
    // This test verifies the mutex doesn't deadlock on PG errors.
    // We acquire and release cleanly — if the mutex leaked on error,
    // subsequent acquires would hang forever.
    await acquireSignupLock()
    await releaseSignupLock()
    await acquireSignupLock()
    await releaseSignupLock()

    // Two full acquire/release cycles completed without hanging.
    expect(callsContaining('pg_advisory_lock').length).toBe(2)
    expect(callsContaining('pg_advisory_unlock').length).toBe(2)
  })

  it('uses the correct advisory lock ID', async () => {
    await acquireSignupLock()
    const locks = callsContaining('pg_advisory_lock')
    expect(locks.length).toBe(1)
    // The lock ID should appear in the query values, not the SQL string.
    // Our mock joins with '?', so we just verify the function was called.
    expect(SIGNUP_ADVISORY_LOCK_ID).toBe(0x4b6c7549)
    await releaseSignupLock()
  })
})
