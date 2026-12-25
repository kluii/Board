/**
 * Klui Auth OIDC SSO — shared helpers.
 *
 * Klui Auth SSO is enabled if and only if all three environment variables
 * are non-empty: KLUI_AUTH_ISSUER, KLUI_AUTH_CLIENT_ID, KLUI_AUTH_CLIENT_SECRET.
 *
 * This module is intentionally free of Better Auth imports so it can be unit
 * tested in isolation and reused by both server (auth.ts, /api/config) and
 * client (login, settings, navbar) code.
 */

/** OIDC provider id registered with Better Auth `genericOAuth`. */
export const KLUI_AUTH_PROVIDER_ID = 'klui' as const

/** OIDC scopes requested from Klui Auth. */
export const KLUI_AUTH_SCOPES = ['openid', 'profile', 'email'] as const

/**
 * Raw profile shape returned by Klui Auth's userinfo endpoint / ID token.
 * Uses standard OIDC claim names.
 */
export interface KluiAuthProfile {
  sub: string
  name?: string
  email?: string
  email_verified?: boolean
  picture?: string
  [key: string]: unknown
}

/** Local user fields mapped from a Klui Auth profile. */
export interface KluiAuthMappedUser {
  name?: string
  email?: string | null
  emailVerified?: boolean
  image?: string
  [key: string]: unknown
}

/**
 * Strip trailing slashes from an issuer URL.
 * `https://auth.klui.fr/` → `https://auth.klui.fr`
 */
export function normalizeIssuer(issuer: string): string {
  return issuer.replace(/\/+$/, '')
}

/**
 * Read Klui Auth configuration from the environment.
 * Returns null when any of the three required vars is missing or empty.
 */
export function getKluiAuthConfig(): {
  issuer: string
  clientId: string
  clientSecret: string
} | null {
  const rawIssuer = process.env.KLUI_AUTH_ISSUER?.trim()
  const clientId = process.env.KLUI_AUTH_CLIENT_ID?.trim()
  const clientSecret = process.env.KLUI_AUTH_CLIENT_SECRET?.trim()

  if (!rawIssuer || !clientId || !clientSecret) {
    return null
  }

  return {
    issuer: normalizeIssuer(rawIssuer),
    clientId,
    clientSecret,
  }
}

/** Whether Klui Auth SSO is enabled (all 3 env vars non-empty). */
export function isKluiAuthEnabled(): boolean {
  return getKluiAuthConfig() !== null
}

/**
 * Build the OIDC discovery URL from an issuer.
 * `https://auth.klui.fr` → `https://auth.klui.fr/.well-known/openid-configuration`
 */
export function buildDiscoveryUrl(issuer: string): string {
  return `${normalizeIssuer(issuer)}/.well-known/openid-configuration`
}

/**
 * Map a Klui Auth OIDC profile to local user fields.
 *
 * Avatar fallback: when the provider does not supply `picture`, a stable URL
 * is derived from the issuer and the subject (`sub`) so the avatar remains
 * consistent across logins: `${issuer}/api/avatar/${sub}`.
 */
export function mapKluiAuthProfile(
  profile: KluiAuthProfile,
  issuer: string,
): KluiAuthMappedUser {
  const normalizedIssuer = normalizeIssuer(issuer)
  const sub = String(profile.sub ?? '')

  return {
    name: profile.name,
    email: profile.email ?? null,
    emailVerified: profile.email_verified ?? false,
    image:
      profile.picture ||
      (sub ? `${normalizedIssuer}/api/avatar/${sub}` : undefined),
  }
}

/**
 * Check whether an image URL is a Klui Auth-hosted avatar.
 *
 * Klui Auth serves avatars at `${issuer}/api/avatar/${sub}`. When SSO is
 * enabled these HTTPS URLs must pass through avatar validation untouched —
 * they are not user-uploaded data URLs and must not be stripped or rejected.
 */
export function isKluiAuthAvatarUrl(
  url: string,
  issuer: string,
): boolean {
  const normalizedIssuer = normalizeIssuer(issuer)
  return url.startsWith(`${normalizedIssuer}/api/avatar/`)
}

/**
 * Build the Klui Auth end-session (logout) URL.
 *
 * Klui Auth is a Better Auth instance whose OAuth provider plugin exposes
 * the OIDC end-session endpoint at `/api/auth/oauth2/end-session`.
 *
 * After local sign-out, the browser is redirected here so the SSO session at
 * Klui Auth is also terminated, then sent back to `postLogoutRedirectUri`.
 */
export function buildEndSessionUrl(
  issuer: string,
  postLogoutRedirectUri: string,
): string {
  const normalizedIssuer = normalizeIssuer(issuer)
  return (
    `${normalizedIssuer}/api/auth/oauth2/end-session` +
    `?post_logout_redirect_uri=${encodeURIComponent(postLogoutRedirectUri)}`
  )
}
