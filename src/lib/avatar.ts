import { minidenticon } from 'minidenticons'

/**
 * Avatar URL builder — local deterministic identicons via minidenticons.
 *
 * Avatars are generated locally as SVG data URIs from a seed (usually the
 * user's id, email, or `avatarSeed` override). No external service needed.
 * Custom uploaded PFPs (data URLs) and Klui Hub SSO HTTPS avatar URLs are
 * preserved as-is.
 */

/** Saturation for generated identicons (monochrome-friendly). */
const SATURATION = 65
/** Lightness for generated identicons. */
const LIGHTNESS = 50

/**
 * Build a local deterministic avatar data URI for a given seed.
 *
 * @param seed - Unique string that determines the avatar (user id, email, …).
 * @returns SVG data URI encoding a 5x5 identicon.
 *
 * @example
 *   buildAvatarUrl('user_123')
 *   // 'data:image/svg+xml;utf8,%3Csvg%20viewBox%3D%22...'
 */
export function buildAvatarUrl(seed: string): string {
  const svg = minidenticon(seed, SATURATION, LIGHTNESS)
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
}

/**
 * Resolve the avatar URL for a user.
 *
 * Priority:
 * 1. Custom uploaded PFP (`data:image/...`) — returned as-is.
 * 2. Klui Hub SSO HTTPS avatar URL (`https://.../api/avatar/...`) — returned as-is.
 * 3. Local deterministic minidenticon generated from the seed.
 *
 * @param user - Object with `id`, `email`, `image`, and optional `avatarSeed`.
 */
export function avatarUrlForUser(user: {
  id: string
  email: string
  image?: string | null
  avatarSeed?: string | null
}): string {
  // Custom uploaded PFP or SSO HTTPS avatar — preserve as-is.
  if (user.image) {
    if (user.image.startsWith('data:image/')) return user.image
    if (
      user.image.startsWith('https://') &&
      user.image.includes('/api/avatar/')
    ) {
      return user.image
    }
  }

  const seed = user.avatarSeed ?? user.id ?? user.email
  return buildAvatarUrl(seed)
}
