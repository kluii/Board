/**
 * SSE hook — subscribe to real-time board events.
 *
 * Connects to `GET /api/boards/:boardId/events` and invokes a callback
 * for each event. The callback typically invalidates the TanStack Query
 * cache for the board so the UI reflects remote/agent changes.
 *
 * Also tracks connection status for the live indicator dot.
 */

import { useEffect, useRef, useState } from 'react'
import { subscribeBoardEvents } from '~/lib/api-client'

/**
 * Subscribe to board events. Returns connection status.
 *
 * @param boardId - The board to subscribe to, or null to disable.
 * @param onEvent - Callback invoked for each received event.
 * @returns Whether the SSE connection is currently open.
 */
export function useBoardEvents(
  boardId: string | null,
  onEvent: () => void,
): boolean {
  const [connected, setConnected] = useState(false)
  const onEventRef = useRef(onEvent)
  onEventRef.current = onEvent

  useEffect(() => {
    if (!boardId) return

    const cleanup = subscribeBoardEvents(
      boardId,
      () => onEventRef.current(),
      (isConnected) => setConnected(isConnected),
    )

    return cleanup
  }, [boardId])

  return connected
}
