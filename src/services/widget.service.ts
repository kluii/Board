import { desc, eq, inArray, or, sql as drizzleSql } from 'drizzle-orm'
import { db } from '~/db'
import { boardMembers, boards, cards, columns } from '~/db/schema'

/* -------------------------------------------------------------------------- */
/*  Widget payload types                                                      */
/* -------------------------------------------------------------------------- */

/** One board entry in the widget payload. */
export interface WidgetBoardDTO {
  id: string
  title: string
  cardCount: number
  updatedAt: string
}

/** One card entry in the widget payload. */
export interface WidgetCardDTO {
  id: string
  title: string
  boardId: string
  boardTitle: string
  columnTitle: string
  dueDate: string | null
}

/** Response body of `GET /api/v1/widget`. */
export interface WidgetPayload {
  linked: boolean
  boardCount: number
  activeCardCount: number
  boards: WidgetBoardDTO[]
  cards: WidgetCardDTO[]
}

/** Raw board row used by {@link formatWidgetPayload}. */
export interface WidgetBoardRow {
  id: string
  title: string
  cardCount: number
  updatedAt: Date
}

/** Raw card row used by {@link formatWidgetPayload}. */
export interface WidgetCardRow {
  id: string
  title: string
  boardId: string
  boardTitle: string
  columnTitle: string
  updatedAt: Date
}

/* -------------------------------------------------------------------------- */
/*  Pure payload builders (unit-tested without a database)                    */
/* -------------------------------------------------------------------------- */

/**
 * Payload returned when the Klui Hub account is not linked to any Board
 * user. Widget calls never auto-create users, so this is the "no data"
 * response rather than an error.
 */
export function unlinkedWidgetPayload(): WidgetPayload {
  return {
    linked: false,
    boardCount: 0,
    activeCardCount: 0,
    boards: [],
    cards: [],
  }
}

/**
 * Map raw query rows to the wire payload.
 *
 * Board has no card archive or due-date concept yet, so every card counts
 * as active and `dueDate` is always null.
 */
export function formatWidgetPayload(input: {
  boardCount: number
  activeCardCount: number
  boards: WidgetBoardRow[]
  cards: WidgetCardRow[]
}): WidgetPayload {
  return {
    linked: true,
    boardCount: input.boardCount,
    activeCardCount: input.activeCardCount,
    boards: input.boards.map((b) => ({
      id: b.id,
      title: b.title,
      cardCount: b.cardCount,
      updatedAt: b.updatedAt.toISOString(),
    })),
    cards: input.cards.map((c) => ({
      id: c.id,
      title: c.title,
      boardId: c.boardId,
      boardTitle: c.boardTitle,
      columnTitle: c.columnTitle,
      dueDate: null,
    })),
  }
}

/* -------------------------------------------------------------------------- */
/*  Queries                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Build the widget payload for a linked local user.
 *
 * Scope: boards the user owns (`boards.createdBy`) or is a member of
 * (`board_members`), and the cards inside those boards. Read-only.
 *
 * @param userId - The local Board user id.
 * @returns The widget payload (`linked: true`).
 */
export async function getWidgetData(userId: string): Promise<WidgetPayload> {
  const memberBoardIds = db
    .select({ id: boardMembers.boardId })
    .from(boardMembers)
    .where(eq(boardMembers.userId, userId))

  const accessibleBoards = await db
    .select({
      id: boards.id,
      title: boards.title,
      updatedAt: boards.updatedAt,
    })
    .from(boards)
    .where(or(eq(boards.createdBy, userId), inArray(boards.id, memberBoardIds)))
    .orderBy(desc(boards.updatedAt))

  if (accessibleBoards.length === 0) {
    return formatWidgetPayload({
      boardCount: 0,
      activeCardCount: 0,
      boards: [],
      cards: [],
    })
  }

  const boardIds = accessibleBoards.map((b) => b.id)

  const cardCountRows = await db
    .select({
      boardId: cards.boardId,
      count: drizzleSql<number>`count(*)::int`,
    })
    .from(cards)
    .where(inArray(cards.boardId, boardIds))
    .groupBy(cards.boardId)

  const countByBoard = new Map(cardCountRows.map((r) => [r.boardId, r.count]))
  const activeCardCount = cardCountRows.reduce((sum, r) => sum + r.count, 0)

  const recentCards = await db
    .select({
      id: cards.id,
      title: cards.title,
      boardId: cards.boardId,
      boardTitle: boards.title,
      columnTitle: columns.title,
      updatedAt: cards.updatedAt,
    })
    .from(cards)
    .innerJoin(boards, eq(cards.boardId, boards.id))
    .innerJoin(columns, eq(cards.columnId, columns.id))
    .where(inArray(cards.boardId, boardIds))
    .orderBy(desc(cards.updatedAt))
    .limit(5)

  return formatWidgetPayload({
    boardCount: accessibleBoards.length,
    activeCardCount,
    boards: accessibleBoards.slice(0, 4).map((b) => ({
      id: b.id,
      title: b.title,
      updatedAt: b.updatedAt,
      cardCount: countByBoard.get(b.id) ?? 0,
    })),
    cards: recentCards,
  })
}
