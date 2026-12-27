/**
 * Safe redirect URL validation.
 *
 * Only same-origin relative paths are allowed: must start with `/` and must
 * NOT start with `//` (protocol-relative URL -> open redirect). No scheme,
 * no `javascript:`, no backslashes.
 */

/**
 * Validate a redirect target. Returns the sanitized path when safe, else
 * the fallback (default `/`).
 *
 * @param target - Raw redirect value from query param / body / state.
 * @param fallback - Used when target is missing or unsafe.
 */
export function safeRedirect(
  target: string | null | undefined,
  fallback = '/',
): string {
  if (!target || typeof target !== 'string') return fallback
  const trimmed = target.trim()
  if (!trimmed.startsWith('/')) return fallback
  if (trimmed.startsWith('//')) return fallback
  if (trimmed.includes('\\')) return fallback
  // Reject control chars and encoded variants that could bypass checks.
  if (/[\x00-\x1f\x7f]/.test(trimmed)) return fallback
  return trimmed
}
