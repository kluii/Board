import { createFileRoute } from '@tanstack/react-router'
import { getBoardDetailBySlug } from '~/services/board.service'
import { errorResponse, requireUser } from './-helpers'

/**
 * `/api/boards/by-slug/$ownerSlug/$boardSlug` — get a board by human-readable slugs.
 *
 * GET -> `{ board: BoardDetail }`
 */
export const Route = createFileRoute('/api/boards/by-slug/$ownerSlug/$boardSlug')({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const auth = await requireUser(request)
        if ('response' in auth) return auth.response
        try {
          const board = await getBoardDetailBySlug(
            auth.user,
            params.ownerSlug,
            params.boardSlug,
          )
          return Response.json({ board })
        } catch (err) {
          return errorResponse(err)
        }
      },
    },
  },
})
