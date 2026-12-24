import { createFileRoute } from '@tanstack/react-router'
import { eq, and } from 'drizzle-orm'
import { db } from '~/db'
import { boards, user as userTable } from '~/db/schema'
import { parseWinkfoldStyle } from '~/lib/avatar'
import {
  renderBoardOgImage,
  renderDefaultOgImage,
  resolveAvatarForOg,
} from '~/lib/og'

/**
 * `/api/og/boards/$ownerSlug/$boardSlug` — dynamic OG image for a board.
 *
 * Public endpoint (no auth): social crawlers fetch this without cookies.
 * Looks up ONLY the fields needed for the OG card (title, owner name,
 * owner avatar). Renders a 1200x630 PNG matching the Klui Board dark UI.
 *
 * When the board is not found, renders the generic default card with
 * status 200 — zero 404 existence oracle.
 *
 * Privacy: only board title, owner display name, and owner avatar are
 * rendered. No descriptions, counts, emails, or URLs.
 */
export const Route = createFileRoute('/api/og/boards/$ownerSlug/$boardSlug')({
  server: {
    handlers: {
      GET: async ({ params }) => {
        try {
          const rows = await db
            .select({
              boardTitle: boards.title,
              ownerName: userTable.name,
              ownerId: userTable.id,
              ownerImage: userTable.image,
              ownerAvatarSeed: userTable.avatarSeed,
            })
            .from(boards)
            .innerJoin(userTable, eq(boards.createdBy, userTable.id))
            .where(
              and(
                eq(userTable.slug, params.ownerSlug),
                eq(boards.slug, params.boardSlug),
              ),
            )
            .limit(1)

          const row = rows[0]
          if (!row) {
            // Board not found — render default card (no existence oracle).
            const png = await renderDefaultOgImage()
            return new Response(png, {
              status: 200,
              headers: {
                'Content-Type': 'image/png',
                'Cache-Control': 'public, max-age=300, stale-while-revalidate=3600',
              },
            })
          }

          const winkfoldStyle = parseWinkfoldStyle(process.env.WINKFOLD_STYLE)
          const avatarDataUrl = await resolveAvatarForOg(
            {
              id: row.ownerId,
              image: row.ownerImage,
              avatarSeed: row.ownerAvatarSeed,
            },
            winkfoldStyle,
          )

          const png = await renderBoardOgImage({
            boardTitle: row.boardTitle,
            ownerName: row.ownerName,
            ownerAvatarDataUrl: avatarDataUrl,
          })

          return new Response(png, {
            status: 200,
            headers: {
              'Content-Type': 'image/png',
              'Cache-Control': 'public, max-age=300, stale-while-revalidate=3600',
            },
          })
        } catch (err) {
          console.error('[og] Failed to render board OG image:', err)
          // On any error, fall back to the default card — never a 500.
          try {
            const png = await renderDefaultOgImage()
            return new Response(png, {
              status: 200,
              headers: {
                'Content-Type': 'image/png',
                'Cache-Control': 'public, max-age=300, stale-while-revalidate=3600',
              },
            })
          } catch {
            return new Response('Internal server error', { status: 500 })
          }
        }
      },
    },
  },
})
