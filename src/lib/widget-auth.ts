/**
 * Klui Hub widget authentication — JWT verification for the read-only
 * `GET /api/v1/widget` endpoint.
 *
 * Klui Hub (server-side widget) calls Board with an EdDSA JWT issued by
 * Klui Auth. The token is verified against Klui Auth's JWKS endpoint
 * (`${issuer}/api/auth/jwks`) with a pinned issuer, audience and algorithm.
 *
 * Widget calls never auto-create users: the verified `sub` must already be
 * linked to a local user through the Better Auth `account` table
 * (provider `klui`), otherwise the caller is treated as unlinked.
 */

import { createRemoteJWKSet, jwtVerify } from 'jose'
import { and, eq } from 'drizzle-orm'
import { db } from '~/db'
import { account } from '~/db/schema'
import { getKluiAuthConfig, KLUI_AUTH_PROVIDER_ID, normalizeIssuer } from './klui-auth'

/** Identity extracted from a verified Klui Hub widget JWT. */
export interface WidgetIdentity {
  sub: string
  email?: string
}

/** Audience required on widget tokens. */
export const WIDGET_AUDIENCE = 'klui-board' as const

/**
 * JWKS clients cached per issuer. `createRemoteJWKSet` fetches and caches
 * keys internally, so reusing one instance per issuer avoids a JWKS HTTP
 * round-trip on every widget call.
 */
const jwksCache = new Map<string, ReturnType<typeof createRemoteJWKSet>>()

function getJwks(issuer: string): ReturnType<typeof createRemoteJWKSet> {
  const key = normalizeIssuer(issuer)
  let jwks = jwksCache.get(key)
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(`${key}/api/auth/jwks`))
    jwksCache.set(key, jwks)
  }
  return jwks
}

/** Drop cached JWKS clients (used by tests between key rotations). */
export function clearWidgetJwksCache(): void {
  jwksCache.clear()
}

/**
 * Verify the `Authorization: Bearer <token>` header of a widget request.
 *
 * @returns The verified identity, or null when SSO is disabled, the header
 *   is missing/malformed, or the token fails verification (bad signature,
 *   wrong issuer/audience/algorithm, expired, missing `sub`).
 */
export async function verifyWidgetToken(
  request: Request,
): Promise<WidgetIdentity | null> {
  const config = getKluiAuthConfig()
  if (!config) return null

  const header = request.headers.get('authorization')
  if (!header || !/^bearer\s+/i.test(header)) return null
  const token = header.replace(/^bearer\s+/i, '').trim()
  if (!token) return null

  try {
    const { payload } = await jwtVerify(token, getJwks(config.issuer), {
      issuer: `${config.issuer}/api/auth`,
      audience: WIDGET_AUDIENCE,
      algorithms: ['EdDSA'],
    })
    if (typeof payload.sub !== 'string' || payload.sub.length === 0) {
      return null
    }
    return {
      sub: payload.sub,
      email: typeof payload.email === 'string' ? payload.email : undefined,
    }
  } catch {
    return null
  }
}

/**
 * Resolve a verified widget identity to a local Board user id through the
 * Better Auth `account` link (provider `klui`, account id = Klui Auth `sub`).
 *
 * @returns The local user id, or null when the Klui Hub account is not
 *   linked to any Board user. Never creates users.
 */
export async function resolveWidgetUserId(
  identity: WidgetIdentity,
): Promise<string | null> {
  const rows = await db
    .select({ userId: account.userId })
    .from(account)
    .where(
      and(
        eq(account.providerId, KLUI_AUTH_PROVIDER_ID),
        eq(account.accountId, identity.sub),
      ),
    )
    .limit(1)
  return rows[0]?.userId ?? null
}
