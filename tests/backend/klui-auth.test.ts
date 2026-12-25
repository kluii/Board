import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import {
  KLUI_AUTH_PROVIDER_ID,
  KLUI_AUTH_SCOPES,
  normalizeIssuer,
  getKluiAuthConfig,
  isKluiAuthEnabled,
  buildDiscoveryUrl,
  isKluiAuthAvatarUrl,
  mapKluiAuthProfile,
  buildEndSessionUrl,
  type KluiAuthProfile,
} from '~/lib/klui-auth'

// ---------------------------------------------------------------------------
// Env helpers — save/restore process.env around each test.
// ---------------------------------------------------------------------------

const ORIGINAL_ENV = { ...process.env }

function setEnv(vars: Record<string, string | undefined>) {
  for (const key of [
    'KLUI_AUTH_ISSUER',
    'KLUI_AUTH_CLIENT_ID',
    'KLUI_AUTH_CLIENT_SECRET',
  ]) {
    delete process.env[key]
  }
  for (const [key, value] of Object.entries(vars)) {
    if (value !== undefined) {
      process.env[key] = value
    }
  }
}

beforeEach(() => {
  setEnv({})
})

afterEach(() => {
  process.env = { ...ORIGINAL_ENV }
})

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

describe('constants', () => {
  it('provider id is "klui"', () => {
    expect(KLUI_AUTH_PROVIDER_ID).toBe('klui')
  })

  it('scopes are openid, profile, email', () => {
    expect(KLUI_AUTH_SCOPES).toEqual(['openid', 'profile', 'email'])
  })
})

// ---------------------------------------------------------------------------
// normalizeIssuer
// ---------------------------------------------------------------------------

describe('normalizeIssuer', () => {
  it('strips single trailing slash', () => {
    expect(normalizeIssuer('https://auth.klui.fr/')).toBe(
      'https://auth.klui.fr',
    )
  })

  it('strips multiple trailing slashes', () => {
    expect(normalizeIssuer('https://auth.klui.fr///')).toBe(
      'https://auth.klui.fr',
    )
  })

  it('leaves issuer without trailing slash unchanged', () => {
    expect(normalizeIssuer('https://auth.klui.fr')).toBe(
      'https://auth.klui.fr',
    )
  })
})

// ---------------------------------------------------------------------------
// getKluiAuthConfig / isKluiAuthEnabled — env detection
// ---------------------------------------------------------------------------

describe('getKluiAuthConfig', () => {
  it('returns null when all three vars are missing', () => {
    expect(getKluiAuthConfig()).toBeNull()
  })

  it('returns null when only issuer is set', () => {
    setEnv({ KLUI_AUTH_ISSUER: 'https://auth.klui.fr' })
    expect(getKluiAuthConfig()).toBeNull()
  })

  it('returns null when issuer and clientId are set but secret is missing', () => {
    setEnv({
      KLUI_AUTH_ISSUER: 'https://auth.klui.fr',
      KLUI_AUTH_CLIENT_ID: 'my-client-id',
    })
    expect(getKluiAuthConfig()).toBeNull()
  })

  it('returns null when any var is empty string', () => {
    setEnv({
      KLUI_AUTH_ISSUER: 'https://auth.klui.fr',
      KLUI_AUTH_CLIENT_ID: '',
      KLUI_AUTH_CLIENT_SECRET: 'my-secret',
    })
    expect(getKluiAuthConfig()).toBeNull()
  })

  it('returns null when any var is whitespace-only', () => {
    setEnv({
      KLUI_AUTH_ISSUER: 'https://auth.klui.fr',
      KLUI_AUTH_CLIENT_ID: 'my-client-id',
      KLUI_AUTH_CLIENT_SECRET: '   ',
    })
    expect(getKluiAuthConfig()).toBeNull()
  })

  it('returns config when all three vars are non-empty', () => {
    setEnv({
      KLUI_AUTH_ISSUER: 'https://auth.klui.fr',
      KLUI_AUTH_CLIENT_ID: 'my-client-id',
      KLUI_AUTH_CLIENT_SECRET: 'my-secret',
    })
    expect(getKluiAuthConfig()).toEqual({
      issuer: 'https://auth.klui.fr',
      clientId: 'my-client-id',
      clientSecret: 'my-secret',
    })
  })

  it('normalizes trailing slash from issuer', () => {
    setEnv({
      KLUI_AUTH_ISSUER: 'https://auth.klui.fr/',
      KLUI_AUTH_CLIENT_ID: 'my-client-id',
      KLUI_AUTH_CLIENT_SECRET: 'my-secret',
    })
    expect(getKluiAuthConfig()?.issuer).toBe('https://auth.klui.fr')
  })

  it('trims whitespace from all values', () => {
    setEnv({
      KLUI_AUTH_ISSUER: '  https://auth.klui.fr  ',
      KLUI_AUTH_CLIENT_ID: '  my-client-id  ',
      KLUI_AUTH_CLIENT_SECRET: '  my-secret  ',
    })
    expect(getKluiAuthConfig()).toEqual({
      issuer: 'https://auth.klui.fr',
      clientId: 'my-client-id',
      clientSecret: 'my-secret',
    })
  })
})

describe('isKluiAuthEnabled', () => {
  it('returns false when no vars are set', () => {
    expect(isKluiAuthEnabled()).toBe(false)
  })

  it('returns false when only some vars are set', () => {
    setEnv({
      KLUI_AUTH_ISSUER: 'https://auth.klui.fr',
      KLUI_AUTH_CLIENT_ID: 'my-client-id',
    })
    expect(isKluiAuthEnabled()).toBe(false)
  })

  it('returns true when all three vars are set', () => {
    setEnv({
      KLUI_AUTH_ISSUER: 'https://auth.klui.fr',
      KLUI_AUTH_CLIENT_ID: 'my-client-id',
      KLUI_AUTH_CLIENT_SECRET: 'my-secret',
    })
    expect(isKluiAuthEnabled()).toBe(true)
  })
})

// ---------------------------------------------------------------------------
// buildDiscoveryUrl
// ---------------------------------------------------------------------------

describe('buildDiscoveryUrl', () => {
  it('appends well-known path to issuer', () => {
    expect(buildDiscoveryUrl('https://auth.klui.fr')).toBe(
      'https://auth.klui.fr/.well-known/openid-configuration',
    )
  })

  it('strips trailing slash before appending', () => {
    expect(buildDiscoveryUrl('https://auth.klui.fr/')).toBe(
      'https://auth.klui.fr/.well-known/openid-configuration',
    )
  })
})

// ---------------------------------------------------------------------------
// mapKluiAuthProfile
// ---------------------------------------------------------------------------

describe('mapKluiAuthProfile', () => {
  const issuer = 'https://auth.klui.fr'

  it('maps all standard fields when present', () => {
    const profile: KluiAuthProfile = {
      sub: 'user-123',
      name: 'Ada Lovelace',
      email: 'ada@example.com',
      email_verified: true,
      picture: 'https://auth.klui.fr/avatar.png',
    }
    expect(mapKluiAuthProfile(profile, issuer)).toEqual({
      name: 'Ada Lovelace',
      email: 'ada@example.com',
      emailVerified: true,
      image: 'https://auth.klui.fr/avatar.png',
    })
  })

  it('falls back to stable avatar URL from sub when picture is missing', () => {
    const profile: KluiAuthProfile = {
      sub: 'user-123',
      name: 'Ada Lovelace',
      email: 'ada@example.com',
      email_verified: true,
    }
    expect(mapKluiAuthProfile(profile, issuer).image).toBe(
      'https://auth.klui.fr/api/avatar/user-123',
    )
  })

  it('falls back to stable avatar URL when picture is empty string', () => {
    const profile: KluiAuthProfile = {
      sub: 'user-123',
      picture: '',
    }
    expect(mapKluiAuthProfile(profile, issuer).image).toBe(
      'https://auth.klui.fr/api/avatar/user-123',
    )
  })

  it('normalizes issuer trailing slash in avatar fallback', () => {
    const profile: KluiAuthProfile = { sub: 'user-123' }
    expect(mapKluiAuthProfile(profile, 'https://auth.klui.fr/').image).toBe(
      'https://auth.klui.fr/api/avatar/user-123',
    )
  })

  it('sets emailVerified to false when email_verified is missing', () => {
    const profile: KluiAuthProfile = {
      sub: 'user-123',
      email: 'ada@example.com',
    }
    expect(mapKluiAuthProfile(profile, issuer).emailVerified).toBe(false)
  })

  it('sets email to null when email is missing', () => {
    const profile: KluiAuthProfile = { sub: 'user-123' }
    expect(mapKluiAuthProfile(profile, issuer).email).toBeNull()
  })

  it('leaves image undefined when sub is missing and no picture', () => {
    const profile: KluiAuthProfile = { sub: '' }
    expect(mapKluiAuthProfile(profile, issuer).image).toBeUndefined()
  })

  it('produces stable avatar across calls with same sub', () => {
    const profile: KluiAuthProfile = { sub: 'user-abc' }
    const first = mapKluiAuthProfile(profile, issuer).image
    const second = mapKluiAuthProfile(profile, issuer).image
    expect(first).toBe(second)
    expect(first).toBe('https://auth.klui.fr/api/avatar/user-abc')
  })
})

// ---------------------------------------------------------------------------
// isKluiAuthAvatarUrl
// ---------------------------------------------------------------------------

describe('isKluiAuthAvatarUrl', () => {
  const issuer = 'https://auth.klui.fr'

  it('returns true for Klui Auth avatar URLs', () => {
    expect(
      isKluiAuthAvatarUrl('https://auth.klui.fr/api/avatar/user-123', issuer),
    ).toBe(true)
  })

  it('returns true when issuer has trailing slash', () => {
    expect(
      isKluiAuthAvatarUrl(
        'https://auth.klui.fr/api/avatar/user-123',
        'https://auth.klui.fr/',
      ),
    ).toBe(true)
  })

  it('returns false for other HTTPS URLs', () => {
    expect(
      isKluiAuthAvatarUrl('https://evil.com/api/avatar/user-123', issuer),
    ).toBe(false)
  })

  it('returns false for data URLs', () => {
    expect(
      isKluiAuthAvatarUrl('data:image/png;base64,iVBO...', issuer),
    ).toBe(false)
  })

  it('returns false for other paths on the same issuer', () => {
    expect(
      isKluiAuthAvatarUrl('https://auth.klui.fr/api/other/user-123', issuer),
    ).toBe(false)
  })

  it('returns false for issuer root without avatar path', () => {
    expect(isKluiAuthAvatarUrl('https://auth.klui.fr/', issuer)).toBe(false)
  })
})

// ---------------------------------------------------------------------------
// buildEndSessionUrl
// ---------------------------------------------------------------------------

describe('buildEndSessionUrl', () => {
  it('builds end-session URL with encoded redirect uri', () => {
    const url = buildEndSessionUrl(
      'https://auth.klui.fr',
      'https://board.klui.fr/login',
    )
    expect(url).toBe(
      'https://auth.klui.fr/api/auth/oauth2/end-session?post_logout_redirect_uri=' +
        encodeURIComponent('https://board.klui.fr/login'),
    )
  })

  it('strips trailing slash from issuer', () => {
    const url = buildEndSessionUrl(
      'https://auth.klui.fr/',
      'https://board.klui.fr/login',
    )
    expect(url).toBe(
      'https://auth.klui.fr/api/auth/oauth2/end-session?post_logout_redirect_uri=' +
        encodeURIComponent('https://board.klui.fr/login'),
    )
  })

  it('encodes special characters in redirect uri', () => {
    const url = buildEndSessionUrl(
      'https://auth.klui.fr',
      'http://localhost:3000/login?foo=bar&baz=qux',
    )
    expect(url).toContain(
      'post_logout_redirect_uri=' +
        encodeURIComponent('http://localhost:3000/login?foo=bar&baz=qux'),
    )
  })

  it('uses the /api/auth/oauth2/end-session path', () => {
    const url = buildEndSessionUrl('https://auth.klui.fr', 'http://localhost:3000/login')
    expect(url).toContain('/api/auth/oauth2/end-session')
  })
})
