import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { createTag } from '~/services/tag.service'
import { TAG_COLORS } from '~/types/kanban'
import { errorResponse, parseBody, requireUser } from './-helpers'

/**
 * `/api/boards/$boardId/tags` — create a tag.
 *
 * POST -> body `{ name: string, pattern?: 'solid'|'dashed'|'dotted'|'outline', color?: TagColor | null }`
 *      -> `201 { tag }`
 */

const createTagSchema = z.object({
  name: z.string().min(1),
  pattern: z.enum(['solid', 'dashed', 'dotted', 'outline']).optional(),
  color: z.enum(TAG_COLORS).nullable().optional(),
})

export const Route = createFileRoute('/api/boards/$boardId/tags')({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        const auth = await requireUser(request)
        if ('response' in auth) return auth.response
        const body = await parseBody(request, createTagSchema)
        if ('response' in body) return body.response
        try {
          const tag = await createTag(params.boardId, auth.user, body.data)
          return Response.json({ tag }, { status: 201 })
        } catch (err) {
          return errorResponse(err)
        }
      },
    },
  },
})
