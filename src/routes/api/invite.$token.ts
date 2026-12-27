import { createFileRoute } from '@tanstack/react-router'
import {
  getInvitePreview,
  acceptInvite,
} from '~/services/invite.service'
import { resolveRequestUser } from '~/lib/auth-helpers'
import { errorResponse, requireUser } from './-helpers'

/**
 * `/api/invite/$token` — invite preview (public) and accept (authenticated).
 *
 * GET  -> `200 { preview: InvitePreviewDTO }` (public-safe, no auth required)
 * POST -> `200 { result: AcceptInviteResult }` (auth required)
 */

export const Route = createFileRoute('/api/invite/$token')({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        try {
          const user = await resolveRequestUser(request)
          const preview = await getInvitePreview(params.token, user)
          return Response.json({ preview })
        } catch (err) {
          return errorResponse(err)
        }
      },
      POST: async ({ request, params }) => {
        const auth = await requireUser(request)
        if ('response' in auth) return auth.response
        try {
          const result = await acceptInvite(params.token, auth.user)
          return Response.json({ result })
        } catch (err) {
          return errorResponse(err)
        }
      },
    },
  },
})
