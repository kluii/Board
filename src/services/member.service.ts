import { eq, and, inArray } from 'drizzle-orm'
import { db } from '~/db'
import {
  boardMembers,
  boards,
  cards,
  cardAssignees,
  user as userTable,
} from '~/db/schema'
import { publishBoardEvent } from '~/lib/events'
import type { BoardMemberDTO, BoardRole, ResolvedUser } from '~/types/kanban'
import { assertBoardExists, assertCanManage, getMembership } from './helpers'
import { badRequest, conflict, forbidden, notFound } from './errors'
import { recordActivity } from './activity.service'

/**
 * Member service — manages board memberships.
 *
 * All mutations require `canManageBoard` (owner or server admin).
 * The last remaining `owner` cannot be removed or demoted.
 */

/** Transaction type handed to `db.transaction` callbacks. */
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

/**
 * Lock the parent `boards` row FOR UPDATE and re-verify the caller's
 * owner role inside the transaction.
 *
 * Every member mutation takes this lock FIRST so two concurrent owner
 * operations always lock in the same order (board row, then member rows)
 * — preventing lock-order deadlocks between two owners. Re-verifying the
 * role inside the transaction closes the TOCTOU window between the outer
 * permission check and the mutation.
 */
async function lockBoardAndAssertOwner(
  tx: Tx,
  boardId: string,
  user: ResolvedUser,
): Promise<void> {
  const boardRows = await tx
    .select({ id: boards.id })
    .from(boards)
    .where(eq(boards.id, boardId))
    .limit(1)
    .for('update')
  if (!boardRows[0]) throw notFound('Board not found')

  if (user.role === 'admin') return
  const rows = await tx
    .select({ role: boardMembers.role })
    .from(boardMembers)
    .where(and(eq(boardMembers.boardId, boardId), eq(boardMembers.userId, user.id)))
    .limit(1)
  if (rows[0]?.role !== 'owner') {
    throw forbidden('Only board owners can perform this action')
  }
}

/**
 * Add a member to a board by email address.
 *
 * @param boardId - The board to add the member to.
 * @param user - The authenticated caller (must be owner/admin).
 * @param input - Email of the user to add and their role.
 * @returns The created membership DTO.
 * @throws 404 when the email doesn't match a user; 409 when already a member.
 */
export async function addMemberByEmail(
  boardId: string,
  user: ResolvedUser,
  input: { email: string; role: BoardRole; viaMcp?: boolean },
): Promise<BoardMemberDTO> {
  await assertBoardExists(boardId)
  await assertCanManage(boardId, user)

  const email = input.email?.trim().toLowerCase()
  if (!email) throw badRequest('Email is required')
  if (!['owner', 'member', 'viewer'].includes(input.role)) {
    throw badRequest('Invalid role')
  }

  // Find the target user by email.
  const userRows = await db
    .select({
      id: userTable.id,
      name: userTable.name,
      email: userTable.email,
      image: userTable.image,
    })
    .from(userTable)
    .where(eq(userTable.email, email))
    .limit(1)
  const target = userRows[0]
  if (!target) throw notFound('No user found with that email')

  // Check for existing membership.
  const existing = await getMembership(boardId, target.id)
  if (existing) throw conflict('User is already a member of this board')

  await db.insert(boardMembers).values({
    boardId,
    userId: target.id,
    role: input.role,
    createdAt: new Date(),
  })

  const member: BoardMemberDTO = {
    boardId,
    userId: target.id,
    role: input.role,
    createdAt: new Date().toISOString(),
    userName: target.name,
    userEmail: target.email,
    image: target.image,
  }

  await publishBoardEvent(boardId, {
    type: 'member.added',
    at: new Date().toISOString(),
    data: { member },
  })

  await recordActivity({
    boardId,
    actorId: user.id,
    action: 'member.added',
    summary: `Added ${target.name} as ${input.role}`,
    viaMcp: input.viaMcp,
  })

  return member
}

/**
 * Update a member's role on a board.
 *
 * @param boardId - The board containing the membership.
 * @param user - The authenticated caller (must be owner/admin).
 * @param targetUserId - The user whose role is being changed.
 * @param input - The new role.
 * @returns The updated membership DTO.
 * @throws 403 when demoting the last owner; 404 when membership not found.
 */
export async function updateMemberRole(
  boardId: string,
  user: ResolvedUser,
  targetUserId: string,
  input: { role: BoardRole; viaMcp?: boolean },
): Promise<BoardMemberDTO> {
  await assertBoardExists(boardId)
  await assertCanManage(boardId, user)

  if (!['owner', 'member', 'viewer'].includes(input.role)) {
    throw badRequest('Invalid role')
  }

  // Wrap the last-owner guard and the mutation in a single transaction.
  // The parent board row is locked FOR UPDATE first (fixed lock order),
  // then the caller's owner role is re-verified inside the transaction.
  const member = await db.transaction(async (tx) => {
    await lockBoardAndAssertOwner(tx, boardId, user)

    const existingRows = await tx
      .select({
        role: boardMembers.role,
        createdAt: boardMembers.createdAt,
      })
      .from(boardMembers)
      .where(
        and(eq(boardMembers.boardId, boardId), eq(boardMembers.userId, targetUserId)),
      )
      .limit(1)
      .for('update')
    const existing = existingRows[0]
    if (!existing) throw notFound('Member not found on this board')

    // Prevent demoting the last owner. Owner rows are locked by the FOR UPDATE
    // above only for the target row; lock all owner rows explicitly here.
    if (existing.role === 'owner' && input.role !== 'owner') {
      const owners = await tx
        .select({ userId: boardMembers.userId })
        .from(boardMembers)
        .where(and(eq(boardMembers.boardId, boardId), eq(boardMembers.role, 'owner')))
        .for('update')
      if (owners.length <= 1) {
        throw forbidden('Cannot demote the last owner of the board')
      }
    }

    await tx
      .update(boardMembers)
      .set({ role: input.role })
      .where(
        and(eq(boardMembers.boardId, boardId), eq(boardMembers.userId, targetUserId)),
      )

    const userRows = await tx
      .select({ name: userTable.name, email: userTable.email, image: userTable.image })
      .from(userTable)
      .where(eq(userTable.id, targetUserId))
      .limit(1)

    return {
      boardId,
      userId: targetUserId,
      role: input.role,
      createdAt: existing.createdAt.toISOString(),
      userName: userRows[0]?.name,
      userEmail: userRows[0]?.email,
      image: userRows[0]?.image,
    } satisfies BoardMemberDTO
  })

  await publishBoardEvent(boardId, {
    type: 'member.updated',
    at: new Date().toISOString(),
    data: { member },
  })

  await recordActivity({
    boardId,
    actorId: user.id,
    action: 'member.updated',
    summary: `Changed ${member.userName ?? 'member'}'s role to ${input.role}`,
    viaMcp: input.viaMcp,
  })

  return member
}

/**
 * Remove a member from a board.
 *
 * @param boardId - The board to remove the member from.
 * @param user - The authenticated caller (must be owner/admin).
 * @param targetUserId - The user to remove.
 * @throws 403 when removing the last owner; 404 when membership not found.
 */
export async function removeMember(
  boardId: string,
  user: ResolvedUser,
  targetUserId: string,
  viaMcp?: boolean,
): Promise<void> {
  await assertBoardExists(boardId)
  await assertCanManage(boardId, user)

  // Capture the target user's name before removal for the activity summary.
  const targetRows = await db
    .select({ name: userTable.name })
    .from(userTable)
    .where(eq(userTable.id, targetUserId))
    .limit(1)
  const targetName = targetRows[0]?.name ?? 'Unknown'

  // Wrap the last-owner guard and the delete in a single transaction.
  // The parent board row is locked FOR UPDATE first (fixed lock order),
  // then the caller's owner role is re-verified inside the transaction.
  await db.transaction(async (tx) => {
    await lockBoardAndAssertOwner(tx, boardId, user)

    const existingRows = await tx
      .select({ role: boardMembers.role })
      .from(boardMembers)
      .where(
        and(eq(boardMembers.boardId, boardId), eq(boardMembers.userId, targetUserId)),
      )
      .limit(1)
      .for('update')
    const existing = existingRows[0]
    if (!existing) throw notFound('Member not found on this board')

    // Prevent removing the last owner.
    if (existing.role === 'owner') {
      const owners = await tx
        .select({ userId: boardMembers.userId })
        .from(boardMembers)
        .where(and(eq(boardMembers.boardId, boardId), eq(boardMembers.role, 'owner')))
        .for('update')
      if (owners.length <= 1) {
        throw forbidden('Cannot remove the last owner of the board')
      }
    }

    await tx
      .delete(boardMembers)
      .where(
        and(eq(boardMembers.boardId, boardId), eq(boardMembers.userId, targetUserId)),
      )

    // Drop the removed user's card assignments on this board so stale
    // assignee rows never reference a non-member.
    await tx
      .delete(cardAssignees)
      .where(
        and(
          eq(cardAssignees.userId, targetUserId),
          inArray(
            cardAssignees.cardId,
            tx.select({ id: cards.id }).from(cards).where(eq(cards.boardId, boardId)),
          ),
        ),
      )
  })

  await publishBoardEvent(boardId, {
    type: 'member.removed',
    at: new Date().toISOString(),
    data: { userId: targetUserId },
  })

  await recordActivity({
    boardId,
    actorId: user.id,
    action: 'member.removed',
    summary: `Removed ${targetName} from board`,
    viaMcp,
  })
}
