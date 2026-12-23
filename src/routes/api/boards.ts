import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { createBoard, listBoardsForUser } from '~/services/board.service'
import { errorResponse, parseBody, requireUser } from './-helpers'

/**
 * `/api/boards` — list and create boards.
 *
 * GET  -> `{ boards: BoardSummary[] }`
 * POST -> body `{ title: string, description?: string }` -> `201 { board: BoardDetail }`
 */

const createBoardSchema = z.object({
  title: z.string().min(1),
  description: z.string().optional(),
})

export const Route = createFileRoute('/api/boards')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const auth = await requireUser(request)
        if ('response' in auth) return auth.response
        try {
          const boards = await listBoardsForUser(auth.user)
          return Response.json({ boards })
        } catch (err) {
          return errorResponse(err)
        }
      },
      POST: async ({ request }) => {
        const auth = await requireUser(request)
        if ('response' in auth) return auth.response
        const body = await parseBody(request, createBoardSchema)
        if ('response' in body) return body.response
        try {
          const board = await createBoard(auth.user, body.data)
          return Response.json({ board }, { status: 201 })
        } catch (err) {
          return errorResponse(err)
        }
      },
    },
  },
})
