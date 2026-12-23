import { createFileRoute } from '@tanstack/react-router'
import { auth } from '~/lib/auth'

/**
 * Catch-all handler forwarding all `/api/auth/*` requests to Better Auth.
 * Handles sign-in, sign-up, sign-out, session, callback, and API key routes.
 */
export const Route = createFileRoute('/api/auth/$')({
  server: {
    handlers: {
      GET: ({ request }) => auth.handler(request),
      POST: ({ request }) => auth.handler(request),
      PUT: ({ request }) => auth.handler(request),
      PATCH: ({ request }) => auth.handler(request),
      DELETE: ({ request }) => auth.handler(request),
    },
  },
})
