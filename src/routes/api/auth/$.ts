import { createFileRoute } from '@tanstack/react-router'
import { auth, withSignupLock } from '~/lib/auth'

/**
 * Catch-all handler forwarding all `/api/auth/*` requests to Better Auth.
 * Handles sign-in, sign-up, sign-out, session, callback, and API key routes.
 *
 * Email signups run inside `withSignupLock`, which holds the in-process
 * mutex and the PG advisory lock across the whole handler — including the
 * user INSERT — and always releases both in `finally`, so a failed signup
 * (duplicate email, weak password, `ALLOW_SIGNUP=false`) can never leak
 * the mutex and deadlock later signups.
 */
export const Route = createFileRoute('/api/auth/$')({
  server: {
    handlers: {
      GET: ({ request }) => auth.handler(request),
      POST: ({ request }) =>
        new URL(request.url).pathname.endsWith('/sign-up/email')
          ? withSignupLock(() => auth.handler(request))
          : auth.handler(request),
      PUT: ({ request }) => auth.handler(request),
      PATCH: ({ request }) => auth.handler(request),
      DELETE: ({ request }) => auth.handler(request),
    },
  },
})
