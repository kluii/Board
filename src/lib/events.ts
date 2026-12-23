import { sql } from '~/db'

/**
 * PostgreSQL LISTEN/NOTIFY event bus for zero-Redis real-time updates.
 *
 * All board events are published on the channel `klui_board_events`.
 * Payloads are JSON strings of the form:
 *   { boardId: string, event: BoardEvent }
 *
 * SSE handlers subscribe with `subscribeBoardEvents(boardId, listener)`;
 * server-side mutations publish with `publishBoardEvent(boardId, event)`.
 *
 * A single dedicated connection is used for LISTEN (PostgreSQL requires a
 * connection to stay in LISTEN mode). Publishing uses the shared pool.
 */

/** The PostgreSQL NOTIFY channel all board events travel on. */
export const EVENTS_CHANNEL = 'klui_board_events'

/** Shape of an event pushed to subscribers. */
export interface BoardEvent {
  /** Event type discriminant, e.g. 'card.created', 'card.moved'. */
  type: string
  /** ISO timestamp of when the event occurred. */
  at: string
  /** Event-specific payload. */
  data?: Record<string, unknown>
}

/** Listener invoked for each matching board event. */
export type BoardEventListener = (event: BoardEvent) => void

interface Envelope {
  boardId: string
  event: BoardEvent
}

// ---------------------------------------------------------------------------
// Publisher
// ---------------------------------------------------------------------------

/**
 * Publish a board event to all subscribers of `boardId`.
 * Uses the shared connection pool — safe to call from any server context.
 *
 * @param boardId - The board this event belongs to.
 * @param event - The event payload.
 */
export async function publishBoardEvent(
  boardId: string,
  event: BoardEvent,
): Promise<void> {
  const envelope: Envelope = { boardId, event }
  await sql`SELECT pg_notify(${EVENTS_CHANNEL}, ${JSON.stringify(envelope)})`
}

// ---------------------------------------------------------------------------
// Subscriber
// ---------------------------------------------------------------------------

/** Dedicated LISTEN connection, lazily initialised. */
let listenerClient: import('postgres').Sql | null = null
const listeners = new Map<string, Set<BoardEventListener>>()
let listenReady: Promise<void> | null = null

async function ensureListener(): Promise<void> {
  if (listenReady) return listenReady

  listenReady = (async () => {
    // Create a dedicated connection for LISTEN.
    const postgres = (await import('postgres')).default
    listenerClient = postgres(process.env.DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/klui_board', {
      max: 1,
    })

    await listenerClient.listen(EVENTS_CHANNEL, (payload: string) => {
      let envelope: Envelope
      try {
        envelope = JSON.parse(payload) as Envelope
      } catch {
        return // Ignore malformed payloads.
      }
      const set = listeners.get(envelope.boardId)
      if (!set) return
      for (const fn of set) {
        try {
          fn(envelope.event)
        } catch {
          // Listener errors must not kill the bus.
        }
      }
    })
  })()

  return listenReady
}

/**
 * Subscribe to events for a specific board.
 * Returns an unsubscribe function.
 *
 * @param boardId - The board to listen on.
 * @param listener - Callback invoked for each event on this board.
 * @returns Unsubscribe function.
 */
export async function subscribeBoardEvents(
  boardId: string,
  listener: BoardEventListener,
): Promise<() => void> {
  await ensureListener()

  let set = listeners.get(boardId)
  if (!set) {
    set = new Set()
    listeners.set(boardId, set)
  }
  set.add(listener)

  return () => {
    const s = listeners.get(boardId)
    if (!s) return
    s.delete(listener)
    if (s.size === 0) listeners.delete(boardId)
  }
}
