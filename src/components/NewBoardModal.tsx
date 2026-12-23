/**
 * New Board modal — title + description form. On success, navigates
 * straight to the new board's kanban view.
 */

import { useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Modal } from '~/components/Modal'
import { useToast } from '~/components/Toast'
import { createBoard } from '~/lib/api-client'

interface NewBoardModalProps {
  open: boolean
  onClose: () => void
}

/**
 * Modal for creating a new board. Navigates to the board on success.
 */
export function NewBoardModal({ open, onClose }: NewBoardModalProps) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { toast } = useToast()
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [error, setError] = useState<string | null>(null)

  const mutation = useMutation({
    mutationFn: createBoard,
    onSuccess: (board) => {
      queryClient.invalidateQueries({ queryKey: ['boards'] })
      toast('Board created', 'success')
      setTitle('')
      setDescription('')
      setError(null)
      onClose()
      navigate({
        to: '/boards/$ownerSlug/$boardSlug',
        params: {
          ownerSlug: board.ownerSlug,
          boardSlug: board.slug,
        },
      })
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : 'Failed to create board'
      setError(msg)
      toast(msg, 'error')
    },
  })

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    setError(null)
    mutation.mutate({
      title: title.trim(),
      description: description.trim() || undefined,
    })
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New Board"
      footer={
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[var(--color-border-strong)] px-4 py-2 text-sm font-medium text-[var(--color-fg)] hover:bg-[var(--color-surface-raised)] transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="new-board-form"
            disabled={mutation.isPending || !title.trim()}
            className="rounded-lg bg-[var(--color-fg)] px-4 py-2 text-sm font-medium text-[var(--color-bg)] hover:opacity-90 disabled:opacity-50 transition-opacity"
          >
            {mutation.isPending ? 'Creating…' : 'Create Board'}
          </button>
        </div>
      }
    >
      <form id="new-board-form" onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-lg border border-[var(--color-border-strong)] bg-[var(--color-surface-raised)] px-4 py-3 text-sm text-[var(--color-fg)]">
            {error}
          </div>
        )}
        <div>
          <label
            htmlFor="board-title"
            className="mb-1.5 block text-sm font-medium text-[var(--color-fg)]"
          >
            Title
          </label>
          <input
            id="board-title"
            type="text"
            required
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full rounded-lg border border-[var(--color-border-strong)] bg-[var(--color-bg)] px-3.5 py-2.5 text-sm text-[var(--color-fg)] placeholder:text-[var(--color-muted)] outline-none focus:border-[var(--color-fg-muted)] transition-colors"
            placeholder="Product Roadmap"
          />
        </div>
        <div>
          <label
            htmlFor="board-description"
            className="mb-1.5 block text-sm font-medium text-[var(--color-fg)]"
          >
            Description{' '}
            <span className="text-[var(--color-muted)] font-normal">(optional)</span>
          </label>
          <textarea
            id="board-description"
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded-lg border border-[var(--color-border-strong)] bg-[var(--color-bg)] px-3.5 py-2.5 text-sm text-[var(--color-fg)] placeholder:text-[var(--color-muted)] outline-none focus:border-[var(--color-fg-muted)] transition-colors resize-none"
            placeholder="What is this board for?"
          />
        </div>
      </form>
    </Modal>
  )
}
