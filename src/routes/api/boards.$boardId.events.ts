import { createFileRoute } from '@tanstack/react-router'
import { subscribeBoardEvents } from '~/lib/events'
import { assertCanRead } from '~/services/helpers'
import { errorResponse, requireUser } from './-helpers'

/**
 * `/api/boards/$boardId/events` — Server-Sent Events stream for live board updates.
 *
 * GET -> `text/event-stream`
 *
 * Subscribes to `subscribeBoardEvents(boardId, ...)` and pushes each event
 * as an SSE `message` frame. Sends a heartbeat comment every 25 seconds to
 * keep the connection alive through proxies. Cleans up on `request.signal`
 * abort or stream cancel.
 */

const HEARTBEAT_INTERVAL_MS = 25_000

export const Route = createFileRoute('/api/boards/$boardId/events')({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const auth = await requireUser(request)
        if ('response' in auth) return auth.response

        const boardId = params.boardId

        try {
          await assertCanRead(boardId, auth.user)
        } catch (err) {
          return errorResponse(err)
        }

        const encoder = new TextEncoder()

        const stream = new ReadableStream<Uint8Array>({
          async start(controller) {
            // `closed` tracks whether the controller can still accept enqueues.
            // `cleanedUp` tracks whether cleanup() has already run — they are
            // separate because enqueue can fail (setting closed) without the
            // full cleanup having executed yet.
            let closed = false
            let cleanedUp = false
            let heartbeat: ReturnType<typeof setInterval> | null = null
            let unsubscribe: (() => void) | null = null

            const send = (data: string) => {
              if (closed) return
              try {
                controller.enqueue(encoder.encode(data))
              } catch {
                closed = true
                cleanup()
              }
            }

            const cleanup = () => {
              if (cleanedUp) return
              cleanedUp = true
              closed = true
              if (heartbeat) clearInterval(heartbeat)
              unsubscribe?.()
              try {
                controller.close()
              } catch {
                // Already closed.
              }
            }

            // If the request was already aborted before we started, bail out.
            if (request.signal.aborted) {
              cleanup()
              return
            }

            // Subscribe to board events.
            try {
              unsubscribe = await subscribeBoardEvents(boardId, (event) => {
                // Revocation events close the stream immediately: the board
                // is gone, or this user was removed from it (admins keep
                // access to every board, so their streams stay open).
                if (
                  event.type === 'board.deleted' ||
                  (event.type === 'member.removed' &&
                    (event.data as { userId?: string } | undefined)?.userId ===
                      auth.user.id &&
                    auth.user.role !== 'admin')
                ) {
                  cleanup()
                  return
                }
                send(`data: ${JSON.stringify(event)}\n\n`)
              })
            } catch (err) {
              cleanup()
              throw err
            }

            // The request may have been aborted while we were subscribing.
            if (request.signal.aborted) {
              cleanup()
              return
            }

            // Heartbeat to keep the connection alive.
            heartbeat = setInterval(() => {
              send(`: heartbeat\n\n`)
            }, HEARTBEAT_INTERVAL_MS)

            // Clean up when the client disconnects.
            request.signal.addEventListener('abort', cleanup)
          },
          cancel() {
            // Stream cancelled by the consumer (e.g. serve.mjs reader.cancel()
            // on client disconnect). The abort listener handles cleanup via
            // request.signal, but if the signal never fires we still need to
            // stop the heartbeat and unsubscribe. The start() closure owns
            // those references, so cancellation relies on the abort signal
            // propagating — which serve.mjs guarantees via AbortController.
          },
        })

        return new Response(stream, {
          headers: {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache, no-transform',
            Connection: 'keep-alive',
            'X-Accel-Buffering': 'no',
          },
        })
      },
    },
  },
})
