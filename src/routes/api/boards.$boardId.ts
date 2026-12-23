import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import {
  deleteBoard,
  getBoardDetail,
  updateBoard,
} from '~/services/board.service'
import { errorResponse, parseBody, requireUser } from './-helpers'

/**
 * `/api/boards/$boardId` — get, update, or delete a single board.
 *
 * GET    -> `{ board: BoardDetail }`
 * PATCH  -> body `{ title?: string, description?: string }` -> `{ board: BoardDTO }`
 * DELETE -> `{ ok: true }`
 */

const patchBoardSchema = z.object({
  title: z.string().min(1).optional(),
  description: z.string().nullable().optional(),
})

export const Route = createFileRoute('/api/boards/$boardId')({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const auth = await requireUser(request)
        if ('response' in auth) return auth.response
        try {
          const board = await getBoardDetail(params.boardId, auth.user)
          return Response.json({ board })
        } catch (err) {
          return errorResponse(err)
        }
      },
      PATCH: async ({ request, params }) => {
        const auth = await requireUser(request)
        if ('response' in auth) return auth.response
        const body = await parseBody(request, patchBoardSchema)
        if ('response' in body) return body.response
        try {
          const board = await updateBoard(params.boardId, auth.user, body.data)
          return Response.json({ board })
        } catch (err) {
          return errorResponse(err)
        }
      },
      DELETE: async ({ request, params }) => {
        const auth = await requireUser(request)
        if ('response' in auth) return auth.response
        try {
          await deleteBoard(params.boardId, auth.user)
          return Response.json({ ok: true })
        } catch (err) {
          return errorResponse(err)
        }
      },
    },
  },
})
