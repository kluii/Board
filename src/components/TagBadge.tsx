/**
 * TagBadge — monochrome tag pill with pattern-based visual distinction.
 *
 * Since the palette has no accent colors, tags are distinguished by border
 * style: `solid`, `dashed`, `dotted`, or `outline` (no fill).
 */

import type { TagPattern } from '~/types/kanban'

interface TagBadgeProps {
  name: string
  pattern: TagPattern
  /** Whether this tag is currently selected/active (for filter bars). */
  active?: boolean
  /** Click handler — renders as button when provided. */
  onClick?: () => void
  /** Small size variant. */
  size?: 'sm' | 'md'
}

const PATTERN_STYLES: Record<TagPattern, string> = {
  solid: 'border-solid bg-[var(--color-fg)] text-[var(--color-bg)] border-[var(--color-fg)]',
  dashed:
    'border-dashed bg-transparent text-[var(--color-fg)] border-[var(--color-border-strong)]',
  dotted:
    'border-dotted bg-transparent text-[var(--color-fg)] border-[var(--color-border-strong)]',
  outline:
    'border-solid bg-transparent text-[var(--color-fg-muted)] border-[var(--color-border)]',
}

/**
 * Render a monochrome tag badge. Use `onClick` for interactive filter tags.
 */
export function TagBadge({
  name,
  pattern,
  active = false,
  onClick,
  size = 'md',
}: TagBadgeProps) {
  const base =
    'inline-flex items-center rounded-full border font-medium whitespace-nowrap transition-colors'
  const sizeCls =
    size === 'sm' ? 'px-2 py-0.5 text-xs' : 'px-2.5 py-1 text-xs'
  const patternCls = PATTERN_STYLES[pattern]
  const activeCls = active
    ? 'ring-2 ring-[var(--color-ring)] ring-offset-1 ring-offset-[var(--color-bg)]'
    : ''

  const cls = `${base} ${sizeCls} ${patternCls} ${activeCls}`

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`${cls} cursor-pointer hover:opacity-80`}
      >
        {name}
      </button>
    )
  }

  return <span className={cls}>{name}</span>
}
