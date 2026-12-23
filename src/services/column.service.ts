import { eq, and, desc } from 'drizzle-orm'
import { db } from '~/db'
import { columns } from '~/db/schema'
import { publishBoardEvent } from '~/lib/events'
import { initialRank, rankAfter, rankBefore } from '~/lib/lexorank'
import type { ColumnDTO, ResolvedUser } from '~/types/kanban'
import { assertBoardExists, assertCanWrite } from './helpers'
import { badRequest, notFound } from './errors'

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
  input: { title: string; position?: string },
): Promise<ColumnDTO> {
  await assertBoardExists(boardId)
  await assertCanWrite(boardId, user)

  if (!input.title?.trim()) throw badRequest('Column title is required')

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
  input: { title?: string; position?: string },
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
    newPosition = rankBefore(before[0].position)
  } else if (input.afterColumnId) {
    const after = await db
      .select({ position: columns.position })
      .from(columns)
      .where(
        and(eq(columns.id, input.afterColumnId), eq(columns.boardId, boardId)),
      )
      .limit(1)
    if (!after[0]) throw notFound('Target column not found')
    newPosition = rankAfter(after[0].position)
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

  await publishBoardEvent(boardId, {
    type: 'column.deleted',
    at: new Date().toISOString(),
    data: { columnId },
  })
}
