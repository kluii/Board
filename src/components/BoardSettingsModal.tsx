/**
 * BoardSettingsModal — manage board members, edit board title/description,
 * and delete the board. Owner-only for destructive actions.
 *
 * Tabs: Members (add/remove/change roles) and Settings (title, description, delete).
 */

import { useState, useEffect } from 'react'
import { Trash2, UserPlus, Download } from 'lucide-react'
import type { BoardDTO, BoardMemberDTO, BoardRole } from '~/types/kanban'
import { Modal, ConfirmDialog } from '~/components/Modal'
import { Avatar } from '~/components/Avatar'
import { exportBoard } from '~/lib/api-client'
import { useToast } from '~/components/Toast'

interface BoardSettingsModalProps {
  board: BoardDTO
  members: BoardMemberDTO[]
  currentUserId: string
  currentUserRole: BoardRole
  open: boolean
  onClose: () => void
  onUpdateBoard: (patch: {
    title?: string
    description?: string | null
  }) => void
  onDeleteBoard: () => void
  onAddMember: (email: string, role: BoardRole) => void
  onUpdateMember: (userId: string, role: BoardRole) => void
  onRemoveMember: (userId: string) => void
}

const ROLE_LABELS: Record<BoardRole, string> = {
  owner: 'Owner',
  member: 'Member',
  viewer: 'Viewer',
}

/**
 * Board settings modal with Members and Settings tabs.
 */
export function BoardSettingsModal({
  board,
  members,
  currentUserId,
  currentUserRole,
  open,
  onClose,
  onUpdateBoard,
  onDeleteBoard,
  onAddMember,
  onUpdateMember,
  onRemoveMember,
}: BoardSettingsModalProps) {
  const { toast } = useToast()
  const [tab, setTab] = useState<'members' | 'settings'>('members')
  const [title, setTitle] = useState(board.title)
  const [description, setDescription] = useState(board.description ?? '')
  const [newMemberEmail, setNewMemberEmail] = useState('')
  const [newMemberRole, setNewMemberRole] = useState<BoardRole>('member')
  const [confirmDeleteBoard, setConfirmDeleteBoard] = useState(false)
  const [confirmRemoveUserId, setConfirmRemoveUserId] = useState<string | null>(
    null,
  )
  const [error, setError] = useState<string | null>(null)

  const isOwner = currentUserRole === 'owner'

  useEffect(() => {
    if (open) {
      setTitle(board.title)
      setDescription(board.description ?? '')
      setError(null)
      setTab('members')
    }
  }, [open, board.id])

  const handleSaveSettings = () => {
    const patch: { title?: string; description?: string | null } = {}
    if (title.trim() && title.trim() !== board.title) {
      patch.title = title.trim()
    }
    if (description !== (board.description ?? '')) {
      patch.description = description || null
    }
    if (Object.keys(patch).length > 0) {
      onUpdateBoard(patch)
    }
  }

  const handleAddMember = () => {
    const email = newMemberEmail.trim()
    if (!email) return
    setError(null)
    onAddMember(email, newMemberRole)
    setNewMemberEmail('')
  }

  const handleExport = async () => {
    try {
      await exportBoard(board.id)
      toast('Board exported', 'success')
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Export failed', 'error')
    }
  }

  const memberToRemove = confirmRemoveUserId
    ? members.find((m) => m.userId === confirmRemoveUserId)
    : null

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title="Board Settings"
        maxWidth="max-w-xl"
      >
        {/* Tabs */}
        <div className="mb-6 flex gap-1 rounded-lg border border-[var(--color-border)] p-1">
          <button
            type="button"
            onClick={() => setTab('members')}
            className={`flex-1 rounded-md px-4 py-2 text-sm font-medium transition-colors ${
              tab === 'members'
                ? 'bg-[var(--color-fg)] text-[var(--color-bg)]'
                : 'text-[var(--color-muted)] hover:text-[var(--color-fg)]'
            }`}
          >
            Members
          </button>
          <button
            type="button"
            onClick={() => setTab('settings')}
            className={`flex-1 rounded-md px-4 py-2 text-sm font-medium transition-colors ${
              tab === 'settings'
                ? 'bg-[var(--color-fg)] text-[var(--color-bg)]'
                : 'text-[var(--color-muted)] hover:text-[var(--color-fg)]'
            }`}
          >
            Settings
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-lg border border-[var(--color-border-strong)] bg-[var(--color-surface-raised)] px-4 py-3 text-sm text-[var(--color-fg)]">
            {error}
          </div>
        )}

        {/* Members tab */}
        {tab === 'members' && (
          <div className="space-y-4">
            {/* Add member form (owner only) */}
            {isOwner && (
              <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] p-4">
                <p className="mb-3 text-sm font-medium text-[var(--color-fg-muted)]">
                  Add Member
                </p>
                <div className="flex gap-2">
                  <input
                    type="email"
                    value={newMemberEmail}
                    onChange={(e) => setNewMemberEmail(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleAddMember()
                    }}
                    placeholder="email@example.com"
                    className="flex-1 rounded-lg border border-[var(--color-border-strong)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-fg)] placeholder:text-[var(--color-muted)] outline-none focus:border-[var(--color-fg-muted)]"
                  />
                  <select
                    value={newMemberRole}
                    onChange={(e) =>
                      setNewMemberRole(e.target.value as BoardRole)
                    }
                    className="rounded-lg border border-[var(--color-border-strong)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-fg)] outline-none"
                  >
                    <option value="member">Member</option>
                    <option value="viewer">Viewer</option>
                    <option value="owner">Owner</option>
                  </select>
                  <button
                    type="button"
                    onClick={handleAddMember}
                    disabled={!newMemberEmail.trim()}
                    className="flex items-center gap-1.5 rounded-lg bg-[var(--color-fg)] px-3 py-2 text-sm font-medium text-[var(--color-bg)] hover:opacity-90 disabled:opacity-50 transition-opacity"
                  >
                    <UserPlus size={15} />
                    Add
                  </button>
                </div>
              </div>
            )}

            {/* Member list */}
            <div className="space-y-2">
              {members.map((member) => {
                const isSelf = member.userId === currentUserId
                return (
                  <div
                    key={member.userId}
                    className="flex items-center justify-between rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] px-4 py-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar
                        userId={member.userId}
                        name={member.userName ?? 'Unknown'}
                        avatarSeed={null}
                        image={member.image}
                        size={32}
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-[var(--color-fg)]">
                          {member.userName ?? 'Unknown'}
                          {isSelf && (
                            <span className="ml-1.5 text-xs text-[var(--color-muted)]">
                              (you)
                            </span>
                          )}
                        </p>
                        <p className="truncate text-xs text-[var(--color-muted)]">
                          {member.userEmail}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {isOwner && !isSelf ? (
                        <>
                          <select
                            value={member.role}
                            onChange={(e) =>
                              onUpdateMember(
                                member.userId,
                                e.target.value as BoardRole,
                              )
                            }
                            className="rounded-lg border border-[var(--color-border-strong)] bg-[var(--color-surface)] px-2.5 py-1.5 text-xs text-[var(--color-fg)] outline-none"
                          >
                            <option value="owner">Owner</option>
                            <option value="member">Member</option>
                            <option value="viewer">Viewer</option>
                          </select>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmRemoveUserId(member.userId)
                            }
                            className="rounded-lg p-1.5 text-red-600 hover:bg-red-600/10 dark:text-red-500 dark:hover:bg-red-500/10 transition-colors"
                            aria-label={`Remove ${member.userName}`}
                          >
                            <Trash2 size={15} />
                          </button>
                        </>
                      ) : (
                        <span className="rounded-full border border-[var(--color-border-strong)] px-2.5 py-1 text-xs font-medium text-[var(--color-fg-muted)]">
                          {ROLE_LABELS[member.role]}
                        </span>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* Settings tab */}
        {tab === 'settings' && (
          <div className="space-y-6">
            <div>
              <label
                htmlFor="settings-title"
                className="mb-1.5 block text-sm font-medium text-[var(--color-fg-muted)]"
              >
                Board Title
              </label>
              <input
                id="settings-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                disabled={!isOwner}
                className="w-full rounded-lg border border-[var(--color-border-strong)] bg-[var(--color-bg)] px-3.5 py-2.5 text-sm text-[var(--color-fg)] outline-none focus:border-[var(--color-fg-muted)] disabled:opacity-60 transition-colors"
              />
            </div>

            <div>
              <label
                htmlFor="settings-description"
                className="mb-1.5 block text-sm font-medium text-[var(--color-fg-muted)]"
              >
                Description
              </label>
              <textarea
                id="settings-description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                disabled={!isOwner}
                rows={3}
                className="w-full rounded-lg border border-[var(--color-border-strong)] bg-[var(--color-bg)] px-3.5 py-2.5 text-sm text-[var(--color-fg)] outline-none focus:border-[var(--color-fg-muted)] disabled:opacity-60 transition-colors resize-none"
              />
            </div>

            {isOwner && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleSaveSettings}
                  className="rounded-lg bg-[var(--color-fg)] px-4 py-2 text-sm font-medium text-[var(--color-bg)] hover:opacity-90 transition-opacity"
                >
                  Save Changes
                </button>
              </div>
            )}

            {/* Export */}
            <div className="rounded-lg border border-[var(--color-border)] p-4">
              <p className="mb-3 text-sm font-medium text-[var(--color-fg-muted)]">
                Export
              </p>
              <button
                type="button"
                onClick={handleExport}
                className="flex items-center gap-2 rounded-lg border border-[var(--color-border-strong)] px-4 py-2 text-sm font-medium text-[var(--color-fg)] hover:bg-[var(--color-surface-raised)] transition-colors"
              >
                <Download size={15} />
                Export JSON
              </button>
            </div>

            {/* Danger zone */}
            {isOwner && (
              <div className="rounded-lg border border-red-600/30 p-4">
                <p className="mb-3 text-sm font-medium text-red-600 dark:text-red-500">
                  Danger Zone
                </p>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteBoard(true)}
                  className="flex items-center gap-2 rounded-lg border border-red-600/50 px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-600 hover:text-white hover:border-red-600 dark:text-red-500 dark:border-red-500/50 dark:hover:bg-red-600 dark:hover:text-white dark:hover:border-red-600 transition-colors"
                >
                  <Trash2 size={15} />
                  Delete Board
                </button>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Delete board confirmation */}
      <ConfirmDialog
        open={confirmDeleteBoard}
        onClose={() => setConfirmDeleteBoard(false)}
        onConfirm={onDeleteBoard}
        title="Delete Board"
        message={`Are you sure you want to delete "${board.title}"? All columns, cards, and tags will be permanently removed. This cannot be undone.`}
        confirmLabel="Delete Board"
      />

      {/* Remove member confirmation */}
      <ConfirmDialog
        open={!!confirmRemoveUserId}
        onClose={() => setConfirmRemoveUserId(null)}
        onConfirm={() => {
          if (confirmRemoveUserId) {
            onRemoveMember(confirmRemoveUserId)
          }
        }}
        title="Remove Member"
        message={`Remove ${memberToRemove?.userName ?? 'this member'} from the board? They will lose access immediately.`}
        confirmLabel="Remove"
      />
    </>
  )
}
