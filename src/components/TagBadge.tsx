/**
 * TagBadge — tag pill with optional accent color and pattern-based
 * border distinction.
 *
 * When `color` is null the badge renders monochrome (the default): patterns
 * distinguish tags via border style alone. When `color` is set, the pill
 * gets a tasteful low-glare tint — translucent background, crisp tinted
 * border, legible tinted text — tuned for both dark and light mode. The
 * `pattern` still controls the border style (solid/dashed/dotted) and the
 * outline variant keeps its lighter, fill-less treatment.
 */

import type { TagPattern, TagColor } from '~/types/kanban'

interface TagBadgeProps {
  name: string
  pattern: TagPattern
  /** Optional accent color — null renders monochrome. */
  color?: TagColor | null
  /** Whether this tag is currently selected/active (for filter bars). */
  active?: boolean
  /** Click handler — renders as button when provided. */
  onClick?: () => void
  /** Small size variant. */
  size?: 'sm' | 'md'
}

/* ---------------------------------------------------------------------------
 * Monochrome pattern styles (used when color is null)
 * ------------------------------------------------------------------------- */

const PATTERN_STYLES: Record<TagPattern, string> = {
  solid: 'border-solid bg-[var(--color-fg)] text-[var(--color-bg)] border-[var(--color-fg)]',
  dashed:
    'border-dashed bg-transparent text-[var(--color-fg)] border-[var(--color-border-strong)]',
  dotted:
    'border-dotted bg-transparent text-[var(--color-fg)] border-[var(--color-border-strong)]',
  outline:
    'border-solid bg-transparent text-[var(--color-fg-muted)] border-[var(--color-border)]',
}

/* ---------------------------------------------------------------------------
 * Colored pill styles (used when color is set)
 *
 * Each color defines four roles: tinted background (solid pattern only),
 * crisp border, lighter border (outline pattern), and legible text. Values
 * are tuned to stay readable in both light and dark mode via Tailwind's
 * dark: variant.
 * ------------------------------------------------------------------------- */

const COLOR_BG: Record<TagColor, string> = {
  red: 'bg-red-500/10 dark:bg-red-400/10',
  orange: 'bg-orange-500/10 dark:bg-orange-400/10',
  amber: 'bg-amber-500/10 dark:bg-amber-400/10',
  emerald: 'bg-emerald-500/10 dark:bg-emerald-400/10',
  teal: 'bg-teal-500/10 dark:bg-teal-400/10',
  sky: 'bg-sky-500/10 dark:bg-sky-400/10',
  indigo: 'bg-indigo-500/10 dark:bg-indigo-400/10',
  violet: 'bg-violet-500/10 dark:bg-violet-400/10',
  pink: 'bg-pink-500/10 dark:bg-pink-400/10',
}

const COLOR_BORDER: Record<TagColor, string> = {
  red: 'border-red-600/30 dark:border-red-400/30',
  orange: 'border-orange-600/30 dark:border-orange-400/30',
  amber: 'border-amber-600/30 dark:border-amber-400/30',
  emerald: 'border-emerald-600/30 dark:border-emerald-400/30',
  teal: 'border-teal-600/30 dark:border-teal-400/30',
  sky: 'border-sky-600/30 dark:border-sky-400/30',
  indigo: 'border-indigo-600/30 dark:border-indigo-400/30',
  violet: 'border-violet-600/30 dark:border-violet-400/30',
  pink: 'border-pink-600/30 dark:border-pink-400/30',
}

const COLOR_BORDER_LIGHT: Record<TagColor, string> = {
  red: 'border-red-600/20 dark:border-red-400/20',
  orange: 'border-orange-600/20 dark:border-orange-400/20',
  amber: 'border-amber-600/20 dark:border-amber-400/20',
  emerald: 'border-emerald-600/20 dark:border-emerald-400/20',
  teal: 'border-teal-600/20 dark:border-teal-400/20',
  sky: 'border-sky-600/20 dark:border-sky-400/20',
  indigo: 'border-indigo-600/20 dark:border-indigo-400/20',
  violet: 'border-violet-600/20 dark:border-violet-400/20',
  pink: 'border-pink-600/20 dark:border-pink-400/20',
}

const COLOR_TEXT: Record<TagColor, string> = {
  red: 'text-red-700 dark:text-red-300',
  orange: 'text-orange-700 dark:text-orange-300',
  amber: 'text-amber-700 dark:text-amber-300',
  emerald: 'text-emerald-700 dark:text-emerald-300',
  teal: 'text-teal-700 dark:text-teal-300',
  sky: 'text-sky-700 dark:text-sky-300',
  indigo: 'text-indigo-700 dark:text-indigo-300',
  violet: 'text-violet-700 dark:text-violet-300',
  pink: 'text-pink-700 dark:text-pink-300',
}

/** Compose the full class string for a colored pill given its pattern. */
function coloredPatternClasses(color: TagColor, pattern: TagPattern): string {
  const text = COLOR_TEXT[color]
  switch (pattern) {
    case 'solid':
      return `border-solid ${COLOR_BG[color]} ${COLOR_BORDER[color]} ${text}`
    case 'dashed':
      return `border-dashed bg-transparent ${COLOR_BORDER[color]} ${text}`
    case 'dotted':
      return `border-dotted bg-transparent ${COLOR_BORDER[color]} ${text}`
    case 'outline':
      return `border-solid bg-transparent ${COLOR_BORDER_LIGHT[color]} ${text}`
  }
}

/**
 * Render a tag badge. Use `onClick` for interactive filter tags.
 * Pass `color` for a tinted pill; omit or pass null for monochrome.
 */
export function TagBadge({
  name,
  pattern,
  color = null,
  active = false,
  onClick,
  size = 'md',
}: TagBadgeProps) {
  const base =
    'inline-flex items-center rounded-full border font-medium whitespace-nowrap transition-colors'
  const sizeCls =
    size === 'sm' ? 'px-2 py-0.5 text-xs' : 'px-2.5 py-1 text-xs'
  const patternCls = color
    ? coloredPatternClasses(color, pattern)
    : PATTERN_STYLES[pattern]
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
