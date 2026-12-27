/**
 * BoardSettingsModal — manage board members, edit board title/description,
 * and delete the board. Owner-only for destructive actions.
 *
 * Tabs: Members (add/remove/change roles) and Settings (title, description, delete).
 */

import { useState, useEffect } from 'react'
import { Trash2, UserPlus, Download, Link2, Copy, Check, RefreshCw } from 'lucide-react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type {
  BoardDTO,
  BoardMemberDTO,
  BoardRole,
  BoardInviteDTO,
  InviteRole,
  InviteExpiration,
} from '~/types/kanban'
import { Modal, ConfirmDialog } from '~/components/Modal'
import { Avatar } from '~/components/Avatar'
import {
  exportBoard,
  getBoardInvite,
  createBoardInvite,
  revokeBoardInvite,
} from '~/lib/api-client'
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
  const queryClient = useQueryClient()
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

  // Invite link state (owner only)
  const [inviteRole, setInviteRole] = useState<InviteRole>('member')
  const [inviteExpires, setInviteExpires] = useState<InviteExpiration>('7d')
  const [inviteMaxUses, setInviteMaxUses] = useState<string>('')
  const [copied, setCopied] = useState(false)
  const [inviteLoading, setInviteLoading] = useState(false)

  const isOwner = currentUserRole === 'owner'

  const inviteQueryKey = ['board-invite', board.id]
  const { data: invite } = useQuery({
    queryKey: inviteQueryKey,
    queryFn: () => getBoardInvite(board.id),
    enabled: open && isOwner,
  })

  useEffect(() => {
    if (open) {
      setTitle(board.title)
      setDescription(board.description ?? '')
      setError(null)
      setTab('members')
      setCopied(false)
    }
  }, [open, board.id])

  const handleCreateInvite = async () => {
    setInviteLoading(true)
    setError(null)
    try {
      const maxUses = inviteMaxUses.trim()
        ? parseInt(inviteMaxUses.trim(), 10)
        : null
      await createBoardInvite(board.id, {
        role: inviteRole,
        expiresIn: inviteExpires,
        maxUses,
      })
      queryClient.invalidateQueries({ queryKey: inviteQueryKey })
      toast('Invite link created', 'success')
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to create invite', 'error')
    } finally {
      setInviteLoading(false)
    }
  }

  const handleRevokeInvite = async () => {
    setInviteLoading(true)
    try {
      await revokeBoardInvite(board.id)
      queryClient.invalidateQueries({ queryKey: inviteQueryKey })
      toast('Invite link revoked', 'success')
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to revoke invite', 'error')
    } finally {
      setInviteLoading(false)
    }
  }

  const handleCopyInvite = async () => {
    if (!invite) return
    const url = `${window.location.origin}/invite/${invite.token}`
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toast('Failed to copy link', 'error')
    }
  }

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
        title="Board settings"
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
                  Add member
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

            {/* Invite link section (owner only) */}
            {isOwner && (
              <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] p-4">
                <p className="mb-3 flex items-center gap-1.5 text-sm font-medium text-[var(--color-fg-muted)]">
                  <Link2 size={14} />
                  Invite link
                </p>

                {invite ? (
                  /* Active invite exists */
                  <div className="space-y-3">
                    <div className="flex gap-2">
                      <input
                        type="text"
                        readOnly
                        value={`${typeof window !== 'undefined' ? window.location.origin : ''}/invite/${invite.token}`}
                        className="flex-1 rounded-lg border border-[var(--color-border-strong)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-fg-muted)] outline-none"
                      />
                      <button
                        type="button"
                        onClick={handleCopyInvite}
                        className="flex items-center gap-1.5 rounded-lg border border-[var(--color-border-strong)] px-3 py-2 text-sm font-medium text-[var(--color-fg)] hover:bg-[var(--color-surface-raised)] transition-colors"
                      >
                        {copied ? <Check size={15} /> : <Copy size={15} />}
                        {copied ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                    <p className="text-xs text-[var(--color-muted)]">
                      Role: {invite.role === 'member' ? 'Member' : 'Viewer'}
                      {' · '}
                      Expires:{' '}
                      {invite.expiresAt
                        ? new Date(invite.expiresAt).toLocaleDateString()
                        : 'Never'}
                      {' · '}
                      Uses: {invite.useCount} /{' '}
                      {invite.maxUses !== null ? invite.maxUses : '∞'}
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={handleCreateInvite}
                        disabled={inviteLoading}
                        className="flex items-center gap-1.5 rounded-lg border border-[var(--color-border-strong)] px-3 py-2 text-sm font-medium text-[var(--color-fg)] hover:bg-[var(--color-surface-raised)] disabled:opacity-50 transition-colors"
                      >
                        <RefreshCw size={14} />
                        Regenerate
                      </button>
                      <button
                        type="button"
                        onClick={handleRevokeInvite}
                        disabled={inviteLoading}
                        className="flex items-center gap-1.5 rounded-lg border border-red-600/50 px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-600 hover:text-white hover:border-red-600 dark:text-red-500 dark:border-red-500/50 dark:hover:bg-red-600 dark:hover:text-white dark:hover:border-red-600 disabled:opacity-50 transition-colors"
                      >
                        <Trash2 size={14} />
                        Revoke
                      </button>
                    </div>
                  </div>
                ) : (
                  /* No active invite — creation form */
                  <div className="space-y-3">
                    <div className="flex gap-2">
                      <select
                        value={inviteRole}
                        onChange={(e) =>
                          setInviteRole(e.target.value as InviteRole)
                        }
                        className="rounded-lg border border-[var(--color-border-strong)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-fg)] outline-none"
                      >
                        <option value="member">Member</option>
                        <option value="viewer">Viewer</option>
                      </select>
                      <select
                        value={inviteExpires}
                        onChange={(e) =>
                          setInviteExpires(e.target.value as InviteExpiration)
                        }
                        className="rounded-lg border border-[var(--color-border-strong)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-fg)] outline-none"
                      >
                        <option value="24h">24 hours</option>
                        <option value="7d">7 days</option>
                        <option value="30d">30 days</option>
                        <option value="never">Never</option>
                      </select>
                      <input
                        type="number"
                        min={1}
                        value={inviteMaxUses}
                        onChange={(e) => setInviteMaxUses(e.target.value)}
                        placeholder="Unlimited"
                        className="w-24 rounded-lg border border-[var(--color-border-strong)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-fg)] placeholder:text-[var(--color-muted)] outline-none focus:border-[var(--color-fg-muted)]"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleCreateInvite}
                      disabled={inviteLoading}
                      className="flex items-center gap-1.5 rounded-lg bg-[var(--color-fg)] px-4 py-2 text-sm font-medium text-[var(--color-bg)] hover:opacity-90 disabled:opacity-50 transition-opacity"
                    >
                      <Link2 size={15} />
                      Create invite link
                    </button>
                  </div>
                )}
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
                Board title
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
                  Save changes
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
                  Danger zone
                </p>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteBoard(true)}
                  className="flex items-center gap-2 rounded-lg border border-red-600/50 px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-600 hover:text-white hover:border-red-600 dark:text-red-500 dark:border-red-500/50 dark:hover:bg-red-600 dark:hover:text-white dark:hover:border-red-600 transition-colors"
                >
                  <Trash2 size={15} />
                  Delete board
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
        title="Delete board"
        message={`Are you sure you want to delete "${board.title}"? All columns, cards, and tags will be permanently removed. This cannot be undone.`}
        confirmLabel="Delete board"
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
        title="Remove member"
        message={`Remove ${memberToRemove?.userName ?? 'this member'} from the board? They will lose access immediately.`}
        confirmLabel="Remove"
      />
    </>
  )
}
