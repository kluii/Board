import { createAuthClient } from 'better-auth/react'
import { apiKeyClient } from '@better-auth/api-key/client'
import { KLUI_AUTH_PROVIDER_ID } from '~/lib/klui-auth'

/**
 * Better Auth client for React components.
 *
 * Provides hooks like `useSession`, `signIn`, `signUp`, `signOut`, and
 * API key management methods (`apiKey.create`, `apiKey.list`, `apiKey.delete`).
 *
 * Klui Auth OIDC SSO uses the core `signIn.social` endpoint — Better Auth
 * v1.7+ handles generic OAuth providers registered server-side through
 * `genericOAuth` without a dedicated client plugin.
 *
 * @example
 *   const { data: session } = authClient.useSession()
 *   await authClient.signIn.email({ email, password })
 */
export const authClient = createAuthClient({
  plugins: [apiKeyClient()],
})

export const {
  useSession,
  signIn,
  signUp,
  signOut,
} = authClient

/**
 * Sign in via Klui Auth OIDC SSO.
 * Redirects the browser to Klui Auth for authentication, then back to
 * `callbackURL` on success.
 */
export function signInWithKlui(callbackURL = '/') {
  return authClient.signIn.social({
    provider: KLUI_AUTH_PROVIDER_ID,
    callbackURL,
  })
}
