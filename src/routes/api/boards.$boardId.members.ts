import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { addMemberByEmail } from '~/services/member.service'
import { errorResponse, parseBody, requireUser } from './-helpers'

/**
 * `/api/boards/$boardId/members` — add a member by email.
 *
 * POST -> body `{ email: string, role: 'owner' | 'member' | 'viewer' }` -> `201 { member }`
 */

const addMemberSchema = z.object({
  email: z.string().email(),
  role: z.enum(['owner', 'member', 'viewer']),
})

export const Route = createFileRoute('/api/boards/$boardId/members')({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        const auth = await requireUser(request)
        if ('response' in auth) return auth.response
        const body = await parseBody(request, addMemberSchema)
        if ('response' in body) return body.response
        try {
          const member = await addMemberByEmail(
            params.boardId,
            auth.user,
            body.data,
          )
          return Response.json({ member }, { status: 201 })
        } catch (err) {
          return errorResponse(err)
        }
      },
    },
  },
})
