/**
 * Backward-compatible redirect: /boards/$boardId → /boards/$ownerSlug/$boardSlug.
 *
 * Fetches the board by its immutable UUID, then redirects (replace) to the
 * human-readable slug URL. Old UUID links keep working seamlessly.
 */

import { useEffect } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Navbar } from '~/components/Navbar'
import { getBoard, getMe } from '~/lib/api-client'
import { authClient } from '~/lib/auth-client'

export const Route = createFileRoute('/boards/$boardId')({
  component: BoardRedirectPage,
})

function BoardRedirectPage() {
  const { boardId } = Route.useParams()
  const navigate = useNavigate()

  const { data: session, isPending: sessionPending } =
    authClient.useSession()

  const { data: me } = useQuery({
    queryKey: ['me'],
    queryFn: getMe,
    enabled: !!session,
    retry: false,
  })

  const { data: boardData, isLoading, isError } = useQuery({
    queryKey: ['board-redirect', boardId],
    queryFn: () => getBoard(boardId),
    enabled: !!session,
    retry: false,
  })

  // Redirect to login when unauthenticated.
  useEffect(() => {
    if (!sessionPending && !session) {
      navigate({ to: '/login' })
    }
  }, [sessionPending, session, navigate])

  // Once the board resolves, redirect to the canonical slug URL.
  useEffect(() => {
    if (boardData?.board) {
      navigate({
        to: '/boards/$ownerSlug/$boardSlug',
        params: {
          ownerSlug: boardData.board.ownerSlug,
          boardSlug: boardData.board.slug,
        },
        replace: true,
      })
    }
  }, [boardData, navigate])

  if (!sessionPending && !session) {
    return null
  }

  if (isError) {
    return (
      <div className="min-h-screen bg-[var(--color-bg)]">
        <Navbar user={me ?? null} />
        <div className="flex flex-col items-center justify-center gap-4 py-32">
          <p className="text-[var(--color-fg-muted)]">
            Board not found or access denied
          </p>
          <button
            type="button"
            onClick={() => navigate({ to: '/' })}
            className="rounded-lg border border-[var(--color-border-strong)] px-4 py-2 text-sm font-medium text-[var(--color-fg)] hover:bg-[var(--color-surface-raised)] transition-colors"
          >
            Back to Boards
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[var(--color-bg)]">
      <Navbar user={me ?? null} />
      <div className="flex items-center justify-center py-32">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-[var(--color-border-strong)] border-t-[var(--color-fg)]" />
      </div>
    </div>
  )
}
