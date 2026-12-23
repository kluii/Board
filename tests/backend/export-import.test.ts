import { describe, expect, it } from 'vitest'
import { importBoardSchema } from '~/services/export-import.service'

/**
 * Export/import schema validation tests — verify the strict Zod schema
 * accepts valid payloads and rejects invalid ones (wrong version, oversized
 * payloads, invalid tag colors, etc.).
 */

const validPayload = {
  version: 1,
  exportedAt: '2026-12-23T00:00:00Z',
  board: {
    title: 'My Board',
    description: 'A test board',
  },
  tags: [
    { name: 'bug', pattern: 'solid', color: 'red' },
    { name: 'feature', pattern: 'dashed', color: null },
  ],
  columns: [
    {
      title: 'To Do',
      position: 'a',
      cards: [
        {
          title: 'Card 1',
          description: 'First card',
          position: 'a',
          tags: ['bug'],
        },
        {
          title: 'Card 2',
          description: null,
          position: 'b',
          tags: ['bug', 'feature'],
        },
      ],
    },
    {
      title: 'Done',
      position: 'b',
      cards: [],
    },
  ],
}

describe('importBoardSchema — valid payloads', () => {
  it('accepts a minimal valid payload', () => {
    const result = importBoardSchema.safeParse({
      version: 1,
      board: { title: 'Board' },
      tags: [],
      columns: [{ title: 'Col', cards: [] }],
    })
    expect(result.success).toBe(true)
  })

  it('accepts a full valid payload', () => {
    const result = importBoardSchema.safeParse(validPayload)
    expect(result.success).toBe(true)
  })

  it('accepts payload without exportedAt', () => {
    const { exportedAt: _, ...rest } = validPayload
    const result = importBoardSchema.safeParse(rest)
    expect(result.success).toBe(true)
  })

  it('accepts payload without board description', () => {
    const result = importBoardSchema.safeParse({
      version: 1,
      board: { title: 'Board' },
      tags: [],
      columns: [{ title: 'Col', cards: [] }],
    })
    expect(result.success).toBe(true)
  })

  it('accepts all valid tag colors', () => {
    const colors = ['red', 'orange', 'amber', 'emerald', 'teal', 'sky', 'indigo', 'violet', 'pink']
    for (const color of colors) {
      const result = importBoardSchema.safeParse({
        version: 1,
        board: { title: 'B' },
        tags: [{ name: 't', pattern: 'solid', color }],
        columns: [{ title: 'C', cards: [] }],
      })
      expect(result.success).toBe(true)
    }
  })

  it('accepts all valid tag patterns', () => {
    const patterns = ['solid', 'dashed', 'dotted', 'outline']
    for (const pattern of patterns) {
      const result = importBoardSchema.safeParse({
        version: 1,
        board: { title: 'B' },
        tags: [{ name: 't', pattern, color: null }],
        columns: [{ title: 'C', cards: [] }],
      })
      expect(result.success).toBe(true)
    }
  })
})

describe('importBoardSchema — invalid version', () => {
  it('rejects version 2', () => {
    const result = importBoardSchema.safeParse({ ...validPayload, version: 2 })
    expect(result.success).toBe(false)
  })

  it('rejects version 0', () => {
    const result = importBoardSchema.safeParse({ ...validPayload, version: 0 })
    expect(result.success).toBe(false)
  })

  it('rejects missing version', () => {
    const { version: _, ...rest } = validPayload
    const result = importBoardSchema.safeParse(rest)
    expect(result.success).toBe(false)
  })

  it('rejects string version', () => {
    const result = importBoardSchema.safeParse({ ...validPayload, version: '1' })
    expect(result.success).toBe(false)
  })
})

describe('importBoardSchema — oversized payloads', () => {
  it('rejects more than 50 columns', () => {
    const columns = Array.from({ length: 51 }, (_, i) => ({
      title: `Col ${i}`,
      cards: [],
    }))
    const result = importBoardSchema.safeParse({
      version: 1,
      board: { title: 'B' },
      tags: [],
      columns,
    })
    expect(result.success).toBe(false)
  })

  it('rejects more than 100 tags', () => {
    const tags = Array.from({ length: 101 }, (_, i) => ({
      name: `tag-${i}`,
      pattern: 'solid' as const,
      color: null,
    }))
    const result = importBoardSchema.safeParse({
      version: 1,
      board: { title: 'B' },
      tags,
      columns: [{ title: 'C', cards: [] }],
    })
    expect(result.success).toBe(false)
  })

  it('rejects more than 500 cards in a single column', () => {
    const cards = Array.from({ length: 501 }, (_, i) => ({
      title: `Card ${i}`,
    }))
    const result = importBoardSchema.safeParse({
      version: 1,
      board: { title: 'B' },
      tags: [],
      columns: [{ title: 'C', cards }],
    })
    expect(result.success).toBe(false)
  })

  it('rejects zero columns', () => {
    const result = importBoardSchema.safeParse({
      version: 1,
      board: { title: 'B' },
      tags: [],
      columns: [],
    })
    expect(result.success).toBe(false)
  })
})

describe('importBoardSchema — invalid tag color', () => {
  it('rejects unknown color string', () => {
    const result = importBoardSchema.safeParse({
      version: 1,
      board: { title: 'B' },
      tags: [{ name: 't', pattern: 'solid', color: 'purple' }],
      columns: [{ title: 'C', cards: [] }],
    })
    expect(result.success).toBe(false)
  })

  it('rejects uppercase color', () => {
    const result = importBoardSchema.safeParse({
      version: 1,
      board: { title: 'B' },
      tags: [{ name: 't', pattern: 'solid', color: 'RED' }],
      columns: [{ title: 'C', cards: [] }],
    })
    expect(result.success).toBe(false)
  })

  it('rejects numeric color', () => {
    const result = importBoardSchema.safeParse({
      version: 1,
      board: { title: 'B' },
      tags: [{ name: 't', pattern: 'solid', color: 42 }],
      columns: [{ title: 'C', cards: [] }],
    })
    expect(result.success).toBe(false)
  })
})

describe('importBoardSchema — invalid tag pattern', () => {
  it('rejects unknown pattern', () => {
    const result = importBoardSchema.safeParse({
      version: 1,
      board: { title: 'B' },
      tags: [{ name: 't', pattern: 'wavy', color: null }],
      columns: [{ title: 'C', cards: [] }],
    })
    expect(result.success).toBe(false)
  })
})

describe('importBoardSchema — invalid field values', () => {
  it('rejects empty board title', () => {
    const result = importBoardSchema.safeParse({
      version: 1,
      board: { title: '' },
      tags: [],
      columns: [{ title: 'C', cards: [] }],
    })
    expect(result.success).toBe(false)
  })

  it('rejects empty column title', () => {
    const result = importBoardSchema.safeParse({
      version: 1,
      board: { title: 'B' },
      tags: [],
      columns: [{ title: '', cards: [] }],
    })
    expect(result.success).toBe(false)
  })

  it('rejects empty card title', () => {
    const result = importBoardSchema.safeParse({
      version: 1,
      board: { title: 'B' },
      tags: [],
      columns: [{ title: 'C', cards: [{ title: '' }] }],
    })
    expect(result.success).toBe(false)
  })

  it('rejects empty tag name', () => {
    const result = importBoardSchema.safeParse({
      version: 1,
      board: { title: 'B' },
      tags: [{ name: '', pattern: 'solid', color: null }],
      columns: [{ title: 'C', cards: [] }],
    })
    expect(result.success).toBe(false)
  })

  it('rejects non-object payload', () => {
    expect(importBoardSchema.safeParse('not an object').success).toBe(false)
    expect(importBoardSchema.safeParse(null).success).toBe(false)
    expect(importBoardSchema.safeParse(42).success).toBe(false)
    expect(importBoardSchema.safeParse(undefined).success).toBe(false)
  })
})
