import { createFileRoute } from '@tanstack/react-router'
import { getKluiAuthConfig } from '~/lib/klui-auth'
import { resolveWidgetUserId, verifyWidgetToken } from '~/lib/widget-auth'
import { getWidgetData, unlinkedWidgetPayload } from '~/services/widget.service'
import { errorResponse } from './-helpers'

/**
 * `/api/v1/widget` — read-only Klui Hub widget endpoint.
 *
 * GET -> `200` WidgetPayload with `Cache-Control: no-store`.
 *
 * Auth: `Authorization: Bearer <jwt>` — an EdDSA token issued by Klui Auth
 * (issuer `${KLUI_AUTH_ISSUER}/api/auth`, audience `klui-board`), verified
 * against `${KLUI_AUTH_ISSUER}/api/auth/jwks`.
 *
 * - Klui Auth SSO not configured -> `404 { error: "SSO not enabled" }`
 * - Missing/invalid/expired token -> `401`
 * - Klui Hub account not linked to a Board user -> `200` with
 *   `{ linked: false, ... }` (widget calls never auto-create users)
 *
 * Read-only: this route never mutates data.
 */
export const Route = createFileRoute('/api/v1/widget')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        if (!getKluiAuthConfig()) {
          return Response.json({ error: 'SSO not enabled' }, { status: 404 })
        }

        const identity = await verifyWidgetToken(request)
        if (!identity) {
          return Response.json({ error: 'Unauthorized' }, { status: 401 })
        }

        try {
          const userId = await resolveWidgetUserId(identity)
          const body = userId
            ? await getWidgetData(userId)
            : unlinkedWidgetPayload()

          return Response.json(body, {
            headers: { 'Cache-Control': 'no-store' },
          })
        } catch (err) {
          return errorResponse(err)
        }
      },
    },
  },
})
