/**
 * BoardCard — a single sortable card within a Kanban column.
 *
 * Renders the card title, tag badges, and assignee avatars. Uses
 * `useSortable` from @dnd-kit for drag-and-drop. When being dragged,
 * the original slot renders as a dashed ghost placeholder while the
 * DragOverlay shows the elevated card.
 */

import { type KeyboardEvent } from 'react'
import { useSortable, defaultAnimateLayoutChanges } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import type { CardDTO, TagDTO } from '~/types/kanban'
import { TagBadge } from '~/components/TagBadge'
import { Avatar } from '~/components/Avatar'

interface BoardCardProps {
  card: CardDTO
  /** All board tags (for resolving card.tagIds to TagDTO). */
  allTags: TagDTO[]
  /** Member info for assignee avatars. */
  members: {
    userId: string
    userName: string
    avatarSeed?: string | null
    image?: string | null
  }[]
  /** Whether drag-and-drop is disabled (viewer role). */
  dragDisabled?: boolean
  /** Called when the card is clicked (opens detail modal). */
  onClick?: () => void
  /** Whether this card is currently being dragged (for ghost styling). */
  isDragging?: boolean
}

/**
 * Sortable card component. Renders a dashed ghost when dragged.
 */
export function BoardCard({
  card,
  allTags,
  members,
  dragDisabled = false,
  onClick,
  isDragging = false,
}: BoardCardProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging: sortableIsDragging,
  } = useSortable({
    id: card.id,
    data: { type: 'card', card },
    disabled: dragDisabled,
    // Disable layout animation when sorting or after drag — the optimistic
    // cache update already placed the card; animating would cause snap-back.
    animateLayoutChanges: (args) =>
      args.isSorting || args.wasDragging
        ? false
        : defaultAnimateLayoutChanges(args),
  })

  const dragging = isDragging || sortableIsDragging

  /**
   * Enter opens the card modal when the card is focused and not being
   * dragged (works for writers and viewers). All other keys defer to
   * dnd-kit's keyboard sensor (e.g. Space starts a keyboard drag).
   */
  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' && !dragging && onClick) {
      e.preventDefault()
      onClick()
      return
    }
    listeners?.onKeyDown?.(e)
  }

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  }

  // Resolve card tags from allTags (card.tags may be populated by the API,
  // but we also support tagIds-only responses).
  const cardTags = card.tags ?? []
  const assigneeIds = card.assigneeIds ?? []
  const assignees = members.filter((m) => assigneeIds.includes(m.userId))

  // Ghost placeholder while dragging.
  if (dragging) {
    return (
      <div
        ref={setNodeRef}
        style={style}
        data-no-pan="true"
        className="rounded-lg border-2 border-dashed border-[var(--color-border-strong)] bg-[var(--color-overlay)] min-h-[80px]"
        aria-hidden="true"
      />
    )
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      data-no-pan="true"
      {...attributes}
      {...listeners}
      onClick={onClick}
      onKeyDown={handleKeyDown}
      className={`group rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] p-3.5 shadow-sm hover:border-[var(--color-border-strong)] hover:shadow-md transition-[border-color,box-shadow] ${
        dragDisabled ? '' : 'cursor-grab active:cursor-grabbing'
      } ${onClick ? 'cursor-pointer' : ''}`}
    >
      {/* Tags */}
      {cardTags.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-1.5">
          {cardTags.map((tag) => (
            <TagBadge
              key={tag.id}
              name={tag.name}
              pattern={tag.pattern}
              color={tag.color}
              size="sm"
            />
          ))}
        </div>
      )}

      {/* Title */}
      <p className="text-sm font-medium text-[var(--color-fg)] leading-snug">
        {card.title}
      </p>

      {/* Description preview */}
      {card.description && (
        <p className="mt-1.5 text-xs text-[var(--color-muted)] line-clamp-2">
          {card.description.replace(/[#*_`\[\]]/g, '').slice(0, 120)}
        </p>
      )}

      {/* Assignees */}
      {assignees.length > 0 && (
        <div className="mt-3 flex items-center -space-x-1.5">
          {assignees.map((m) => (
            <Avatar
              key={m.userId}
              userId={m.userId}
              name={m.userName}
              avatarSeed={m.avatarSeed}
              image={m.image}
              size={22}
              className="ring-2 ring-[var(--color-surface)]"
            />
          ))}
        </div>
      )}
    </div>
  )
}

/**
 * Overlay variant of the card — rendered inside DragOverlay while dragging.
 * Has elevation: scale, slight rotation, crisp shadow.
 */
export function BoardCardOverlay({
  card,
  allTags,
  members,
}: {
  card: CardDTO
  allTags: TagDTO[]
  members: {
    userId: string
    userName: string
    avatarSeed?: string | null
    image?: string | null
  }[]
}) {
  const cardTags = card.tags ?? []
  const assigneeIds = card.assigneeIds ?? []
  const assignees = members.filter((m) => assigneeIds.includes(m.userId))

  return (
    <div className="w-[280px] rotate-[1.5deg] scale-[1.02] rounded-lg border border-[var(--color-border-strong)] bg-[var(--color-surface)] p-3.5 shadow-2xl">
      {cardTags.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-1.5">
          {cardTags.map((tag) => (
            <TagBadge
              key={tag.id}
              name={tag.name}
              pattern={tag.pattern}
              color={tag.color}
              size="sm"
            />
          ))}
        </div>
      )}
      <p className="text-sm font-medium text-[var(--color-fg)] leading-snug">
        {card.title}
      </p>
      {assignees.length > 0 && (
        <div className="mt-3 flex items-center -space-x-1.5">
          {assignees.map((m) => (
            <Avatar
              key={m.userId}
              userId={m.userId}
              name={m.userName}
              avatarSeed={m.avatarSeed}
              image={m.image}
              size={22}
              className="ring-2 ring-[var(--color-surface)]"
            />
          ))}
        </div>
      )}
    </div>
  )
}
