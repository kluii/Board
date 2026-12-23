import { describe, expect, it, vi, beforeEach } from 'vitest'
import type { ResolvedUser } from '~/types/kanban'

/**
 * Service permission enforcement tests.
 *
 * These tests mock the database layer to verify that services correctly
 * enforce role-based permissions before performing mutations.
 */

// Mock the db module before importing services.
vi.mock('~/db', () => ({
  db: {
    select: vi.fn().mockReturnThis(),
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    innerJoin: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
    insert: vi.fn().mockReturnThis(),
    values: vi.fn().mockReturnThis(),
    update: vi.fn().mockReturnThis(),
    set: vi.fn().mockReturnThis(),
    delete: vi.fn().mockReturnThis(),
    returning: vi.fn().mockReturnThis(),
    execute: vi.fn(),
    then: vi.fn(),
  },
  sql: vi.fn(),
  schema: {},
}))

vi.mock('~/lib/events', () => ({
  publishBoardEvent: vi.fn().mockResolvedValue(undefined),
  subscribeBoardEvents: vi.fn().mockResolvedValue(() => {}),
}))

import { db } from '~/db'
import {
  assertCanRead,
  assertCanWrite,
  assertCanManage,
  getCallerRole,
} from '~/services/helpers'
import { forbidden } from '~/services/errors'

const mockDb = db as unknown as {
  select: ReturnType<typeof vi.fn>
  from: ReturnType<typeof vi.fn>
  where: ReturnType<typeof vi.fn>
  limit: ReturnType<typeof vi.fn>
}

const ownerUser: ResolvedUser = {
  id: 'owner-1',
  name: 'Owner',
  email: 'owner@test.com',
  role: 'user',
  avatarSeed: null,
  slug: null,
  image: null,
}

const adminUser: ResolvedUser = {
  id: 'admin-1',
  name: 'Admin',
  email: 'admin@test.com',
  role: 'admin',
  avatarSeed: null,
  slug: null,
  image: null,
}

const memberUser: ResolvedUser = {
  id: 'member-1',
  name: 'Member',
  email: 'member@test.com',
  role: 'user',
  avatarSeed: null,
  slug: null,
  image: null,
}

const viewerUser: ResolvedUser = {
  id: 'viewer-1',
  name: 'Viewer',
  email: 'viewer@test.com',
  role: 'user',
  avatarSeed: null,
  slug: null,
  image: null,
}

const strangerUser: ResolvedUser = {
  id: 'stranger-1',
  name: 'Stranger',
  email: 'stranger@test.com',
  role: 'user',
  avatarSeed: null,
  slug: null,
  image: null,
}

/** Helper to mock a membership lookup result. */
function mockMembership(role: 'owner' | 'member' | 'viewer' | null) {
  mockDb.select.mockReturnValue({
    from: vi.fn().mockReturnValue({
      where: vi.fn().mockReturnValue({
        limit: vi.fn().mockResolvedValue(role ? [{ role }] : []),
      }),
    }),
  })
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('getCallerRole', () => {
  it('returns owner for server admins regardless of membership', async () => {
    const role = await getCallerRole('board-1', adminUser)
    expect(role).toBe('owner')
  })

  it('returns the membership role for regular users', async () => {
    mockMembership('member')
    const role = await getCallerRole('board-1', memberUser)
    expect(role).toBe('member')
  })

  it('returns null for non-members', async () => {
    mockMembership(null)
    const role = await getCallerRole('board-1', strangerUser)
    expect(role).toBeNull()
  })
})

describe('assertCanRead', () => {
  it('allows owners to read', async () => {
    mockMembership('owner')
    await expect(assertCanRead('board-1', ownerUser)).resolves.toBe('owner')
  })

  it('allows members to read', async () => {
    mockMembership('member')
    await expect(assertCanRead('board-1', memberUser)).resolves.toBe('member')
  })

  it('allows viewers to read', async () => {
    mockMembership('viewer')
    await expect(assertCanRead('board-1', viewerUser)).resolves.toBe('viewer')
  })

  it('allows admins to read any board', async () => {
    await expect(assertCanRead('board-1', adminUser)).resolves.toBe('owner')
  })

  it('rejects non-members', async () => {
    mockMembership(null)
    await expect(assertCanRead('board-1', strangerUser)).rejects.toThrow(
      forbidden('You do not have access to this board'),
    )
  })
})

describe('assertCanWrite', () => {
  it('allows owners to write', async () => {
    mockMembership('owner')
    await expect(assertCanWrite('board-1', ownerUser)).resolves.toBe('owner')
  })

  it('allows members to write', async () => {
    mockMembership('member')
    await expect(assertCanWrite('board-1', memberUser)).resolves.toBe('member')
  })

  it('rejects viewers', async () => {
    mockMembership('viewer')
    await expect(assertCanWrite('board-1', viewerUser)).rejects.toThrow(
      forbidden('You do not have write access to this board'),
    )
  })

  it('rejects non-members', async () => {
    mockMembership(null)
    await expect(assertCanWrite('board-1', strangerUser)).rejects.toThrow(
      forbidden('You do not have write access to this board'),
    )
  })

  it('allows admins to write any board', async () => {
    await expect(assertCanWrite('board-1', adminUser)).resolves.toBe('owner')
  })
})

describe('assertCanManage', () => {
  it('allows owners to manage', async () => {
    mockMembership('owner')
    await expect(assertCanManage('board-1', ownerUser)).resolves.toBe('owner')
  })

  it('rejects members from managing', async () => {
    mockMembership('member')
    await expect(assertCanManage('board-1', memberUser)).rejects.toThrow(
      forbidden('Only board owners can perform this action'),
    )
  })

  it('rejects viewers from managing', async () => {
    mockMembership('viewer')
    await expect(assertCanManage('board-1', viewerUser)).rejects.toThrow(
      forbidden('Only board owners can perform this action'),
    )
  })

  it('allows admins to manage any board', async () => {
    await expect(assertCanManage('board-1', adminUser)).resolves.toBe('owner')
  })
})
