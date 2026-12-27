/**
 * Invite acceptance page at /invite/$token.
 *
 * Public-safe: shows only board title, owner name/avatar, and role.
 * Handles all states: invalid/expired/exhausted, already member, logged-in
 * join, and logged-out sign-in/signup prompts.
 */

import { useState } from 'react'
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { useQuery } from '@tanstack/react-query'
import { eq } from 'drizzle-orm'
import { authClient } from '~/lib/auth-client'
import { getConfig, getInvitePreview, acceptInvite } from '~/lib/api-client'
import { Avatar } from '~/components/Avatar'
import { KluiLogo } from '~/components/KluiLogo'
import { db } from '~/db'
import { boardInvites, boards, user as userTable } from '~/db/schema'
import { and, or, isNull, gt, lt } from 'drizzle-orm'

/**
 * Server function providing OG meta for social crawlers.
 * Returns ONLY the board title when the invite is valid — no other data.
 */
const getInviteOgMeta = createServerFn({ method: 'GET' })
  .validator((data: { token: string }) => data)
  .handler(async ({ data }) => {
    try {
      const rows = await db
        .select({ boardTitle: boards.title })
        .from(boardInvites)
        .innerJoin(boards, eq(boardInvites.boardId, boards.id))
        .where(
          and(
            eq(boardInvites.token, data.token),
            or(
              isNull(boardInvites.expiresAt),
              gt(boardInvites.expiresAt, new Date()),
            ),
            or(
              isNull(boardInvites.maxUses),
              lt(boardInvites.useCount, boardInvites.maxUses),
            ),
          ),
        )
        .limit(1)
      const row = rows[0]
      if (!row) return null
      return { boardTitle: row.boardTitle }
    } catch {
      return null
    }
  })

export const Route = createFileRoute('/invite/$token')({
  loader: async ({ params }) => {
    return getInviteOgMeta({ data: { token: params.token } })
  },
  head: ({ loaderData }) => {
    if (loaderData?.boardTitle) {
      const title = `Join ${loaderData.boardTitle} — Klui Board`
      return {
        meta: [
          { title },
          { property: 'og:title', content: title },
          { property: 'og:type', content: 'website' },
          { property: 'og:image', content: '/api/og/default' },
          { name: 'twitter:card', content: 'summary_large_image' },
        ],
      }
    }
    return {
      meta: [
        { title: 'Invite — Klui Board' },
        { property: 'og:title', content: 'Invite — Klui Board' },
        { property: 'og:image', content: '/api/og/default' },
      ],
    }
  },
  component: InvitePage,
})

function InvitePage() {
  const { token } = Route.useParams()
  const navigate = useNavigate()
  const [accepting, setAccepting] = useState(false)
  const [acceptError, setAcceptError] = useState<string | null>(null)

  const { data: session, isPending: sessionPending } =
    authClient.useSession()

  const { data: config } = useQuery({
    queryKey: ['config'],
    queryFn: getConfig,
    staleTime: 10_000,
  })

  const { data: preview, isLoading, isError } = useQuery({
    queryKey: ['invite-preview', token],
    queryFn: () => getInvitePreview(token),
    retry: false,
  })

  const handleAccept = async () => {
    setAccepting(true)
    setAcceptError(null)
    try {
      const result = await acceptInvite(token)
      navigate({ to: result.boardUrl })
    } catch (err) {
      setAcceptError(
        err instanceof Error ? err.message : 'Failed to join board',
      )
      setAccepting(false)
    }
  }

  const showSignup =
    config ? config.allowSignup || !config.hasUsers : true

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
        </div>

        <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6 space-y-4">
          {isLoading || sessionPending ? (
            <div className="flex justify-center py-8">
              <div className="h-8 w-8 animate-spin rounded-full border-2 border-[var(--color-border-strong)] border-t-[var(--color-fg)]" />
            </div>
          ) : isError || !preview ? (
            <InvalidInvite />
          ) : !preview.valid ? (
            <InvalidInvite reason={preview.reason} />
          ) : preview.alreadyMember && session ? (
            /* Already a member */
            <div className="space-y-4 text-center">
              <p className="text-sm text-[var(--color-fg)]">
                You are already a member of this board.
              </p>
              <button
                type="button"
                onClick={() => navigate({ to: preview.boardUrl ?? '/' })}
                className="w-full rounded-lg bg-[var(--color-fg)] px-4 py-2.5 text-sm font-medium text-[var(--color-bg)] hover:opacity-90 transition-opacity"
              >
                Open board
              </button>
            </div>
          ) : session ? (
            /* Logged in, not a member — show join */
            <div className="space-y-4">
              <BoardInfo preview={preview} />
              {acceptError && (
                <div className="rounded-lg border border-[var(--color-border-strong)] bg-[var(--color-surface-raised)] px-4 py-3 text-sm text-[var(--color-fg)]">
                  {acceptError}
                </div>
              )}
              <button
                type="button"
                onClick={handleAccept}
                disabled={accepting}
                className="w-full rounded-lg bg-[var(--color-fg)] px-4 py-2.5 text-sm font-medium text-[var(--color-bg)] hover:opacity-90 disabled:opacity-50 transition-opacity"
              >
                {accepting ? 'Joining…' : 'Join board'}
              </button>
            </div>
          ) : (
            /* Not logged in — show sign in / sign up */
            <div className="space-y-4">
              <BoardInfo preview={preview} />
              <Link
                to="/login"
                search={{ redirect: `/invite/${token}` }}
                className="block w-full rounded-lg bg-[var(--color-fg)] px-4 py-2.5 text-center text-sm font-medium text-[var(--color-bg)] hover:opacity-90 transition-opacity"
              >
                Sign in to join
              </Link>
              {showSignup && (
                <p className="text-center text-sm text-[var(--color-fg-muted)]">
                  No account?{' '}
                  <Link
                    to="/signup"
                    search={{ redirect: `/invite/${token}` }}
                    className="font-medium text-[var(--color-fg)] underline underline-offset-4 hover:opacity-80"
                  >
                    Create an account
                  </Link>
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </main>
  )
}

/** Board title + owner info + role badge (safe fields only). */
function BoardInfo({
  preview,
}: {
  preview: Extract<
    Awaited<ReturnType<typeof getInvitePreview>>,
    { valid: true }
  >
}) {
  return (
    <div className="space-y-3 text-center">
      <p className="text-sm text-[var(--color-muted)]">
        You've been invited to join
      </p>
      <p className="text-lg font-semibold text-[var(--color-fg)]">
        {preview.boardTitle}
      </p>
      <div className="flex items-center justify-center gap-2">
        <Avatar
          userId=""
          name={preview.ownerName}
          image={preview.ownerAvatarUrl}
          size={24}
        />
        <span className="text-sm text-[var(--color-fg-muted)]">
          {preview.ownerName}
        </span>
      </div>
      <span className="inline-flex items-center rounded-full border border-[var(--color-border-strong)] px-3 py-1 text-xs font-medium text-[var(--color-fg-muted)]">
        {preview.role === 'member' ? 'Member' : 'Viewer'}
      </span>
    </div>
  )
}

/** Invalid / expired / exhausted invite message. */
function InvalidInvite({
  reason,
}: {
  reason?: 'invalid' | 'expired' | 'exhausted'
}) {
  const message =
    reason === 'expired'
      ? 'This invite link has expired.'
      : reason === 'exhausted'
        ? 'This invite link has reached its maximum number of uses.'
        : 'This invite link is invalid or has been revoked.'

  return (
    <div className="space-y-4 text-center">
      <p className="text-sm text-[var(--color-fg)]">{message}</p>
      <Link
        to="/"
        className="block w-full rounded-lg border border-[var(--color-border-strong)] px-4 py-2.5 text-center text-sm font-medium text-[var(--color-fg)] hover:bg-[var(--color-surface-raised)] transition-colors"
      >
        Back to home
      </Link>
    </div>
  )
}
