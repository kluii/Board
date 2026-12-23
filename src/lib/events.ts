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
  let payload = JSON.stringify({ boardId, event } satisfies Envelope)

  // PostgreSQL NOTIFY payloads are limited to 8000 bytes. Large card
  // descriptions can push us past that — fall back to a minimal envelope
  // carrying only the event type and entity id so the NOTIFY never fails.
  // Must measure UTF-8 byte length, not string length: multi-byte characters
  // (emojis, accented chars) have .length < byteLength.
  if (Buffer.byteLength(payload, 'utf8') > 6000) {
    const minimal = compactEvent(event)
    payload = JSON.stringify({ boardId, event: minimal } satisfies Envelope)
  }

  await sql`SELECT pg_notify(${EVENTS_CHANNEL}, ${payload})`
}

/**
 * Strip large fields from an event to produce a minimal NOTIFY payload.
 * Keeps the type, timestamp, and entity id — enough for clients to know
 * something changed and re-fetch.
 */
function compactEvent(event: BoardEvent): BoardEvent {
  const data = event.data ?? {}
  const compactData: Record<string, unknown> = {}

  // Carry over id-like fields, drop everything else (descriptions, full DTOs).
  for (const [key, value] of Object.entries(data)) {
    if (typeof value === 'string' && (key.endsWith('Id') || key === 'id')) {
      compactData[key] = value
    } else if (value && typeof value === 'object' && 'id' in value) {
      compactData[key] = { id: (value as { id: unknown }).id }
    }
  }

  return { type: event.type, at: event.at, data: compactData }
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

  try {
    await listenReady
  } catch (err) {
    // Initial connect failed — reset so the next request retries instead of
    // receiving the same rejected promise forever.
    listenReady = null
    listenerClient = null
    throw err
  }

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
