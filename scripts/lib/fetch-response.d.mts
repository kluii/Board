import type { ServerResponse } from 'node:http'

/**
 * Stream a Fetch API Response back through a Node response, preserving
 * multiple `Set-Cookie` headers.
 */
export function sendFetchResponse(
  res: ServerResponse,
  response: Response,
  requestSignal: AbortSignal,
): Promise<void>
