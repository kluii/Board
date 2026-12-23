import { eq, and } from 'drizzle-orm'
import { db } from '~/db'
import { tags } from '~/db/schema'
import { publishBoardEvent } from '~/lib/events'
import type { ResolvedUser, TagDTO, TagPattern } from '~/types/kanban'
import { assertBoardExists, assertCanWrite } from './helpers'
import { badRequest, conflict, notFound } from './errors'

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
    createdAt: row.createdAt.toISOString(),
  }
}

/**
 * Create a new tag on a board.
 *
 * @param boardId - The board to add the tag to.
 * @param user - The authenticated caller (must have write access).
 * @param input - Tag name and optional pattern.
 * @returns The created tag DTO.
 * @throws 409 when a tag with the same name already exists on the board.
 */
export async function createTag(
  boardId: string,
  user: ResolvedUser,
  input: { name: string; pattern?: TagPattern },
): Promise<TagDTO> {
  await assertBoardExists(boardId)
  await assertCanWrite(boardId, user)

  const name = input.name?.trim()
  if (!name) throw badRequest('Tag name is required')

  const pattern = input.pattern ?? 'solid'
  if (!VALID_PATTERNS.includes(pattern)) {
    throw badRequest('Invalid tag pattern')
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
      createdAt: new Date(),
    })
    .returning()

  const tag = toTagDTO(rows[0])
  await publishBoardEvent(boardId, {
    type: 'tag.created',
    at: new Date().toISOString(),
    data: { tag },
  })

  return tag
}

/**
 * Update a tag's name and/or pattern.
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
  input: { name?: string; pattern?: TagPattern },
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

  await publishBoardEvent(boardId, {
    type: 'tag.deleted',
    at: new Date().toISOString(),
    data: { tagId },
  })
}
