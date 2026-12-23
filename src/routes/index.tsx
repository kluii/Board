/**
 * Boards dashboard — grid of boards with title, description, member avatar
 * stack, card count, and role badge. Includes "New Board" modal.
 *
 * Redirects to /login when unauthenticated.
 */

import { useState, useEffect, useRef } from 'react'
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Plus, Upload } from 'lucide-react'
import { Navbar } from '~/components/Navbar'
import { AvatarStack } from '~/components/Avatar'
import { NewBoardModal } from '~/components/NewBoardModal'
import { useToast } from '~/components/Toast'
import { getMe, listBoards, importBoard } from '~/lib/api-client'
import { authClient } from '~/lib/auth-client'
import type { BoardRole } from '~/types/kanban'

export const Route = createFileRoute('/')({
  component: DashboardPage,
})

const ROLE_BADGE_STYLES: Record<BoardRole, string> = {
  owner: 'border-[var(--color-fg)] bg-[var(--color-fg)] text-[var(--color-bg)]',
  member:
    'border-[var(--color-border-strong)] bg-transparent text-[var(--color-fg)]',
  viewer:
    'border-[var(--color-border)] bg-transparent text-[var(--color-muted)]',
}

function RoleBadge({ role }: { role: BoardRole }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${ROLE_BADGE_STYLES[role]}`}
    >
      {role.charAt(0).toUpperCase() + role.slice(1)}
    </span>
  )
}

function DashboardPage() {
  const navigate = useNavigate()
  const { toast } = useToast()
  const [newBoardOpen, setNewBoardOpen] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const { data: session, isPending: sessionPending } =
    authClient.useSession()

  const { data: me } = useQuery({
    queryKey: ['me'],
    queryFn: getMe,
    enabled: !!session,
    retry: false,
  })

  const {
    data: boards,
    isLoading: boardsLoading,
    isError: boardsError,
    refetch: refetchBoards,
  } = useQuery({
    queryKey: ['boards'],
    queryFn: listBoards,
    enabled: !!session,
  })

  // Redirect to login when unauthenticated.
  useEffect(() => {
    if (!sessionPending && !session) {
      navigate({ to: '/login' })
    }
  }, [sessionPending, session, navigate])

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    e.target.value = ''

    try {
      const text = await file.text()
      const payload = JSON.parse(text)
      const result = await importBoard(payload)
      toast('Board imported', 'success')
      navigate({
        to: '/boards/$ownerSlug/$boardSlug',
        params: {
          ownerSlug: result.board.ownerSlug,
          boardSlug: result.board.slug,
        },
      })
    } catch (err) {
      toast(
        err instanceof Error ? err.message : 'Invalid JSON file',
        'error',
      )
    }
  }

  if (!sessionPending && !session) {
    return null
  }

  const user = me ?? null

  return (
    <div className="min-h-screen bg-[var(--color-bg)]">
      <Navbar user={user} />

      <main className="mx-auto max-w-screen-2xl px-4 sm:px-6 py-8">
        <div className="mb-8 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-[var(--color-fg)]">
              Boards
            </h1>
            <p className="mt-1 text-sm text-[var(--color-muted)]">
              {boards?.length ?? 0} board{boards?.length === 1 ? '' : 's'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleImportFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-2 rounded-lg border border-[var(--color-border-strong)] px-4 py-2.5 text-sm font-medium text-[var(--color-fg)] hover:bg-[var(--color-surface-raised)] transition-colors"
            >
              <Upload size={16} />
              Import JSON
            </button>
            <button
              type="button"
              onClick={() => setNewBoardOpen(true)}
              className="flex items-center gap-2 rounded-lg bg-[var(--color-fg)] px-4 py-2.5 text-sm font-medium text-[var(--color-bg)] hover:opacity-90 transition-opacity"
            >
              <Plus size={16} />
              New Board
            </button>
          </div>
        </div>

        {boardsError ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[var(--color-border-strong)] py-20 text-center">
            <p className="text-[var(--color-fg-muted)] mb-4">
              Failed to load boards.
            </p>
            <button
              type="button"
              onClick={() => refetchBoards()}
              className="rounded-lg border border-[var(--color-border-strong)] px-4 py-2 text-sm font-medium text-[var(--color-fg)] hover:bg-[var(--color-surface-raised)] transition-colors"
            >
              Retry
            </button>
          </div>
        ) : boardsLoading ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-40 animate-pulse rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)]"
              />
            ))}
          </div>
        ) : boards && boards.length > 0 ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {boards.map((board) => (
              <Link
                key={board.id}
                to="/boards/$ownerSlug/$boardSlug"
                params={{
                  ownerSlug: board.ownerSlug,
                  boardSlug: board.slug,
                }}
                className="group flex flex-col rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 hover:border-[var(--color-border-strong)] transition-colors"
              >
                <div className="mb-3 flex items-start justify-between gap-2">
                  <h2 className="font-semibold text-[var(--color-fg)] group-hover:underline underline-offset-4 truncate">
                    {board.title}
                  </h2>
                  <RoleBadge role={board.role} />
                </div>

                {board.description && (
                  <p className="mb-4 text-sm text-[var(--color-fg-muted)] line-clamp-2 flex-1">
                    {board.description}
                  </p>
                )}

                <div className="mt-auto flex items-center justify-between pt-3 border-t border-[var(--color-border)]">
                  <AvatarStack members={board.members} size={24} max={4} />
                  <span className="text-xs text-[var(--color-muted)]">
                    {board.cardCount} card{board.cardCount === 1 ? '' : 's'}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[var(--color-border-strong)] py-20 text-center">
            <p className="text-[var(--color-fg-muted)] mb-4">
              No boards yet. Create your first board to get started.
            </p>
            <button
              type="button"
              onClick={() => setNewBoardOpen(true)}
              className="flex items-center gap-2 rounded-lg border border-[var(--color-border-strong)] px-4 py-2 text-sm font-medium text-[var(--color-fg)] hover:bg-[var(--color-surface-raised)] transition-colors"
            >
              <Plus size={16} />
              Create Board
            </button>
          </div>
        )}
      </main>

      <NewBoardModal
        open={newBoardOpen}
        onClose={() => setNewBoardOpen(false)}
      />
    </div>
  )
}
