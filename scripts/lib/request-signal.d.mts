import type { IncomingMessage, ServerResponse } from 'node:http'

/**
 * Create an AbortSignal that aborts when the client disconnects before the
 * response is finished.
 */
export function createRequestSignal(
  req: IncomingMessage,
  res: ServerResponse,
): AbortSignal
