import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'
import { sendFetchResponse } from '../../scripts/lib/fetch-response.mjs'
import { createRequestSignal } from '../../scripts/lib/request-signal.mjs'

/** Start a server that runs `controller` for every request. */
async function listen(
  controller: (
    req: IncomingMessage,
    res: ServerResponse,
    signal: AbortSignal,
  ) => Promise<void> | void,
): Promise<{ url: string; close: () => void }> {
  const server = createServer(async (req, res) => {
    try {
      await controller(req, res, createRequestSignal(req, res))
    } catch (err) {
      if (!res.headersSent) res.writeHead(500)
      res.end(String(err))
    }
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  return { url: `http://127.0.0.1:${port}`, close: () => server.close() }
}

describe('sendFetchResponse', () => {
  let close: (() => void) | undefined

  afterEach(() => {
    close?.()
    close = undefined
  })

  it('sends a response that sets cookies, without throwing', async () => {
    const request = await listen(async (_req, res, signal) => {
      const response = new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: [
          ['content-type', 'application/json'],
          ['set-cookie', 'session=abc123; Path=/; HttpOnly'],
          ['set-cookie', 'theme=dark; Path=/'],
        ],
      })
      await sendFetchResponse(res, response, signal)
    })
    close = request.close

    const res = await fetch(request.url, { method: 'POST', body: '{}' })

    expect(res.status).toBe(200)
    await expect(res.json()).resolves.toEqual({ ok: true })
    const cookies = res.headers.getSetCookie()
    expect(cookies).toHaveLength(2)
    expect(cookies[0]).toContain('session=abc123')
    expect(cookies[1]).toContain('theme=dark')
  })

  it('does not throw when the response has no body', async () => {
    const request = await listen(async (_req, res, signal) => {
      await sendFetchResponse(res, new Response(null, { status: 204 }), signal)
    })
    close = request.close

    const res = await fetch(request.url, { method: 'POST', body: '{}' })

    expect(res.status).toBe(204)
    expect(await res.text()).toBe('')
  })

  it('passes through error statuses and bodies', async () => {
    const request = await listen(async (_req, res, signal) => {
      await sendFetchResponse(
        res,
        new Response(JSON.stringify({ message: 'Weak password' }), {
          status: 400,
          headers: { 'content-type': 'application/json' },
        }),
        signal,
      )
    })
    close = request.close

    const res = await fetch(request.url, { method: 'POST', body: '{}' })

    expect(res.status).toBe(400)
    await expect(res.json()).resolves.toEqual({ message: 'Weak password' })
  })
})
