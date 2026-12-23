import { EventEmitter } from 'node:events'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'
import { createRequestSignal } from '../../scripts/lib/request-signal.mjs'

/** Minimal stand-ins for the Node request/response objects. */
function makeRes(writableEnded: boolean) {
  const res = new EventEmitter() as EventEmitter & { writableEnded: boolean }
  res.writableEnded = writableEnded
  return res
}

describe('createRequestSignal', () => {
  it('does NOT abort when a completed request closes', () => {
    const req = new EventEmitter()
    const res = makeRes(false)

    const signal = createRequestSignal(req as never, res as never)

    // Node emits 'close' on the request as soon as the message is complete.
    // Aborting there would cancel the handler's own body reads.
    req.emit('close')
    expect(signal.aborted).toBe(false)
  })

  it('does NOT abort when a finished response closes', () => {
    const req = new EventEmitter()
    const res = makeRes(true)

    const signal = createRequestSignal(req as never, res as never)

    res.emit('close')
    expect(signal.aborted).toBe(false)
  })

  it('aborts when the client disconnects before the response finished', () => {
    const req = new EventEmitter()
    const res = makeRes(false)

    const signal = createRequestSignal(req as never, res as never)

    res.emit('close')
    expect(signal.aborted).toBe(true)
  })

  it('aborts when the request stream errors', () => {
    const req = new EventEmitter()
    const res = makeRes(false)

    const signal = createRequestSignal(req as never, res as never)

    req.emit('error', new Error('ECONNRESET'))
    expect(signal.aborted).toBe(true)
  })
})

describe('request body survives a normal POST', () => {
  let close: (() => void) | undefined

  afterEach(() => {
    close?.()
    close = undefined
  })

  it('leaves the signal un-aborted while the handler reads the body', async () => {
    let abortedDuringHandler: boolean | undefined

    const server = createServer(async (req, res) => {
      const signal = createRequestSignal(req, res)
      // Stand in for a handler that reads the body and then does async work.
      const chunks: Buffer[] = []
      for await (const chunk of req) chunks.push(chunk as Buffer)
      await new Promise((resolve) => setTimeout(resolve, 20))
      abortedDuringHandler = signal.aborted
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ length: Buffer.concat(chunks).length }))
    })

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const { port } = server.address() as AddressInfo
    close = () => server.close()

    const response = await fetch(`http://127.0.0.1:${port}/`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'a@b.co' }),
    })

    expect(response.status).toBe(200)
    const payload = (await response.json()) as { length: number }
    expect(payload.length).toBeGreaterThan(0)
    expect(abortedDuringHandler).toBe(false)
  })
})
