import { eq, and, desc, inArray } from 'drizzle-orm'
import { db } from '~/db'
import {
  cards,
  columns,
  tags,
  cardTags,
  cardAssignees,
  boardMembers,
} from '~/db/schema'
import { publishBoardEvent } from '~/lib/events'
import {
  compareRanks,
  initialRank,
  isValidRank,
  rankAfter,
  rankBetween,
} from '~/lib/lexorank'
import type { CardDTO, ResolvedUser, TagDTO } from '~/types/kanban'
import { assertBoardExists, assertCanWrite, getMembership } from './helpers'
import { badRequest, notFound } from './errors'
import { recordActivity } from './activity.service'

/**
 * Card service — manages cards within columns.
 *
 * All mutations require `canWrite` (owner or member).
 * Validates that tagIds belong to the board and assigneeIds are board members.
 */

function toCardDTO(
  row: typeof cards.$inferSelect,
  tagList: TagDTO[] = [],
  assigneeIds: string[] = [],
): CardDTO {
  return {
    id: row.id,
    boardId: row.boardId,
    columnId: row.columnId,
    title: row.title,
    description: row.description,
    position: row.position,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    tags: tagList,
    assigneeIds,
  }
}

/** Fetch tags and assignees for a single card. */
async function getCardRelations(
  cardId: string,
): Promise<{ tags: TagDTO[]; assigneeIds: string[] }> {
  const [tagRows, assigneeRows] = await Promise.all([
    db
      .select({ tag: tags })
      .from(cardTags)
      .innerJoin(tags, eq(cardTags.tagId, tags.id))
      .where(eq(cardTags.cardId, cardId)),
    db
      .select({ userId: cardAssignees.userId })
      .from(cardAssignees)
      .where(eq(cardAssignees.cardId, cardId)),
  ])

  return {
    tags: tagRows.map((r) => ({
      id: r.tag.id,
      boardId: r.tag.boardId,
      name: r.tag.name,
      pattern: r.tag.pattern,
      color: r.tag.color as TagDTO['color'],
      createdAt: r.tag.createdAt.toISOString(),
    })),
    assigneeIds: assigneeRows.map((r) => r.userId),
  }
}

/** Validate that all tagIds belong to the given board. */
async function validateTagIds(boardId: string, tagIds: string[]): Promise<void> {
  if (tagIds.length === 0) return
  const rows = await db
    .select({ id: tags.id })
    .from(tags)
    .where(and(eq(tags.boardId, boardId), inArray(tags.id, tagIds)))
  if (rows.length !== tagIds.length) {
    throw badRequest('One or more tags do not belong to this board')
  }
}

/** Validate that all assigneeIds are members of the given board. */
async function validateAssigneeIds(
  boardId: string,
  assigneeIds: string[],
): Promise<void> {
  if (assigneeIds.length === 0) return
  const rows = await db
    .select({ userId: boardMembers.userId })
    .from(boardMembers)
    .where(
      and(eq(boardMembers.boardId, boardId), inArray(boardMembers.userId, assigneeIds)),
    )
  if (rows.length !== assigneeIds.length) {
    throw badRequest('One or more assignees are not members of this board')
  }
}

/** Replace a card's tag associations. */
async function setCardTags(cardId: string, tagIds: string[]): Promise<void> {
  await db.delete(cardTags).where(eq(cardTags.cardId, cardId))
  if (tagIds.length > 0) {
    await db.insert(cardTags).values(tagIds.map((tagId) => ({ cardId, tagId })))
  }
}

/** Replace a card's assignee associations. */
async function setCardAssignees(
  cardId: string,
  assigneeIds: string[],
): Promise<void> {
  await db.delete(cardAssignees).where(eq(cardAssignees.cardId, cardId))
  if (assigneeIds.length > 0) {
    await db
      .insert(cardAssignees)
      .values(assigneeIds.map((userId) => ({ cardId, userId })))
  }
}

/** Get the last card position within a column (for appending). */
async function getLastCardPosition(columnId: string): Promise<string | null> {
  const rows = await db
    .select({ position: cards.position })
    .from(cards)
    .where(eq(cards.columnId, columnId))
    .orderBy(desc(cards.position))
    .limit(1)
  return rows[0]?.position ?? null
}

/**
 * All card positions in a column, ASCII-sorted, excluding one card.
 * Sorted in JS (not SQL) so ordering matches `compareRanks` exactly,
 * regardless of the database collation.
 */
async function listCardPositions(
  columnId: string,
  excludeCardId?: string,
): Promise<string[]> {
  const rows = await db
    .select({ id: cards.id, position: cards.position })
    .from(cards)
    .where(eq(cards.columnId, columnId))
  return rows
    .filter((r) => r.id !== excludeCardId)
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
 * Create a new card in a column.
 *
 * @param boardId - The board containing the column.
 * @param user - The authenticated caller (must have write access).
 * @param input - Card data including columnId, title, and optional relations.
 * @returns The created card DTO.
 */
export async function createCard(
  boardId: string,
  user: ResolvedUser,
  input: {
    columnId: string
    title: string
    description?: string
    position?: string
    tagIds?: string[]
    assigneeIds?: string[]
    viaMcp?: boolean
  },
): Promise<CardDTO> {
  await assertBoardExists(boardId)
  await assertCanWrite(boardId, user)

  if (!input.title?.trim()) throw badRequest('Card title is required')

  // Verify the column exists and belongs to this board.
  const columnRows = await db
    .select({ id: columns.id, title: columns.title })
    .from(columns)
    .where(and(eq(columns.id, input.columnId), eq(columns.boardId, boardId)))
    .limit(1)
  if (!columnRows[0]) throw notFound('Column not found')
  const columnTitle = columnRows[0].title

  const tagIds = input.tagIds ?? []
  const assigneeIds = input.assigneeIds ?? []
  await validateTagIds(boardId, tagIds)
  await validateAssigneeIds(boardId, assigneeIds)
  assertValidPosition(input.position)

  let position = input.position
  if (!position) {
    const last = await getLastCardPosition(input.columnId)
    position = last === null ? initialRank() : rankAfter(last)
  }

  const now = new Date()
  const cardId = crypto.randomUUID()
  await db.insert(cards).values({
    id: cardId,
    boardId,
    columnId: input.columnId,
    title: input.title.trim(),
    description: input.description?.trim() || null,
    position,
    createdBy: user.id,
    createdAt: now,
    updatedAt: now,
  })

  await setCardTags(cardId, tagIds)
  await setCardAssignees(cardId, assigneeIds)

  const { tags: tagList, assigneeIds: assignees } = await getCardRelations(cardId)
  const card = toCardDTO(
    {
      id: cardId,
      boardId,
      columnId: input.columnId,
      title: input.title.trim(),
      description: input.description?.trim() || null,
      position,
      createdBy: user.id,
      createdAt: now,
      updatedAt: now,
    },
    tagList,
    assignees,
  )

  await publishBoardEvent(boardId, {
    type: 'card.created',
    at: now.toISOString(),
    data: { card },
  })

  await recordActivity({
    boardId,
    actorId: user.id,
    action: 'card.created',
    summary: `Created card "${card.title}" in ${columnTitle}`,
    viaMcp: input.viaMcp,
  })

  return card
}

/**
 * Update a card's fields and/or relations.
 *
 * @param boardId - The board containing the card.
 * @param cardId - The card to update.
 * @param user - The authenticated caller (must have write access).
 * @param input - Fields to update.
 * @returns The updated card DTO.
 */
export async function updateCard(
  boardId: string,
  cardId: string,
  user: ResolvedUser,
  input: {
    title?: string
    description?: string | null
    columnId?: string
    position?: string
    tagIds?: string[]
    assigneeIds?: string[]
    viaMcp?: boolean
  },
): Promise<CardDTO> {
  await assertBoardExists(boardId)
  await assertCanWrite(boardId, user)

  const existing = await db
    .select()
    .from(cards)
    .where(and(eq(cards.id, cardId), eq(cards.boardId, boardId)))
    .limit(1)
  const existingCard = existing[0]
  if (!existingCard) throw notFound('Card not found')

  // If moving to a different column, verify it exists on this board.
  if (input.columnId !== undefined && input.columnId !== existingCard.columnId) {
    const columnRows = await db
      .select({ id: columns.id })
      .from(columns)
      .where(and(eq(columns.id, input.columnId), eq(columns.boardId, boardId)))
      .limit(1)
    if (!columnRows[0]) throw notFound('Target column not found')
  }

  if (input.tagIds !== undefined) await validateTagIds(boardId, input.tagIds)
  if (input.assigneeIds !== undefined)
    await validateAssigneeIds(boardId, input.assigneeIds)
  assertValidPosition(input.position)

  const updates: Partial<typeof cards.$inferInsert> = {
    updatedAt: new Date(),
  }
  if (input.title !== undefined) {
    if (!input.title.trim()) throw badRequest('Card title cannot be empty')
    updates.title = input.title.trim()
  }
  if (input.description !== undefined) {
    updates.description = input.description?.trim() || null
  }
  if (input.columnId !== undefined) updates.columnId = input.columnId
  if (input.position !== undefined) {
    updates.position = input.position
  } else if (
    input.columnId !== undefined &&
    input.columnId !== existingCard.columnId
  ) {
    // Column changed without an explicit position — append to the end of
    // the target column so the card does not keep a stale rank that may
    // collide with cards already there.
    const last = await getLastCardPosition(input.columnId)
    updates.position = last === null ? initialRank() : rankAfter(last)
  }

  await db.update(cards).set(updates).where(eq(cards.id, cardId))

  if (input.tagIds !== undefined) await setCardTags(cardId, input.tagIds)
  if (input.assigneeIds !== undefined)
    await setCardAssignees(cardId, input.assigneeIds)

  const updated = await db
    .select()
    .from(cards)
    .where(eq(cards.id, cardId))
    .limit(1)
  const { tags: tagList, assigneeIds } = await getCardRelations(cardId)
  const card = toCardDTO(updated[0], tagList, assigneeIds)

  const eventType =
    input.columnId !== undefined && input.columnId !== existingCard.columnId
      ? 'card.moved'
      : 'card.updated'

  if (eventType === 'card.moved') {
    await publishBoardEvent(boardId, {
      type: 'card.moved',
      at: new Date().toISOString(),
      data: {
        cardId,
        fromColumnId: existingCard.columnId,
        toColumnId: input.columnId!,
        position: card.position,
      },
    })

    // Fetch column titles for a human-readable move summary.
    const [fromCol, toCol] = await Promise.all([
      db.select({ title: columns.title }).from(columns).where(eq(columns.id, existingCard.columnId)).limit(1),
      db.select({ title: columns.title }).from(columns).where(eq(columns.id, input.columnId!)).limit(1),
    ])
    await recordActivity({
      boardId,
      actorId: user.id,
      action: 'card.moved',
      summary: `Moved card "${card.title}" from ${fromCol[0]?.title ?? 'Unknown'} to ${toCol[0]?.title ?? 'Unknown'}`,
      viaMcp: input.viaMcp,
    })
  } else {
    await publishBoardEvent(boardId, {
      type: 'card.updated',
      at: new Date().toISOString(),
      data: { card },
    })

    await recordActivity({
      boardId,
      actorId: user.id,
      action: 'card.updated',
      summary: `Updated card "${card.title}"`,
      viaMcp: input.viaMcp,
    })
  }

  return card
}

/**
 * Move a card to a new column and/or position.
 *
 * @param boardId - The board containing the card.
 * @param cardId - The card to move.
 * @param user - The authenticated caller (must have write access).
 * @param input - Target column and positioning.
 * @returns The updated card DTO.
 */
export async function moveCard(
  boardId: string,
  cardId: string,
  user: ResolvedUser,
  input: {
    targetColumnId: string
    beforeCardId?: string
    afterCardId?: string
    position?: string
    viaMcp?: boolean
  },
): Promise<CardDTO> {
  await assertBoardExists(boardId)
  await assertCanWrite(boardId, user)

  const existing = await db
    .select()
    .from(cards)
    .where(and(eq(cards.id, cardId), eq(cards.boardId, boardId)))
    .limit(1)
  const existingCard = existing[0]
  if (!existingCard) throw notFound('Card not found')

  // Verify target column exists on this board.
  const columnRows = await db
    .select({ id: columns.id })
    .from(columns)
    .where(
      and(eq(columns.id, input.targetColumnId), eq(columns.boardId, boardId)),
    )
    .limit(1)
  if (!columnRows[0]) throw notFound('Target column not found')

  let newPosition: string

  // Reject self-reference: a card cannot be placed before/after itself.
  if (input.beforeCardId === cardId || input.afterCardId === cardId) {
    throw badRequest('Cannot reference the card being moved')
  }

  assertValidPosition(input.position)

  if (input.position) {
    newPosition = input.position
  } else if (input.beforeCardId) {
    const before = await db
      .select({ position: cards.position })
      .from(cards)
      .where(
        and(
          eq(cards.id, input.beforeCardId),
          eq(cards.boardId, boardId),
          eq(cards.columnId, input.targetColumnId),
        ),
      )
      .limit(1)
    if (!before[0]) throw notFound('Reference card not found')
    // Bisect between the reference card and its preceding neighbor so the
    // new rank stays dense; fall back to rankBefore at the very start.
    const positions = await listCardPositions(input.targetColumnId, cardId)
    const prev =
      positions
        .filter((p) => compareRanks(p, before[0].position) < 0)
        .pop() ?? null
    newPosition = rankBetween(prev, before[0].position)
  } else if (input.afterCardId) {
    const after = await db
      .select({ position: cards.position })
      .from(cards)
      .where(
        and(
          eq(cards.id, input.afterCardId),
          eq(cards.boardId, boardId),
          eq(cards.columnId, input.targetColumnId),
        ),
      )
      .limit(1)
    if (!after[0]) throw notFound('Reference card not found')
    // Bisect between the reference card and its following neighbor; fall
    // back to rankAfter at the very end.
    const positions = await listCardPositions(input.targetColumnId, cardId)
    const next =
      positions.find((p) => compareRanks(p, after[0].position) > 0) ?? null
    newPosition = rankBetween(after[0].position, next)
  } else {
    // Default: append to end of target column.
    const last = await getLastCardPosition(input.targetColumnId)
    newPosition = last === null ? initialRank() : rankAfter(last)
  }

  await db
    .update(cards)
    .set({
      columnId: input.targetColumnId,
      position: newPosition,
      updatedAt: new Date(),
    })
    .where(eq(cards.id, cardId))

  const updated = await db
    .select()
    .from(cards)
    .where(eq(cards.id, cardId))
    .limit(1)
  const { tags: tagList, assigneeIds } = await getCardRelations(cardId)
  const card = toCardDTO(updated[0], tagList, assigneeIds)

  await publishBoardEvent(boardId, {
    type: 'card.moved',
    at: new Date().toISOString(),
    data: {
      cardId,
      fromColumnId: existingCard.columnId,
      toColumnId: input.targetColumnId,
      position: newPosition,
    },
  })

  const [fromCol, toCol] = await Promise.all([
    db.select({ title: columns.title }).from(columns).where(eq(columns.id, existingCard.columnId)).limit(1),
    db.select({ title: columns.title }).from(columns).where(eq(columns.id, input.targetColumnId)).limit(1),
  ])
  await recordActivity({
    boardId,
    actorId: user.id,
    action: 'card.moved',
    summary: `Moved card "${card.title}" from ${fromCol[0]?.title ?? 'Unknown'} to ${toCol[0]?.title ?? 'Unknown'}`,
    viaMcp: input.viaMcp,
  })

  return card
}

/**
 * Assign or unassign users to a card.
 *
 * @param boardId - The board containing the card.
 * @param cardId - The card to modify.
 * @param user - The authenticated caller (must have write access).
 * @param input - The complete list of assignee user IDs.
 * @returns The updated card DTO.
 */
export async function assignCard(
  boardId: string,
  cardId: string,
  user: ResolvedUser,
  input: { assigneeIds: string[]; viaMcp?: boolean },
): Promise<CardDTO> {
  await assertBoardExists(boardId)
  await assertCanWrite(boardId, user)

  const existing = await db
    .select()
    .from(cards)
    .where(and(eq(cards.id, cardId), eq(cards.boardId, boardId)))
    .limit(1)
  if (!existing[0]) throw notFound('Card not found')

  await validateAssigneeIds(boardId, input.assigneeIds)
  await setCardAssignees(cardId, input.assigneeIds)

  const updated = await db
    .select()
    .from(cards)
    .where(eq(cards.id, cardId))
    .limit(1)
  const { tags: tagList, assigneeIds } = await getCardRelations(cardId)
  const card = toCardDTO(updated[0], tagList, assigneeIds)

  await publishBoardEvent(boardId, {
    type: 'card.updated',
    at: new Date().toISOString(),
    data: { card },
  })

  await recordActivity({
    boardId,
    actorId: user.id,
    action: 'card.updated',
    summary: `Updated assignees on card "${card.title}"`,
    viaMcp: input.viaMcp,
  })

  return card
}

/**
 * Delete a card.
 *
 * @param boardId - The board containing the card.
 * @param cardId - The card to delete.
 * @param user - The authenticated caller (must have write access).
 */
export async function deleteCard(
  boardId: string,
  cardId: string,
  user: ResolvedUser,
  viaMcp?: boolean,
): Promise<void> {
  await assertBoardExists(boardId)
  await assertCanWrite(boardId, user)

  const existing = await db
    .select()
    .from(cards)
    .where(and(eq(cards.id, cardId), eq(cards.boardId, boardId)))
    .limit(1)
  const existingCard = existing[0]
  if (!existingCard) throw notFound('Card not found')

  await db.delete(cards).where(eq(cards.id, cardId))

  await recordActivity({
    boardId,
    actorId: user.id,
    action: 'card.deleted',
    summary: `Deleted card "${existingCard.title}"`,
    viaMcp,
  })

  await publishBoardEvent(boardId, {
    type: 'card.deleted',
    at: new Date().toISOString(),
    data: { cardId, columnId: existingCard.columnId },
  })
}
