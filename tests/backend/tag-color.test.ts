import { describe, expect, it } from 'vitest'
import { TAG_COLORS, type TagColor, type TagDTO } from '~/types/kanban'

/**
 * Tag color tests — verify the curated palette, TagDTO color field,
 * and zod enum validation used by REST routes.
 */

describe('TAG_COLORS palette', () => {
  it('exports exactly 9 curated colors', () => {
    expect(TAG_COLORS).toHaveLength(9)
  })

  it('includes all expected color names', () => {
    const expected = [
      'red',
      'orange',
      'amber',
      'emerald',
      'teal',
      'sky',
      'indigo',
      'violet',
      'pink',
    ]
    expect([...TAG_COLORS].sort()).toEqual(expected.sort())
  })

  it('every color is a non-empty lowercase string', () => {
    for (const color of TAG_COLORS) {
      expect(typeof color).toBe('string')
      expect(color.length).toBeGreaterThan(0)
      expect(color).toBe(color.toLowerCase())
    }
  })
})

describe('TagDTO color field', () => {
  it('accepts null (monochrome default)', () => {
    const tag: TagDTO = {
      id: 't1',
      boardId: 'b1',
      name: 'bug',
      pattern: 'solid',
      color: null,
      createdAt: '2024-01-01T00:00:00Z',
    }
    expect(tag.color).toBeNull()
  })

  it('accepts each curated color', () => {
    for (const color of TAG_COLORS) {
      const tag: TagDTO = {
        id: 't1',
        boardId: 'b1',
        name: 'bug',
        pattern: 'solid',
        color: color as TagColor,
        createdAt: '2024-01-01T00:00:00Z',
      }
      expect(tag.color).toBe(color)
    }
  })
})

describe('zod color enum validation (REST route schema)', () => {
  it('accepts all TAG_COLORS values', async () => {
    const { z } = await import('zod')
    const schema = z.enum(TAG_COLORS).nullable().optional()
    for (const color of TAG_COLORS) {
      expect(schema.safeParse(color).success).toBe(true)
    }
  })

  it('accepts null and undefined', async () => {
    const { z } = await import('zod')
    const schema = z.enum(TAG_COLORS).nullable().optional()
    expect(schema.safeParse(null).success).toBe(true)
    expect(schema.safeParse(undefined).success).toBe(true)
  })

  it('rejects invalid color strings', async () => {
    const { z } = await import('zod')
    const schema = z.enum(TAG_COLORS).nullable().optional()
    expect(schema.safeParse('purple').success).toBe(false)
    expect(schema.safeParse('').success).toBe(false)
    expect(schema.safeParse(42).success).toBe(false)
    expect(schema.safeParse('RED').success).toBe(false)
  })
})
