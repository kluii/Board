import { eq, desc, inArray, and, sql as drizzleSql } from 'drizzle-orm'
import { db } from '~/db'
import {
  boards,
  boardMembers,
  columns,
  cards,
  tags,
  user as userTable,
} from '~/db/schema'
import { publishBoardEvent } from '~/lib/events'
import { initialRank, rankAfter } from '~/lib/lexorank'
import { slugify, uniqueSlug } from '~/lib/slug'
import type {
  BoardDetail,
  BoardDTO,
  BoardMemberDTO,
  BoardRole,
  BoardSummary,
  CardDTO,
  ColumnDTO,
  ResolvedUser,
  TagDTO,
} from '~/types/kanban'
import {
  assertBoardExists,
  assertCanManage,
  assertCanRead,
  getCallerRole,
} from './helpers'
import { badRequest, notFound } from './errors'
import { recordActivity } from './activity.service'

/* -------------------------------------------------------------------------- */
/*  Row -> DTO mappers                                                         */
/* -------------------------------------------------------------------------- */

function toBoardDTO(
  row: typeof boards.$inferSelect,
  ownerSlug: string,
): BoardDTO {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    createdBy: row.createdBy,
    slug: row.slug ?? '',
    ownerSlug,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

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

function toTagDTO(row: typeof tags.$inferSelect): TagDTO {
  return {
    id: row.id,
    boardId: row.boardId,
    name: row.name,
    pattern: row.pattern,
    color: row.color as TagDTO['color'],
    createdAt: row.createdAt.toISOString(),
  }
}

/* -------------------------------------------------------------------------- */
/*  Board service                                                              */
/* -------------------------------------------------------------------------- */

/**
 * List all boards the user is a member of, with summary counts.
 *
 * @param user - The authenticated caller.
 * @returns Board summaries ordered by most recently updated.
 */
export async function listBoardsForUser(
  user: ResolvedUser,
): Promise<BoardSummary[]> {
  const isAdmin = user.role === 'admin'

  // Admins see all boards — skip the membership join entirely rather than
  // executing an unfiltered join and discarding the role column.
  const entries = isAdmin
    ? (
        await db
          .select({ board: boards, ownerSlug: userTable.slug })
          .from(boards)
          .innerJoin(userTable, eq(boards.createdBy, userTable.id))
          .orderBy(desc(boards.updatedAt))
      ).map((r) => ({
        board: r.board,
        role: 'owner' as BoardRole,
        ownerSlug: r.ownerSlug ?? '',
      }))
    : (
        await db
          .select({
            board: boards,
            role: boardMembers.role,
            ownerSlug: userTable.slug,
          })
          .from(boards)
          .innerJoin(boardMembers, eq(boards.id, boardMembers.boardId))
          .innerJoin(userTable, eq(boards.createdBy, userTable.id))
          .where(eq(boardMembers.userId, user.id))
          .orderBy(desc(boards.updatedAt))
      ).map((r) => ({
        board: r.board,
        role: r.role as BoardRole,
        ownerSlug: r.ownerSlug ?? '',
      }))

  const membersByBoard = await loadMembersByBoard(
    entries.map((e) => e.board.id),
  )

  return Promise.all(
    entries.map((e) =>
      buildBoardSummary(
        e.board,
        e.role,
        e.ownerSlug,
        membersByBoard.get(e.board.id) ?? [],
      ),
    ),
  )
}

/**
 * Load member rows for many boards in a single query, grouped by board id.
 *
 * @param boardIds - Board ids to load members for.
 * @returns Map of board id to member DTOs.
 */
async function loadMembersByBoard(
  boardIds: string[],
): Promise<Map<string, BoardMemberDTO[]>> {
  const grouped = new Map<string, BoardMemberDTO[]>()
  if (boardIds.length === 0) return grouped

  const rows = await db
    .select({
      boardId: boardMembers.boardId,
      userId: boardMembers.userId,
      role: boardMembers.role,
      createdAt: boardMembers.createdAt,
      userName: userTable.name,
      userEmail: userTable.email,
      image: userTable.image,
    })
    .from(boardMembers)
    .innerJoin(userTable, eq(boardMembers.userId, userTable.id))
    .where(inArray(boardMembers.boardId, boardIds))
    .orderBy(boardMembers.createdAt)

  for (const m of rows) {
    const list = grouped.get(m.boardId) ?? []
    list.push({
      boardId: m.boardId,
      userId: m.userId,
      role: m.role as BoardRole,
      createdAt: m.createdAt.toISOString(),
      userName: m.userName,
      userEmail: m.userEmail,
      image: m.image,
    })
    grouped.set(m.boardId, list)
  }

  return grouped
}

async function buildBoardSummary(
  board: typeof boards.$inferSelect,
  role: BoardRole,
  ownerSlug: string,
  members: BoardMemberDTO[],
): Promise<BoardSummary> {
  const [columnCount, cardCount, memberCount] = await Promise.all([
    db
      .select({ count: drizzleSql<number>`count(*)::int` })
      .from(columns)
      .where(eq(columns.boardId, board.id))
      .then((r) => r[0]?.count ?? 0),
    db
      .select({ count: drizzleSql<number>`count(*)::int` })
      .from(cards)
      .where(eq(cards.boardId, board.id))
      .then((r) => r[0]?.count ?? 0),
    db
      .select({ count: drizzleSql<number>`count(*)::int` })
      .from(boardMembers)
      .where(eq(boardMembers.boardId, board.id))
      .then((r) => r[0]?.count ?? 0),
  ])

  return {
    ...toBoardDTO(board, ownerSlug),
    role,
    columnCount,
    cardCount,
    memberCount,
    members,
  }
}

/**
 * Get full board detail including columns, cards, tags, and members.
 *
 * @param boardId - The board to fetch.
 * @param user - The authenticated caller (must have read access).
 * @returns The full board detail.
 * @throws 403 when the caller cannot read the board; 404 when missing.
 */
export async function getBoardDetail(
  boardId: string,
  user: ResolvedUser,
): Promise<BoardDetail> {
  await assertBoardExists(boardId)
  const role = await assertCanRead(boardId, user)

  const boardRows = await db
    .select()
    .from(boards)
    .where(eq(boards.id, boardId))
    .limit(1)
  const board = boardRows[0]
  if (!board) throw notFound('Board not found')

  // Fetch the owner's slug for the DTO.
  const ownerRows = await db
    .select({ slug: userTable.slug })
    .from(userTable)
    .where(eq(userTable.id, board.createdBy))
    .limit(1)
  const ownerSlug = ownerRows[0]?.slug ?? ''

  const [columnRows, cardRows, tagRows, memberRows] = await Promise.all([
    db
      .select()
      .from(columns)
      .where(eq(columns.boardId, boardId))
      .orderBy(columns.position),
    db
      .select()
      .from(cards)
      .where(eq(cards.boardId, boardId))
      .orderBy(cards.position),
    db
      .select()
      .from(tags)
      .where(eq(tags.boardId, boardId))
      .orderBy(tags.name),
    db
      .select({
        boardId: boardMembers.boardId,
        userId: boardMembers.userId,
        role: boardMembers.role,
        createdAt: boardMembers.createdAt,
        userName: userTable.name,
        userEmail: userTable.email,
        image: userTable.image,
      })
      .from(boardMembers)
      .innerJoin(userTable, eq(boardMembers.userId, userTable.id))
      .where(eq(boardMembers.boardId, boardId))
      .orderBy(boardMembers.createdAt),
  ])

  // Fetch tags and assignees for all cards in one pass.
  const cardIds = cardRows.map((c) => c.id)
  const [cardTagRows, cardAssigneeRows] = await Promise.all([
    cardIds.length
      ? db.execute<{ cardId: string; tagId: string }>(
          drizzleSql`SELECT card_id AS "cardId", tag_id AS "tagId" FROM card_tags WHERE card_id IN (${drizzleSql.join(cardIds.map((id) => drizzleSql`${id}`), drizzleSql`, `)})`,
        )
      : Promise.resolve([]),
    cardIds.length
      ? db.execute<{ cardId: string; userId: string }>(
          drizzleSql`SELECT card_id AS "cardId", user_id AS "userId" FROM card_assignees WHERE card_id IN (${drizzleSql.join(cardIds.map((id) => drizzleSql`${id}`), drizzleSql`, `)})`,
        )
      : Promise.resolve([]),
  ])

  const tagMap = new Map(tagRows.map((t) => [t.id, toTagDTO(t)]))
  const cardTagsMap = new Map<string, TagDTO[]>()
  for (const row of cardTagRows) {
    const r = row as unknown as { cardId: string; tagId: string }
    const tag = tagMap.get(r.tagId)
    if (!tag) continue
    const list = cardTagsMap.get(r.cardId) ?? []
    list.push(tag)
    cardTagsMap.set(r.cardId, list)
  }

  const cardAssigneesMap = new Map<string, string[]>()
  for (const row of cardAssigneeRows) {
    const r = row as unknown as { cardId: string; userId: string }
    const list = cardAssigneesMap.get(r.cardId) ?? []
    list.push(r.userId)
    cardAssigneesMap.set(r.cardId, list)
  }

  const cardDTOs: CardDTO[] = cardRows.map((c) => ({
    id: c.id,
    boardId: c.boardId,
    columnId: c.columnId,
    title: c.title,
    description: c.description,
    position: c.position,
    createdBy: c.createdBy,
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
    tags: cardTagsMap.get(c.id) ?? [],
    assigneeIds: cardAssigneesMap.get(c.id) ?? [],
  }))

  const memberDTOs: BoardMemberDTO[] = memberRows.map((m) => ({
    boardId: m.boardId,
    userId: m.userId,
    role: m.role as BoardRole,
    createdAt: m.createdAt.toISOString(),
    userName: m.userName,
    userEmail: m.userEmail,
    image: m.image,
  }))

  return {
    ...toBoardDTO(board, ownerSlug),
    role,
    columns: columnRows.map(toColumnDTO),
    cards: cardDTOs,
    tags: tagRows.map(toTagDTO),
    members: memberDTOs,
  }
}

/**
 * Get full board detail by owner slug and board slug.
 *
 * Resolves the owner user by slug, then the board by (owner, slug), then
 * delegates to `getBoardDetail` which enforces the same read permissions.
 *
 * @param user - The authenticated caller (must have read access).
 * @param ownerSlug - The owner's user slug.
 * @param boardSlug - The board's slug (unique per owner).
 * @returns The full board detail.
 * @throws 404 when the owner or board is missing; 403 when access denied.
 */
export async function getBoardDetailBySlug(
  user: ResolvedUser,
  ownerSlug: string,
  boardSlug: string,
): Promise<BoardDetail> {
  const ownerRows = await db
    .select({ id: userTable.id })
    .from(userTable)
    .where(eq(userTable.slug, ownerSlug))
    .limit(1)
  const owner = ownerRows[0]
  if (!owner) throw notFound('Board not found')

  const boardRows = await db
    .select({ id: boards.id })
    .from(boards)
    .where(and(eq(boards.createdBy, owner.id), eq(boards.slug, boardSlug)))
    .limit(1)
  const board = boardRows[0]
  if (!board) throw notFound('Board not found')

  return getBoardDetail(board.id, user)
}

/**
 * Create a new board. The creator becomes `owner` and three default
 * columns (`To Do`, `In Progress`, `Done`) are created.
 *
 * @param user - The authenticated caller (becomes board owner).
 * @param input - Board title and optional description.
 * @returns The created board detail.
 */
export async function createBoard(
  user: ResolvedUser,
  input: { title: string; description?: string; viaMcp?: boolean },
): Promise<BoardDetail> {
  if (!input.title?.trim()) throw badRequest('Board title is required')

  const boardId = crypto.randomUUID()
  const now = new Date()
  const title = input.title.trim()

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

  await db.insert(boards).values({
    id: boardId,
    title,
    description: input.description?.trim() || null,
    slug,
    createdBy: user.id,
    createdAt: now,
    updatedAt: now,
  })

  // Creator becomes owner.
  await db.insert(boardMembers).values({
    boardId,
    userId: user.id,
    role: 'owner',
    createdAt: now,
  })

  // Three default columns with sequential fractional ranks.
  const defaultColumns = ['To Do', 'In Progress', 'Done']
  let prevRank: string | null = null
  for (const title of defaultColumns) {
    const rank: string = prevRank === null ? initialRank() : rankAfter(prevRank)
    await db.insert(columns).values({
      id: crypto.randomUUID(),
      boardId,
      title,
      position: rank,
      createdAt: now,
      updatedAt: now,
    })
    prevRank = rank
  }

  await recordActivity({
    boardId,
    actorId: user.id,
    action: 'board.created',
    summary: `Created board "${title}"`,
    viaMcp: input.viaMcp,
  })

  return getBoardDetail(boardId, user)
}

/**
 * Update a board's title and/or description.
 *
 * @param boardId - The board to update.
 * @param user - The authenticated caller (must be owner/admin).
 * @param input - Fields to update.
 * @returns The updated board DTO.
 * @throws 403 when the caller cannot manage the board; 404 when missing.
 */
export async function updateBoard(
  boardId: string,
  user: ResolvedUser,
  input: { title?: string; description?: string | null; viaMcp?: boolean },
): Promise<BoardDTO> {
  await assertBoardExists(boardId)
  await assertCanManage(boardId, user)

  // Fetch current board to scope slug uniqueness to the owner.
  const existingRows = await db
    .select()
    .from(boards)
    .where(eq(boards.id, boardId))
    .limit(1)
  const existing = existingRows[0]
  if (!existing) throw notFound('Board not found')

  const updates: Partial<typeof boards.$inferInsert> = {
    updatedAt: new Date(),
  }
  if (input.title !== undefined) {
    if (!input.title.trim()) throw badRequest('Board title cannot be empty')
    updates.title = input.title.trim()

    // Regenerate slug from the new title, unique per owner.
    const baseSlug = slugify(updates.title, 'board')
    updates.slug = await uniqueSlug(baseSlug, async (candidate) => {
      const rows = await db
        .select({ id: boards.id })
        .from(boards)
        .where(
          and(
            eq(boards.createdBy, existing.createdBy),
            eq(boards.slug, candidate),
          ),
        )
        .limit(1)
      return rows.length > 0 && rows[0].id !== boardId
    })
  }
  if (input.description !== undefined) {
    updates.description = input.description?.trim() || null
  }

  const rows = await db
    .update(boards)
    .set(updates)
    .where(eq(boards.id, boardId))
    .returning()

  const board = rows[0]
  if (!board) throw notFound('Board not found')

  // Fetch owner slug for the DTO.
  const ownerRows = await db
    .select({ slug: userTable.slug })
    .from(userTable)
    .where(eq(userTable.id, board.createdBy))
    .limit(1)
  const ownerSlug = ownerRows[0]?.slug ?? ''

  const dto = toBoardDTO(board, ownerSlug)
  await publishBoardEvent(boardId, {
    type: 'board.updated',
    at: new Date().toISOString(),
    data: { board: dto },
  })

  // Record activity — summarize what changed.
  if (input.title !== undefined && input.title.trim() !== existing.title) {
    await recordActivity({
      boardId,
      actorId: user.id,
      action: 'board.updated',
      summary: `Renamed board "${existing.title}" to "${board.title}"`,
      viaMcp: input.viaMcp,
    })
  } else {
    await recordActivity({
      boardId,
      actorId: user.id,
      action: 'board.updated',
      summary: `Updated board "${board.title}"`,
      viaMcp: input.viaMcp,
    })
  }

  return dto
}

/**
 * Delete a board and all its columns, cards, tags, and memberships.
 *
 * @param boardId - The board to delete.
 * @param user - The authenticated caller (must be owner/admin).
 * @throws 403 when the caller cannot manage the board; 404 when missing.
 */
export async function deleteBoard(
  boardId: string,
  user: ResolvedUser,
  viaMcp?: boolean,
): Promise<void> {
  await assertBoardExists(boardId)
  await assertCanManage(boardId, user)

  // Capture the title before deletion for the activity summary.
  const existingRows = await db
    .select({ title: boards.title })
    .from(boards)
    .where(eq(boards.id, boardId))
    .limit(1)
  const title = existingRows[0]?.title ?? 'Unknown'

  await db.delete(boards).where(eq(boards.id, boardId))

  await recordActivity({
    boardId,
    actorId: user.id,
    action: 'board.deleted',
    summary: `Deleted board "${title}"`,
    viaMcp,
  })

  // Notify subscribers so open SSE streams close instead of leaking.
  await publishBoardEvent(boardId, {
    type: 'board.deleted',
    at: new Date().toISOString(),
    data: { boardId },
  })
}

/**
 * List all members of a board with their user info.
 *
 * @param boardId - The board to list members for.
 * @param user - The authenticated caller (must have read access).
 * @returns Array of board member DTOs.
 */
export async function listBoardMembers(
  boardId: string,
  user: ResolvedUser,
): Promise<BoardMemberDTO[]> {
  await assertBoardExists(boardId)
  await assertCanRead(boardId, user)

  const rows = await db
    .select({
      boardId: boardMembers.boardId,
      userId: boardMembers.userId,
      role: boardMembers.role,
      createdAt: boardMembers.createdAt,
      userName: userTable.name,
      userEmail: userTable.email,
      image: userTable.image,
    })
    .from(boardMembers)
    .innerJoin(userTable, eq(boardMembers.userId, userTable.id))
    .where(eq(boardMembers.boardId, boardId))
    .orderBy(boardMembers.createdAt)

  return rows.map((m) => ({
    boardId: m.boardId,
    userId: m.userId,
    role: m.role as BoardRole,
    createdAt: m.createdAt.toISOString(),
    userName: m.userName,
    userEmail: m.userEmail,
    image: m.image,
  }))
}
