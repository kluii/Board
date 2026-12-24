/**
 * Kanban board view at human-readable URL /boards/$ownerSlug/$boardSlug.
 *
 * Fetches the board via getBoardBySlug, then uses the resolved immutable
 * board.id (UUID) for all mutations and SSE — so renames never break
 * in-flight operations. After a rename, navigates (replace) to the new
 * slug URL.
 *
 * All mutations use TanStack Query with optimistic updates for instant
 * feedback on drag-and-drop operations.
 */

import { useState, useCallback, useEffect, useMemo, useRef } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import {
  useQuery,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query'
import { eq, and } from 'drizzle-orm'
import { Settings, Users, Filter, Search, X, Activity } from 'lucide-react'
import { Navbar } from '~/components/Navbar'
import { AvatarStack, Avatar } from '~/components/Avatar'
import { TagBadge } from '~/components/TagBadge'
import { KanbanBoard } from '~/components/KanbanBoard'
import { CardModal } from '~/components/CardModal'
import { BoardSettingsModal } from '~/components/BoardSettingsModal'
import { ActivitySidebar } from '~/components/ActivitySidebar'
import { useToast } from '~/components/Toast'
import { useBoardEvents } from '~/hooks/use-board-events'
import {
  computeMoveRank,
  computeCrossColumnRank,
  filterCardsByTags,
  filterCardsByAssignees,
  filterCardsBySearch,
} from '~/hooks/dnd-utils'
import { compareRanks } from '~/lib/lexorank'
import { getPermissions } from '~/lib/permissions'
import { authClient } from '~/lib/auth-client'
import {
  getBoardBySlug,
  getMe,
  updateBoard,
  deleteBoard,
  addBoardMember,
  updateBoardMember,
  removeBoardMember,
  createColumn,
  updateColumn,
  deleteColumn,
  createCard,
  updateCard,
  deleteCard,
  createTag,
  updateTag,
  type BoardDetailDTO,
} from '~/lib/api-client'
import type { CardDTO, TagDTO, TagPattern, TagColor } from '~/types/kanban'
import { db } from '~/db'
import { boards, user as userTable } from '~/db/schema'

/**
 * Server function providing OG meta for social crawlers.
 *
 * Public (no auth): crawlers fetch the page without session cookies.
 * Returns ONLY the fields needed for OG meta tags — never descriptions,
 * counts, emails, or other private data. Returns null when the board is
 * not found so the head() falls back to generic defaults (no existence
 * oracle via meta tags either).
 */
const getBoardOgMeta = createServerFn({ method: 'GET' })
  .validator((data: { ownerSlug: string; boardSlug: string }) => data)
  .handler(async ({ data }) => {
    try {
      const rows = await db
        .select({
          title: boards.title,
          ownerName: userTable.name,
          updatedAt: boards.updatedAt,
        })
        .from(boards)
        .innerJoin(userTable, eq(boards.createdBy, userTable.id))
        .where(
          and(
            eq(userTable.slug, data.ownerSlug),
            eq(boards.slug, data.boardSlug),
          ),
        )
        .limit(1)

      const row = rows[0]
      if (!row) return null

      const baseUrl = (
        process.env.BETTER_AUTH_URL ?? 'http://localhost:3000'
      ).replace(/\/$/, '')

      return {
        title: row.title,
        ownerName: row.ownerName,
        ownerSlug: data.ownerSlug,
        boardSlug: data.boardSlug,
        updatedAt: row.updatedAt.toISOString(),
        baseUrl,
      }
    } catch {
      return null
    }
  })

export const Route = createFileRoute('/boards/$ownerSlug/$boardSlug')({
  loader: async ({ params }) => {
    return getBoardOgMeta({
      data: { ownerSlug: params.ownerSlug, boardSlug: params.boardSlug },
    })
  },
  head: ({ loaderData }) => {
    if (!loaderData) {
      return {
        meta: [{ title: 'Klui Board' }],
      }
    }
    const ogImage = `${loaderData.baseUrl}/api/og/boards/${loaderData.ownerSlug}/${loaderData.boardSlug}?v=${encodeURIComponent(loaderData.updatedAt)}`
    const pageTitle = `${loaderData.title} — Klui Board`
    return {
      meta: [
        { title: pageTitle },
        { property: 'og:title', content: pageTitle },
        { property: 'og:type', content: 'website' },
        { property: 'og:image', content: ogImage },
        { property: 'og:image:width', content: '1200' },
        { property: 'og:image:height', content: '630' },
        { name: 'twitter:card', content: 'summary_large_image' },
        { name: 'twitter:title', content: pageTitle },
        { name: 'twitter:image', content: ogImage },
      ],
    }
  },
  component: BoardPage,
})

/** Special assignee filter value matching cards with no assignees. */
const UNASSIGNED = '__unassigned__'

function BoardPage() {
  const { ownerSlug, boardSlug } = Route.useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { toast } = useToast()

  const [selectedCardId, setSelectedCardId] = useState<string | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [activeTagIds, setActiveTagIds] = useState<Set<string>>(new Set())
  const [activeAssigneeIds, setActiveAssigneeIds] = useState<Set<string>>(new Set())
  const [searchQuery, setSearchQuery] = useState('')
  const [filterOpen, setFilterOpen] = useState(false)
  const [activityOpen, setActivityOpen] = useState(false)
  const [editingTitle, setEditingTitle] = useState(false)
  const [titleValue, setTitleValue] = useState('')

  const searchInputRef = useRef<HTMLInputElement>(null)
  const filterRef = useRef<HTMLDivElement>(null)
  const scrollContainerRef = useRef<HTMLDivElement>(null)
  const [isPanning, setIsPanning] = useState(false)
  const panStateRef = useRef<{ startX: number; startScrollLeft: number } | null>(null)

  const { data: session, isPending: sessionPending } =
    authClient.useSession()

  const { data: me } = useQuery({
    queryKey: ['me'],
    queryFn: getMe,
    enabled: !!session,
    retry: false,
  })

  const boardQueryKey = ['board', ownerSlug, boardSlug]

  const { data: boardData, isLoading, isError } = useQuery({
    queryKey: boardQueryKey,
    queryFn: () => getBoardBySlug(ownerSlug, boardSlug),
    enabled: !!session,
  })

  // Resolved immutable board id — used for all mutations and SSE so
  // renames never break in-flight operations.
  const boardId = boardData?.board.id

  // SSE: invalidate board query on remote events — but never mid-drag.
  // Also invalidates the activity log so the changelog updates live.
  const isDraggingRef = useRef(false)
  const pendingRefetchRef = useRef(false)

  const handleBoardEvent = useCallback(() => {
    if (isDraggingRef.current) {
      pendingRefetchRef.current = true
      return
    }
    queryClient.invalidateQueries({ queryKey: boardQueryKey })
    if (boardId) {
      queryClient.invalidateQueries({ queryKey: ['board-activity', boardId] })
    }
  }, [queryClient, boardQueryKey, boardId])

  const handleDraggingChange = useCallback(
    (dragging: boolean) => {
      isDraggingRef.current = dragging
      if (!dragging && pendingRefetchRef.current) {
        pendingRefetchRef.current = false
        queryClient.invalidateQueries({ queryKey: boardQueryKey })
        if (boardId) {
          queryClient.invalidateQueries({ queryKey: ['board-activity', boardId] })
        }
      }
    },
    [queryClient, boardQueryKey, boardId],
  )

  useBoardEvents(
    session && boardId ? boardId : null,
    handleBoardEvent,
  )

  // Cmd/Ctrl+K focuses the search input.
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault()
        searchInputRef.current?.focus()
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  // Close filter popover on outside click.
  useEffect(() => {
    if (!filterOpen) return
    const handler = (e: MouseEvent) => {
      if (filterRef.current && !filterRef.current.contains(e.target as Node)) {
        setFilterOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [filterOpen])

  // Drag-to-pan: click-and-drag on empty canvas (or middle-click anywhere)
  // scrolls the board horizontally, Trello-style.
  const handlePanMouseDown = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      const container = scrollContainerRef.current
      if (!container) return

      // Middle-click pans anywhere on the board.
      if (e.button === 1) {
        e.preventDefault()
        panStateRef.current = {
          startX: e.clientX,
          startScrollLeft: container.scrollLeft,
        }
        setIsPanning(true)
        return
      }

      // Left-click pans only on empty canvas — not on interactive surfaces.
      if (e.button === 0) {
        const target = e.target as HTMLElement
        const isInteractive = target.closest(
          '[data-no-pan="true"], button, input, textarea, select, a',
        )
        if (isInteractive) return

        panStateRef.current = {
          startX: e.clientX,
          startScrollLeft: container.scrollLeft,
        }
        setIsPanning(true)
      }
    },
    [],
  )

  // While panning, track mouse on window and clean up on mouseup / blur.
  useEffect(() => {
    if (!isPanning) return

    const handleMouseMove = (e: MouseEvent) => {
      const container = scrollContainerRef.current
      const pan = panStateRef.current
      if (!container || !pan) return
      container.scrollLeft = pan.startScrollLeft - (e.clientX - pan.startX)
    }

    const stopPanning = () => {
      setIsPanning(false)
      panStateRef.current = null
    }

    window.addEventListener('mousemove', handleMouseMove)
    window.addEventListener('mouseup', stopPanning)
    window.addEventListener('blur', stopPanning)

    return () => {
      window.removeEventListener('mousemove', handleMouseMove)
      window.removeEventListener('mouseup', stopPanning)
      window.removeEventListener('blur', stopPanning)
    }
  }, [isPanning])

  // Redirect to login when unauthenticated.
  useEffect(() => {
    if (!sessionPending && !session) {
      navigate({ to: '/login' })
    }
  }, [sessionPending, session, navigate])

  // Derived data with safe defaults so hooks below always run.
  const board = boardData?.board
  const columns = boardData?.columns ?? []
  const cards = boardData?.cards ?? []
  const tags = boardData?.tags ?? []
  const members = boardData?.members ?? []
  const currentUserRole = boardData?.currentUserRole
  const perms = getPermissions(currentUserRole, me?.role === 'admin')

  const sortedColumns = [...columns].sort((a, b) =>
    compareRanks(a.position, b.position),
  )

  /**
   * The open card is DERIVED from the query cache, not copied into local
   * state — SSE updates and error rollbacks stay in sync in the modal.
   */
  const selectedCard = useMemo(
    () => cards.find((c) => c.id === selectedCardId) ?? null,
    [cards, selectedCardId],
  )

  const memberSummaries = members.map((m) => ({
    userId: m.userId,
    userName: m.userName ?? 'Unknown',
    avatarSeed: null,
    image: m.image ?? null,
  }))

  // Map of userId -> display name for search matching on assignee names.
  const assigneeNameMap = useMemo(() => {
    const map = new Map<string, string>()
    for (const m of members) {
      map.set(m.userId, m.userName ?? 'Unknown')
    }
    return map
  }, [members])

  // Combined filtering: search query + tag filters + assignee filters.
  const filteredCards = useMemo(() => {
    let result = cards
    result = filterCardsBySearch(result, searchQuery, assigneeNameMap)
    result = filterCardsByTags(result, activeTagIds)
    result = filterCardsByAssignees(result, activeAssigneeIds)
    return result
  }, [cards, searchQuery, assigneeNameMap, activeTagIds, activeAssigneeIds])

  const activeFilterCount = activeTagIds.size + activeAssigneeIds.size
  const isFiltered =
    activeFilterCount > 0 || searchQuery.trim().length > 0

  const resetFilters = useCallback(() => {
    setActiveTagIds(new Set())
    setActiveAssigneeIds(new Set())
    setSearchQuery('')
  }, [])

  // -------------------------------------------------------------------------
  // Mutations (all hooks must run before any conditional return)
  // -------------------------------------------------------------------------

  const boardMutation = useMutation({
    mutationFn: (patch: { title?: string; description?: string | null }) =>
      updateBoard(boardId!, patch),
    onSuccess: (updated) => {
      // If the slug changed (title rename), navigate to the new URL.
      if (updated.slug !== boardSlug || updated.ownerSlug !== ownerSlug) {
        navigate({
          to: '/boards/$ownerSlug/$boardSlug',
          params: {
            ownerSlug: updated.ownerSlug,
            boardSlug: updated.slug,
          },
          replace: true,
        })
      }
      queryClient.invalidateQueries({ queryKey: boardQueryKey })
      queryClient.invalidateQueries({ queryKey: ['boards'] })
      toast('Board updated', 'success')
    },
    onError: (err) => {
      toast(err instanceof Error ? err.message : 'Failed to update board', 'error')
    },
  })

  const deleteBoardMutation = useMutation({
    mutationFn: () => deleteBoard(boardId!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['boards'] })
      toast('Board deleted', 'destructive')
      navigate({ to: '/' })
    },
    onError: (err) => {
      toast(err instanceof Error ? err.message : 'Failed to delete board', 'error')
    },
  })

  const addMemberMutation = useMutation({
    mutationFn: ({ email, role }: { email: string; role: string }) =>
      addBoardMember(boardId!, { email, role: role as never }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: boardQueryKey })
      toast('Member added', 'success')
    },
    onError: (err) => {
      toast(err instanceof Error ? err.message : 'Failed to add member', 'error')
    },
  })

  const updateMemberMutation = useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: string }) =>
      updateBoardMember(boardId!, userId, { role: role as never }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: boardQueryKey })
      toast('Member updated', 'success')
    },
    onError: (err) => {
      toast(err instanceof Error ? err.message : 'Failed to update member', 'error')
    },
  })

  const removeMemberMutation = useMutation({
    mutationFn: (userId: string) => removeBoardMember(boardId!, userId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: boardQueryKey })
      toast('Member removed', 'destructive')
    },
    onError: (err) => {
      toast(err instanceof Error ? err.message : 'Failed to remove member', 'error')
    },
  })

  const createColumnMutation = useMutation({
    mutationFn: (title: string) => createColumn(boardId!, { title }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: boardQueryKey })
      toast('Column added', 'success')
    },
    onError: (err) => {
      toast(err instanceof Error ? err.message : 'Failed to add column', 'error')
    },
  })

  const updateColumnMutation = useMutation({
    mutationFn: ({ columnId, patch }: { columnId: string; patch: { title?: string; position?: string } }) =>
      updateColumn(boardId!, columnId, patch),
    onMutate: async ({ columnId, patch }) => {
      // Cancel in-flight refetches FIRST so an SSE-triggered refetch can
      // never overwrite the optimistic update below.
      const cancelPromise = queryClient.cancelQueries({ queryKey: boardQueryKey })
      const previous = queryClient.getQueryData<BoardDetailDTO>(boardQueryKey)

      const applyOptimistic = () => {
        if (!previous) return
        queryClient.setQueryData<BoardDetailDTO>(boardQueryKey, {
          ...previous,
          columns: previous.columns.map((c) =>
            c.id === columnId ? { ...c, ...patch } : c,
          ),
        })
      }

      // Apply synchronously — zero DnD drop snap-back.
      applyOptimistic()

      await cancelPromise

      // Re-assert optimistic state after cancellation settles.
      applyOptimistic()

      return { previous }
    },
    onError: (err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(boardQueryKey, context.previous)
      }
      toast(err instanceof Error ? err.message : 'Failed to update column', 'error')
    },
    onSuccess: (_data, vars) => {
      queryClient.invalidateQueries({ queryKey: boardQueryKey })
      toast(
        vars.patch.title !== undefined ? 'Column renamed' : 'Column moved',
        'success',
      )
    },
  })

  const deleteColumnMutation = useMutation({
    mutationFn: (columnId: string) => deleteColumn(boardId!, columnId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: boardQueryKey })
      toast('Column deleted', 'destructive')
    },
    onError: (err) => {
      toast(err instanceof Error ? err.message : 'Failed to delete column', 'error')
    },
  })

  const createCardMutation = useMutation({
    mutationFn: ({ columnId, title }: { columnId: string; title: string }) =>
      createCard(boardId!, { columnId, title }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: boardQueryKey })
      toast('Card created', 'success')
    },
    onError: (err) => {
      toast(err instanceof Error ? err.message : 'Failed to create card', 'error')
    },
  })

  // Apply a card patch to a CardDTO, resolving tagIds against board tags
  // into card.tags so optimistic updates and selectedCard stay in sync.
  const applyCardPatch = useCallback(
    (card: CardDTO, patch: Parameters<typeof updateCard>[2]): CardDTO => {
      const { tagIds, ...rest } = patch
      const next: CardDTO = { ...card, ...rest }
      if (tagIds !== undefined) {
        next.tags = tagIds
          .map((id) => tags.find((t) => t.id === id))
          .filter((t): t is TagDTO => t !== undefined)
      }
      return next
    },
    [tags],
  )

  // Card update with optimistic cache update.
  const updateCardMutation = useMutation({
    mutationFn: ({
      cardId,
      patch,
    }: {
      cardId: string
      patch: Parameters<typeof updateCard>[2]
    }) => updateCard(boardId!, cardId, patch),
    onMutate: async ({ cardId, patch }) => {
      // Cancel in-flight refetches FIRST so an SSE-triggered refetch can
      // never overwrite the optimistic update below.
      const cancelPromise = queryClient.cancelQueries({ queryKey: boardQueryKey })
      const previous = queryClient.getQueryData<BoardDetailDTO>(boardQueryKey)

      const applyOptimistic = () => {
        if (!previous) return
        queryClient.setQueryData<BoardDetailDTO>(boardQueryKey, {
          ...previous,
          cards: previous.cards.map((c) =>
            c.id === cardId ? applyCardPatch(c, patch) : c,
          ),
        })
      }

      // Apply synchronously — zero DnD drop snap-back.
      applyOptimistic()

      await cancelPromise

      // Re-assert optimistic state after cancellation settles.
      applyOptimistic()

      return { previous }
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(boardQueryKey, context.previous)
      }
      toast('Failed to update card', 'error')
    },
    onSuccess: () => {
      toast('Card updated', 'success')
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: boardQueryKey })
    },
  })

  const deleteCardMutation = useMutation({
    mutationFn: (cardId: string) => deleteCard(boardId!, cardId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: boardQueryKey })
      setSelectedCardId(null)
      toast('Card deleted', 'destructive')
    },
    onError: (err) => {
      toast(err instanceof Error ? err.message : 'Failed to delete card', 'error')
    },
  })

  const createTagMutation = useMutation({
    mutationFn: ({ name, pattern, color }: { name: string; pattern: TagPattern; color: TagColor | null }) =>
      createTag(boardId!, { name, pattern, color }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: boardQueryKey })
      toast('Tag created', 'success')
    },
    onError: (err) => {
      toast(err instanceof Error ? err.message : 'Failed to create tag', 'error')
    },
  })

  const updateTagMutation = useMutation({
    mutationFn: ({ tagId, patch }: { tagId: string; patch: { color?: TagColor | null } }) =>
      updateTag(boardId!, tagId, patch),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: boardQueryKey })
      toast('Tag updated', 'success')
    },
    onError: (err) => {
      toast(err instanceof Error ? err.message : 'Failed to update tag', 'error')
    },
  })

  // -------------------------------------------------------------------------
  // Conditional returns (after all hooks)
  // -------------------------------------------------------------------------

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

  if (isLoading || !boardData || !board || !currentUserRole || !boardId) {
    return (
      <div className="min-h-screen bg-[var(--color-bg)]">
        <Navbar user={me ?? null} />
        <div className="flex items-center justify-center py-32">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-[var(--color-border-strong)] border-t-[var(--color-fg)]" />
        </div>
      </div>
    )
  }

  // -------------------------------------------------------------------------
  // DnD Handlers (optimistic)
  // -------------------------------------------------------------------------

  const handleCardMove = (
    cardId: string,
    fromColumnId: string,
    toColumnId: string,
    overCardId: string | null,
  ) => {
    const card = cards.find((c) => c.id === cardId)
    if (!card) return

    let newPosition: string

    if (fromColumnId === toColumnId) {
      const colCards = cards
        .filter((c) => c.columnId === toColumnId)
        .map((c) => ({ id: c.id, position: c.position }))
      newPosition = computeMoveRank(colCards, cardId, overCardId)
    } else {
      const targetCards = cards
        .filter((c) => c.columnId === toColumnId)
        .map((c) => ({ id: c.id, position: c.position }))
      newPosition = computeCrossColumnRank(targetCards, overCardId)
    }

    updateCardMutation.mutate({
      cardId,
      patch: {
        columnId: toColumnId,
        position: newPosition,
      },
    })
  }

  const handleColumnMove = (columnId: string, overColumnId: string | null) => {
    const colItems = sortedColumns.map((c) => ({
      id: c.id,
      position: c.position,
    }))
    const newPosition = computeMoveRank(colItems, columnId, overColumnId)

    updateColumnMutation.mutate({
      columnId,
      patch: { position: newPosition },
    })
  }

  // -------------------------------------------------------------------------
  // Card modal handlers
  // -------------------------------------------------------------------------

  const handleCardUpdate = (patch: {
    title?: string
    description?: string | null
    columnId?: string
    tagIds?: string[]
    assigneeIds?: string[]
  }) => {
    if (!selectedCard) return
    updateCardMutation.mutate({ cardId: selectedCard.id, patch })
  }

  const handleCardDelete = () => {
    if (!selectedCard) return
    deleteCardMutation.mutate(selectedCard.id)
  }

  const handleCreateTag = (name: string, pattern: TagPattern, color: TagColor | null) => {
    createTagMutation.mutate({ name, pattern, color })
  }

  const handleUpdateTag = (tagId: string, patch: { color?: TagColor | null }) => {
    updateTagMutation.mutate({ tagId, patch })
  }

  // -------------------------------------------------------------------------
  // Board title inline edit
  // -------------------------------------------------------------------------

  const handleTitleSubmit = () => {
    const trimmed = titleValue.trim()
    if (trimmed && trimmed !== board.title) {
      boardMutation.mutate({ title: trimmed })
    }
    setEditingTitle(false)
  }

  const toggleTagFilter = (tagId: string) => {
    setActiveTagIds((prev) => {
      const next = new Set(prev)
      if (next.has(tagId)) {
        next.delete(tagId)
      } else {
        next.add(tagId)
      }
      return next
    })
  }

  const toggleAssigneeFilter = (userId: string) => {
    setActiveAssigneeIds((prev) => {
      const next = new Set(prev)
      if (next.has(userId)) {
        next.delete(userId)
      } else {
        next.add(userId)
      }
      return next
    })
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[var(--color-bg)]">
      <Navbar
        user={me ?? null}
        breadcrumb={[{ label: board.title }]}
      />

      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Main column: header + canvas */}
        <div className="flex flex-1 flex-col min-w-0 min-h-0 overflow-hidden">
          {/* Board header */}
          <div className="shrink-0 border-b border-[var(--color-border)] bg-[var(--color-surface)]">
            <div className="mx-auto max-w-screen-2xl px-4 sm:px-6 py-4">
              <div className="flex items-center justify-between gap-4 flex-wrap">
                <div className="flex items-center gap-4 min-w-0">
                  {/* Editable title */}
                  {editingTitle && perms.canManageBoard ? (
                    <input
                      type="text"
                      value={titleValue}
                      onChange={(e) => setTitleValue(e.target.value)}
                      onBlur={handleTitleSubmit}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleTitleSubmit()
                        if (e.key === 'Escape') setEditingTitle(false)
                      }}
                      autoFocus
                      className="rounded-lg border border-[var(--color-border-strong)] bg-[var(--color-bg)] px-3 py-1.5 text-xl font-semibold text-[var(--color-fg)] outline-none focus:border-[var(--color-fg-muted)]"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        if (perms.canManageBoard) {
                          setTitleValue(board.title)
                          setEditingTitle(true)
                        }
                      }}
                      className={`text-xl font-semibold text-[var(--color-fg)] truncate ${
                        perms.canManageBoard
                          ? 'hover:underline underline-offset-4 cursor-text'
                          : ''
                      }`}
                    >
                      {board.title}
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {/* Search input */}
                  <div className="relative">
                    <Search
                      size={14}
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-muted)]"
                    />
                    <input
                      ref={searchInputRef}
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          setSearchQuery('')
                          searchInputRef.current?.blur()
                        }
                      }}
                      placeholder="Search cards…"
                      className="h-9 w-48 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] pl-9 pr-8 text-sm text-[var(--color-fg)] placeholder:text-[var(--color-muted)] outline-none focus:border-[var(--color-border-strong)] transition-colors"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-[var(--color-muted)] hover:text-[var(--color-fg)] transition-colors"
                        aria-label="Clear search"
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>

                  {/* Member avatars */}
                  <button
                    type="button"
                    onClick={() => setSettingsOpen(true)}
                    className="flex h-9 items-center gap-2 rounded-lg px-2 hover:bg-[var(--color-surface-raised)] transition-colors"
                    title="View members"
                  >
                    <AvatarStack members={memberSummaries} size={26} max={5} />
                    <Users size={15} className="text-[var(--color-muted)]" />
                  </button>

                  {/* Filter button with popover */}
                  <div ref={filterRef} className="relative">
                    <button
                      type="button"
                      onClick={() => setFilterOpen((v) => !v)}
                      className="flex h-9 items-center gap-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3.5 text-sm font-medium text-[var(--color-fg)] hover:bg-[var(--color-surface-raised)] transition-colors"
                    >
                      <Filter size={15} />
                      Filter
                      {activeFilterCount > 0 && (
                        <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--color-fg)] px-1 text-xs font-medium text-[var(--color-bg)]">
                          {activeFilterCount}
                        </span>
                      )}
                    </button>

                    {filterOpen && (
                      <div className="absolute right-0 top-full z-50 mt-2 w-72 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4 shadow-lg">
                        {/* Tags section */}
                        {tags.length > 0 && (
                          <div className="mb-4">
                            <p className="mb-2 text-xs font-medium text-[var(--color-muted)]">
                              Tags
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {tags.map((tag) => (
                                <TagBadge
                                  key={tag.id}
                                  name={tag.name}
                                  pattern={tag.pattern}
                                  color={tag.color}
                                  active={activeTagIds.has(tag.id)}
                                  onClick={() => toggleTagFilter(tag.id)}
                                  size="sm"
                                />
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Assignees section */}
                        <div
                          className={
                            tags.length > 0
                              ? 'mb-4 border-t border-[var(--color-border)] pt-4'
                              : 'mb-4'
                          }
                        >
                          <p className="mb-2 text-xs font-medium text-[var(--color-muted)]">
                            Assignees
                          </p>
                          <div className="space-y-1">
                            <button
                              type="button"
                              onClick={() => toggleAssigneeFilter(UNASSIGNED)}
                              className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-sm transition-colors ${
                                activeAssigneeIds.has(UNASSIGNED)
                                  ? 'bg-[var(--color-surface-raised)] text-[var(--color-fg)]'
                                  : 'text-[var(--color-fg-muted)] hover:bg-[var(--color-surface-raised)]'
                              }`}
                            >
                              <span className="flex h-6 w-6 items-center justify-center rounded-full border border-dashed border-[var(--color-border-strong)] text-[10px] text-[var(--color-muted)]">
                                ?
                              </span>
                              Unassigned
                            </button>
                            {memberSummaries.map((m) => (
                              <button
                                key={m.userId}
                                type="button"
                                onClick={() => toggleAssigneeFilter(m.userId)}
                                className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-sm transition-colors ${
                                  activeAssigneeIds.has(m.userId)
                                    ? 'bg-[var(--color-surface-raised)] text-[var(--color-fg)]'
                                    : 'text-[var(--color-fg-muted)] hover:bg-[var(--color-surface-raised)]'
                                }`}
                              >
                                <Avatar
                                  userId={m.userId}
                                  name={m.userName}
                                  avatarSeed={m.avatarSeed}
                                  image={m.image}
                                  size={24}
                                />
                                {m.userName}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Clear filters */}
                        {activeFilterCount > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setActiveTagIds(new Set())
                              setActiveAssigneeIds(new Set())
                            }}
                            className="w-full rounded-lg border border-[var(--color-border)] px-3 py-2 text-xs font-medium text-[var(--color-muted)] hover:text-[var(--color-fg)] hover:bg-[var(--color-surface-raised)] transition-colors"
                          >
                            Clear filters
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Activity toggle */}
                  <button
                    type="button"
                    onClick={() => setActivityOpen((v) => !v)}
                    className={`flex h-9 items-center gap-2 rounded-lg border px-3.5 text-sm font-medium transition-colors ${
                      activityOpen
                        ? 'border-[var(--color-border-strong)] bg-[var(--color-surface-raised)] text-[var(--color-fg)]'
                        : 'border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-fg)] hover:bg-[var(--color-surface-raised)]'
                    }`}
                  >
                    <Activity size={15} />
                    Activity
                  </button>

                  {/* Board settings */}
                  {perms.canManageBoard && (
                    <button
                      type="button"
                      onClick={() => setSettingsOpen(true)}
                      className="flex h-9 items-center gap-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3.5 text-sm font-medium text-[var(--color-fg)] hover:bg-[var(--color-surface-raised)] transition-colors"
                    >
                      <Settings size={15} />
                      Settings
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Filter status banner */}
          {isFiltered && (
            <div className="shrink-0 border-b border-[var(--color-border)] bg-[var(--color-surface)]">
              <div className="mx-auto flex max-w-screen-2xl items-center justify-between px-4 sm:px-6 py-2">
                <p className="text-xs text-[var(--color-muted)]">
                  Showing {filteredCards.length} of {cards.length} cards
                </p>
                <button
                  type="button"
                  onClick={resetFilters}
                  className="text-xs font-medium text-[var(--color-fg)] hover:underline underline-offset-2 transition-colors"
                >
                  Reset
                </button>
              </div>
            </div>
          )}

          {/* Kanban canvas — the single horizontal scroll container, pinned
              to the bottom edge of the viewport by the height chain above.
              Supports drag-to-pan: left-drag on empty canvas or middle-drag
              anywhere scrolls horizontally. */}
          <div
            ref={scrollContainerRef}
            onMouseDown={handlePanMouseDown}
            className={`flex-1 min-h-0 overflow-x-auto overflow-y-hidden ${
              isPanning ? 'cursor-grabbing select-none' : 'cursor-grab'
            }`}
          >
            <KanbanBoard
              columns={sortedColumns}
              cards={filteredCards}
              tags={tags}
              members={memberSummaries}
              canWrite={perms.canWrite && !isFiltered}
              canManage={perms.canManageBoard}
              onCardClick={(card) => setSelectedCardId(card.id)}
              onColumnRename={(columnId, title) =>
                updateColumnMutation.mutate({ columnId, patch: { title } })
              }
              onColumnDelete={(columnId) =>
                deleteColumnMutation.mutate(columnId)
              }
              onCardQuickAdd={(columnId, title) =>
                createCardMutation.mutate({ columnId, title })
              }
              onCardMove={handleCardMove}
              onColumnMove={handleColumnMove}
              onAddColumn={(title) => createColumnMutation.mutate(title)}
              onDraggingChange={handleDraggingChange}
            />
          </div>
        </div>

        {/* Activity sidebar */}
        <ActivitySidebar
          boardId={boardId}
          open={activityOpen}
          onClose={() => setActivityOpen(false)}
        />
      </div>

      {/* Card detail modal */}
      <CardModal
        card={selectedCard}
        columns={sortedColumns}
        tags={tags}
        members={members}
        canWrite={perms.canWrite}
        onClose={() => setSelectedCardId(null)}
        onUpdate={handleCardUpdate}
        onDelete={handleCardDelete}
        onCreateTag={handleCreateTag}
        onUpdateTag={handleUpdateTag}
      />

      {/* Board settings modal */}
      <BoardSettingsModal
        board={board}
        members={members}
        currentUserId={me?.id ?? ''}
        currentUserRole={currentUserRole}
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onUpdateBoard={(patch) => boardMutation.mutate(patch)}
        onDeleteBoard={() => deleteBoardMutation.mutate()}
        onAddMember={(email, role) =>
          addMemberMutation.mutate({ email, role })
        }
        onUpdateMember={(userId, role) =>
          updateMemberMutation.mutate({ userId, role })
        }
        onRemoveMember={(userId) => removeMemberMutation.mutate(userId)}
      />
    </div>
  )
}
