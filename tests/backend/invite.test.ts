import { describe, expect, it, vi, beforeEach } from 'vitest'
import type { ResolvedUser } from '~/types/kanban'

// ---------------------------------------------------------------------------
// DB mock — flexible chainable query builder mock.
// Each test configures the resolved values via helper functions below.
// ---------------------------------------------------------------------------

type MockChain = {
  from: ReturnType<typeof vi.fn>
  where: ReturnType<typeof vi.fn>
  limit: ReturnType<typeof vi.fn>
  innerJoin: ReturnType<typeof vi.fn>
  values: ReturnType<typeof vi.fn>
  onConflictDoUpdate: ReturnType<typeof vi.fn>
  onConflictDoNothing: ReturnType<typeof vi.fn>
  returning: ReturnType<typeof vi.fn>
  set: ReturnType<typeof vi.fn>
  for: ReturnType<typeof vi.fn>
  orderBy: ReturnType<typeof vi.fn>
  then: ReturnType<typeof vi.fn>
}

function createChain(resolvedValue: unknown = []): MockChain {
  const chain: MockChain = {
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    innerJoin: vi.fn().mockReturnThis(),
    values: vi.fn().mockReturnThis(),
    onConflictDoUpdate: vi.fn().mockReturnThis(),
    onConflictDoNothing: vi.fn().mockReturnThis(),
    returning: vi.fn().mockReturnThis(),
    set: vi.fn().mockReturnThis(),
    for: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
    then: vi.fn(),
  }
  // Make the chain thenable — awaiting it resolves to resolvedValue.
  chain.then.mockImplementation((resolve: (v: unknown) => void) =>
    Promise.resolve(resolvedValue).then(resolve),
  )
  return chain
}

let selectChain = createChain([])
let insertChain = createChain([])
let updateChain = createChain([])
let deleteChain = createChain([])

vi.mock('~/db', () => ({
  db: {
    select: vi.fn(() => selectChain),
    insert: vi.fn(() => insertChain),
    update: vi.fn(() => updateChain),
    delete: vi.fn(() => deleteChain),
    execute: vi.fn(),
    transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        select: vi.fn(() => selectChain),
        insert: vi.fn(() => insertChain),
        update: vi.fn(() => updateChain),
        delete: vi.fn(() => deleteChain),
      }),
    ),
  },
  sql: vi.fn(),
  schema: {},
}))

vi.mock('~/lib/events', () => ({
  publishBoardEvent: vi.fn().mockResolvedValue(undefined),
  subscribeBoardEvents: vi.fn().mockResolvedValue(() => {}),
}))

vi.mock('~/services/activity.service', () => ({
  recordActivity: vi.fn().mockResolvedValue(undefined),
}))

import {
  getBoardInvite,
  createOrRegenerateInvite,
  revokeInvite,
  getInvitePreview,
  acceptInvite,
} from '~/services/invite.service'
import { forbidden, badRequest, notFound } from '~/services/errors'

// ---------------------------------------------------------------------------
// Test fixtures
// ---------------------------------------------------------------------------

const ownerUser: ResolvedUser = {
  id: 'owner-1',
  name: 'Owner',
  email: 'owner@test.com',
  role: 'user',
  avatarSeed: null,
  slug: 'owner',
  image: null,
}

const memberUser: ResolvedUser = {
  id: 'member-1',
  name: 'Member',
  email: 'member@test.com',
  role: 'user',
  avatarSeed: null,
  slug: 'member',
  image: null,
}

const strangerUser: ResolvedUser = {
  id: 'stranger-1',
  name: 'Stranger',
  email: 'stranger@test.com',
  role: 'user',
  avatarSeed: null,
  slug: 'stranger',
  image: null,
}

const adminUser: ResolvedUser = {
  id: 'admin-1',
  name: 'Admin',
  email: 'admin@test.com',
  role: 'admin',
  avatarSeed: null,
  slug: 'admin',
  image: null,
}

const now = new Date()
const futureDate = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000)
const pastDate = new Date(now.getTime() - 24 * 60 * 60 * 1000)

function makeInviteRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'invite-1',
    boardId: 'board-1',
    token: 'test-token-abc123',
    role: 'member',
    createdBy: 'owner-1',
    expiresAt: futureDate,
    maxUses: null,
    useCount: 0,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  selectChain = createChain([])
  insertChain = createChain([])
  updateChain = createChain([])
  deleteChain = createChain([])
})

// ---------------------------------------------------------------------------
// getBoardInvite
// ---------------------------------------------------------------------------

describe('getBoardInvite', () => {
  it('throws 403 for non-owner members', async () => {
    // Mock: board exists, but user is a member (not owner)
    let call = 0
    const chains = [
      createChain([{ id: 'board-1' }]), // assertBoardExists
      createChain([{ role: 'member', createdAt: now }]), // getMembership -> member
    ]
    const { db } = await import('~/db')
    ;(db.select as ReturnType<typeof vi.fn>).mockImplementation(() => {
      const chain = chains[call] ?? createChain([])
      call++
      return chain
    })

    await expect(getBoardInvite('board-1', memberUser)).rejects.toThrow(
      forbidden('Only board owners can perform this action'),
    )
  })

  it('throws 403 for non-members', async () => {
    let call = 0
    const chains = [
      createChain([{ id: 'board-1' }]), // assertBoardExists
      createChain([]), // getMembership -> null (not a member)
    ]
    const { db } = await import('~/db')
    ;(db.select as ReturnType<typeof vi.fn>).mockImplementation(() => {
      const chain = chains[call] ?? createChain([])
      call++
      return chain
    })

    await expect(getBoardInvite('board-1', strangerUser)).rejects.toThrow(
      forbidden('Only board owners can perform this action'),
    )
  })

  it('allows server admin to get invite', async () => {
    let call = 0
    const inviteRow = makeInviteRow()
    const chains = [
      createChain([{ id: 'board-1' }]), // assertBoardExists
      // getCallerRole: admin returns 'owner' immediately — no DB call
      createChain([inviteRow]), // actual invite query
    ]
    const { db } = await import('~/db')
    ;(db.select as ReturnType<typeof vi.fn>).mockImplementation(() => {
      const chain = chains[call] ?? createChain([])
      call++
      return chain
    })

    const result = await getBoardInvite('board-1', adminUser)
    expect(result).not.toBeNull()
    expect(result?.token).toBe('test-token-abc123')
  })
})

// ---------------------------------------------------------------------------
// createOrRegenerateInvite — validation
// ---------------------------------------------------------------------------

describe('createOrRegenerateInvite — validation', () => {
  it('rejects invalid role', async () => {
    let call = 0
    const chains = [
      createChain([{ id: 'board-1' }]), // assertBoardExists
      createChain([{ role: 'owner', createdAt: now }]), // getMembership -> owner
    ]
    const { db } = await import('~/db')
    ;(db.select as ReturnType<typeof vi.fn>).mockImplementation(() => {
      const chain = chains[call] ?? createChain([])
      call++
      return chain
    })

    await expect(
      createOrRegenerateInvite('board-1', ownerUser, {
        role: 'owner' as never,
      }),
    ).rejects.toThrow(badRequest('Invalid role'))
  })

  it('rejects invalid expiresIn', async () => {
    let call = 0
    const chains = [
      createChain([{ id: 'board-1' }]),
      createChain([{ role: 'owner', createdAt: now }]),
    ]
    const { db } = await import('~/db')
    ;(db.select as ReturnType<typeof vi.fn>).mockImplementation(() => {
      const chain = chains[call] ?? createChain([])
      call++
      return chain
    })

    await expect(
      createOrRegenerateInvite('board-1', ownerUser, {
        expiresIn: '1h' as never,
      }),
    ).rejects.toThrow(badRequest('Invalid expiration'))
  })

  it('rejects maxUses < 1', async () => {
    let call = 0
    const chains = [
      createChain([{ id: 'board-1' }]),
      createChain([{ role: 'owner', createdAt: now }]),
    ]
    const { db } = await import('~/db')
    ;(db.select as ReturnType<typeof vi.fn>).mockImplementation(() => {
      const chain = chains[call] ?? createChain([])
      call++
      return chain
    })

    await expect(
      createOrRegenerateInvite('board-1', ownerUser, { maxUses: 0 }),
    ).rejects.toThrow(badRequest('maxUses must be null or a positive integer'))
  })

  it('rejects non-integer maxUses', async () => {
    let call = 0
    const chains = [
      createChain([{ id: 'board-1' }]),
      createChain([{ role: 'owner', createdAt: now }]),
    ]
    const { db } = await import('~/db')
    ;(db.select as ReturnType<typeof vi.fn>).mockImplementation(() => {
      const chain = chains[call] ?? createChain([])
      call++
      return chain
    })

    await expect(
      createOrRegenerateInvite('board-1', ownerUser, { maxUses: 1.5 }),
    ).rejects.toThrow(badRequest('maxUses must be null or a positive integer'))
  })

  it('rejects negative maxUses', async () => {
    let call = 0
    const chains = [
      createChain([{ id: 'board-1' }]),
      createChain([{ role: 'owner', createdAt: now }]),
    ]
    const { db } = await import('~/db')
    ;(db.select as ReturnType<typeof vi.fn>).mockImplementation(() => {
      const chain = chains[call] ?? createChain([])
      call++
      return chain
    })

    await expect(
      createOrRegenerateInvite('board-1', ownerUser, { maxUses: -5 }),
    ).rejects.toThrow(badRequest('maxUses must be null or a positive integer'))
  })

  it('throws 403 for non-owner', async () => {
    let call = 0
    const chains = [
      createChain([{ id: 'board-1' }]),
      createChain([{ role: 'member', createdAt: now }]),
    ]
    const { db } = await import('~/db')
    ;(db.select as ReturnType<typeof vi.fn>).mockImplementation(() => {
      const chain = chains[call] ?? createChain([])
      call++
      return chain
    })

    await expect(
      createOrRegenerateInvite('board-1', memberUser, {}),
    ).rejects.toThrow(forbidden('Only board owners can perform this action'))
  })
})

// ---------------------------------------------------------------------------
// revokeInvite
// ---------------------------------------------------------------------------

describe('revokeInvite', () => {
  it('throws 403 for non-owner', async () => {
    let call = 0
    const chains = [
      createChain([{ id: 'board-1' }]),
      createChain([{ role: 'viewer', createdAt: now }]),
    ]
    const { db } = await import('~/db')
    ;(db.select as ReturnType<typeof vi.fn>).mockImplementation(() => {
      const chain = chains[call] ?? createChain([])
      call++
      return chain
    })

    await expect(revokeInvite('board-1', memberUser)).rejects.toThrow(
      forbidden('Only board owners can perform this action'),
    )
  })
})

// ---------------------------------------------------------------------------
// getInvitePreview
// ---------------------------------------------------------------------------

describe('getInvitePreview', () => {
  it('returns invalid for unknown token', async () => {
    const { db } = await import('~/db')
    ;(db.select as ReturnType<typeof vi.fn>).mockImplementation(() =>
      createChain([]),
    )

    const result = await getInvitePreview('nonexistent', null)
    expect(result).toEqual({ valid: false, reason: 'invalid' })
  })

  it('returns expired for past expiresAt', async () => {
    const { db } = await import('~/db')
    const inviteRow = makeInviteRow({ expiresAt: pastDate })
    let call = 0
    const chains = [
      createChain([inviteRow]), // invite lookup
    ]
    ;(db.select as ReturnType<typeof vi.fn>).mockImplementation(() => {
      const chain = chains[call] ?? createChain([])
      call++
      return chain
    })

    const result = await getInvitePreview('test-token-abc123', null)
    expect(result).toEqual({ valid: false, reason: 'expired' })
  })

  it('returns exhausted when useCount >= maxUses', async () => {
    const { db } = await import('~/db')
    const inviteRow = makeInviteRow({ maxUses: 5, useCount: 5 })
    let call = 0
    const chains = [createChain([inviteRow])]
    ;(db.select as ReturnType<typeof vi.fn>).mockImplementation(() => {
      const chain = chains[call] ?? createChain([])
      call++
      return chain
    })

    const result = await getInvitePreview('test-token-abc123', null)
    expect(result).toEqual({ valid: false, reason: 'exhausted' })
  })

  it('returns valid with safe metadata for valid token (unauthenticated)', async () => {
    const { db } = await import('~/db')
    const inviteRow = makeInviteRow()
    const boardInfo = {
      boardTitle: 'My Board',
      boardSlug: 'my-board',
      ownerName: 'Owner Name',
      ownerSlug: 'owner',
      ownerImage: null,
      ownerAvatarSeed: null,
      ownerId: 'owner-1',
    }
    let call = 0
    const chains = [
      createChain([inviteRow]), // invite lookup
      createChain([boardInfo]), // board + owner info
    ]
    ;(db.select as ReturnType<typeof vi.fn>).mockImplementation(() => {
      const chain = chains[call] ?? createChain([])
      call++
      return chain
    })

    const result = await getInvitePreview('test-token-abc123', null)
    expect(result.valid).toBe(true)
    if (result.valid) {
      expect(result.boardTitle).toBe('My Board')
      expect(result.ownerName).toBe('Owner Name')
      expect(result.role).toBe('member')
      expect(result.alreadyMember).toBe(false)
      expect(result.boardUrl).toBeUndefined()
      // No private data leaked
      expect((result as Record<string, unknown>).description).toBeUndefined()
      expect((result as Record<string, unknown>).cards).toBeUndefined()
      expect((result as Record<string, unknown>).members).toBeUndefined()
    }
  })

  it('includes boardUrl when user is already a member', async () => {
    const { db } = await import('~/db')
    const inviteRow = makeInviteRow()
    const boardInfo = {
      boardTitle: 'My Board',
      boardSlug: 'my-board',
      ownerName: 'Owner Name',
      ownerSlug: 'owner',
      ownerImage: null,
      ownerAvatarSeed: null,
      ownerId: 'owner-1',
    }
    let call = 0
    const chains = [
      createChain([inviteRow]), // invite lookup
      createChain([boardInfo]), // board + owner info
      createChain([{ role: 'member', createdAt: now }]), // getMembership -> member
    ]
    ;(db.select as ReturnType<typeof vi.fn>).mockImplementation(() => {
      const chain = chains[call] ?? createChain([])
      call++
      return chain
    })

    const result = await getInvitePreview('test-token-abc123', memberUser)
    expect(result.valid).toBe(true)
    if (result.valid) {
      expect(result.alreadyMember).toBe(true)
      expect(result.boardUrl).toBe('/boards/owner/my-board')
    }
  })

  it('does not leak boardUrl when user is not a member', async () => {
    const { db } = await import('~/db')
    const inviteRow = makeInviteRow()
    const boardInfo = {
      boardTitle: 'My Board',
      boardSlug: 'my-board',
      ownerName: 'Owner Name',
      ownerSlug: 'owner',
      ownerImage: null,
      ownerAvatarSeed: null,
      ownerId: 'owner-1',
    }
    let call = 0
    const chains = [
      createChain([inviteRow]),
      createChain([boardInfo]),
      createChain([]), // getMembership -> null
    ]
    ;(db.select as ReturnType<typeof vi.fn>).mockImplementation(() => {
      const chain = chains[call] ?? createChain([])
      call++
      return chain
    })

    const result = await getInvitePreview('test-token-abc123', strangerUser)
    expect(result.valid).toBe(true)
    if (result.valid) {
      expect(result.alreadyMember).toBe(false)
      expect(result.boardUrl).toBeUndefined()
    }
  })
})

// ---------------------------------------------------------------------------
// acceptInvite
// ---------------------------------------------------------------------------

describe('acceptInvite', () => {
  it('throws 404 for unknown token', async () => {
    const { db } = await import('~/db')
    ;(db.select as ReturnType<typeof vi.fn>).mockImplementation(() =>
      createChain([]),
    )

    await expect(
      acceptInvite('nonexistent', strangerUser),
    ).rejects.toThrow(notFound('Invite not found'))
  })

  it('returns alreadyMember without incrementing useCount for existing members', async () => {
    const { db } = await import('~/db')
    const inviteRow = makeInviteRow()
    const boardInfo = {
      boardId: 'board-1',
      boardSlug: 'my-board',
      ownerSlug: 'owner',
      boardTitle: 'My Board',
    }
    let call = 0
    const chains = [
      createChain([inviteRow]), // invite lookup
      createChain([boardInfo]), // board info
      createChain([{ role: 'member', createdAt: now }]), // getMembership -> already member
    ]
    ;(db.select as ReturnType<typeof vi.fn>).mockImplementation(() => {
      const chain = chains[call] ?? createChain([])
      call++
      return chain
    })

    const result = await acceptInvite('test-token-abc123', memberUser)
    expect(result.alreadyMember).toBe(true)
    expect(result.boardUrl).toBe('/boards/owner/my-board')
    // Verify no UPDATE was called (no useCount increment)
    expect(db.update).not.toHaveBeenCalled()
    expect(db.insert).not.toHaveBeenCalled()
  })

  it('returns alreadyMember for board owner (no role downgrade)', async () => {
    const { db } = await import('~/db')
    const inviteRow = makeInviteRow({ role: 'viewer' }) // invite grants viewer
    const boardInfo = {
      boardId: 'board-1',
      boardSlug: 'my-board',
      ownerSlug: 'owner',
      boardTitle: 'My Board',
    }
    let call = 0
    const chains = [
      createChain([inviteRow]),
      createChain([boardInfo]),
      createChain([{ role: 'owner', createdAt: now }]), // user is owner
    ]
    ;(db.select as ReturnType<typeof vi.fn>).mockImplementation(() => {
      const chain = chains[call] ?? createChain([])
      call++
      return chain
    })

    const result = await acceptInvite('test-token-abc123', ownerUser)
    expect(result.alreadyMember).toBe(true)
    // No update/insert — owner role preserved
    expect(db.update).not.toHaveBeenCalled()
    expect(db.insert).not.toHaveBeenCalled()
  })

  it('concurrent accept: INSERT conflict returns alreadyMember without useCount increment', async () => {
    const { db } = await import('~/db')
    const inviteRow = makeInviteRow()
    const boardInfo = {
      boardId: 'board-1',
      boardSlug: 'my-board',
      ownerSlug: 'owner',
      boardTitle: 'My Board',
    }

    // Outer selects: invite lookup, board info, getMembership (not a member).
    let call = 0
    const chains = [
      createChain([inviteRow]),
      createChain([boardInfo]),
      createChain([]), // getMembership -> null (not yet a member)
    ]
    ;(db.select as ReturnType<typeof vi.fn>).mockImplementation(() => {
      const chain = chains[call] ?? createChain([])
      call++
      return chain
    })

    // Track whether tx.update was called inside the transaction.
    const txUpdate = vi.fn()
    const txInsertChain = createChain([]) // INSERT returns [] = conflict
    ;(db.transaction as ReturnType<typeof vi.fn>).mockImplementation(
      async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          select: vi.fn(() => createChain([])),
          insert: vi.fn(() => txInsertChain),
          update: txUpdate,
          delete: vi.fn(() => createChain([])),
        }),
    )

    const result = await acceptInvite('test-token-abc123', strangerUser)

    // Should return alreadyMember because the INSERT conflicted.
    expect(result.alreadyMember).toBe(true)
    expect(result.boardUrl).toBe('/boards/owner/my-board')
    // useCount must NOT be incremented — tx.update never called.
    expect(txUpdate).not.toHaveBeenCalled()
  })

  it('concurrent accept: guarded UPDATE failure rolls back (throws badRequest)', async () => {
    const { db } = await import('~/db')
    const inviteRow = makeInviteRow()
    const boardInfo = {
      boardId: 'board-1',
      boardSlug: 'my-board',
      ownerSlug: 'owner',
      boardTitle: 'My Board',
    }

    let call = 0
    const chains = [
      createChain([inviteRow]),
      createChain([boardInfo]),
      createChain([]), // getMembership -> null
    ]
    ;(db.select as ReturnType<typeof vi.fn>).mockImplementation(() => {
      const chain = chains[call] ?? createChain([])
      call++
      return chain
    })

    // INSERT succeeds (returns a row), but UPDATE guard fails (returns []).
    const txInsertChain = createChain([{ boardId: 'board-1' }])
    const txUpdateChain = createChain([]) // guard failed — no rows updated
    ;(db.transaction as ReturnType<typeof vi.fn>).mockImplementation(
      async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          select: vi.fn(() => createChain([])),
          insert: vi.fn(() => txInsertChain),
          update: vi.fn(() => txUpdateChain),
          delete: vi.fn(() => createChain([])),
        }),
    )

    await expect(
      acceptInvite('test-token-abc123', strangerUser),
    ).rejects.toThrow(badRequest('This invite link is no longer valid'))
  })
})
