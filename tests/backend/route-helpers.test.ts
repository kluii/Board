import { describe, expect, it, vi, beforeEach } from 'vitest'
import { z } from 'zod'

// Mock auth-helpers before importing route helpers.
vi.mock('~/lib/auth-helpers', () => ({
  resolveRequestUser: vi.fn(),
}))

import { resolveRequestUser } from '~/lib/auth-helpers'
import {
  requireUser,
  requireSessionUser,
  parseBody,
  errorResponse,
} from '~/routes/api/-helpers'
import { ServiceError, badRequest, notFound } from '~/services/errors'
import type { ResolvedUser } from '~/types/kanban'

const mockResolve = resolveRequestUser as ReturnType<typeof vi.fn>

const testUser: ResolvedUser = {
  id: 'user-1',
  name: 'Test',
  email: 'test@test.com',
  role: 'user',
  avatarSeed: null,
  slug: null,
  image: null,
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('requireUser', () => {
  it('returns user when authenticated', async () => {
    mockResolve.mockResolvedValue(testUser)
    const result = await requireUser(new Request('http://localhost/api/me'))
    expect('user' in result).toBe(true)
    if ('user' in result) expect(result.user.id).toBe('user-1')
  })

  it('returns 401 response when unauthenticated', async () => {
    mockResolve.mockResolvedValue(null)
    const result = await requireUser(new Request('http://localhost/api/me'))
    expect('response' in result).toBe(true)
    if ('response' in result) {
      expect(result.response.status).toBe(401)
      const body = await result.response.json()
      expect(body.error).toBe('Authentication required')
    }
  })
})

describe('requireSessionUser', () => {
  it('rejects Bearer API keys with 403 without resolving a user', async () => {
    const req = new Request('http://localhost/api/keys', {
      headers: { Authorization: 'Bearer klui_secret' },
    })
    const result = await requireSessionUser(req)
    expect('response' in result).toBe(true)
    if ('response' in result) {
      expect(result.response.status).toBe(403)
    }
    expect(mockResolve).not.toHaveBeenCalled()
  })

  it('matches the Bearer scheme case-insensitively', async () => {
    for (const scheme of ['bearer klui_x', 'BEARER klui_x', 'Bearer   klui_x']) {
      const req = new Request('http://localhost/api/keys', {
        headers: { Authorization: scheme },
      })
      const result = await requireSessionUser(req)
      expect('response' in result).toBe(true)
      if ('response' in result) expect(result.response.status).toBe(403)
    }
    expect(mockResolve).not.toHaveBeenCalled()
  })

  it('allows session-cookie requests through to requireUser', async () => {
    mockResolve.mockResolvedValue(testUser)
    const result = await requireSessionUser(new Request('http://localhost/api/keys'))
    expect('user' in result).toBe(true)
    if ('user' in result) expect(result.user.id).toBe('user-1')
  })

  it('returns 401 when unauthenticated and no Bearer header', async () => {
    mockResolve.mockResolvedValue(null)
    const result = await requireSessionUser(new Request('http://localhost/api/keys'))
    expect('response' in result).toBe(true)
    if ('response' in result) expect(result.response.status).toBe(401)
  })
})

describe('parseBody', () => {
  const schema = z.object({ name: z.string().min(1) })

  it('parses valid JSON body', async () => {
    const req = new Request('http://localhost/api/test', {
      method: 'POST',
      body: JSON.stringify({ name: 'hello' }),
      headers: { 'Content-Type': 'application/json' },
    })
    const result = await parseBody(req, schema)
    expect('data' in result).toBe(true)
    if ('data' in result) expect(result.data.name).toBe('hello')
  })

  it('returns 400 for invalid JSON', async () => {
    const req = new Request('http://localhost/api/test', {
      method: 'POST',
      body: 'not json{{{',
      headers: { 'Content-Type': 'application/json' },
    })
    const result = await parseBody(req, schema)
    expect('response' in result).toBe(true)
    if ('response' in result) expect(result.response.status).toBe(400)
  })

  it('returns 400 for schema validation failure', async () => {
    const req = new Request('http://localhost/api/test', {
      method: 'POST',
      body: JSON.stringify({ name: '' }),
      headers: { 'Content-Type': 'application/json' },
    })
    const result = await parseBody(req, schema)
    expect('response' in result).toBe(true)
    if ('response' in result) {
      expect(result.response.status).toBe(400)
      const body = await result.response.json()
      expect(body.error).toBeTruthy()
    }
  })

  it('returns 400 for missing required fields', async () => {
    const req = new Request('http://localhost/api/test', {
      method: 'POST',
      body: JSON.stringify({}),
      headers: { 'Content-Type': 'application/json' },
    })
    const result = await parseBody(req, schema)
    expect('response' in result).toBe(true)
    if ('response' in result) expect(result.response.status).toBe(400)
  })
})

describe('errorResponse', () => {
  it('maps ServiceError to its status code', () => {
    const res = errorResponse(badRequest('bad input'))
    expect(res.status).toBe(400)
  })

  it('maps notFound to 404', () => {
    const res = errorResponse(notFound('missing'))
    expect(res.status).toBe(404)
  })

  it('maps unknown Error to 500', () => {
    const res = errorResponse(new Error('boom'))
    expect(res.status).toBe(500)
  })

  it('maps non-Error to 500', () => {
    const res = errorResponse('string error')
    expect(res.status).toBe(500)
  })

  it('includes error message in body', async () => {
    const res = errorResponse(new ServiceError(403, 'no access'))
    const body = await res.json()
    expect(body.error).toBe('no access')
  })
})
