/**
 * KluiLogo — official Klui typographic wordmark.
 *
 * Renders the crisp SVG logo: `#FBFBFC` (white) in dark mode,
 * `#0C0C0C` (near-black) in light mode. An optional `Board` suffix
 * can be appended in the surrounding text color.
 */

interface KluiLogoProps {
  /** Height in pixels. Width scales proportionally (202:123 ratio). */
  height?: number
  /** Append a subtle "Board" suffix next to the wordmark. */
  showBoardSuffix?: boolean
  /** Additional CSS classes on the wrapper. */
  className?: string
}

export function KluiLogo({
  height = 28,
  showBoardSuffix = false,
  className = '',
}: KluiLogoProps) {
  const width = Math.round((202 / 123) * height)

  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      {/* Dark-mode logo (white text) — hidden in light mode */}
      <img
        src="/logos/klui-white.svg"
        alt="Klui"
        width={width}
        height={height}
        className="hidden dark:block shrink-0"
        style={{ width, height }}
      />
      {/* Light-mode logo (dark text) — hidden in dark mode */}
      <img
        src="/logos/klui-dark.svg"
        alt="Klui"
        width={width}
        height={height}
        className="block dark:hidden shrink-0"
        style={{ width, height }}
      />
      {showBoardSuffix && (
        <span className="text-sm font-semibold text-[var(--color-fg-muted)] select-none">
          Board
        </span>
      )}
    </span>
  )
}
