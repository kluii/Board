import { eq, desc } from 'drizzle-orm'
import { db } from '~/db'
import { boardActivities, user as userTable } from '~/db/schema'
import type { BoardActivityDTO, ResolvedUser } from '~/types/kanban'
import { assertBoardExists, assertCanRead } from './helpers'

/**
 * Activity service — append-only changelog for board mutations.
 *
 * `recordActivity` is fire-and-forget: it catches and logs its own errors
 * so a failed activity insert never breaks the parent mutation.
 * `listBoardActivities` enforces read permission before returning entries.
 */

export interface RecordActivityInput {
  boardId: string
  actorId: string | null
  action: string
  summary: string
  viaMcp?: boolean
}

/**
 * Record a board activity entry. Never throws — catches and logs errors
 * so the parent mutation always succeeds regardless of activity logging.
 */
export async function recordActivity(input: RecordActivityInput): Promise<void> {
  try {
    await db.insert(boardActivities).values({
      id: crypto.randomUUID(),
      boardId: input.boardId,
      actorId: input.actorId,
      action: input.action,
      summary: input.summary,
      viaMcp: input.viaMcp ?? false,
      createdAt: new Date(),
    })
  } catch (err) {
    console.error('[activity] Failed to record activity:', err)
  }
}

/**
 * List the most recent activity entries for a board.
 *
 * @param user - The authenticated caller (must have read access).
 * @param boardId - The board to list activity for.
 * @param limit - Maximum number of entries to return (default 100).
 * @returns Activity entries ordered by most recent first.
 */
export async function listBoardActivities(
  user: ResolvedUser,
  boardId: string,
  limit = 100,
): Promise<BoardActivityDTO[]> {
  await assertBoardExists(boardId)
  await assertCanRead(boardId, user)

  const rows = await db
    .select({
      id: boardActivities.id,
      boardId: boardActivities.boardId,
      action: boardActivities.action,
      summary: boardActivities.summary,
      viaMcp: boardActivities.viaMcp,
      createdAt: boardActivities.createdAt,
      actorId: boardActivities.actorId,
      actorName: userTable.name,
      actorImage: userTable.image,
      actorAvatarSeed: userTable.avatarSeed,
    })
    .from(boardActivities)
    .leftJoin(userTable, eq(boardActivities.actorId, userTable.id))
    .where(eq(boardActivities.boardId, boardId))
    .orderBy(desc(boardActivities.createdAt))
    .limit(limit)

  return rows.map((r) => ({
    id: r.id,
    boardId: r.boardId,
    action: r.action,
    summary: r.summary,
    viaMcp: r.viaMcp,
    createdAt: r.createdAt.toISOString(),
    actor:
      r.actorId && r.actorName
        ? {
            id: r.actorId,
            name: r.actorName,
            image: r.actorImage,
            avatarSeed: r.actorAvatarSeed,
          }
        : null,
  }))
}
