import { eq } from 'drizzle-orm'
import { db } from '~/db'
import { user as userTable } from '~/db/schema'
import type { ResolvedUser, UserDTO } from '~/types/kanban'
import { badRequest, notFound } from './errors'

/**
 * User service — manages the authenticated user's own profile.
 */

/**
 * Get the current user's profile.
 *
 * @param user - The authenticated caller.
 * @returns The user DTO.
 */
export async function getMe(user: ResolvedUser): Promise<UserDTO> {
  const rows = await db
    .select()
    .from(userTable)
    .where(eq(userTable.id, user.id))
    .limit(1)

  const row = rows[0]
  if (!row) throw notFound('User not found')

  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    avatarSeed: row.avatarSeed,
    createdAt: row.createdAt.toISOString(),
  }
}

/**
 * Update the current user's profile (name and/or avatarSeed).
 *
 * @param user - The authenticated caller.
 * @param input - Fields to update.
 * @returns The updated user DTO.
 */
export async function updateMe(
  user: ResolvedUser,
  input: { name?: string; avatarSeed?: string | null },
): Promise<UserDTO> {
  const updates: Partial<typeof userTable.$inferInsert> = {
    updatedAt: new Date(),
  }

  if (input.name !== undefined) {
    const name = input.name.trim()
    if (!name) throw badRequest('Name cannot be empty')
    updates.name = name
  }
  if (input.avatarSeed !== undefined) {
    updates.avatarSeed = input.avatarSeed?.trim() || null
  }

  await db.update(userTable).set(updates).where(eq(userTable.id, user.id))

  return getMe(user)
}
