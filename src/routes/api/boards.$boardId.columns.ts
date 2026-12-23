import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { createColumn } from '~/services/column.service'
import { errorResponse, parseBody, requireUser } from './-helpers'

/**
 * `/api/boards/$boardId/columns` — create a column.
 *
 * POST -> body `{ title: string, position?: string }` -> `201 { column }`
 */

const createColumnSchema = z.object({
  title: z.string().min(1),
  position: z.string().optional(),
})

export const Route = createFileRoute('/api/boards/$boardId/columns')({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        const auth = await requireUser(request)
        if ('response' in auth) return auth.response
        const body = await parseBody(request, createColumnSchema)
        if ('response' in body) return body.response
        try {
          const column = await createColumn(params.boardId, auth.user, body.data)
          return Response.json({ column }, { status: 201 })
        } catch (err) {
          return errorResponse(err)
        }
      },
    },
  },
})
