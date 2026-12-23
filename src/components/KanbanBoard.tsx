/**
 * KanbanBoard — DnD context and column canvas for the board view.
 *
 * Provides:
 * - DndContext with PointerSensor (distance: 6) + KeyboardSensor
 * - SortableContext for horizontal column reordering
 * - Custom collision detection (closestCorners with pointer-within fallback)
 * - DragOverlay for elevated dragged card/column rendering
 * - Optimistic updates via callback props (parent handles TanStack Query)
 *
 * Supports: dragging cards within a column, across columns (including empty
 * columns), and reordering columns horizontally.
 */

import { useState, useCallback } from 'react'
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  closestCorners,
  pointerWithin,
  rectIntersection,
  type CollisionDetection,
  type DragStartEvent,
  type DragOverEvent,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  horizontalListSortingStrategy,
  sortableKeyboardCoordinates,
} from '@dnd-kit/sortable'
import { Plus } from 'lucide-react'
import type { CardDTO, ColumnDTO, TagDTO } from '~/types/kanban'
import { BoardColumn, BoardColumnOverlay } from '~/components/BoardColumn'
import { BoardCardOverlay } from '~/components/BoardCard'

interface KanbanBoardProps {
  columns: ColumnDTO[]
  cards: CardDTO[]
  tags: TagDTO[]
  members: {
    userId: string
    userName: string
    avatarSeed?: string | null
    image?: string | null
  }[]
  canWrite: boolean
  canManage: boolean
  onCardClick: (card: CardDTO) => void
  onColumnRename: (columnId: string, title: string) => void
  onColumnDelete: (columnId: string) => void
  onCardQuickAdd: (columnId: string, title: string) => void
  onCardMove: (
    cardId: string,
    fromColumnId: string,
    toColumnId: string,
    overCardId: string | null,
  ) => void
  onColumnMove: (columnId: string, overColumnId: string | null) => void
  onAddColumn: (title: string) => void
}

/**
 * Custom collision detection: pointer-within first (magnetic feel),
 * then closestCorners, then rectIntersection as last resort.
 */
const collisionDetection: CollisionDetection = (args) => {
  // First, try pointer-within for magnetic cross-column drops.
  const pointerCollisions = pointerWithin(args)
  if (pointerCollisions.length > 0) {
    return pointerCollisions
  }

  // Fall back to closest corners for predictable sorting.
  const cornerCollisions = closestCorners(args)
  if (cornerCollisions.length > 0) {
    return cornerCollisions
  }

  // Last resort.
  return rectIntersection(args)
}

/**
 * Kanban board canvas with tactile drag-and-drop.
 */
export function KanbanBoard({
  columns,
  cards,
  tags,
  members,
  canWrite,
  canManage,
  onCardClick,
  onColumnRename,
  onColumnDelete,
  onCardQuickAdd,
  onCardMove,
  onColumnMove,
  onAddColumn,
}: KanbanBoardProps) {
  const [activeCard, setActiveCard] = useState<CardDTO | null>(null)
  const [activeColumn, setActiveColumn] = useState<ColumnDTO | null>(null)
  const [addColumnOpen, setAddColumnOpen] = useState(false)
  const [newColumnTitle, setNewColumnTitle] = useState('')

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  )

  const sortedColumns = [...columns].sort((a, b) =>
    a.position.localeCompare(b.position),
  )

  const cardsByColumn = useCallback(
    (columnId: string) =>
      cards
        .filter((c) => c.columnId === columnId)
        .sort((a, b) => a.position.localeCompare(b.position)),
    [cards],
  )

  const handleDragStart = (event: DragStartEvent) => {
    const { active } = event
    const data = active.data.current
    if (data?.type === 'card') {
      setActiveCard(data.card as CardDTO)
    } else if (data?.type === 'column') {
      setActiveColumn(data.column as ColumnDTO)
    }
  }

  const handleDragOver = (_event: DragOverEvent) => {
    // Visual feedback during drag-over is handled by dnd-kit's transform.
    // Optimistic cache updates happen on dragEnd for simplicity and
    // predictability — the DragOverlay provides the visual feedback.
  }

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event

    setActiveCard(null)
    setActiveColumn(null)

    if (!over) return

    const activeData = active.data.current
    const overData = over.data.current

    if (!activeData) return

    // Column reordering.
    if (activeData.type === 'column') {
      // pointerWithin can hit a card inside a column — resolve to that
      // card's columnId so the drop targets the right column.
      let overColumnId = over.id as string
      if (overData?.type === 'card') {
        overColumnId = (overData.card as CardDTO).columnId
      } else if (overData?.type !== 'column') {
        const overCard = cards.find((c) => c.id === over.id)
        if (overCard) overColumnId = overCard.columnId
      }
      if (active.id !== overColumnId) {
        onColumnMove(active.id as string, overColumnId)
      }
      return
    }

    // Card movement.
    if (activeData.type === 'card') {
      const card = activeData.card as CardDTO
      const fromColumnId = card.columnId

      // Determine target column.
      let toColumnId: string
      let overCardId: string | null = null

      if (overData?.type === 'card') {
        const overCard = overData.card as CardDTO
        toColumnId = overCard.columnId
        overCardId = overCard.id
      } else if (overData?.type === 'column') {
        toColumnId = over.id as string
        overCardId = null
      } else {
        // Dropped over a card's sortable id directly.
        const overId = over.id as string
        const overCard = cards.find((c) => c.id === overId)
        if (overCard) {
          toColumnId = overCard.columnId
          overCardId = overCard.id
        } else {
          // Assume dropped on a column.
          toColumnId = overId
          overCardId = null
        }
      }

      if (fromColumnId !== toColumnId || overCardId !== card.id) {
        onCardMove(card.id, fromColumnId, toColumnId, overCardId)
      }
    }
  }

  const handleAddColumn = () => {
    const trimmed = newColumnTitle.trim()
    if (trimmed) {
      onAddColumn(trimmed)
      setNewColumnTitle('')
    }
    setAddColumnOpen(false)
  }

  // Find the active card's column for the overlay.
  const activeCardColumn = activeCard
    ? columns.find((c) => c.id === activeCard.columnId)
    : null

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collisionDetection}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
    >
      <div className="flex gap-4 overflow-x-auto pb-4 items-start">
        <SortableContext
          items={sortedColumns.map((c) => c.id)}
          strategy={horizontalListSortingStrategy}
        >
          {sortedColumns.map((column) => (
            <BoardColumn
              key={column.id}
              column={column}
              cards={cardsByColumn(column.id)}
              allTags={tags}
              members={members}
              canWrite={canWrite}
              canManage={canManage}
              onCardClick={onCardClick}
              onRename={onColumnRename}
              onDelete={onColumnDelete}
              onQuickAdd={onCardQuickAdd}
              activeCardId={activeCard?.id}
            />
          ))}
        </SortableContext>

        {/* Add column composer */}
        {canWrite && (
          <div className="w-[300px] shrink-0">
            {addColumnOpen ? (
              <div className="rounded-xl border border-[var(--color-border-strong)] bg-[var(--color-surface-raised)] p-3">
                <input
                  type="text"
                  value={newColumnTitle}
                  onChange={(e) => setNewColumnTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleAddColumn()
                    if (e.key === 'Escape') {
                      setNewColumnTitle('')
                      setAddColumnOpen(false)
                    }
                  }}
                  placeholder="Column title…"
                  autoFocus
                  className="w-full rounded-lg border border-[var(--color-border-strong)] bg-[var(--color-bg)] px-3 py-2 text-sm text-[var(--color-fg)] placeholder:text-[var(--color-muted)] outline-none focus:border-[var(--color-fg-muted)]"
                />
                <div className="mt-2 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setNewColumnTitle('')
                      setAddColumnOpen(false)
                    }}
                    className="rounded-md px-3 py-1.5 text-xs text-[var(--color-muted)] hover:text-[var(--color-fg)] transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleAddColumn}
                    disabled={!newColumnTitle.trim()}
                    className="rounded-md bg-[var(--color-fg)] px-3 py-1.5 text-xs font-medium text-[var(--color-bg)] hover:opacity-90 disabled:opacity-50 transition-opacity"
                  >
                    Add Column
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAddColumnOpen(true)}
                className="flex w-full items-center gap-2 rounded-xl border border-dashed border-[var(--color-border-strong)] px-4 py-3 text-sm text-[var(--color-muted)] hover:border-[var(--color-fg-muted)] hover:text-[var(--color-fg)] transition-colors"
              >
                <Plus size={16} />
                Add column
              </button>
            )}
          </div>
        )}
      </div>

      {/* Drag overlay — elevated dragged item */}
      <DragOverlay dropAnimation={{ duration: 200, easing: 'ease-out' }}>
        {activeCard ? (
          <BoardCardOverlay
            card={activeCard}
            allTags={tags}
            members={members}
          />
        ) : activeColumn ? (
          <BoardColumnOverlay
            column={activeColumn}
            cardCount={cardsByColumn(activeColumn.id).length}
          />
        ) : null}
      </DragOverlay>
    </DndContext>
  )
}
