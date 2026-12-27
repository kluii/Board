/**
 * Login page — email + password form with link to Sign Up.
 *
 * When Klui Auth SSO is enabled (`kluiAuthEnabled: true`), the local
 * email/password form and signup link are hidden and a single
 * "Continuer avec Klui" button is shown instead.
 *
 * The Sign Up link is hidden when the server reports `allowSignup: false`
 * and at least one user exists. A clean notice is shown instead.
 */

import { useState } from 'react'
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { authClient, signInWithKlui } from '~/lib/auth-client'
import { getConfig } from '~/lib/api-client'
import { safeRedirect } from '~/lib/redirect'
import { KluiLogo } from '~/components/KluiLogo'

export const Route = createFileRoute('/login')({
  validateSearch: (search: Record<string, unknown>): { redirect?: string } => ({
    redirect:
      typeof search.redirect === 'string' ? search.redirect : undefined,
  }),
  component: LoginPage,
})

function LoginPage() {
  const navigate = useNavigate()
  const { redirect: rawRedirect } = Route.useSearch()
  const redirectTo = safeRedirect(rawRedirect)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const { data: config } = useQuery({
    queryKey: ['config'],
    queryFn: getConfig,
    staleTime: 10_000,
  })

  const kluiAuthEnabled = config?.kluiAuthEnabled ?? false

  const showSignupLink = config
    ? config.allowSignup || !config.hasUsers
    : true

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setLoading(true)

    try {
      const result = await authClient.signIn.email({ email, password })
      if (result.error) {
        setError(result.error.message ?? 'Invalid email or password')
      } else {
        navigate({ to: redirectTo })
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed')
    } finally {
      setLoading(false)
    }
  }

  const handleKluiSignIn = async () => {
    setError(null)
    setLoading(true)
    try {
      const result = await signInWithKlui(redirectTo)
      if (result.error) {
        setError(
          result.error.message ??
            'La connexion avec Klui Auth a échoué. Veuillez réessayer.',
        )
        setLoading(false)
      }
      // On success the browser is redirected to Klui Auth — no further action.
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'La connexion avec Klui Auth a échoué. Veuillez réessayer.',
      )
      setLoading(false)
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--color-bg)] px-4">
      <div className="w-full max-w-sm">
        {/* Logo */}
        <div className="mb-8 text-center">
          <div className="mb-4 flex justify-center">
            <KluiLogo height={40} />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--color-fg)]">
            Klui Board
          </h1>
          <p className="mt-1 text-sm text-[var(--color-muted)]">
            {kluiAuthEnabled
              ? 'Connectez-vous à votre compte'
              : 'Sign in to your account'}
          </p>
        </div>

        {kluiAuthEnabled ? (
          /* Klui Auth SSO — single sign-on button */
          <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6 space-y-4">
            {error && (
              <div className="rounded-lg border border-[var(--color-border-strong)] bg-[var(--color-surface-raised)] px-4 py-3 text-sm text-[var(--color-fg)]">
                {error}
              </div>
            )}
            <button
              type="button"
              onClick={handleKluiSignIn}
              disabled={loading}
              className="w-full rounded-lg bg-[var(--color-fg)] px-4 py-2.5 text-sm font-medium text-[var(--color-bg)] hover:opacity-90 disabled:opacity-50 transition-opacity"
            >
              {loading ? 'Connexion…' : 'Continuer avec Klui'}
            </button>
          </div>
        ) : (
          <>
            {/* Form */}
            <form
              method="post"
              onSubmit={handleSubmit}
              className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6 space-y-4"
            >
              {error && (
                <div className="rounded-lg border border-[var(--color-border-strong)] bg-[var(--color-surface-raised)] px-4 py-3 text-sm text-[var(--color-fg)]">
                  {error}
                </div>
              )}

              <div>
                <label
                  htmlFor="email"
                  className="mb-1.5 block text-sm font-medium text-[var(--color-fg)]"
                >
                  Email
                </label>
                <input
                  id="email"
                  name="email"
                  type="email"
                  required
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-lg border border-[var(--color-border-strong)] bg-[var(--color-bg)] px-3.5 py-2.5 text-sm text-[var(--color-fg)] placeholder:text-[var(--color-muted)] outline-none focus:border-[var(--color-fg-muted)] transition-colors"
                  placeholder="you@example.com"
                />
              </div>

              <div>
                <label
                  htmlFor="password"
                  className="mb-1.5 block text-sm font-medium text-[var(--color-fg)]"
                >
                  Password
                </label>
                <input
                  id="password"
                  name="password"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-lg border border-[var(--color-border-strong)] bg-[var(--color-bg)] px-3.5 py-2.5 text-sm text-[var(--color-fg)] placeholder:text-[var(--color-muted)] outline-none focus:border-[var(--color-fg-muted)] transition-colors"
                  placeholder="••••••••"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-lg bg-[var(--color-fg)] px-4 py-2.5 text-sm font-medium text-[var(--color-bg)] hover:opacity-90 disabled:opacity-50 transition-opacity"
              >
                {loading ? 'Signing in…' : 'Sign In'}
              </button>
            </form>

            {/* Sign up link or disabled notice */}
            <div className="mt-6 text-center text-sm">
              {showSignupLink ? (
                <p className="text-[var(--color-fg-muted)]">
                  No account?{' '}
                  <Link
                    to="/signup"
                    search={{ redirect: rawRedirect }}
                    className="font-medium text-[var(--color-fg)] underline underline-offset-4 hover:opacity-80"
                  >
                    Sign up
                  </Link>
                </p>
              ) : (
                <p className="text-[var(--color-muted)]">
                  Sign ups are disabled by the server administrator.
                </p>
              )}
            </div>
          </>
        )}
      </div>
    </main>
  )
}
