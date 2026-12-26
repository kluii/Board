/**
 * Dynamic Open Graph image renderer for Klui Board.
 *
 * Renders 1200x630 PNG social cards via Satori (HTML/CSS -> SVG) and
 * @resvg/resvg-wasm (SVG -> PNG, pure WASM — safe on Alpine/musl).
 *
 * Design matches the Klui Board dark-mode UI: `#09090b` canvas, `#101013`
 * inner surface card with `#27272a` hairline border, white typographic logo,
 * board title in `#fafafa`, creator PFP + display name in the bottom row.
 *
 * Privacy: only board title, owner display name, and owner avatar are
 * rendered. No descriptions, counts, emails, or URLs.
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement, type ReactNode } from 'react'
import satori from 'satori'
import { initWasm, Resvg } from '@resvg/resvg-wasm'
import { buildAvatarUrl } from '~/lib/avatar'

/* -------------------------------------------------------------------------- */
/*  Constants                                                                  */
/* -------------------------------------------------------------------------- */

const OG_WIDTH = 1200
const OG_HEIGHT = 630

const COLOR_BG = '#09090b'
const COLOR_SURFACE = '#101013'
const COLOR_BORDER = '#27272a'
const COLOR_BORDER_STRONG = '#3f3f46'
const COLOR_FG = '#fafafa'
const COLOR_FG_MUTED = '#a1a1aa'
const COLOR_AVATAR_BG = '#18181b'

/* -------------------------------------------------------------------------- */
/*  Lazy singletons: fonts, WASM, logo                                         */
/* -------------------------------------------------------------------------- */

let fontsPromise: Promise<Buffer[]> | null = null
let wasmPromise: Promise<void> | null = null
let logoDataUriCache: string | null = null

function loadFonts(): Promise<Buffer[]> {
  if (!fontsPromise) {
    fontsPromise = Promise.resolve().then(() => {
      const dir = join(process.cwd(), 'assets', 'fonts')
      return [
        readFileSync(join(dir, 'Inter-Regular.ttf')),
        readFileSync(join(dir, 'Inter-SemiBold.ttf')),
      ]
    })
  }
  return fontsPromise
}

function initResvgWasm(): Promise<void> {
  if (!wasmPromise) {
    wasmPromise = Promise.resolve().then(() => {
      const wasmPath = join(
        process.cwd(),
        'node_modules',
        '@resvg',
        'resvg-wasm',
        'index_bg.wasm',
      )
      return initWasm(readFileSync(wasmPath))
    })
  }
  return wasmPromise
}

/** Read the white Klui logo SVG and return it as a base64 data URI. */
function getLogoDataUri(): string {
  if (!logoDataUriCache) {
    const svgPath = join(process.cwd(), 'public', 'logos', 'klui-white.svg')
    const svg = readFileSync(svgPath, 'utf-8')
    logoDataUriCache = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`
  }
  return logoDataUriCache
}

/* -------------------------------------------------------------------------- */
/*  Avatar resolution                                                          */
/* -------------------------------------------------------------------------- */

/**
 * Resolve the best avatar data URI for OG rendering.
 *
 * Priority:
 * 1. Custom uploaded `user.image` when it is a PNG/JPEG data URI (Satori
 *    decodes these natively). WebP data URIs are skipped — Satori cannot
 *    decode WebP, so we fall through.
 * 2. Klui Hub SSO HTTPS avatar URL — fetched with a 2.5s timeout and
 *    returned as a data URI.
 * 3. Local minidenticon SVG data URI generated from the seed.
 * 4. `null` — caller renders a monochrome initials circle.
 */
export async function resolveAvatarForOg(
  user: { id: string; image: string | null; avatarSeed: string | null },
): Promise<string | null> {
  if (user.image?.startsWith('data:image/')) {
    const mime = user.image.match(/^data:image\/(\w+);/)?.[1]?.toLowerCase()
    if (mime === 'png' || mime === 'jpeg' || mime === 'jpg') {
      return user.image
    }
    // WebP or unknown — Satori cannot decode it. Fall through.
  }

  // Klui Hub SSO HTTPS avatar URL — fetch and return as data URI.
  if (
    user.image?.startsWith('https://') &&
    user.image.includes('/api/avatar/')
  ) {
    try {
      const res = await fetch(user.image, {
        signal: AbortSignal.timeout(2500),
      })
      if (!res.ok) return null
      const contentType = res.headers.get('content-type') ?? 'image/png'
      const buf = Buffer.from(await res.arrayBuffer())
      return `data:${contentType};base64,${buf.toString('base64')}`
    } catch {
      return null
    }
  }

  // Local deterministic minidenticon SVG data URI.
  const seed = user.avatarSeed ?? user.id
  return buildAvatarUrl(seed)
}

/* -------------------------------------------------------------------------- */
/*  Helpers                                                                    */
/* -------------------------------------------------------------------------- */

/** Extract up to 2 initials from a display name. */
function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

/** Truncate a string to `max` chars with an ellipsis. */
function truncate(text: string, max: number): string {
  if (text.length <= max) return text
  return text.slice(0, max - 1).trimEnd() + '…'
}

/** Step the board title font size down so long titles never overflow. */
function titleFontSize(title: string): number {
  if (title.length > 48) return 50
  if (title.length > 26) return 62
  return 78
}

/* -------------------------------------------------------------------------- */
/*  Satori element builders                                                    */
/* -------------------------------------------------------------------------- */

function buildLogoRow(): ReactNode {
  return createElement(
    'div',
    {
      style: {
        display: 'flex',
        alignItems: 'center',
        gap: '12px',
      },
    },
    createElement('img', {
      src: getLogoDataUri(),
      width: 56,
      height: 34,
      style: { objectFit: 'contain' },
    }),
    createElement(
      'div',
      {
        style: {
          fontSize: '24px',
          fontWeight: 400,
          color: COLOR_FG_MUTED,
          fontFamily: 'Inter',
        },
      },
      'Board',
    ),
  )
}

function buildAvatar(avatarDataUrl: string | null, ownerName: string): ReactNode {
  if (avatarDataUrl) {
    return createElement('img', {
      src: avatarDataUrl,
      width: 72,
      height: 72,
      style: {
        borderRadius: '9999px',
        border: `1.5px solid ${COLOR_BORDER_STRONG}`,
        objectFit: 'cover',
      },
    })
  }
  // Monochrome initials fallback.
  return createElement(
    'div',
    {
      style: {
        width: '72px',
        height: '72px',
        borderRadius: '9999px',
        backgroundColor: COLOR_AVATAR_BG,
        border: `1.5px solid ${COLOR_BORDER_STRONG}`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: '26px',
        fontWeight: 600,
        color: COLOR_FG,
        fontFamily: 'Inter',
      },
    },
    initials(ownerName),
  )
}

/* -------------------------------------------------------------------------- */
/*  Public rendering API                                                       */
/* -------------------------------------------------------------------------- */

export interface BoardOgInput {
  boardTitle: string
  ownerName: string
  ownerAvatarDataUrl: string | null
}

/**
 * Render a board OG image (1200x630 PNG).
 *
 * Layout: dark canvas, inner surface card, top row (logo + "Board" label),
 * center (board title, max 2 lines), bottom row (creator PFP + name).
 */
export async function renderBoardOgImage(
  input: BoardOgInput,
): Promise<Uint8Array<ArrayBuffer>> {
  const [fonts] = await Promise.all([loadFonts(), initResvgWasm()])

  const title = truncate(input.boardTitle, 120)

  const element = createElement(
    'div',
    {
      style: {
        width: `${OG_WIDTH}px`,
        height: `${OG_HEIGHT}px`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: COLOR_BG,
        fontFamily: 'Inter',
      },
    },
    // Inner surface card
    createElement(
      'div',
      {
        style: {
          width: `${OG_WIDTH - 80}px`,
          height: `${OG_HEIGHT - 80}px`,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          backgroundColor: COLOR_SURFACE,
          border: `1px solid ${COLOR_BORDER}`,
          borderRadius: '20px',
          padding: '64px',
        },
      },
      // Top row: logo + Board label
      buildLogoRow(),
      // Center: board title
      createElement(
        'div',
        {
          style: {
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            flex: 1,
            padding: '24px 0',
          },
        },
        createElement(
          'div',
          {
            style: {
              fontSize: `${titleFontSize(title)}px`,
              fontWeight: 600,
              color: COLOR_FG,
              lineHeight: 1.08,
              letterSpacing: '-0.03em',
              maxHeight: '200px',
              overflow: 'hidden',
              display: '-webkit-box',
              WebkitLineClamp: 2,
              WebkitBoxOrient: 'vertical',
              textOverflow: 'ellipsis',
              wordBreak: 'break-word',
            },
          },
          title,
        ),
      ),
      // Bottom row: avatar + owner name
      createElement(
        'div',
        {
          style: {
            display: 'flex',
            alignItems: 'center',
            gap: '20px',
          },
        },
        buildAvatar(input.ownerAvatarDataUrl, input.ownerName),
        createElement(
          'div',
          {
            style: {
              fontSize: '34px',
              fontWeight: 500,
              color: COLOR_FG,
              fontFamily: 'Inter',
            },
          },
          truncate(input.ownerName, 60),
        ),
      ),
    ),
  )

  const svg = await satori(element, {
    width: OG_WIDTH,
    height: OG_HEIGHT,
    fonts: [
      { name: 'Inter', data: fonts[0], weight: 400, style: 'normal' },
      { name: 'Inter', data: fonts[1], weight: 600, style: 'normal' },
    ],
  })

  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: OG_WIDTH },
    background: COLOR_BG,
  })
  // Copy into a fresh ArrayBuffer-backed Uint8Array so the result is
  // assignable to BodyInit (DOM BufferSource requires ArrayBuffer, not
  // ArrayBufferLike).
  return new Uint8Array(resvg.render().asPng())
}

/**
 * Render the generic fallback OG image (1200x630 PNG).
 *
 * Same left-aligned architectural layout as the board card: top row (logo +
 * "Board" label), center ("Klui Board" title), bottom (subtitle).
 * Used for `/api/og/default` and when a board slug is not found (so we
 * never leak board existence via a 404).
 */
export async function renderDefaultOgImage(): Promise<Uint8Array<ArrayBuffer>> {
  const [fonts] = await Promise.all([loadFonts(), initResvgWasm()])

  const element = createElement(
    'div',
    {
      style: {
        width: `${OG_WIDTH}px`,
        height: `${OG_HEIGHT}px`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: COLOR_BG,
        fontFamily: 'Inter',
      },
    },
    // Inner surface card
    createElement(
      'div',
      {
        style: {
          width: `${OG_WIDTH - 80}px`,
          height: `${OG_HEIGHT - 80}px`,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          backgroundColor: COLOR_SURFACE,
          border: `1px solid ${COLOR_BORDER}`,
          borderRadius: '20px',
          padding: '64px',
        },
      },
      // Top row: logo + Board label
      buildLogoRow(),
      // Center: product title
      createElement(
        'div',
        {
          style: {
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            flex: 1,
            padding: '24px 0',
          },
        },
        createElement(
          'div',
          {
            style: {
              fontSize: '78px',
              fontWeight: 600,
              color: COLOR_FG,
              lineHeight: 1.08,
              letterSpacing: '-0.03em',
            },
          },
          'Klui Board',
        ),
      ),
      // Bottom row: subtitle
      createElement(
        'div',
        {
          style: {
            fontSize: '28px',
            fontWeight: 400,
            color: COLOR_FG_MUTED,
            fontFamily: 'Inter',
          },
        },
        'Self-hosted Kanban for humans & agents',
      ),
    ),
  )

  const svg = await satori(element, {
    width: OG_WIDTH,
    height: OG_HEIGHT,
    fonts: [
      { name: 'Inter', data: fonts[0], weight: 400, style: 'normal' },
      { name: 'Inter', data: fonts[1], weight: 600, style: 'normal' },
    ],
  })

  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: OG_WIDTH },
    background: COLOR_BG,
  })
  return new Uint8Array(resvg.render().asPng())
}
