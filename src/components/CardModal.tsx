/**
 * CardModal — card detail modal with title editing, Markdown description
 * (Write/Preview toggle via react-markdown), tag management, assignee
 * toggling, column selector, and delete with confirmation.
 *
 * Read-only when the user's role is `viewer`.
 */

import { useState, useEffect } from 'react'
import ReactMarkdown from 'react-markdown'
import { Trash2, Eye, Pencil } from 'lucide-react'
import type {
  CardDTO,
  ColumnDTO,
  TagDTO,
  TagPattern,
  BoardMemberDTO,
} from '~/types/kanban'
import { Modal, ConfirmDialog } from '~/components/Modal'
import { TagBadge } from '~/components/TagBadge'
import { Avatar } from '~/components/Avatar'
import { compareRanks } from '~/lib/lexorank'

interface CardModalProps {
  card: CardDTO | null
  columns: ColumnDTO[]
  tags: TagDTO[]
  members: BoardMemberDTO[]
  canWrite: boolean
  onClose: () => void
  onUpdate: (patch: {
    title?: string
    description?: string | null
    columnId?: string
    tagIds?: string[]
    assigneeIds?: string[]
  }) => void
  onDelete: () => void
  onCreateTag: (name: string, pattern: TagPattern) => void
}

const TAG_PATTERNS: TagPattern[] = ['solid', 'dashed', 'dotted', 'outline']

/**
 * Card detail modal. Read-only for viewers.
 */
export function CardModal({
  card,
  columns,
  tags,
  members,
  canWrite,
  onClose,
  onUpdate,
  onDelete,
  onCreateTag,
}: CardModalProps) {
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [previewMode, setPreviewMode] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [newTagName, setNewTagName] = useState('')
  const [newTagPattern, setNewTagPattern] = useState<TagPattern>('solid')
  const [showNewTag, setShowNewTag] = useState(false)

  // Sync local state when card changes.
  useEffect(() => {
    if (card) {
      setTitle(card.title)
      setDescription(card.description ?? '')
      setPreviewMode(false)
      setConfirmDelete(false)
      setShowNewTag(false)
      setNewTagName('')
    }
  }, [card?.id])

  if (!card) return null

  const cardTagIds = new Set((card.tags ?? []).map((t) => t.id))
  const cardAssigneeIds = new Set(card.assigneeIds ?? [])

  const handleTitleBlur = () => {
    const trimmed = title.trim()
    if (trimmed && trimmed !== card.title) {
      onUpdate({ title: trimmed })
    } else {
      setTitle(card.title)
    }
  }

  const handleDescriptionBlur = () => {
    if (description !== (card.description ?? '')) {
      onUpdate({ description: description || null })
    }
  }

  const toggleTag = (tagId: string) => {
    const next = new Set(cardTagIds)
    if (next.has(tagId)) {
      next.delete(tagId)
    } else {
      next.add(tagId)
    }
    onUpdate({ tagIds: Array.from(next) })
  }

  const toggleAssignee = (userId: string) => {
    const next = new Set(cardAssigneeIds)
    if (next.has(userId)) {
      next.delete(userId)
    } else {
      next.add(userId)
    }
    onUpdate({ assigneeIds: Array.from(next) })
  }

  const handleCreateTag = () => {
    const trimmed = newTagName.trim()
    if (trimmed) {
      onCreateTag(trimmed, newTagPattern)
      setNewTagName('')
      setShowNewTag(false)
    }
  }

  const sortedColumns = [...columns].sort((a, b) => compareRanks(a.position, b.position))

  return (
    <>
      <Modal
        open={!!card}
        onClose={onClose}
        title="Card Details"
        maxWidth="max-w-2xl"
        footer={
          canWrite ? (
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="flex items-center gap-2 rounded-lg border border-red-600/50 px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-600 hover:text-white hover:border-red-600 dark:text-red-500 dark:border-red-500/50 dark:hover:bg-red-600 dark:hover:text-white dark:hover:border-red-600 transition-colors"
              >
                <Trash2 size={15} />
                Delete Card
              </button>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg bg-[var(--color-fg)] px-4 py-2 text-sm font-medium text-[var(--color-bg)] hover:opacity-90 transition-opacity"
              >
                Done
              </button>
            </div>
          ) : (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg bg-[var(--color-fg)] px-4 py-2 text-sm font-medium text-[var(--color-bg)] hover:opacity-90 transition-opacity"
              >
                Close
              </button>
            </div>
          )
        }
      >
        <div className="space-y-6">
          {/* Title */}
          <div>
            {canWrite ? (
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onBlur={handleTitleBlur}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleTitleBlur()
                }}
                className="w-full rounded-lg border border-transparent bg-transparent px-2 py-1.5 text-xl font-semibold text-[var(--color-fg)] outline-none hover:border-[var(--color-border)] focus:border-[var(--color-border-strong)] focus:bg-[var(--color-bg)] transition-colors -mx-2"
              />
            ) : (
              <h3 className="text-xl font-semibold text-[var(--color-fg)]">
                {card.title}
              </h3>
            )}
          </div>

          {/* Column selector */}
          <div>
            <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-[var(--color-muted)]">
              Column
            </label>
            {canWrite ? (
              <select
                value={card.columnId}
                onChange={(e) => onUpdate({ columnId: e.target.value })}
                className="rounded-lg border border-[var(--color-border-strong)] bg-[var(--color-bg)] px-3 py-2 text-sm text-[var(--color-fg)] outline-none focus:border-[var(--color-fg-muted)]"
              >
                {sortedColumns.map((col) => (
                  <option key={col.id} value={col.id}>
                    {col.title}
                  </option>
                ))}
              </select>
            ) : (
              <p className="text-sm text-[var(--color-fg)]">
                {sortedColumns.find((c) => c.id === card.columnId)?.title}
              </p>
            )}
          </div>

          {/* Description with Write/Preview toggle */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-medium uppercase tracking-wider text-[var(--color-muted)]">
                Description
              </label>
              {canWrite && (
                <div className="flex items-center gap-1 rounded-lg border border-[var(--color-border)] p-0.5">
                  <button
                    type="button"
                    onClick={() => setPreviewMode(false)}
                    className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                      !previewMode
                        ? 'bg-[var(--color-fg)] text-[var(--color-bg)]'
                        : 'text-[var(--color-muted)] hover:text-[var(--color-fg)]'
                    }`}
                  >
                    <Pencil size={12} />
                    Write
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewMode(true)}
                    className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                      previewMode
                        ? 'bg-[var(--color-fg)] text-[var(--color-bg)]'
                        : 'text-[var(--color-muted)] hover:text-[var(--color-fg)]'
                    }`}
                  >
                    <Eye size={12} />
                    Preview
                  </button>
                </div>
              )}
            </div>

            {canWrite && !previewMode ? (
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                onBlur={handleDescriptionBlur}
                rows={6}
                placeholder="Add a description… (Markdown supported)"
                className="w-full rounded-lg border border-[var(--color-border-strong)] bg-[var(--color-bg)] px-3.5 py-2.5 text-sm text-[var(--color-fg)] placeholder:text-[var(--color-muted)] outline-none focus:border-[var(--color-fg-muted)] transition-colors resize-y font-mono"
              />
            ) : (
              <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] px-4 py-3 text-sm text-[var(--color-fg)] prose-sm min-h-[80px]">
                {description ? (
                  <ReactMarkdown>{description}</ReactMarkdown>
                ) : (
                  <p className="text-[var(--color-muted)] italic">
                    No description
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Tags */}
          <div>
            <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-[var(--color-muted)]">
              Tags
            </label>
            <div className="flex flex-wrap gap-2">
              {tags.map((tag) => (
                <TagBadge
                  key={tag.id}
                  name={tag.name}
                  pattern={tag.pattern}
                  active={cardTagIds.has(tag.id)}
                  onClick={canWrite ? () => toggleTag(tag.id) : undefined}
                />
              ))}
              {canWrite && (
                <>
                  {showNewTag ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={newTagName}
                        onChange={(e) => setNewTagName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleCreateTag()
                          if (e.key === 'Escape') setShowNewTag(false)
                        }}
                        placeholder="Tag name…"
                        autoFocus
                        className="w-28 rounded-lg border border-[var(--color-border-strong)] bg-[var(--color-bg)] px-2.5 py-1 text-xs text-[var(--color-fg)] outline-none focus:border-[var(--color-fg-muted)]"
                      />
                      <select
                        value={newTagPattern}
                        onChange={(e) =>
                          setNewTagPattern(e.target.value as TagPattern)
                        }
                        className="rounded-lg border border-[var(--color-border-strong)] bg-[var(--color-bg)] px-2 py-1 text-xs text-[var(--color-fg)] outline-none"
                      >
                        {TAG_PATTERNS.map((p) => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={handleCreateTag}
                        className="rounded-lg bg-[var(--color-fg)] px-2.5 py-1 text-xs font-medium text-[var(--color-bg)]"
                      >
                        Add
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowNewTag(true)}
                      className="rounded-full border border-dashed border-[var(--color-border-strong)] px-2.5 py-1 text-xs text-[var(--color-muted)] hover:text-[var(--color-fg)] hover:border-[var(--color-fg-muted)] transition-colors"
                    >
                      + New tag
                    </button>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Assignees */}
          <div>
            <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-[var(--color-muted)]">
              Assignees
            </label>
            <div className="flex flex-wrap gap-2">
              {members.map((member) => {
                const isAssigned = cardAssigneeIds.has(member.userId)
                return (
                  <button
                    key={member.userId}
                    type="button"
                    disabled={!canWrite}
                    onClick={() => toggleAssignee(member.userId)}
                    className={`flex items-center gap-2 rounded-full border py-1 pl-1 pr-3 transition-colors ${
                      isAssigned
                        ? 'border-[var(--color-fg)] bg-[var(--color-surface-raised)]'
                        : 'border-[var(--color-border)] hover:border-[var(--color-border-strong)]'
                    } ${canWrite ? 'cursor-pointer' : 'cursor-default'}`}
                  >
                    <Avatar
                      userId={member.userId}
                      name={member.userName ?? 'Unknown'}
                      avatarSeed={null}
                      image={member.image}
                      size={24}
                    />
                    <span className="text-xs font-medium text-[var(--color-fg)]">
                      {member.userName ?? 'Unknown'}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={onDelete}
        title="Delete Card"
        message={`Are you sure you want to delete "${card.title}"? This cannot be undone.`}
        confirmLabel="Delete Card"
      />
    </>
  )
}
