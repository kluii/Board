/**
 * Slug utilities for human-readable URLs.
 *
 * `slugify` converts arbitrary display text (user names, board titles) into
 * URL-safe slugs: lowercase, diacritics stripped, non-alphanumeric runs
 * collapsed to single hyphens, capped at 64 chars.
 *
 * `uniqueSlug` resolves collisions by appending numeric suffixes (-2, -3, ...)
 * until an unused candidate is found.
 */

/** Maximum slug length, matching the DB backfill cap. */
const MAX_SLUG_LENGTH = 64

/**
 * Convert arbitrary text into a URL-safe slug.
 *
 * @param input - Raw display text (e.g. "Klui Roadmap V1").
 * @param fallback - Used when the result is empty. Defaults to 'item'.
 * @returns A lowercase slug safe for URLs, at most 64 chars.
 *
 * @example
 *   slugify('Klui Roadmap V1')   // 'klui-roadmap-v1'
 *   slugify('Déjà Vu')           // 'deja-vu'
 *   slugify('!!!')               // 'item'
 *   slugify('!!!', 'user')       // 'user'
 */
export function slugify(input: string, fallback?: string): string {
  const slug = input
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_SLUG_LENGTH)

  return slug || (fallback ?? 'item')
}

/**
 * Find an unused slug by appending numeric suffixes on collision.
 *
 * @param base - The desired slug (already slugified).
 * @param exists - Async predicate returning true when a candidate is taken.
 * @returns The base slug, or `${base}-2`, `${base}-3`, ... when taken.
 *
 * @example
 *   uniqueSlug('roadmap', async (s) => s === 'roadmap')
 *   // returns 'roadmap-2'
 */
export async function uniqueSlug(
  base: string,
  exists: (candidate: string) => Promise<boolean>,
): Promise<string> {
  if (!(await exists(base))) return base
  for (let i = 2; ; i++) {
    const candidate = `${base}-${i}`
    if (!(await exists(candidate))) return candidate
  }
}
