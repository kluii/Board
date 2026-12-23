import { createFileRoute } from '@tanstack/react-router'
import { listBoardActivities } from '~/services/activity.service'
import { errorResponse, requireUser } from './-helpers'

/**
 * `/api/boards/$boardId/activity` — list board activity (changelog).
 *
 * GET -> `{ activities: BoardActivityDTO[] }`
 */

export const Route = createFileRoute('/api/boards/$boardId/activity')({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const auth = await requireUser(request)
        if ('response' in auth) return auth.response
        try {
          const activities = await listBoardActivities(auth.user, params.boardId)
          return Response.json({ activities })
        } catch (err) {
          return errorResponse(err)
        }
      },
    },
  },
})
