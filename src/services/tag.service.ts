import { eq, and } from 'drizzle-orm'
import { db } from '~/db'
import { tags } from '~/db/schema'
import { publishBoardEvent } from '~/lib/events'
import type { ResolvedUser, TagDTO, TagPattern, TagColor } from '~/types/kanban'
import { TAG_COLORS } from '~/types/kanban'
import { assertBoardExists, assertCanWrite } from './helpers'
import { badRequest, conflict, notFound } from './errors'
import { recordActivity } from './activity.service'

/**
 * Tag service — manages board-level tags.
 *
 * All mutations require `canWrite` (owner or member).
 * Tag names are unique per board (enforced by DB unique index).
 */

const VALID_PATTERNS: TagPattern[] = ['solid', 'dashed', 'dotted', 'outline']

function toTagDTO(row: typeof tags.$inferSelect): TagDTO {
  return {
    id: row.id,
    boardId: row.boardId,
    name: row.name,
    pattern: row.pattern,
    color: (row.color as TagColor | null) ?? null,
    createdAt: row.createdAt.toISOString(),
  }
}

/**
 * Create a new tag on a board.
 *
 * @param boardId - The board to add the tag to.
 * @param user - The authenticated caller (must have write access).
 * @param input - Tag name, optional pattern, and optional color.
 * @returns The created tag DTO.
 * @throws 409 when a tag with the same name already exists on the board.
 */
export async function createTag(
  boardId: string,
  user: ResolvedUser,
  input: { name: string; pattern?: TagPattern; color?: TagColor | null; viaMcp?: boolean },
): Promise<TagDTO> {
  await assertBoardExists(boardId)
  await assertCanWrite(boardId, user)

  const name = input.name?.trim()
  if (!name) throw badRequest('Tag name is required')

  const pattern = input.pattern ?? 'solid'
  if (!VALID_PATTERNS.includes(pattern)) {
    throw badRequest('Invalid tag pattern')
  }

  const color = input.color ?? null
  if (color !== null && !TAG_COLORS.includes(color)) {
    throw badRequest('Invalid tag color')
  }

  // Check for duplicate name on this board.
  const existing = await db
    .select({ id: tags.id })
    .from(tags)
    .where(and(eq(tags.boardId, boardId), eq(tags.name, name)))
    .limit(1)
  if (existing[0]) throw conflict('A tag with this name already exists')

  const rows = await db
    .insert(tags)
    .values({
      id: crypto.randomUUID(),
      boardId,
      name,
      pattern,
      color,
      createdAt: new Date(),
    })
    .returning()

  const tag = toTagDTO(rows[0])
  await publishBoardEvent(boardId, {
    type: 'tag.created',
    at: new Date().toISOString(),
    data: { tag },
  })

  await recordActivity({
    boardId,
    actorId: user.id,
    action: 'tag.created',
    summary: `Created tag "${tag.name}"`,
    viaMcp: input.viaMcp,
  })

  return tag
}

/**
 * Update a tag's name, pattern, and/or color.
 *
 * @param boardId - The board containing the tag.
 * @param tagId - The tag to update.
 * @param user - The authenticated caller (must have write access).
 * @param input - Fields to update.
 * @returns The updated tag DTO.
 * @throws 409 when the new name conflicts with an existing tag.
 */
export async function updateTag(
  boardId: string,
  tagId: string,
  user: ResolvedUser,
  input: { name?: string; pattern?: TagPattern; color?: TagColor | null; viaMcp?: boolean },
): Promise<TagDTO> {
  await assertBoardExists(boardId)
  await assertCanWrite(boardId, user)

  const existing = await db
    .select()
    .from(tags)
    .where(and(eq(tags.id, tagId), eq(tags.boardId, boardId)))
    .limit(1)
  if (!existing[0]) throw notFound('Tag not found')

  const updates: Partial<typeof tags.$inferInsert> = {}

  if (input.name !== undefined) {
    const name = input.name.trim()
    if (!name) throw badRequest('Tag name cannot be empty')
    // Check for duplicate name (excluding self).
    const duplicate = await db
      .select({ id: tags.id })
      .from(tags)
      .where(and(eq(tags.boardId, boardId), eq(tags.name, name)))
      .limit(1)
    if (duplicate[0] && duplicate[0].id !== tagId) {
      throw conflict('A tag with this name already exists')
    }
    updates.name = name
  }

  if (input.pattern !== undefined) {
    if (!VALID_PATTERNS.includes(input.pattern)) {
      throw badRequest('Invalid tag pattern')
    }
    updates.pattern = input.pattern
  }

  if (input.color !== undefined) {
    if (input.color !== null && !TAG_COLORS.includes(input.color)) {
      throw badRequest('Invalid tag color')
    }
    updates.color = input.color
  }

  // Empty PATCH {} — nothing to update. Return the existing tag as-is
  // instead of running an UPDATE with an empty SET clause (which 500s).
  if (Object.keys(updates).length === 0) {
    return toTagDTO(existing[0])
  }

  const rows = await db
    .update(tags)
    .set(updates)
    .where(eq(tags.id, tagId))
    .returning()

  const tag = toTagDTO(rows[0])
  await publishBoardEvent(boardId, {
    type: 'tag.updated',
    at: new Date().toISOString(),
    data: { tag },
  })

  await recordActivity({
    boardId,
    actorId: user.id,
    action: 'tag.updated',
    summary: `Updated tag "${tag.name}"`,
    viaMcp: input.viaMcp,
  })

  return tag
}

/**
 * Delete a tag. Card-tag associations are cascade-deleted.
 *
 * @param boardId - The board containing the tag.
 * @param tagId - The tag to delete.
 * @param user - The authenticated caller (must have write access).
 */
export async function deleteTag(
  boardId: string,
  tagId: string,
  user: ResolvedUser,
  viaMcp?: boolean,
): Promise<void> {
  await assertBoardExists(boardId)
  await assertCanWrite(boardId, user)

  const existing = await db
    .select()
    .from(tags)
    .where(and(eq(tags.id, tagId), eq(tags.boardId, boardId)))
    .limit(1)
  if (!existing[0]) throw notFound('Tag not found')

  await db.delete(tags).where(eq(tags.id, tagId))

  await recordActivity({
    boardId,
    actorId: user.id,
    action: 'tag.deleted',
    summary: `Deleted tag "${existing[0].name}"`,
    viaMcp,
  })

  await publishBoardEvent(boardId, {
    type: 'tag.deleted',
    at: new Date().toISOString(),
    data: { tagId },
  })
}
