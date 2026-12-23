import { eq, and, desc } from 'drizzle-orm'
import { db } from '~/db'
import { columns } from '~/db/schema'
import { publishBoardEvent } from '~/lib/events'
import {
  compareRanks,
  initialRank,
  isValidRank,
  rankAfter,
  rankBetween,
} from '~/lib/lexorank'
import type { ColumnDTO, ResolvedUser } from '~/types/kanban'
import { assertBoardExists, assertCanWrite } from './helpers'
import { badRequest, notFound } from './errors'
import { recordActivity } from './activity.service'

/**
 * Column service — manages board columns.
 *
 * All mutations require `canWrite` (owner or member).
 * Positions use fractional ranking for O(1) reordering.
 */

function toColumnDTO(row: typeof columns.$inferSelect): ColumnDTO {
  return {
    id: row.id,
    boardId: row.boardId,
    title: row.title,
    position: row.position,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

/** Get the last column position on a board (for appending). */
async function getLastPosition(boardId: string): Promise<string | null> {
  const rows = await db
    .select({ position: columns.position })
    .from(columns)
    .where(eq(columns.boardId, boardId))
    .orderBy(desc(columns.position))
    .limit(1)
  return rows[0]?.position ?? null
}

/**
 * All column positions on a board, ASCII-sorted, excluding one column.
 * Sorted in JS (not SQL) so ordering matches `compareRanks` exactly,
 * regardless of the database collation.
 */
async function listColumnPositions(
  boardId: string,
  excludeColumnId?: string,
): Promise<string[]> {
  const rows = await db
    .select({ id: columns.id, position: columns.position })
    .from(columns)
    .where(eq(columns.boardId, boardId))
  return rows
    .filter((r) => r.id !== excludeColumnId)
    .map((r) => r.position)
    .sort(compareRanks)
}

/** Validate a caller-supplied position rank. Throws 400 when invalid. */
function assertValidPosition(position: string | undefined): void {
  if (position !== undefined && !isValidRank(position)) {
    throw badRequest('Invalid position rank')
  }
}

/**
 * Create a new column on a board.
 *
 * @param boardId - The board to add the column to.
 * @param user - The authenticated caller (must have write access).
 * @param input - Column title and optional position override.
 * @returns The created column DTO.
 */
export async function createColumn(
  boardId: string,
  user: ResolvedUser,
  input: { title: string; position?: string; viaMcp?: boolean },
): Promise<ColumnDTO> {
  await assertBoardExists(boardId)
  await assertCanWrite(boardId, user)

  if (!input.title?.trim()) throw badRequest('Column title is required')
  assertValidPosition(input.position)

  let position = input.position
  if (!position) {
    const last = await getLastPosition(boardId)
    position = last === null ? initialRank() : rankAfter(last)
  }

  const now = new Date()
  const rows = await db
    .insert(columns)
    .values({
      id: crypto.randomUUID(),
      boardId,
      title: input.title.trim(),
      position,
      createdAt: now,
      updatedAt: now,
    })
    .returning()

  const column = toColumnDTO(rows[0])
  await publishBoardEvent(boardId, {
    type: 'column.created',
    at: now.toISOString(),
    data: { column },
  })

  await recordActivity({
    boardId,
    actorId: user.id,
    action: 'column.created',
    summary: `Created column "${column.title}"`,
    viaMcp: input.viaMcp,
  })

  return column
}

/**
 * Update a column's title and/or position.
 *
 * @param boardId - The board containing the column.
 * @param columnId - The column to update.
 * @param user - The authenticated caller (must have write access).
 * @param input - Fields to update.
 * @returns The updated column DTO.
 */
export async function updateColumn(
  boardId: string,
  columnId: string,
  user: ResolvedUser,
  input: { title?: string; position?: string; viaMcp?: boolean },
): Promise<ColumnDTO> {
  await assertBoardExists(boardId)
  await assertCanWrite(boardId, user)

  const existing = await db
    .select()
    .from(columns)
    .where(and(eq(columns.id, columnId), eq(columns.boardId, boardId)))
    .limit(1)
  if (!existing[0]) throw notFound('Column not found')

  const updates: Partial<typeof columns.$inferInsert> = {
    updatedAt: new Date(),
  }
  if (input.title !== undefined) {
    if (!input.title.trim()) throw badRequest('Column title cannot be empty')
    updates.title = input.title.trim()
  }
  assertValidPosition(input.position)
  if (input.position !== undefined) {
    updates.position = input.position
  }

  const rows = await db
    .update(columns)
    .set(updates)
    .where(eq(columns.id, columnId))
    .returning()

  const column = toColumnDTO(rows[0])
  await publishBoardEvent(boardId, {
    type: 'column.updated',
    at: new Date().toISOString(),
    data: { column },
  })

  if (input.title !== undefined && input.title.trim() !== existing[0].title) {
    await recordActivity({
      boardId,
      actorId: user.id,
      action: 'column.updated',
      summary: `Renamed column "${existing[0].title}" to "${column.title}"`,
      viaMcp: input.viaMcp,
    })
  } else if (input.position !== undefined) {
    await recordActivity({
      boardId,
      actorId: user.id,
      action: 'column.updated',
      summary: `Moved column "${column.title}"`,
      viaMcp: input.viaMcp,
    })
  }

  return column
}

/**
 * Move a column to a new position.
 *
 * @param boardId - The board containing the column.
 * @param columnId - The column to move.
 * @param user - The authenticated caller (must have write access).
 * @param input - Positioning: `beforeColumnId`, `afterColumnId`, or `position`.
 * @returns The updated column DTO.
 */
export async function moveColumn(
  boardId: string,
  columnId: string,
  user: ResolvedUser,
  input: {
    beforeColumnId?: string
    afterColumnId?: string
    position?: string
    viaMcp?: boolean
  },
): Promise<ColumnDTO> {
  await assertBoardExists(boardId)
  await assertCanWrite(boardId, user)

  const existing = await db
    .select()
    .from(columns)
    .where(and(eq(columns.id, columnId), eq(columns.boardId, boardId)))
    .limit(1)
  if (!existing[0]) throw notFound('Column not found')

  // Reject self-reference: a column cannot be placed before/after itself.
  if (input.beforeColumnId === columnId || input.afterColumnId === columnId) {
    throw badRequest('Cannot reference the column being moved')
  }

  assertValidPosition(input.position)

  let newPosition: string

  if (input.position) {
    newPosition = input.position
  } else if (input.beforeColumnId) {
    const before = await db
      .select({ position: columns.position })
      .from(columns)
      .where(
        and(eq(columns.id, input.beforeColumnId), eq(columns.boardId, boardId)),
      )
      .limit(1)
    if (!before[0]) throw notFound('Target column not found')
    // Bisect between the reference column and its preceding neighbor so
    // the new rank stays dense; rankBetween(null, x) covers the start.
    const positions = await listColumnPositions(boardId, columnId)
    const prev =
      positions
        .filter((p) => compareRanks(p, before[0].position) < 0)
        .pop() ?? null
    newPosition = rankBetween(prev, before[0].position)
  } else if (input.afterColumnId) {
    const after = await db
      .select({ position: columns.position })
      .from(columns)
      .where(
        and(eq(columns.id, input.afterColumnId), eq(columns.boardId, boardId)),
      )
      .limit(1)
    if (!after[0]) throw notFound('Target column not found')
    // Bisect between the reference column and its following neighbor;
    // rankBetween(x, null) covers the end.
    const positions = await listColumnPositions(boardId, columnId)
    const next =
      positions.find((p) => compareRanks(p, after[0].position) > 0) ?? null
    newPosition = rankBetween(after[0].position, next)
  } else {
    // Default: move to end.
    const last = await getLastPosition(boardId)
    newPosition = last === null ? initialRank() : rankAfter(last)
  }

  const rows = await db
    .update(columns)
    .set({ position: newPosition, updatedAt: new Date() })
    .where(eq(columns.id, columnId))
    .returning()

  const column = toColumnDTO(rows[0])
  await publishBoardEvent(boardId, {
    type: 'column.updated',
    at: new Date().toISOString(),
    data: { column },
  })

  await recordActivity({
    boardId,
    actorId: user.id,
    action: 'column.updated',
    summary: `Moved column "${column.title}"`,
    viaMcp: input.viaMcp,
  })

  return column
}

/**
 * Delete a column. Cards within the column are cascade-deleted.
 *
 * @param boardId - The board containing the column.
 * @param columnId - The column to delete.
 * @param user - The authenticated caller (must have write access).
 */
export async function deleteColumn(
  boardId: string,
  columnId: string,
  user: ResolvedUser,
  viaMcp?: boolean,
): Promise<void> {
  await assertBoardExists(boardId)
  await assertCanWrite(boardId, user)

  const existing = await db
    .select()
    .from(columns)
    .where(and(eq(columns.id, columnId), eq(columns.boardId, boardId)))
    .limit(1)
  if (!existing[0]) throw notFound('Column not found')

  await db.delete(columns).where(eq(columns.id, columnId))

  await recordActivity({
    boardId,
    actorId: user.id,
    action: 'column.deleted',
    summary: `Deleted column "${existing[0].title}"`,
    viaMcp,
  })

  await publishBoardEvent(boardId, {
    type: 'column.deleted',
    at: new Date().toISOString(),
    data: { columnId },
  })
}
