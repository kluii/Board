import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { exportJWK, generateKeyPair, SignJWT, type JWK } from 'jose'
import {
  clearWidgetJwksCache,
  verifyWidgetToken,
  WIDGET_AUDIENCE,
} from '~/lib/widget-auth'
import {
  formatWidgetPayload,
  unlinkedWidgetPayload,
} from '~/services/widget.service'

// ---------------------------------------------------------------------------
// Env helpers — save/restore process.env around each test.
// ---------------------------------------------------------------------------

const ORIGINAL_ENV = { ...process.env }

const ISSUER = 'https://auth.klui.test'
const JWKS_URL = `${ISSUER}/api/auth/jwks`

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

function enableSso() {
  setEnv({
    KLUI_AUTH_ISSUER: ISSUER,
    KLUI_AUTH_CLIENT_ID: 'test-client-id',
    KLUI_AUTH_CLIENT_SECRET: 'test-client-secret',
  })
}

// ---------------------------------------------------------------------------
// Local EdDSA keypair + stubbed JWKS endpoint.
//
// `createRemoteJWKSet` resolves keys over HTTP via global `fetch`; the stub
// serves the public key at `${ISSUER}/api/auth/jwks` so no network is needed.
// ---------------------------------------------------------------------------

const KID = 'widget-test-key'

let privateKey: CryptoKey
let publicJwk: JWK
let otherPrivateKey: CryptoKey

const originalFetch = globalThis.fetch

beforeAll(async () => {
  const pair = await generateKeyPair('EdDSA')
  privateKey = pair.privateKey
  publicJwk = await exportJWK(pair.publicKey)
  publicJwk.kid = KID
  publicJwk.alg = 'EdDSA'
  publicJwk.use = 'sig'

  const other = await generateKeyPair('EdDSA')
  otherPrivateKey = other.privateKey
})

beforeEach(() => {
  enableSso()
  clearWidgetJwksCache()
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.href
          : input.url
    if (url === JWKS_URL) {
      return new Response(JSON.stringify({ keys: [publicJwk] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }
    return new Response('Not found', { status: 404 })
  }) as typeof fetch
})

afterEach(() => {
  globalThis.fetch = originalFetch
  process.env = { ...ORIGINAL_ENV }
})

// ---------------------------------------------------------------------------
// Token signing helper.
// ---------------------------------------------------------------------------

async function signToken(options: {
  issuer?: string
  audience?: string
  subject?: string
  email?: string
  expiresInSeconds?: number
  key?: CryptoKey
}): Promise<string> {
  const now = Math.floor(Date.now() / 1000)
  const jwt = new SignJWT(
    options.email ? { email: options.email } : {},
  )
    .setProtectedHeader({ alg: 'EdDSA', kid: KID })
    .setIssuer(options.issuer ?? `${ISSUER}/api/auth`)
    .setAudience(options.audience ?? WIDGET_AUDIENCE)
    .setSubject(options.subject ?? 'klui-user-1')
    .setIssuedAt(now)
    .setExpirationTime(now + (options.expiresInSeconds ?? 300))
  return jwt.sign(options.key ?? privateKey)
}

function widgetRequest(token?: string, scheme = 'Bearer'): Request {
  return new Request('https://board.test/api/v1/widget', {
    headers: token ? { authorization: `${scheme} ${token}` } : {},
  })
}

// ---------------------------------------------------------------------------
// verifyWidgetToken
// ---------------------------------------------------------------------------

describe('verifyWidgetToken', () => {
  it('accepts a valid EdDSA token and extracts sub + email', async () => {
    const token = await signToken({ email: 'ada@example.com' })
    const identity = await verifyWidgetToken(widgetRequest(token))
    expect(identity).toEqual({ sub: 'klui-user-1', email: 'ada@example.com' })
  })

  it('returns undefined email when the token has no email claim', async () => {
    const token = await signToken({})
    const identity = await verifyWidgetToken(widgetRequest(token))
    expect(identity).toEqual({ sub: 'klui-user-1', email: undefined })
  })

  it('rejects a token with the wrong audience', async () => {
    const token = await signToken({ audience: 'klui-todo' })
    expect(await verifyWidgetToken(widgetRequest(token))).toBeNull()
  })

  it('rejects a token with the wrong issuer', async () => {
    const token = await signToken({ issuer: 'https://evil.example/api/auth' })
    expect(await verifyWidgetToken(widgetRequest(token))).toBeNull()
  })

  it('rejects an expired token', async () => {
    const token = await signToken({ expiresInSeconds: -3600 })
    expect(await verifyWidgetToken(widgetRequest(token))).toBeNull()
  })

  it('rejects a token signed by an unknown key', async () => {
    const token = await signToken({ key: otherPrivateKey })
    expect(await verifyWidgetToken(widgetRequest(token))).toBeNull()
  })

  it('rejects a request without an Authorization header', async () => {
    expect(await verifyWidgetToken(widgetRequest())).toBeNull()
  })

  it('rejects a non-Bearer Authorization scheme', async () => {
    const token = await signToken({})
    expect(await verifyWidgetToken(widgetRequest(token, 'Basic'))).toBeNull()
  })

  it('rejects an empty Bearer token', async () => {
    const request = new Request('https://board.test/api/v1/widget', {
      headers: { authorization: 'Bearer   ' },
    })
    expect(await verifyWidgetToken(request)).toBeNull()
  })

  it('returns null when Klui Auth SSO is not configured', async () => {
    setEnv({})
    const token = await signToken({})
    expect(await verifyWidgetToken(widgetRequest(token))).toBeNull()
  })
})

// ---------------------------------------------------------------------------
// unlinkedWidgetPayload
// ---------------------------------------------------------------------------

describe('unlinkedWidgetPayload', () => {
  it('returns the linked:false response shape', () => {
    expect(unlinkedWidgetPayload()).toEqual({
      linked: false,
      boardCount: 0,
      activeCardCount: 0,
      boards: [],
      cards: [],
    })
  })
})

// ---------------------------------------------------------------------------
// formatWidgetPayload
// ---------------------------------------------------------------------------

describe('formatWidgetPayload', () => {
  it('maps raw rows to the wire format', () => {
    const payload = formatWidgetPayload({
      boardCount: 2,
      activeCardCount: 3,
      boards: [
        {
          id: 'board-1',
          title: 'Roadmap',
          cardCount: 2,
          updatedAt: new Date('2026-01-02T03:04:05.000Z'),
        },
      ],
      cards: [
        {
          id: 'card-1',
          title: 'Ship widget',
          boardId: 'board-1',
          boardTitle: 'Roadmap',
          columnTitle: 'In Progress',
          updatedAt: new Date('2026-01-03T03:04:05.000Z'),
        },
      ],
    })

    expect(payload).toEqual({
      linked: true,
      boardCount: 2,
      activeCardCount: 3,
      boards: [
        {
          id: 'board-1',
          title: 'Roadmap',
          cardCount: 2,
          updatedAt: '2026-01-02T03:04:05.000Z',
        },
      ],
      cards: [
        {
          id: 'card-1',
          title: 'Ship widget',
          boardId: 'board-1',
          boardTitle: 'Roadmap',
          columnTitle: 'In Progress',
          dueDate: null,
        },
      ],
    })
  })

  it('handles a linked user with no boards', () => {
    expect(
      formatWidgetPayload({
        boardCount: 0,
        activeCardCount: 0,
        boards: [],
        cards: [],
      }),
    ).toEqual({
      linked: true,
      boardCount: 0,
      activeCardCount: 0,
      boards: [],
      cards: [],
    })
  })
})
