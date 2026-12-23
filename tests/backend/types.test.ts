import { describe, expect, it } from 'vitest'
import type {
  BoardSummary,
  BoardDetail,
  ApiKeySummary,
  ApiKeyWithSecret,
  CardDTO,
  ColumnDTO,
  TagDTO,
  BoardMemberDTO,
} from '~/types/kanban'

/**
 * Type shape tests — verify DTOs have the expected structure.
 * These are compile-time checks that also run as runtime smoke tests.
 */

describe('DTO type shapes', () => {
  it('BoardSummary extends BoardDTO with role and counts', () => {
    const summary: BoardSummary = {
      id: 'b1',
      title: 'Test Board',
      description: null,
      createdBy: 'u1',
      slug: 'test-board',
      ownerSlug: 'user-1',
      createdAt: '2024-01-01T00:00:00Z',
      updatedAt: '2024-01-01T00:00:00Z',
      role: 'owner',
      columnCount: 3,
      cardCount: 10,
      memberCount: 2,
    }
    expect(summary.role).toBe('owner')
    expect(summary.columnCount).toBe(3)
  })

  it('BoardDetail includes columns, cards, tags, members', () => {
    const detail: BoardDetail = {
      id: 'b1',
      title: 'Test Board',
      description: null,
      createdBy: 'u1',
      slug: 'test-board',
      ownerSlug: 'user-1',
      createdAt: '2024-01-01T00:00:00Z',
      updatedAt: '2024-01-01T00:00:00Z',
      role: 'owner',
      columns: [],
      cards: [],
      tags: [],
      members: [],
    }
    expect(Array.isArray(detail.columns)).toBe(true)
    expect(Array.isArray(detail.cards)).toBe(true)
    expect(Array.isArray(detail.tags)).toBe(true)
    expect(Array.isArray(detail.members)).toBe(true)
  })

  it('ApiKeyWithSecret extends ApiKeySummary with secret', () => {
    const key: ApiKeyWithSecret = {
      id: 'k1',
      name: 'My Key',
      start: 'klui_a',
      prefix: 'klui_',
      enabled: true,
      expiresAt: null,
      createdAt: '2024-01-01T00:00:00Z',
      lastRequest: null,
      secret: 'klui_abcdefghijklmnop',
    }
    expect(key.secret).toBeTruthy()
  })

  it('CardDTO supports optional tags and assigneeIds', () => {
    const card: CardDTO = {
      id: 'c1',
      boardId: 'b1',
      columnId: 'col1',
      title: 'Test Card',
      description: null,
      position: 'i',
      createdBy: 'u1',
      createdAt: '2024-01-01T00:00:00Z',
      updatedAt: '2024-01-01T00:00:00Z',
      tags: [],
      assigneeIds: [],
    }
    expect(card.tags).toEqual([])
    expect(card.assigneeIds).toEqual([])
  })

  it('TagDTO pattern is constrained to valid values', () => {
    const tag: TagDTO = {
      id: 't1',
      boardId: 'b1',
      name: 'bug',
      pattern: 'dashed',
      color: null,
      createdAt: '2024-01-01T00:00:00Z',
    }
    expect(['solid', 'dashed', 'dotted', 'outline']).toContain(tag.pattern)
  })
})
