import { eq } from 'drizzle-orm'
import { auth } from '~/lib/auth'
import { db } from '~/db'
import { user as userTable } from '~/db/schema'
import type { ResolvedUser } from '~/types/kanban'

/**
 * Resolve an incoming HTTP request to its owning user.
 *
 * Two authentication mechanisms are supported, checked in order:
 * 1. `Authorization: Bearer <api_key>` — verified via the Better Auth API key
 *    plugin. The key's `referenceId` identifies the owning user.
 * 2. Session cookie — resolved via `auth.api.getSession`.
 *
 * Agents acting via API keys operate strictly under their owning user's id
 * and inherit that user's exact board permissions.
 *
 * @param request - The incoming Fetch API request.
 * @returns The resolved user, or null when unauthenticated.
 *
 * @example
 *   const user = await resolveRequestUser(request)
 *   if (!user) return new Response('Unauthorized', { status: 401 })
 */
export async function resolveRequestUser(
  request: Request,
): Promise<ResolvedUser | null> {
  // 1. Bearer API key
  const authHeader = request.headers.get('authorization')
  if (authHeader?.startsWith('Bearer ')) {
    const key = authHeader.slice('Bearer '.length).trim()
    if (key) {
      const result = await auth.api.verifyApiKey({
        body: { key },
      })
      if (result.valid && result.key?.referenceId) {
        const rows = await db
          .select({
            id: userTable.id,
            name: userTable.name,
            email: userTable.email,
            role: userTable.role,
            avatarSeed: userTable.avatarSeed,
          })
          .from(userTable)
          .where(eq(userTable.id, result.key.referenceId))
          .limit(1)
        const user = rows[0]
        if (user) {
          return {
            id: user.id,
            name: user.name,
            email: user.email,
            role: user.role,
            avatarSeed: user.avatarSeed,
          }
        }
      }
    }
  }

  // 2. Session cookie
  const session = await auth.api.getSession({
    headers: request.headers,
  })
  if (session?.user) {
    return {
      id: session.user.id,
      name: session.user.name,
      email: session.user.email,
      role: (session.user.role as 'admin' | 'user') ?? 'user',
      avatarSeed: (session.user.avatarSeed as string | null) ?? null,
    }
  }

  return null
}
