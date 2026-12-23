import { eq, and, desc } from 'drizzle-orm'
import { z } from 'zod'
import { db } from '~/db'
import {
  boards,
  boardMembers,
  columns,
  cards,
  tags,
  cardTags,
  user as userTable,
} from '~/db/schema'
import { initialRank, rankAfter } from '~/lib/lexorank'
import { slugify, uniqueSlug } from '~/lib/slug'
import { TAG_COLORS, type BoardDetail, type ResolvedUser } from '~/types/kanban'
import { assertBoardExists, assertCanRead } from './helpers'
import { badRequest, notFound } from './errors'
import { getBoardDetail } from './board.service'
import { recordActivity } from './activity.service'

/**
 * Export/Import service — versioned JSON board portability.
 *
 * Export produces a sanitized, versioned snapshot of a board (no IDs, no
 * timestamps, no user references). Import validates strictly with Zod,
 * then recreates the entire board inside a single transaction using fresh
 * sequential lexoranks so imported data can never corrupt ordering.
 */

// ---------------------------------------------------------------------------
// Export
// ---------------------------------------------------------------------------

export interface BoardExportPayload {
  version: 1
  exportedAt: string
  board: {
    title: string
    description: string | null
  }
  tags: Array<{
    name: string
    pattern: string
    color: string | null
  }>
  columns: Array<{
    title: string
    position: string
    cards: Array<{
      title: string
      description: string | null
      position: string
      tags: string[]
    }>
  }>
}

/**
 * Export a board as a versioned JSON payload.
 *
 * @param boardId - The board to export.
 * @param user - The authenticated caller (must have read access).
 * @returns The export payload ready for JSON serialization.
 */
export async function exportBoard(
  boardId: string,
  user: ResolvedUser,
): Promise<BoardExportPayload> {
  await assertBoardExists(boardId)
  await assertCanRead(boardId, user)

  const detail = await getBoardDetail(boardId, user)

  // Build tag name -> tag map for resolving card tag references.
  const tagMap = new Map(detail.tags.map((t) => [t.id, t]))

  // Group cards by column.
  const cardsByColumn = new Map<string, typeof detail.cards>()
  for (const card of detail.cards) {
    const list = cardsByColumn.get(card.columnId) ?? []
    list.push(card)
    cardsByColumn.set(card.columnId, list)
  }

  // Sort columns by position.
  const sortedColumns = [...detail.columns].sort((a, b) =>
    a.position < b.position ? -1 : a.position > b.position ? 1 : 0,
  )

  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    board: {
      title: detail.title,
      description: detail.description,
    },
    tags: detail.tags.map((t) => ({
      name: t.name,
      pattern: t.pattern,
      color: t.color,
    })),
    columns: sortedColumns.map((col) => {
      const colCards = (cardsByColumn.get(col.id) ?? []).sort((a, b) =>
        a.position < b.position ? -1 : a.position > b.position ? 1 : 0,
      )
      return {
        title: col.title,
        position: col.position,
        cards: colCards.map((card) => ({
          title: card.title,
          description: card.description,
          position: card.position,
          tags: (card.tags ?? [])
            .map((t) => tagMap.get(t.id)?.name)
            .filter((n): n is string => n !== undefined),
        })),
      }
    }),
  }
}

// ---------------------------------------------------------------------------
// Import
// ---------------------------------------------------------------------------

/** Strict Zod schema for import payload validation. */
export const importBoardSchema = z.object({
  version: z.literal(1),
  exportedAt: z.string().optional(),
  board: z.object({
    title: z.string().min(1).max(200),
    description: z.string().max(10000).nullable().optional(),
  }),
  tags: z
    .array(
      z.object({
        name: z.string().min(1).max(100),
        pattern: z.enum(['solid', 'dashed', 'dotted', 'outline']),
        color: z.enum(TAG_COLORS).nullable(),
      }),
    )
    .max(100),
  columns: z
    .array(
      z.object({
        title: z.string().min(1).max(200),
        position: z.string().optional(),
        cards: z
          .array(
            z.object({
              title: z.string().min(1).max(500),
              description: z.string().max(50000).nullable().optional(),
              position: z.string().optional(),
              tags: z.array(z.string()).max(50).optional(),
            }),
          )
          .max(500),
      }),
    )
    .min(1)
    .max(50),
})

export type ImportBoardInput = z.infer<typeof importBoardSchema>

/**
 * Import a board from a validated JSON payload.
 *
 * Creates the board, tags, columns, cards, and card-tag links inside a
 * single transaction. All positions are regenerated as fresh sequential
 * lexoranks — imported position values are ignored entirely.
 *
 * @param user - The authenticated caller (becomes board owner).
 * @param input - The validated import payload.
 * @returns The created board detail.
 */
export async function importBoard(
  user: ResolvedUser,
  input: ImportBoardInput,
): Promise<BoardDetail> {
  // Validate total card count across all columns.
  const totalCards = input.columns.reduce((sum, col) => sum + col.cards.length, 0)
  if (totalCards > 500) {
    throw badRequest(`Too many cards: maximum 500 total, got ${totalCards}`)
  }

  const boardId = crypto.randomUUID()
  const now = new Date()
  const title = input.board.title.trim()

  // Assign a unique slug scoped to the creator.
  const baseSlug = slugify(title, 'board')
  const slug = await uniqueSlug(baseSlug, async (candidate) => {
    const rows = await db
      .select({ id: boards.id })
      .from(boards)
      .where(and(eq(boards.createdBy, user.id), eq(boards.slug, candidate)))
      .limit(1)
    return rows.length > 0
  })

  await db.transaction(async (tx) => {
    // 1. Create the board.
    await tx.insert(boards).values({
      id: boardId,
      title,
      description: input.board.description?.trim() || null,
      slug,
      createdBy: user.id,
      createdAt: now,
      updatedAt: now,
    })

    // 2. Creator becomes owner.
    await tx.insert(boardMembers).values({
      boardId,
      userId: user.id,
      role: 'owner',
      createdAt: now,
    })

    // 3. Create tags, building a name -> id map for card tag resolution.
    const tagIdByName = new Map<string, string>()
    for (const tag of input.tags) {
      const tagId = crypto.randomUUID()
      tagIdByName.set(tag.name, tagId)
      await tx.insert(tags).values({
        id: tagId,
        boardId,
        name: tag.name.trim(),
        pattern: tag.pattern,
        color: tag.color,
        createdAt: now,
      })
    }

    // 4. Create columns with fresh sequential lexoranks.
    let prevColRank: string | null = null
    for (const col of input.columns) {
      const colRank: string = prevColRank === null ? initialRank() : rankAfter(prevColRank)
      const colId = crypto.randomUUID()
      await tx.insert(columns).values({
        id: colId,
        boardId,
        title: col.title.trim(),
        position: colRank,
        createdAt: now,
        updatedAt: now,
      })
      prevColRank = colRank

      // 5. Create cards within this column with fresh sequential lexoranks.
      let prevCardRank: string | null = null
      for (const card of col.cards) {
        const cardRank: string = prevCardRank === null ? initialRank() : rankAfter(prevCardRank)
        const cardId = crypto.randomUUID()
        await tx.insert(cards).values({
          id: cardId,
          boardId,
          columnId: colId,
          title: card.title.trim(),
          description: card.description?.trim() || null,
          position: cardRank,
          createdBy: user.id,
          createdAt: now,
          updatedAt: now,
        })
        prevCardRank = cardRank

        // 6. Link card tags by name.
        const cardTagNames = card.tags ?? []
        for (const tagName of cardTagNames) {
          const tagId = tagIdByName.get(tagName)
          if (tagId) {
            await tx.insert(cardTags).values({ cardId, tagId })
          }
        }
      }
    }
  })

  await recordActivity({
    boardId,
    actorId: user.id,
    action: 'board.imported',
    summary: `Imported board "${title}" from JSON`,
    viaMcp: false,
  })

  return getBoardDetail(boardId, user)
}
