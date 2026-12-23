import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { deleteTag, updateTag } from '~/services/tag.service'
import { TAG_COLORS } from '~/types/kanban'
import { errorResponse, parseBody, requireUser } from './-helpers'

/**
 * `/api/boards/$boardId/tags/$tagId` — update or delete a tag.
 *
 * PATCH  -> body `{ name?: string, pattern?: 'solid'|'dashed'|'dotted'|'outline', color?: TagColor | null }`
 *        -> `{ tag }`
 * DELETE -> `{ ok: true }`
 */

const patchTagSchema = z.object({
  name: z.string().min(1).optional(),
  pattern: z.enum(['solid', 'dashed', 'dotted', 'outline']).optional(),
  color: z.enum(TAG_COLORS).nullable().optional(),
})

export const Route = createFileRoute('/api/boards/$boardId/tags/$tagId')({
  server: {
    handlers: {
      PATCH: async ({ request, params }) => {
        const auth = await requireUser(request)
        if ('response' in auth) return auth.response
        const body = await parseBody(request, patchTagSchema)
        if ('response' in body) return body.response
        try {
          const tag = await updateTag(
            params.boardId,
            params.tagId,
            auth.user,
            body.data,
          )
          return Response.json({ tag })
        } catch (err) {
          return errorResponse(err)
        }
      },
      DELETE: async ({ request, params }) => {
        const auth = await requireUser(request)
        if ('response' in auth) return auth.response
        try {
          await deleteTag(params.boardId, params.tagId, auth.user)
          return Response.json({ ok: true })
        } catch (err) {
          return errorResponse(err)
        }
      },
    },
  },
})
