import { createFileRoute } from '@tanstack/react-router'
import { importBoard, importBoardSchema } from '~/services/export-import.service'
import { errorResponse, parseBody, requireUser } from './-helpers'

/**
 * `/api/boards/import` — import a board from a versioned JSON payload.
 *
 * POST -> body: BoardExportPayload -> `201 { board: BoardDetail }`
 */

export const Route = createFileRoute('/api/boards/import')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const auth = await requireUser(request)
        if ('response' in auth) return auth.response
        const body = await parseBody(request, importBoardSchema)
        if ('response' in body) return body.response
        try {
          const board = await importBoard(auth.user, body.data)
          return Response.json({ board }, { status: 201 })
        } catch (err) {
          return errorResponse(err)
        }
      },
    },
  },
})
