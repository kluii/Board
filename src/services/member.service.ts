import { eq, and } from 'drizzle-orm'
import { db } from '~/db'
import { boardMembers, user as userTable } from '~/db/schema'
import { publishBoardEvent } from '~/lib/events'
import type { BoardMemberDTO, BoardRole, ResolvedUser } from '~/types/kanban'
import { assertBoardExists, assertCanManage, getMembership } from './helpers'
import { badRequest, conflict, forbidden, notFound } from './errors'

/**
 * Member service — manages board memberships.
 *
 * All mutations require `canManageBoard` (owner or server admin).
 * The last remaining `owner` cannot be removed or demoted.
 */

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
  input: { email: string; role: BoardRole },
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
  input: { role: BoardRole },
): Promise<BoardMemberDTO> {
  await assertBoardExists(boardId)
  await assertCanManage(boardId, user)

  if (!['owner', 'member', 'viewer'].includes(input.role)) {
    throw badRequest('Invalid role')
  }

  // Wrap the last-owner guard and the mutation in a single transaction.
  // Owner rows are locked WITH FOR UPDATE so two concurrent requests cannot
  // both read "2 owners" and then both demote, leaving the board with 0 owners.
  const member = await db.transaction(async (tx) => {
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
): Promise<void> {
  await assertBoardExists(boardId)
  await assertCanManage(boardId, user)

  // Wrap the last-owner guard and the delete in a single transaction with
  // FOR UPDATE locks so concurrent removals cannot leave the board with
  // zero owners.
  await db.transaction(async (tx) => {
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
  })

  await publishBoardEvent(boardId, {
    type: 'member.removed',
    at: new Date().toISOString(),
    data: { userId: targetUserId },
  })
}
