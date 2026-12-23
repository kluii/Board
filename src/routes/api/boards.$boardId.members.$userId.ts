import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { removeMember, updateMemberRole } from '~/services/member.service'
import { errorResponse, parseBody, requireUser } from './-helpers'

/**
 * `/api/boards/$boardId/members/$userId` — update or remove a member.
 *
 * PATCH  -> body `{ role: 'owner' | 'member' | 'viewer' }` -> `{ member }`
 * DELETE -> `{ ok: true }`
 */

const patchMemberSchema = z.object({
  role: z.enum(['owner', 'member', 'viewer']),
})

export const Route = createFileRoute('/api/boards/$boardId/members/$userId')({
  server: {
    handlers: {
      PATCH: async ({ request, params }) => {
        const auth = await requireUser(request)
        if ('response' in auth) return auth.response
        const body = await parseBody(request, patchMemberSchema)
        if ('response' in body) return body.response
        try {
          const member = await updateMemberRole(
            params.boardId,
            auth.user,
            params.userId,
            body.data,
          )
          return Response.json({ member })
        } catch (err) {
          return errorResponse(err)
        }
      },
      DELETE: async ({ request, params }) => {
        const auth = await requireUser(request)
        if ('response' in auth) return auth.response
        try {
          await removeMember(params.boardId, auth.user, params.userId)
          return Response.json({ ok: true })
        } catch (err) {
          return errorResponse(err)
        }
      },
    },
  },
})
