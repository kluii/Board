import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import {
  getBoardInvite,
  createOrRegenerateInvite,
  revokeInvite,
} from '~/services/invite.service'
import { errorResponse, parseBody, requireUser } from './-helpers'

/**
 * `/api/boards/$boardId/invite` — invite link management (owner-only).
 *
 * GET    -> `200 { invite: BoardInviteDTO | null }`
 * POST   -> body `{ role?, expiresIn?, maxUses? }` -> `200 { invite }` (upsert)
 * DELETE -> `200 { ok: true }`
 */

const createInviteSchema = z.object({
  role: z.enum(['member', 'viewer']).optional(),
  expiresIn: z.enum(['24h', '7d', '30d', 'never']).optional(),
  maxUses: z.number().int().positive().nullable().optional(),
})

export const Route = createFileRoute('/api/boards/$boardId/invite')({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const auth = await requireUser(request)
        if ('response' in auth) return auth.response
        try {
          const invite = await getBoardInvite(params.boardId, auth.user)
          return Response.json({ invite })
        } catch (err) {
          return errorResponse(err)
        }
      },
      POST: async ({ request, params }) => {
        const auth = await requireUser(request)
        if ('response' in auth) return auth.response
        const body = await parseBody(request, createInviteSchema)
        if ('response' in body) return body.response
        try {
          const invite = await createOrRegenerateInvite(
            params.boardId,
            auth.user,
            body.data,
          )
          return Response.json({ invite })
        } catch (err) {
          return errorResponse(err)
        }
      },
      DELETE: async ({ request, params }) => {
        const auth = await requireUser(request)
        if ('response' in auth) return auth.response
        try {
          await revokeInvite(params.boardId, auth.user)
          return Response.json({ ok: true })
        } catch (err) {
          return errorResponse(err)
        }
      },
    },
  },
})
