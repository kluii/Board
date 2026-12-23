import { eq, and } from 'drizzle-orm'
import { db } from '~/db'
import { boardMembers, boards } from '~/db/schema'
import { canRead, canWrite, canManageBoard, type BoardRole } from '~/lib/permissions'
import type { ResolvedUser } from '~/types/kanban'
import { forbidden, notFound } from './errors'

/**
 * Shared permission helpers for services.
 *
 * Every service function resolves the caller's board role and checks
 * permissions before touching data. Server admins bypass board-level
 * role checks (they are treated as owners on every board).
 */

/** Look up the caller's membership row on a board. */
export async function getMembership(
  boardId: string,
  userId: string,
): Promise<{ role: BoardRole; createdAt: Date } | null> {
  const rows = await db
    .select({ role: boardMembers.role, createdAt: boardMembers.createdAt })
    .from(boardMembers)
    .where(and(eq(boardMembers.boardId, boardId), eq(boardMembers.userId, userId)))
    .limit(1)
  return rows[0] ?? null
}

/** Resolve the caller's effective board role (null when not a member). */
export async function getCallerRole(
  boardId: string,
  user: ResolvedUser,
): Promise<BoardRole | null> {
  if (user.role === 'admin') return 'owner'
  const membership = await getMembership(boardId, user.id)
  return membership?.role ?? null
}

/** Assert the caller can read the board. Throws 403/404. */
export async function assertCanRead(
  boardId: string,
  user: ResolvedUser,
): Promise<BoardRole> {
  const role = await getCallerRole(boardId, user)
  const isAdmin = user.role === 'admin'
  if (!canRead(role, isAdmin)) {
    // Distinguish "board doesn't exist" from "no access" when possible.
    throw forbidden('You do not have access to this board')
  }
  return role ?? 'viewer'
}

/** Assert the caller can write to the board. Throws 403. */
export async function assertCanWrite(
  boardId: string,
  user: ResolvedUser,
): Promise<BoardRole> {
  const role = await getCallerRole(boardId, user)
  const isAdmin = user.role === 'admin'
  if (!canWrite(role, isAdmin)) {
    throw forbidden('You do not have write access to this board')
  }
  return role ?? 'viewer'
}

/** Assert the caller can manage the board (settings/members). Throws 403. */
export async function assertCanManage(
  boardId: string,
  user: ResolvedUser,
): Promise<BoardRole> {
  const role = await getCallerRole(boardId, user)
  const isAdmin = user.role === 'admin'
  if (!canManageBoard(role, isAdmin)) {
    throw forbidden('Only board owners can perform this action')
  }
  return role ?? 'viewer'
}

/** Assert the board exists. Throws 404. */
export async function assertBoardExists(boardId: string): Promise<void> {
  const rows = await db
    .select({ id: boards.id })
    .from(boards)
    .where(eq(boards.id, boardId))
    .limit(1)
  if (!rows[0]) throw notFound('Board not found')
}
