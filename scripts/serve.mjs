#!/usr/bin/env node
/**
 * Production HTTP server for Klui Board.
 *
 * `vite build` emits a fetch-style handler in `dist/server/server.js` plus
 * static client assets in `dist/client/`. This adapter turns that handler
 * into a real listening server:
 *
 * - `dist/client/*` is served directly when the request path matches a file.
 * - Everything else is forwarded to the SSR/MCP fetch handler.
 * - Responses are streamed, so Server-Sent Events (`/api/boards/:id/events`)
 *   reach the client without buffering.
 *
 * Listens on `HOST` (default `0.0.0.0`) and `PORT` (default `3000`).
 */
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import { Readable } from 'node:stream'
import { extname, join, normalize, sep } from 'node:path'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const CLIENT_DIR = join(__dirname, '..', 'dist', 'client')
const SERVER_ENTRY = join(__dirname, '..', 'dist', 'server', 'server.js')

const PORT = Number(process.env.PORT ?? 3000)
const HOST = process.env.HOST ?? '0.0.0.0'

/** Content types for the asset kinds the build emits. */
const CONTENT_TYPES = {
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
}

const { default: handler } = await import(SERVER_ENTRY)

/**
 * Resolve a URL path to a file inside `dist/client`.
 *
 * @param {string} pathname - Request path.
 * @returns {Promise<string | null>} Absolute file path, or null when the path
 *   does not map to a servable static file.
 */
async function resolveStaticFile(pathname) {
  const decoded = decodeURIComponent(pathname)
  if (decoded.includes('\0')) return null

  const relative = normalize(decoded).replace(/^([/\\])+/, '')
  const filePath = join(CLIENT_DIR, relative)
  if (!filePath.startsWith(CLIENT_DIR + sep)) return null

  try {
    const info = await stat(filePath)
    return info.isFile() ? filePath : null
  } catch {
    return null
  }
}

/** Build a Fetch API Request from a Node request. */
function toFetchRequest(req) {
  const url = `http://${req.headers.host ?? `${HOST}:${PORT}`}${req.url ?? '/'}`
  const method = req.method ?? 'GET'
  const headers = new Headers()
  for (const [key, value] of Object.entries(req.headers)) {
    if (value === undefined) continue
    if (Array.isArray(value)) {
      for (const v of value) headers.append(key, v)
    } else {
      headers.set(key, value)
    }
  }

  const hasBody = method !== 'GET' && method !== 'HEAD'
  return new Request(url, {
    method,
    headers,
    body: hasBody ? Readable.toWeb(req) : undefined,
    duplex: hasBody ? 'half' : undefined,
  })
}

/** Stream a Fetch API Response back through a Node response. */
async function sendFetchResponse(res, response) {
  const headers = {}
  response.headers.forEach((value, key) => {
    if (key === 'content-encoding' || key === 'content-length') return
    headers[key] = value
  })

  res.writeHead(response.status, headers)

  if (!response.body) {
    res.end()
    return
  }

  const reader = response.body.getReader()
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (value) res.write(Buffer.from(value))
    }
  } catch {
    // Client disconnected mid-stream.
  } finally {
    res.end()
  }
}

const server = createServer(async (req, res) => {
  try {
    const pathname = new URL(
      req.url ?? '/',
      `http://${req.headers.host ?? 'localhost'}`,
    ).pathname

    if (req.method === 'GET' || req.method === 'HEAD') {
      const filePath = await resolveStaticFile(pathname)
      if (filePath) {
        const type =
          CONTENT_TYPES[extname(filePath).toLowerCase()] ??
          'application/octet-stream'
        res.writeHead(200, {
          'Content-Type': type,
          'Cache-Control': filePath.includes(`${sep}assets${sep}`)
            ? 'public, max-age=31536000, immutable'
            : 'public, max-age=3600',
        })
        if (req.method === 'HEAD') {
          res.end()
          return
        }
        createReadStream(filePath).pipe(res)
        return
      }
    }

    await sendFetchResponse(res, await handler.fetch(toFetchRequest(req)))
  } catch (err) {
    console.error('[serve] Request failed:', err)
    if (!res.headersSent) {
      res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' })
    }
    res.end(JSON.stringify({ error: 'Internal server error' }))
  }
})

server.listen(PORT, HOST, () => {
  console.log(`[serve] Klui Board listening on http://${HOST}:${PORT}`)
})
