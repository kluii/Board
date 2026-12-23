import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { deleteCard, updateCard } from '~/services/card.service'
import { errorResponse, parseBody, requireUser } from './-helpers'

/**
 * `/api/boards/$boardId/cards/$cardId` — update or delete a card.
 *
 * PATCH  -> body `{ title?, description?, columnId?, position?, tagIds?, assigneeIds? }`
 *        -> `{ card }`
 * DELETE -> `{ ok: true }`
 */

const patchCardSchema = z.object({
  title: z.string().min(1).optional(),
  description: z.string().nullable().optional(),
  columnId: z.string().min(1).optional(),
  position: z.string().optional(),
  tagIds: z.array(z.string()).optional(),
  assigneeIds: z.array(z.string()).optional(),
})

export const Route = createFileRoute('/api/boards/$boardId/cards/$cardId')({
  server: {
    handlers: {
      PATCH: async ({ request, params }) => {
        const auth = await requireUser(request)
        if ('response' in auth) return auth.response
        const body = await parseBody(request, patchCardSchema)
        if ('response' in body) return body.response
        try {
          const card = await updateCard(
            params.boardId,
            params.cardId,
            auth.user,
            body.data,
          )
          return Response.json({ card })
        } catch (err) {
          return errorResponse(err)
        }
      },
      DELETE: async ({ request, params }) => {
        const auth = await requireUser(request)
        if ('response' in auth) return auth.response
        try {
          await deleteCard(params.boardId, params.cardId, auth.user)
          return Response.json({ ok: true })
        } catch (err) {
          return errorResponse(err)
        }
      },
    },
  },
})
