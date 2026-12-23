import { createFileRoute } from '@tanstack/react-router'
import { exportBoard } from '~/services/export-import.service'
import { getBoardDetail } from '~/services/board.service'
import { errorResponse, requireUser } from './-helpers'

/**
 * `/api/boards/$boardId/export` — export a board as versioned JSON.
 *
 * GET -> JSON file download with `Content-Disposition: attachment`
 */

export const Route = createFileRoute('/api/boards/$boardId/export')({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const auth = await requireUser(request)
        if ('response' in auth) return auth.response
        try {
          const payload = await exportBoard(params.boardId, auth.user)

          // Resolve the board slug for the filename.
          const detail = await getBoardDetail(params.boardId, auth.user)
          const filename = `${detail.slug || 'board'}.json`

          return new Response(JSON.stringify(payload, null, 2), {
            status: 200,
            headers: {
              'Content-Type': 'application/json',
              'Content-Disposition': `attachment; filename="${filename}"`,
            },
          })
        } catch (err) {
          return errorResponse(err)
        }
      },
    },
  },
})
