import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { deleteColumn, updateColumn } from '~/services/column.service'
import { errorResponse, parseBody, requireUser } from './-helpers'

/**
 * `/api/boards/$boardId/columns/$columnId` — update or delete a column.
 *
 * PATCH  -> body `{ title?: string, position?: string }` -> `{ column }`
 * DELETE -> `{ ok: true }`
 */

const patchColumnSchema = z.object({
  title: z.string().min(1).optional(),
  position: z.string().optional(),
})

export const Route = createFileRoute('/api/boards/$boardId/columns/$columnId')({
  server: {
    handlers: {
      PATCH: async ({ request, params }) => {
        const auth = await requireUser(request)
        if ('response' in auth) return auth.response
        const body = await parseBody(request, patchColumnSchema)
        if ('response' in body) return body.response
        try {
          const column = await updateColumn(
            params.boardId,
            params.columnId,
            auth.user,
            body.data,
          )
          return Response.json({ column })
        } catch (err) {
          return errorResponse(err)
        }
      },
      DELETE: async ({ request, params }) => {
        const auth = await requireUser(request)
        if ('response' in auth) return auth.response
        try {
          await deleteColumn(params.boardId, params.columnId, auth.user)
          return Response.json({ ok: true })
        } catch (err) {
          return errorResponse(err)
        }
      },
    },
  },
})
