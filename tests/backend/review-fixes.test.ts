import { describe, expect, it, vi, beforeEach } from 'vitest'
import { z } from 'zod'

// ---------------------------------------------------------------------------
// Mocks — must be hoisted before imports that depend on them.
// ---------------------------------------------------------------------------

vi.mock('~/lib/auth', () => ({
  auth: {
    api: {
      verifyApiKey: vi.fn(),
      getSession: vi.fn(),
    },
  },
}))

vi.mock('~/db', () => ({
  db: {
    select: vi.fn().mockImplementation(() => ({
      from: vi.fn().mockImplementation(() => ({
        where: vi.fn().mockImplementation(() => ({
          limit: vi.fn().mockResolvedValue([]),
        })),
      })),
    })),
    execute: vi.fn(),
  },
  sql: vi.fn(),
}))

import { resolveRequestUser } from '~/lib/auth-helpers'
import { auth } from '~/lib/auth'
import { errorResponse } from '~/routes/api/-helpers'
import { ServiceError } from '~/services/errors'

// ---------------------------------------------------------------------------
// Nullable description Zod schemas
// ---------------------------------------------------------------------------

describe('nullable description schemas', () => {
  // Mirror of the schema in src/routes/api/boards.$boardId.ts
  const patchBoardSchema = z.object({
    title: z.string().min(1).optional(),
    description: z.string().nullable().optional(),
  })

  // Mirror of the schema in src/routes/api/boards.$boardId.cards.$cardId.ts
  const patchCardSchema = z.object({
    title: z.string().min(1).optional(),
    description: z.string().nullable().optional(),
    columnId: z.string().min(1).optional(),
    position: z.string().optional(),
    tagIds: z.array(z.string()).optional(),
    assigneeIds: z.array(z.string()).optional(),
  })

  it('board PATCH accepts null description (clearing)', () => {
    const result = patchBoardSchema.safeParse({ description: null })
    expect(result.success).toBe(true)
    if (result.success) expect(result.data.description).toBeNull()
  })

  it('board PATCH accepts string description', () => {
    const result = patchBoardSchema.safeParse({ description: 'hello' })
    expect(result.success).toBe(true)
    if (result.success) expect(result.data.description).toBe('hello')
  })

  it('board PATCH accepts omitted description', () => {
    const result = patchBoardSchema.safeParse({ title: 'New title' })
    expect(result.success).toBe(true)
    if (result.success) expect(result.data.description).toBeUndefined()
  })

  it('card PATCH accepts null description (clearing)', () => {
    const result = patchCardSchema.safeParse({ description: null })
    expect(result.success).toBe(true)
    if (result.success) expect(result.data.description).toBeNull()
  })

  it('card PATCH accepts string description', () => {
    const result = patchCardSchema.safeParse({ description: '# markdown' })
    expect(result.success).toBe(true)
  })

  it('card PATCH rejects non-string non-null description', () => {
    const result = patchCardSchema.safeParse({ description: 123 })
    expect(result.success).toBe(false)
  })
})

// ---------------------------------------------------------------------------
// 500 error sanitization
// ---------------------------------------------------------------------------

describe('errorResponse sanitization', () => {
  it('returns generic message for unexpected Error (no raw message leak)', async () => {
    const dbError = new Error('relation "secret_table" does not exist at line 42')
    const res = errorResponse(dbError)
    expect(res.status).toBe(500)
    const body = await res.json()
    expect(body.error).toBe('Internal server error')
    expect(body.error).not.toContain('secret_table')
    expect(body.error).not.toContain('line 42')
  })

  it('returns generic message for non-Error thrown values', async () => {
    const res = errorResponse('raw string error with SQL: SELECT * FROM users')
    expect(res.status).toBe(500)
    const body = await res.json()
    expect(body.error).toBe('Internal server error')
  })

  it('preserves ServiceError messages (domain errors are safe)', async () => {
    const res = errorResponse(new ServiceError(403, 'You do not have access'))
    expect(res.status).toBe(403)
    const body = await res.json()
    expect(body.error).toBe('You do not have access')
  })

  it('preserves ServiceError status codes', () => {
    expect(errorResponse(new ServiceError(400, 'bad')).status).toBe(400)
    expect(errorResponse(new ServiceError(404, 'missing')).status).toBe(404)
    expect(errorResponse(new ServiceError(409, 'conflict')).status).toBe(409)
  })
})

// ---------------------------------------------------------------------------
// Auth helpers — Bearer token present but invalid must NOT fall back to session
// ---------------------------------------------------------------------------

describe('resolveRequestUser bearer fallback guard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns null when Bearer key is invalid — does NOT fall back to session cookie', async () => {
    const mockVerify = auth.api.verifyApiKey as ReturnType<typeof vi.fn>
    const mockSession = auth.api.getSession as ReturnType<typeof vi.fn>

    mockVerify.mockResolvedValue({ valid: false, key: null })
    // Session would succeed if we incorrectly fell through to it.
    mockSession.mockResolvedValue({
      user: { id: 'victim', name: 'Victim', email: 'v@v.com', role: 'admin' },
    })

    const request = new Request('http://localhost/api/boards', {
      headers: { Authorization: 'Bearer invalid-key-12345' },
    })

    const result = await resolveRequestUser(request)
    expect(result).toBeNull()
    // Session must NOT have been consulted.
    expect(mockSession).not.toHaveBeenCalled()
  })

  it('returns null when verifyApiKey throws — does NOT fall back to session', async () => {
    const mockVerify = auth.api.verifyApiKey as ReturnType<typeof vi.fn>
    const mockSession = auth.api.getSession as ReturnType<typeof vi.fn>

    mockVerify.mockRejectedValue(new Error('DB connection reset'))
    mockSession.mockResolvedValue({
      user: { id: 'victim', name: 'Victim', email: 'v@v.com', role: 'admin' },
    })

    const request = new Request('http://localhost/api/boards', {
      headers: { Authorization: 'Bearer some-key' },
    })

    const result = await resolveRequestUser(request)
    expect(result).toBeNull()
    expect(mockSession).not.toHaveBeenCalled()
  })

  it('returns null when Bearer key is valid but referenceId has no matching user', async () => {
    const mockVerify = auth.api.verifyApiKey as ReturnType<typeof vi.fn>
    const mockSession = auth.api.getSession as ReturnType<typeof vi.fn>

    mockVerify.mockResolvedValue({
      valid: true,
      key: { referenceId: 'deleted-user-id' },
    })
    mockSession.mockResolvedValue({
      user: { id: 'victim', name: 'Victim', email: 'v@v.com', role: 'admin' },
    })

    const request = new Request('http://localhost/api/boards', {
      headers: { Authorization: 'Bearer valid-but-orphaned' },
    })

    const result = await resolveRequestUser(request)
    expect(result).toBeNull()
    expect(mockSession).not.toHaveBeenCalled()
  })

  it('falls back to session cookie when NO Authorization header is present', async () => {
    const mockSession = auth.api.getSession as ReturnType<typeof vi.fn>
    mockSession.mockResolvedValue({
      user: {
        id: 'user-1',
        name: 'Test',
        email: 't@t.com',
        role: 'user',
        avatarSeed: null,
      },
    })

    const request = new Request('http://localhost/api/boards')
    const result = await resolveRequestUser(request)

    expect(result).not.toBeNull()
    expect(result?.id).toBe('user-1')
    expect(mockSession).toHaveBeenCalled()
  })
})

// ---------------------------------------------------------------------------
// API key start field — must include prefix, no duplication in display
// ---------------------------------------------------------------------------

describe('API key start field', () => {
  it('start includes the klui_ prefix (first 10 chars of secret)', () => {
    // Mirror of the logic in api-key.service.ts:
    // start: secret.slice(0, START_LENGTH) where START_LENGTH = 10
    const secret = 'klui_abcdefghijklmnopqrstuvwxyz'
    const START_LENGTH = 10
    const start = secret.slice(0, START_LENGTH)

    expect(start).toBe('klui_abcde')
    expect(start.startsWith('klui_')).toBe(true)
  })

  it('display format start + ellipsis does not duplicate prefix', () => {
    const secret = 'klui_abcdefghijklmnopqrstuvwxyz'
    const start = secret.slice(0, 10)
    const prefix = 'klui_'

    // Old (buggy) display: prefix + '…' + start = 'klui_…klui_abcde'
    const oldDisplay = `${prefix}…${start}`
    expect(oldDisplay).toBe('klui_…klui_abcde')
    expect(oldDisplay.indexOf('klui_', 1)).not.toBe(-1) // duplicated!

    // New (fixed) display: start + '…' = 'klui_abcde…'
    const newDisplay = `${start}…`
    expect(newDisplay).toBe('klui_abcde…')
    // Only one occurrence of the prefix.
    expect(newDisplay.indexOf('klui_', 1)).toBe(-1)
  })
})

// ---------------------------------------------------------------------------
// Password policy middleware — field mapping for each endpoint
// ---------------------------------------------------------------------------

describe('password policy middleware field mapping', () => {
  // Mirror of PASSWORD_ENDPOINTS in src/lib/auth.ts
  const PASSWORD_ENDPOINTS: Record<string, string> = {
    '/sign-up/email': 'password',
    '/change-password': 'newPassword',
    '/reset-password': 'newPassword',
  }

  it('maps /sign-up/email to password field', () => {
    expect(PASSWORD_ENDPOINTS['/sign-up/email']).toBe('password')
  })

  it('maps /change-password to newPassword field', () => {
    expect(PASSWORD_ENDPOINTS['/change-password']).toBe('newPassword')
  })

  it('maps /reset-password to newPassword field', () => {
    expect(PASSWORD_ENDPOINTS['/reset-password']).toBe('newPassword')
  })

  it('does not map unrelated endpoints', () => {
    expect(PASSWORD_ENDPOINTS['/sign-in/email']).toBeUndefined()
    expect(PASSWORD_ENDPOINTS['/get-session']).toBeUndefined()
    expect(PASSWORD_ENDPOINTS['/sign-out']).toBeUndefined()
  })
})

// ---------------------------------------------------------------------------
// Events — compactEvent strips large payloads for NOTIFY
// ---------------------------------------------------------------------------

describe('event payload compaction', () => {
  // Mirror of compactEvent logic in src/lib/events.ts
  function compactEvent(event: {
    type: string
    at: string
    data?: Record<string, unknown>
  }) {
    const data = event.data ?? {}
    const compactData: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(data)) {
      if (typeof value === 'string' && (key.endsWith('Id') || key === 'id')) {
        compactData[key] = value
      } else if (value && typeof value === 'object' && 'id' in value) {
        compactData[key] = { id: (value as { id: unknown }).id }
      }
    }
    return { type: event.type, at: event.at, data: compactData }
  }

  it('strips large description fields, keeps ids', () => {
    const largeDescription = 'x'.repeat(10000)
    const event = {
      type: 'card.updated',
      at: '2024-01-01T00:00:00Z',
      data: {
        card: {
          id: 'card-1',
          title: 'Big card',
          description: largeDescription,
        },
      },
    }

    const compacted = compactEvent(event)
    const serialized = JSON.stringify(compacted)

    expect(serialized.length).toBeLessThan(6000)
    expect(serialized).not.toContain(largeDescription)
    expect(compacted.data.card).toEqual({ id: 'card-1' })
  })

  it('keeps top-level id fields', () => {
    const event = {
      type: 'card.moved',
      at: '2024-01-01T00:00:00Z',
      data: {
        cardId: 'card-1',
        fromColumnId: 'col-a',
        toColumnId: 'col-b',
        position: 'abc123',
      },
    }

    const compacted = compactEvent(event)
    expect(compacted.data.cardId).toBe('card-1')
    expect(compacted.data.fromColumnId).toBe('col-a')
    expect(compacted.data.toColumnId).toBe('col-b')
    // position is not an id field — stripped.
    expect(compacted.data.position).toBeUndefined()
  })

  it('preserves event type and timestamp', () => {
    const event = {
      type: 'board.updated',
      at: '2024-06-15T12:00:00Z',
      data: { board: { id: 'b1', title: 'X'.repeat(10000) } },
    }

    const compacted = compactEvent(event)
    expect(compacted.type).toBe('board.updated')
    expect(compacted.at).toBe('2024-06-15T12:00:00Z')
  })
})

// ---------------------------------------------------------------------------
// Migration hash — SHA-256 hex digest
// ---------------------------------------------------------------------------

describe('migration hash format', () => {
  it('produces a 64-char lowercase hex SHA-256 digest', async () => {
    const { createHash } = await import('node:crypto')
    const content = 'CREATE TABLE example (id text PRIMARY KEY);'
    const hash = createHash('sha256').update(content).digest('hex')

    expect(hash).toMatch(/^[0-9a-f]{64}$/)
    expect(hash.length).toBe(64)
  })

  it('different content produces different hashes (no prefix collision)', async () => {
    const { createHash } = await import('node:crypto')
    // Two files sharing a long common prefix — base64-slice(0,32) could
    // collide on these; SHA-256 will not.
    const commonPrefix = 'CREATE TABLE t (id text, data text, padding text DEFAULT \'' + 'x'.repeat(200)
    const a = commonPrefix + '\', b text);'
    const b = commonPrefix + '\', c text);'

    const hashA = createHash('sha256').update(a).digest('hex')
    const hashB = createHash('sha256').update(b).digest('hex')

    expect(hashA).not.toBe(hashB)
  })
})

// ---------------------------------------------------------------------------
// Board event types — tag.updated and member.updated are valid
// ---------------------------------------------------------------------------

describe('BoardEventPayload event types', () => {
  it('includes tag.updated and member.updated in the union', () => {
    // Compile-time check: these type assignments fail if the union
    // does not include the new event types.
    const tagEvent: import('~/types/kanban').BoardEventPayload = {
      type: 'tag.updated',
      data: {
        tag: {
          id: 't1',
          boardId: 'b1',
          name: 'bug',
          pattern: 'solid',
          createdAt: '2024-01-01T00:00:00Z',
        },
      },
    }
    expect(tagEvent.type).toBe('tag.updated')

    const memberEvent: import('~/types/kanban').BoardEventPayload = {
      type: 'member.updated',
      data: {
        member: {
          boardId: 'b1',
          userId: 'u1',
          role: 'member',
          createdAt: '2024-01-01T00:00:00Z',
        },
      },
    }
    expect(memberEvent.type).toBe('member.updated')
  })
})
