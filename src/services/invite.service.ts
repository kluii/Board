import { eq, and, gt, or, isNull, lt, sql as drizzleSql } from 'drizzle-orm'
import { db } from '~/db'
import {
  boardInvites,
  boardMembers,
  boards,
  user as userTable,
} from '~/db/schema'
import { publishBoardEvent } from '~/lib/events'
import type {
  AcceptInviteResult,
  BoardInviteDTO,
  InviteExpiration,
  InvitePreviewDTO,
  InviteRole,
  ResolvedUser,
} from '~/types/kanban'
import { assertBoardExists, assertCanManage, getMembership } from './helpers'
import { badRequest, forbidden, notFound } from './errors'
import { recordActivity } from './activity.service'

/**
 * Invite service — board invite link management and acceptance.
 *
 * Owner-only management (get / create / regenerate / revoke). Preview is
 * public-safe (no private board data). Accept requires authentication and
 * uses a guarded atomic UPDATE to prevent race conditions on maxUses.
 */

/** Transaction type handed to `db.transaction` callbacks. */
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

/** Generate a cryptographically random URL-safe token (32 bytes base64url). */
function generateToken(): string {
  const bytes = new Uint8Array(32)
  crypto.getRandomValues(bytes)
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}

/** Compute expiresAt from an expiration preset. Null = never. */
function computeExpiresAt(expiresIn: InviteExpiration): Date | null {
  const now = Date.now()
  switch (expiresIn) {
    case '24h':
      return new Date(now + 24 * 60 * 60 * 1000)
    case '7d':
      return new Date(now + 7 * 24 * 60 * 60 * 1000)
    case '30d':
      return new Date(now + 30 * 24 * 60 * 60 * 1000)
    case 'never':
      return null
  }
}

/** Map a board_invites row to its DTO. */
function toInviteDTO(row: typeof boardInvites.$inferSelect): BoardInviteDTO {
  return {
    id: row.id,
    boardId: row.boardId,
    token: row.token,
    role: row.role as InviteRole,
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    maxUses: row.maxUses,
    useCount: row.useCount,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

/** Check whether an invite row is currently usable. */
function inviteStatus(
  row: typeof boardInvites.$inferSelect,
): 'valid' | 'expired' | 'exhausted' {
  if (row.expiresAt && row.expiresAt.getTime() <= Date.now()) return 'expired'
  if (row.maxUses !== null && row.useCount >= row.maxUses) return 'exhausted'
  return 'valid'
}

/**
 * Get the active invite for a board. Owner-only.
 *
 * @returns The invite DTO, or null when no invite exists.
 */
export async function getBoardInvite(
  boardId: string,
  user: ResolvedUser,
): Promise<BoardInviteDTO | null> {
  await assertBoardExists(boardId)
  await assertCanManage(boardId, user)

  const rows = await db
    .select()
    .from(boardInvites)
    .where(eq(boardInvites.boardId, boardId))
    .limit(1)
  return rows[0] ? toInviteDTO(rows[0]) : null
}

/**
 * Create or regenerate the invite link for a board. Owner-only.
 * Replaces any existing invite with a fresh token and useCount reset to 0.
 */
export async function createOrRegenerateInvite(
  boardId: string,
  user: ResolvedUser,
  input: {
    role?: InviteRole
    expiresIn?: InviteExpiration
    maxUses?: number | null
  },
): Promise<BoardInviteDTO> {
  await assertBoardExists(boardId)
  await assertCanManage(boardId, user)

  const role = input.role ?? 'member'
  if (!['member', 'viewer'].includes(role)) {
    throw badRequest('Invalid role')
  }
  const expiresIn = input.expiresIn ?? '7d'
  if (!['24h', '7d', '30d', 'never'].includes(expiresIn)) {
    throw badRequest('Invalid expiration')
  }
  const maxUses = input.maxUses ?? null
  if (
    maxUses !== null &&
    (typeof maxUses !== 'number' || !Number.isInteger(maxUses) || maxUses < 1)
  ) {
    throw badRequest('maxUses must be null or a positive integer')
  }

  const token = generateToken()
  const expiresAt = computeExpiresAt(expiresIn)
  const now = new Date()

  // Upsert: one active invite per board (unique index on board_id).
  const rows = await db
    .insert(boardInvites)
    .values({
      id: crypto.randomUUID(),
      boardId,
      token,
      role,
      createdBy: user.id,
      expiresAt,
      maxUses,
      useCount: 0,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: boardInvites.boardId,
      set: {
        token,
        role,
        createdBy: user.id,
        expiresAt,
        maxUses,
        useCount: 0,
        updatedAt: now,
      },
    })
    .returning()

  const invite = rows[0]
  if (!invite) throw notFound('Board not found')

  await recordActivity({
    boardId,
    actorId: user.id,
    action: 'invite.created',
    summary: `Created invite link (${role})`,
  })

  return toInviteDTO(invite)
}

/**
 * Revoke (delete) the active invite for a board. Owner-only.
 */
export async function revokeInvite(
  boardId: string,
  user: ResolvedUser,
): Promise<void> {
  await assertBoardExists(boardId)
  await assertCanManage(boardId, user)

  await db.delete(boardInvites).where(eq(boardInvites.boardId, boardId))

  await recordActivity({
    boardId,
    actorId: user.id,
    action: 'invite.revoked',
    summary: 'Revoked invite link',
  })
}

/**
 * Public-safe invite preview. Returns only safe metadata — never board
 * description, cards, columns, or other members.
 *
 * @param token - The invite token from the URL.
 * @param user - The current user (null when unauthenticated).
 */
export async function getInvitePreview(
  token: string,
  user: ResolvedUser | null,
): Promise<InvitePreviewDTO> {
  const rows = await db
    .select()
    .from(boardInvites)
    .where(eq(boardInvites.token, token))
    .limit(1)
  const invite = rows[0]
  if (!invite) return { valid: false, reason: 'invalid' }

  const status = inviteStatus(invite)
  if (status !== 'valid') return { valid: false, reason: status }

  // Fetch board title + owner info (safe fields only).
  const boardRows = await db
    .select({
      boardTitle: boards.title,
      boardSlug: boards.slug,
      ownerName: userTable.name,
      ownerSlug: userTable.slug,
      ownerImage: userTable.image,
      ownerAvatarSeed: userTable.avatarSeed,
      ownerId: userTable.id,
    })
    .from(boards)
    .innerJoin(userTable, eq(boards.createdBy, userTable.id))
    .where(eq(boards.id, invite.boardId))
    .limit(1)
  const info = boardRows[0]
  if (!info) return { valid: false, reason: 'invalid' }

  // Build owner avatar URL — prefer custom image, else generated identicon.
  let ownerAvatarUrl: string | null = null
  if (info.ownerImage) {
    ownerAvatarUrl = info.ownerImage
  }

  // Check if the current user is already a member.
  let alreadyMember = false
  let boardUrl: string | undefined
  if (user) {
    const membership = await getMembership(invite.boardId, user.id)
    alreadyMember = membership !== null
    if (alreadyMember && info.ownerSlug && info.boardSlug) {
      boardUrl = `/boards/${info.ownerSlug}/${info.boardSlug}`
    } else if (alreadyMember) {
      boardUrl = `/boards/${invite.boardId}`
    }
  }

  return {
    valid: true,
    boardTitle: info.boardTitle,
    ownerName: info.ownerName,
    ownerAvatarUrl,
    role: invite.role as InviteRole,
    alreadyMember,
    ...(boardUrl ? { boardUrl } : {}),
  }
}

/**
 * Accept an invite. Authenticated users only.
 *
 * - Already a member (any role incl. owner): no role change, no useCount
 *   increment. Returns `{ alreadyMember: true, boardUrl }`.
 * - Otherwise: atomically increment useCount with a guarded UPDATE, then
 *   insert membership with onConflictDoNothing.
 */
export async function acceptInvite(
  token: string,
  user: ResolvedUser,
): Promise<AcceptInviteResult> {
  const rows = await db
    .select()
    .from(boardInvites)
    .where(eq(boardInvites.token, token))
    .limit(1)
  const invite = rows[0]
  if (!invite) throw notFound('Invite not found')

  // Fetch board + owner slug for the boardUrl.
  const boardRows = await db
    .select({
      boardId: boards.id,
      boardSlug: boards.slug,
      ownerSlug: userTable.slug,
      boardTitle: boards.title,
    })
    .from(boards)
    .innerJoin(userTable, eq(boards.createdBy, userTable.id))
    .where(eq(boards.id, invite.boardId))
    .limit(1)
  const boardInfo = boardRows[0]
  if (!boardInfo) throw notFound('Invite not found')

  const boardUrl =
    boardInfo.ownerSlug && boardInfo.boardSlug
      ? `/boards/${boardInfo.ownerSlug}/${boardInfo.boardSlug}`
      : `/boards/${boardInfo.boardId}`

  // Already a member? Return early — no role change, no useCount increment.
  const existing = await getMembership(invite.boardId, user.id)
  if (existing) {
    return { alreadyMember: true, boardUrl }
  }

  // Atomic accept. INSERT first — onConflictDoNothing makes concurrent
  // accepts from the same user idempotent: only one wins the INSERT and
  // increments useCount. The guarded UPDATE also matches `token` so a
  // concurrently regenerated invite cannot be accepted via a stale read.
  const result = await db.transaction(async (tx: Tx) => {
    const inserted = await tx
      .insert(boardMembers)
      .values({
        boardId: invite.boardId,
        userId: user.id,
        role: invite.role,
        createdAt: new Date(),
      })
      .onConflictDoNothing()
      .returning({ boardId: boardMembers.boardId })

    if (inserted.length === 0) {
      // Membership already exists (concurrent/duplicate accept).
      // No useCount increment, no event, no activity.
      return { alreadyMember: true as const }
    }

    const updated = await tx
      .update(boardInvites)
      .set({
        useCount: drizzleSql`${boardInvites.useCount} + 1`,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(boardInvites.id, invite.id),
          eq(boardInvites.token, token),
          or(
            isNull(boardInvites.expiresAt),
            gt(boardInvites.expiresAt, new Date()),
          ),
          or(
            isNull(boardInvites.maxUses),
            lt(boardInvites.useCount, boardInvites.maxUses),
          ),
        ),
      )
      .returning({ id: boardInvites.id })

    if (!updated[0]) {
      // Guard failed: expired, exhausted, or token regenerated mid-flight.
      // Throwing rolls back the boardMembers INSERT cleanly.
      throw badRequest('This invite link is no longer valid')
    }

    return { alreadyMember: false as const, role: invite.role as InviteRole }
  })

  if (result.alreadyMember) {
    return { alreadyMember: true, boardUrl }
  }

  await publishBoardEvent(invite.boardId, {
    type: 'member.added',
    at: new Date().toISOString(),
    data: {
      member: {
        boardId: invite.boardId,
        userId: user.id,
        role: result.role,
        createdAt: new Date().toISOString(),
        userName: user.name,
        userEmail: user.email,
        image: user.image,
      },
    },
  })

  await recordActivity({
    boardId: invite.boardId,
    actorId: user.id,
    action: 'member.added',
    summary: `Joined via invite link as ${result.role}`,
  })

  return { alreadyMember: false, boardUrl }
}
