/**
 * ActivitySidebar — collapsible right-hand changelog panel for a board.
 *
 * Groups activity entries by day (Today / Yesterday / formatted date) and
 * renders a vertical timeline with monochrome milestone nodes. Destructive
 * actions (deletions) get a red dot. MCP-originated actions carry a subtle
 * monospace badge.
 */

import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { X } from 'lucide-react'
import type { BoardActivityDTO } from '~/types/kanban'
import { listBoardActivities } from '~/lib/api-client'
import { Avatar } from '~/components/Avatar'

interface ActivitySidebarProps {
  boardId: string
  open: boolean
  onClose: () => void
}

/** Actions considered destructive — rendered with a red timeline node. */
const DESTRUCTIVE_ACTIONS = new Set([
  'board.deleted',
  'column.deleted',
  'card.deleted',
  'tag.deleted',
  'member.removed',
])

/** Format a date as a day-group label. */
function dayLabel(iso: string): string {
  const date = new Date(iso)
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const thatDay = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  const diffMs = today.getTime() - thatDay.getTime()
  const diffDays = Math.round(diffMs / 86400000)

  if (diffDays === 0) return 'Today'
  if (diffDays === 1) return 'Yesterday'
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

/** Format a timestamp as compact HH:MM. */
function timeLabel(iso: string): string {
  const date = new Date(iso)
  return date.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

/** Group activities by day label, preserving chronological order within groups. */
function groupByDay(
  activities: BoardActivityDTO[],
): Array<{ label: string; entries: BoardActivityDTO[] }> {
  const groups: Array<{ label: string; entries: BoardActivityDTO[] }> = []
  let currentLabel: string | null = null
  for (const activity of activities) {
    const label = dayLabel(activity.createdAt)
    if (label !== currentLabel) {
      groups.push({ label, entries: [] })
      currentLabel = label
    }
    groups[groups.length - 1].entries.push(activity)
  }
  return groups
}

export function ActivitySidebar({ boardId, open, onClose }: ActivitySidebarProps) {
  const { data: activities, isLoading } = useQuery({
    queryKey: ['board-activity', boardId],
    queryFn: () => listBoardActivities(boardId),
    enabled: open && !!boardId,
  })

  const groups = useMemo(
    () => groupByDay(activities ?? []),
    [activities],
  )

  if (!open) return null

  return (
    <>
      {/* Overlay on narrow screens */}
      <div
        className="fixed inset-0 z-30 bg-black/20 lg:hidden"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className="fixed inset-y-0 right-0 z-40 flex w-80 shrink-0 flex-col border-l border-[var(--color-border)] bg-[var(--color-surface)] lg:static lg:z-auto lg:h-full lg:w-96">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--color-border)] px-4 py-3">
          <h2 className="text-sm font-semibold text-[var(--color-fg)]">
            Activity
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-[var(--color-muted)] hover:bg-[var(--color-surface-raised)] hover:text-[var(--color-fg)] transition-colors"
            aria-label="Close activity panel"
          >
            <X size={16} />
          </button>
        </div>

        {/* Timeline */}
        <div className="flex-1 overflow-y-auto px-4 py-4">
          {isLoading ? (
            <div className="flex items-center justify-center py-12">
              <div className="h-6 w-6 animate-spin rounded-full border-2 border-[var(--color-border-strong)] border-t-[var(--color-fg)]" />
            </div>
          ) : groups.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <p className="text-sm text-[var(--color-muted)]">
                No activity yet
              </p>
              <p className="mt-1 text-xs text-[var(--color-muted)]">
                Changes to this board will appear here
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {groups.map((group) => (
                <div key={group.label}>
                  <h3 className="mb-3 text-xs font-medium text-[var(--color-muted)]">
                    {group.label}
                  </h3>
                  <div className="relative space-y-4 before:absolute before:bottom-2 before:left-[5px] before:top-2 before:w-px before:bg-[var(--color-border)]">
                    {group.entries.map((activity) => {
                      const isDestructive = DESTRUCTIVE_ACTIONS.has(activity.action)
                      return (
                        <div
                          key={activity.id}
                          className="relative flex gap-3 pl-6"
                        >
                          {/* Timeline node */}
                          <span
                            className={`absolute left-0 top-1.5 h-[11px] w-[11px] rounded-full border-2 ${
                              isDestructive
                                ? 'border-red-500 bg-red-500/20'
                                : 'border-[var(--color-border-strong)] bg-[var(--color-surface)]'
                            }`}
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-sm text-[var(--color-fg)] leading-snug">
                              {activity.summary}
                            </p>
                            <div className="mt-1 flex items-center gap-2 flex-wrap">
                              <span className="text-xs tabular-nums text-[var(--color-muted)]">
                                {timeLabel(activity.createdAt)}
                              </span>
                              {activity.actor && (
                                <>
                                  <span className="text-[var(--color-border)]">·</span>
                                  <span className="flex items-center gap-1.5">
                                    <Avatar
                                      userId={activity.actor.id}
                                      name={activity.actor.name}
                                      avatarSeed={activity.actor.avatarSeed}
                                      image={activity.actor.image}
                                      size={16}
                                    />
                                    <span className="text-xs text-[var(--color-muted)]">
                                      {activity.actor.name}
                                    </span>
                                  </span>
                                </>
                              )}
                              {activity.viaMcp && (
                                <span className="rounded border border-[var(--color-border)] px-1 py-0.5 font-mono text-[10px] text-[var(--color-muted)]">
                                  MCP
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </aside>
    </>
  )
}
