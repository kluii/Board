/**
 * BoardColumn — a sortable Kanban column containing sortable cards.
 *
 * Supports inline title editing, card count pill, column menu (rename/delete),
 * and an inline "+ Add card" quick composer at the bottom. The column itself
 * is sortable for horizontal reordering. Cards within are sortable vertically
 * and across columns.
 */

import { useState, useEffect } from 'react'
import { useSortable, SortableContext, verticalListSortingStrategy, defaultAnimateLayoutChanges } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { MoreHorizontal, Plus, Trash2, Pencil } from 'lucide-react'
import type { CardDTO, ColumnDTO, TagDTO } from '~/types/kanban'
import { compareRanks } from '~/lib/lexorank'
import { BoardCard } from '~/components/BoardCard'
import { ConfirmDialog } from '~/components/Modal'

interface BoardColumnProps {
  column: ColumnDTO
  cards: CardDTO[]
  allTags: TagDTO[]
  members: {
    userId: string
    userName: string
    avatarSeed?: string | null
    image?: string | null
  }[]
  /** Whether the current user can write (member/owner). */
  canWrite: boolean
  /** Whether the current user can manage the board (owner). */
  canManage: boolean
  /** Called when a card is clicked. */
  onCardClick: (card: CardDTO) => void
  /** Called when the column title is edited. */
  onRename: (columnId: string, title: string) => void
  /** Called when the column is deleted. */
  onDelete: (columnId: string) => void
  /** Called when a new card is quick-added. */
  onQuickAdd: (columnId: string, title: string) => void
  /** Currently dragged card id (for ghost rendering). */
  activeCardId?: string | null
}

/**
 * Sortable column with inline editing and quick-add composer.
 */
export function BoardColumn({
  column,
  cards,
  allTags,
  members,
  canWrite,
  canManage,
  onCardClick,
  onRename,
  onDelete,
  onQuickAdd,
  activeCardId,
}: BoardColumnProps) {
  const [editingTitle, setEditingTitle] = useState(false)
  const [titleValue, setTitleValue] = useState(column.title)
  const [menuOpen, setMenuOpen] = useState(false)
  const [composerOpen, setComposerOpen] = useState(false)
  const [composerValue, setComposerValue] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)

  // Keep titleValue synced with column.title after remote/SSE renames,
  // unless the user is actively editing.
  useEffect(() => {
    if (!editingTitle) setTitleValue(column.title)
  }, [column.title, editingTitle])

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: column.id,
    data: { type: 'column', column },
    disabled: !canWrite || editingTitle,
    animateLayoutChanges: (args) =>
      args.isSorting || args.wasDragging
        ? false
        : defaultAnimateLayoutChanges(args),
  })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  }

  const sortedCards = [...cards].sort((a, b) => compareRanks(a.position, b.position))

  const handleTitleSubmit = () => {
    const trimmed = titleValue.trim()
    if (trimmed && trimmed !== column.title) {
      onRename(column.id, trimmed)
    } else {
      setTitleValue(column.title)
    }
    setEditingTitle(false)
  }

  const handleQuickAdd = () => {
    const trimmed = composerValue.trim()
    if (trimmed) {
      onQuickAdd(column.id, trimmed)
      setComposerValue('')
      // Keep composer open for rapid entry.
    } else {
      setComposerOpen(false)
    }
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      data-no-pan="true"
      className={`flex max-h-full w-[300px] shrink-0 flex-col rounded-xl border bg-[var(--color-surface-raised)] ${
        isDragging
          ? 'border-[var(--color-border-strong)] opacity-50'
          : 'border-[var(--color-border)]'
      }`}
    >
      {/* Column header */}
      <div
        {...attributes}
        {...(!editingTitle && canWrite ? listeners : {})}
        className={`flex shrink-0 items-center justify-between px-3.5 py-3 ${
          canWrite && !editingTitle ? 'cursor-grab active:cursor-grabbing' : ''
        }`}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {editingTitle ? (
            <input
              type="text"
              value={titleValue}
              onChange={(e) => setTitleValue(e.target.value)}
              onBlur={handleTitleSubmit}
              onKeyDown={(e) => {
                e.stopPropagation()
                if (e.key === 'Enter') handleTitleSubmit()
                if (e.key === 'Escape') {
                  setTitleValue(column.title)
                  setEditingTitle(false)
                }
              }}
              onPointerDown={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
              autoFocus
              className="w-full rounded-md border border-[var(--color-border-strong)] bg-[var(--color-bg)] px-2 py-1 text-sm font-semibold text-[var(--color-fg)] outline-none focus:border-[var(--color-fg-muted)]"
              onClick={(e) => e.stopPropagation()}
            />
          ) : (
            <button
              type="button"
              onClick={() => canWrite && setEditingTitle(true)}
              className={`truncate text-sm font-semibold text-[var(--color-fg)] ${
                canWrite ? 'hover:underline underline-offset-4 cursor-text' : ''
              }`}
            >
              {column.title}
            </button>
          )}
          <span className="shrink-0 rounded-full bg-[var(--color-surface)] border border-[var(--color-border)] px-2 py-0.5 text-xs font-medium text-[var(--color-muted)]">
            {sortedCards.length}
          </span>
        </div>

        {canWrite && (
          <div className="relative">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                setMenuOpen((o) => !o)
              }}
              onPointerDown={(e) => e.stopPropagation()}
              onKeyDown={(e) => e.stopPropagation()}
              className="rounded-md p-1 text-[var(--color-muted)] hover:text-[var(--color-fg)] hover:bg-[var(--color-surface)] transition-colors"
              aria-label="Column menu"
            >
              <MoreHorizontal size={16} />
            </button>

            {menuOpen && (
              <>
                <div
                  className="fixed inset-0 z-10"
                  onClick={() => setMenuOpen(false)}
                />
                <div className="absolute right-0 top-full z-20 mt-1 w-40 rounded-lg border border-[var(--color-border-strong)] bg-[var(--color-surface)] py-1 shadow-xl">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingTitle(true)
                      setMenuOpen(false)
                    }}
                    className="flex w-full items-center gap-2 px-3 py-2 text-sm text-[var(--color-fg-muted)] hover:bg-[var(--color-surface-raised)] hover:text-[var(--color-fg)] transition-colors"
                  >
                    <Pencil size={14} />
                    Rename
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDelete(true)
                      setMenuOpen(false)
                    }}
                    className="flex w-full items-center gap-2 px-3 py-2 text-sm text-red-600 hover:bg-red-600/10 dark:text-red-500 dark:hover:bg-red-500/10 transition-colors"
                  >
                    <Trash2 size={14} />
                    Delete
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Cards list */}
      <SortableContext
        items={sortedCards.map((c) => c.id)}
        strategy={verticalListSortingStrategy}
      >
        <div className="flex-1 min-h-[60px] space-y-2 overflow-y-auto px-2.5 pb-2">
          {sortedCards.map((card) => (
            <BoardCard
              key={card.id}
              card={card}
              allTags={allTags}
              members={members}
              dragDisabled={!canWrite}
              onClick={() => onCardClick(card)}
              isDragging={activeCardId === card.id}
            />
          ))}
          {sortedCards.length === 0 && (
            <div className="flex h-[60px] items-center justify-center rounded-lg border border-dashed border-[var(--color-border)] text-xs text-[var(--color-muted)]">
              Drop cards here
            </div>
          )}
        </div>
      </SortableContext>

      {/* Quick add composer */}
      <div className="shrink-0 px-2.5 pb-2.5">
        {composerOpen ? (
          <div className="rounded-lg border border-[var(--color-border-strong)] bg-[var(--color-surface)] p-2">
            <textarea
              value={composerValue}
              onChange={(e) => setComposerValue(e.target.value)}
              onKeyDown={(e) => {
                e.stopPropagation()
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  handleQuickAdd()
                }
                if (e.key === 'Escape') {
                  setComposerValue('')
                  setComposerOpen(false)
                }
              }}
              onPointerDown={(e) => e.stopPropagation()}
              placeholder="Card title…"
              autoFocus
              rows={2}
              className="w-full resize-none bg-transparent text-sm text-[var(--color-fg)] placeholder:text-[var(--color-muted)] outline-none"
            />
            <div className="mt-1.5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setComposerValue('')
                  setComposerOpen(false)
                }}
                className="rounded-md px-2.5 py-1 text-xs text-[var(--color-muted)] hover:text-[var(--color-fg)] transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleQuickAdd}
                disabled={!composerValue.trim()}
                className="rounded-md bg-[var(--color-fg)] px-2.5 py-1 text-xs font-medium text-[var(--color-bg)] hover:opacity-90 disabled:opacity-50 transition-opacity"
              >
                Add
              </button>
            </div>
          </div>
        ) : (
          canWrite && (
            <button
              type="button"
              onClick={() => setComposerOpen(true)}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-[var(--color-muted)] hover:bg-[var(--color-surface)] hover:text-[var(--color-fg)] transition-colors"
            >
              <Plus size={15} />
              Add card
            </button>
          )
        )}
      </div>

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => onDelete(column.id)}
        title="Delete column"
        message={
          sortedCards.length > 0
            ? `Delete "${column.title}" and its ${sortedCards.length} card${sortedCards.length === 1 ? '' : 's'}? This cannot be undone.`
            : `Delete "${column.title}"? This cannot be undone.`
        }
        confirmLabel="Delete column"
      />
    </div>
  )
}

/**
 * Overlay variant of the column — rendered inside DragOverlay while
 * dragging a column horizontally.
 */
export function BoardColumnOverlay({
  column,
  cardCount,
}: {
  column: ColumnDTO
  cardCount: number
}) {
  return (
    <div className="w-[300px] rotate-[1.5deg] scale-[1.02] rounded-xl border border-[var(--color-border-strong)] bg-[var(--color-surface-raised)] shadow-2xl">
      <div className="flex items-center justify-between px-3.5 py-3">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold text-[var(--color-fg)]">
            {column.title}
          </span>
          <span className="rounded-full bg-[var(--color-surface)] border border-[var(--color-border)] px-2 py-0.5 text-xs font-medium text-[var(--color-muted)]">
            {cardCount}
          </span>
        </div>
      </div>
      <div className="px-2.5 pb-2.5">
        <div className="h-20 rounded-lg border border-dashed border-[var(--color-border)]" />
      </div>
    </div>
  )
}
