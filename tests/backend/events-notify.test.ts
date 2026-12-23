import { describe, expect, it, vi, beforeEach } from 'vitest'

// ---------------------------------------------------------------------------
// Mocks — must be hoisted before imports that depend on them.
// ---------------------------------------------------------------------------

const capturedPayloads: string[] = []

vi.mock('~/db', () => ({
  sql: vi.fn((strings: TemplateStringsArray, ...values: unknown[]) => {
    // The payload is the second value (channel is first).
    const payload = values[1] as string
    capturedPayloads.push(payload)
    return Promise.resolve([])
  }),
}))

import { publishBoardEvent, EVENTS_CHANNEL } from '~/lib/events'

beforeEach(() => {
  capturedPayloads.length = 0
})

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Build a board event with a description of `char` repeated `n` times. */
function eventWithDescription(char: string, n: number) {
  return {
    type: 'card.updated',
    at: '2026-01-01T00:00:00.000Z',
    data: {
      cardId: 'card-123',
      description: char.repeat(n),
    },
  }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('publishBoardEvent UTF-8 byte length check', () => {
  it('compacts when UTF-8 byte length exceeds 6000 even if string length does not', async () => {
    // 'é' is 1 UTF-16 code unit but 2 UTF-8 bytes.
    // 3500 × 'é' = 3500 code units (< 6000) but 7000 bytes (> 6000).
    const event = eventWithDescription('é', 3500)
    const rawPayload = JSON.stringify({
      boardId: 'board-1',
      event,
    })

    // Sanity: string length is under 6000, byte length is over.
    expect(rawPayload.length).toBeLessThan(6000)
    expect(Buffer.byteLength(rawPayload, 'utf8')).toBeGreaterThan(6000)

    await publishBoardEvent('board-1', event)

    expect(capturedPayloads.length).toBe(1)
    const sent = capturedPayloads[0]
    const sentBytes = Buffer.byteLength(sent, 'utf8')

    // Compaction kicked in: the sent payload must be under 6000 bytes
    // and must not contain the full description.
    expect(sentBytes).toBeLessThanOrEqual(6000)
    expect(sent).not.toContain('é'.repeat(100))
    // The compacted payload keeps the id-like fields.
    expect(sent).toContain('card-123')
  })

  it('compacts emoji payloads where .length undercounts bytes', async () => {
    // An emoji like '🎉' is 2 UTF-16 code units but 4 UTF-8 bytes.
    // 2000 × '🎉' = 4000 code units (< 6000) but 8000 bytes (> 6000).
    const event = eventWithDescription('🎉', 2000)
    const rawPayload = JSON.stringify({
      boardId: 'board-1',
      event,
    })

    expect(rawPayload.length).toBeLessThan(6000)
    expect(Buffer.byteLength(rawPayload, 'utf8')).toBeGreaterThan(6000)

    await publishBoardEvent('board-1', event)

    const sent = capturedPayloads[0]
    expect(Buffer.byteLength(sent, 'utf8')).toBeLessThanOrEqual(6000)
    expect(sent).not.toContain('🎉'.repeat(100))
  })

  it('passes through small ASCII payloads unchanged', async () => {
    const event = eventWithDescription('a', 100)
    const rawPayload = JSON.stringify({
      boardId: 'board-1',
      event,
    })

    expect(Buffer.byteLength(rawPayload, 'utf8')).toBeLessThan(6000)

    await publishBoardEvent('board-1', event)

    const sent = capturedPayloads[0]
    expect(sent).toBe(rawPayload)
  })

  it('passes through small multi-byte payloads under the byte limit', async () => {
    // 100 × 'é' = 100 code units, 200 bytes — well under 6000 either way.
    const event = eventWithDescription('é', 100)
    const rawPayload = JSON.stringify({
      boardId: 'board-1',
      event,
    })

    expect(Buffer.byteLength(rawPayload, 'utf8')).toBeLessThan(6000)

    await publishBoardEvent('board-1', event)

    const sent = capturedPayloads[0]
    expect(sent).toBe(rawPayload)
  })

  it('uses the correct channel', async () => {
    const event = eventWithDescription('a', 10)
    await publishBoardEvent('board-1', event)
    expect(EVENTS_CHANNEL).toBe('klui_board_events')
  })
})
