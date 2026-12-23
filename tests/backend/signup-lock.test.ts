import { describe, expect, it, vi, beforeEach } from 'vitest'

// ---------------------------------------------------------------------------
// Mocks — must be hoisted before imports that depend on them.
// ---------------------------------------------------------------------------

// Shared mock state, hoisted so both the module mock and the tests can reach
// it. `mockSql` is a vi.fn so tests can make specific SQL calls actually
// reject (e.g. `mockRejectedValueOnce` on `pg_advisory_lock`).
const { lockClientCalls, mockSql } = vi.hoisted(() => {
  const lockClientCalls: string[] = []
  const mockSql = vi.fn(
    (strings: TemplateStringsArray, ...values: unknown[]) => {
      const query = strings.join('?')
      lockClientCalls.push(query)
      return Promise.resolve([])
    },
  )
  return { lockClientCalls, mockSql }
})

vi.mock('postgres', () => {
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
  isEmailSignupPath,
  withSignupLock,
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
  mockSql.mockClear()
})

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('withSignupLock', () => {
  it('returns the value produced by fn', async () => {
    const result = await withSignupLock(async () => 'signup-ok')
    expect(result).toBe('signup-ok')
    expect(callsContaining('pg_advisory_lock').length).toBe(1)
    expect(callsContaining('pg_advisory_unlock').length).toBe(1)
  })

  it('serializes concurrent callers through the in-process mutex', async () => {
    const order: string[] = []

    // First caller holds the lock for a tick so the second queues up.
    const first = withSignupLock(async () => {
      order.push('first-acquired')
      await new Promise((r) => setTimeout(r, 20))
      order.push('first-releasing')
    })

    // Second caller must wait for the first to release.
    const second = (async () => {
      await new Promise((r) => setTimeout(r, 5))
      await withSignupLock(async () => {
        order.push('second-acquired')
      })
    })()

    await Promise.all([first, second])

    // The second cannot acquire before the first releases.
    expect(order).toEqual([
      'first-acquired',
      'first-releasing',
      'second-acquired',
    ])
  })

  it('rejects and releases the mutex when the PG lock acquisition throws', async () => {
    // Make pg_advisory_lock ACTUALLY reject this time.
    mockSql.mockRejectedValueOnce(new Error('pg_advisory_lock failed'))

    let fnRan = false
    await expect(
      withSignupLock(async () => {
        fnRan = true
      }),
    ).rejects.toThrow('pg_advisory_lock failed')

    // fn never ran, and no unlock: the PG lock was never acquired.
    expect(fnRan).toBe(false)
    expect(callsContaining('pg_advisory_unlock').length).toBe(0)

    // The mutex was released: the next caller succeeds instead of hanging.
    const result = await withSignupLock(async () => 'ok')
    expect(result).toBe('ok')
    expect(callsContaining('pg_advisory_lock').length).toBe(1)
    expect(callsContaining('pg_advisory_unlock').length).toBe(1)
  })

  it('unlocks PG and releases the mutex when fn throws', async () => {
    // e.g. duplicate email INSERT failing inside the handler.
    const boom = new Error('duplicate key value violates unique constraint')

    await expect(
      withSignupLock(async () => {
        throw boom
      }),
    ).rejects.toBe(boom)

    // The PG lock was acquired and unlocked around the failing fn.
    expect(callsContaining('pg_advisory_lock').length).toBe(1)
    expect(callsContaining('pg_advisory_unlock').length).toBe(1)

    // The mutex was released: the next caller succeeds instead of hanging.
    const result = await withSignupLock(async () => 'ok')
    expect(result).toBe('ok')
    expect(callsContaining('pg_advisory_lock').length).toBe(2)
    expect(callsContaining('pg_advisory_unlock').length).toBe(2)
  })

  it('swallows PG unlock errors so cleanup never masks the original error', async () => {
    const boom = new Error('duplicate email')

    await expect(
      withSignupLock(async () => {
        // Make the upcoming pg_advisory_unlock reject.
        mockSql.mockRejectedValueOnce(new Error('unlock failed'))
        throw boom
      }),
    ).rejects.toBe(boom)

    // The mutex was still released: the next caller succeeds.
    const result = await withSignupLock(async () => 'ok')
    expect(result).toBe('ok')
  })

  it('uses the correct advisory lock ID', async () => {
    expect(SIGNUP_ADVISORY_LOCK_ID).toBe(0x4b6c7549)
    await withSignupLock(async () => {})
    expect(callsContaining('pg_advisory_lock').length).toBe(1)
    expect(callsContaining('pg_advisory_unlock').length).toBe(1)
  })
})

describe('isEmailSignupPath', () => {
  it('matches the plain signup path', () => {
    expect(isEmailSignupPath('/api/auth/sign-up/email')).toBe(true)
  })

  it('matches with trailing slashes (lock cannot be bypassed)', () => {
    expect(isEmailSignupPath('/api/auth/sign-up/email/')).toBe(true)
    expect(isEmailSignupPath('/api/auth/sign-up/email///')).toBe(true)
  })

  it('rejects other auth paths', () => {
    expect(isEmailSignupPath('/api/auth/sign-in/email')).toBe(false)
    expect(isEmailSignupPath('/api/auth/sign-up/email/extra')).toBe(false)
    expect(isEmailSignupPath('/api/auth/session')).toBe(false)
    expect(isEmailSignupPath('/')).toBe(false)
  })
})
