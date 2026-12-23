import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { createCard } from '~/services/card.service'
import { errorResponse, parseBody, requireUser } from './-helpers'

/**
 * `/api/boards/$boardId/cards` — create a card.
 *
 * POST -> body `{ columnId, title, description?, position?, tagIds?, assigneeIds? }`
 *      -> `201 { card }`
 */

const createCardSchema = z.object({
  columnId: z.string().min(1),
  title: z.string().min(1),
  description: z.string().optional(),
  position: z.string().optional(),
  tagIds: z.array(z.string()).optional(),
  assigneeIds: z.array(z.string()).optional(),
})

export const Route = createFileRoute('/api/boards/$boardId/cards')({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        const auth = await requireUser(request)
        if ('response' in auth) return auth.response
        const body = await parseBody(request, createCardSchema)
        if ('response' in body) return body.response
        try {
          const card = await createCard(params.boardId, auth.user, body.data)
          return Response.json({ card }, { status: 201 })
        } catch (err) {
          return errorResponse(err)
        }
      },
    },
  },
})
