import { createFileRoute } from '@tanstack/react-router'
import { renderDefaultOgImage } from '~/lib/og'

/**
 * `/api/og/default` — generic fallback OG image for Klui Board.
 *
 * Public endpoint. Renders the monochrome Klui Board card (logo + title)
 * as a 1200x630 PNG. Used as the site-wide default `og:image` and as the
 * fallback when a board slug is not found.
 */
export const Route = createFileRoute('/api/og/default')({
  server: {
    handlers: {
      GET: async () => {
        try {
          const png = await renderDefaultOgImage()
          return new Response(png, {
            status: 200,
            headers: {
              'Content-Type': 'image/png',
              'Cache-Control': 'public, max-age=86400',
            },
          })
        } catch (err) {
          console.error('[og] Failed to render default OG image:', err)
          return new Response('Internal server error', { status: 500 })
        }
      },
    },
  },
})
