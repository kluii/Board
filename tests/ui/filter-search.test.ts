import { describe, expect, it } from 'vitest'
import {
  filterCardsByTags,
  filterCardsByAssignees,
  filterCardsBySearch,
} from '~/hooks/dnd-utils'

/**
 * Filter + search tests — verify combined card filtering by search query,
 * tag ids, and assignee ids works correctly in isolation and in combination.
 */

interface TestCard {
  id: string
  title: string
  description: string | null
  tags: { id: string; name: string }[]
  assigneeIds: string[]
}

const cards: TestCard[] = [
  {
    id: '1',
    title: 'Fix login bug',
    description: 'Users cannot log in with SSO',
    tags: [{ id: 'tag-bug', name: 'bug' }],
    assigneeIds: ['user-alice'],
  },
  {
    id: '2',
    title: 'Add dark mode',
    description: 'Implement theme toggle',
    tags: [{ id: 'tag-feature', name: 'feature' }],
    assigneeIds: ['user-bob'],
  },
  {
    id: '3',
    title: 'Write docs',
    description: 'Document the API endpoints',
    tags: [{ id: 'tag-bug', name: 'bug' }, { id: 'tag-feature', name: 'feature' }],
    assigneeIds: ['user-alice', 'user-bob'],
  },
  {
    id: '4',
    title: 'Refactor database',
    description: null,
    tags: [],
    assigneeIds: [],
  },
  {
    id: '5',
    title: 'Design new landing page',
    description: 'Hero section redesign',
    tags: [{ id: 'tag-design', name: 'design' }],
    assigneeIds: ['user-charlie'],
  },
]

const assigneeNameMap = new Map([
  ['user-alice', 'Alice Smith'],
  ['user-bob', 'Bob Jones'],
  ['user-charlie', 'Charlie Brown'],
])

describe('filterCardsBySearch', () => {
  it('returns all cards when query is empty', () => {
    expect(filterCardsBySearch(cards, '', assigneeNameMap)).toHaveLength(5)
    expect(filterCardsBySearch(cards, '   ', assigneeNameMap)).toHaveLength(5)
  })

  it('matches by title (case-insensitive)', () => {
    const result = filterCardsBySearch(cards, 'login', assigneeNameMap)
    expect(result.map((c) => c.id)).toEqual(['1'])
  })

  it('matches by description', () => {
    const result = filterCardsBySearch(cards, 'SSO', assigneeNameMap)
    expect(result.map((c) => c.id)).toEqual(['1'])
  })

  it('matches by tag name', () => {
    const result = filterCardsBySearch(cards, 'design', assigneeNameMap)
    expect(result.map((c) => c.id)).toEqual(['5'])
  })

  it('matches by assignee name', () => {
    const result = filterCardsBySearch(cards, 'alice', assigneeNameMap)
    expect(result.map((c) => c.id)).toEqual(['1', '3'])
  })

  it('matches partial assignee name', () => {
    const result = filterCardsBySearch(cards, 'bob', assigneeNameMap)
    expect(result.map((c) => c.id)).toEqual(['2', '3'])
  })

  it('returns empty when nothing matches', () => {
    const result = filterCardsBySearch(cards, 'zzzzz', assigneeNameMap)
    expect(result).toHaveLength(0)
  })

  it('handles cards with null description', () => {
    const result = filterCardsBySearch(cards, 'refactor', assigneeNameMap)
    expect(result.map((c) => c.id)).toEqual(['4'])
  })
})

describe('filterCardsByAssignees', () => {
  it('returns all cards when no assignees active', () => {
    expect(filterCardsByAssignees(cards, new Set())).toHaveLength(5)
  })

  it('filters by single assignee (OR semantics)', () => {
    const result = filterCardsByAssignees(cards, new Set(['user-alice']))
    expect(result.map((c) => c.id)).toEqual(['1', '3'])
  })

  it('filters by multiple assignees (OR semantics)', () => {
    const result = filterCardsByAssignees(
      cards,
      new Set(['user-alice', 'user-charlie']),
    )
    expect(result.map((c) => c.id)).toEqual(['1', '3', '5'])
  })

  it('filters unassigned cards with __unassigned__', () => {
    const result = filterCardsByAssignees(cards, new Set(['__unassigned__']))
    expect(result.map((c) => c.id)).toEqual(['4'])
  })

  it('combines unassigned with specific assignee', () => {
    const result = filterCardsByAssignees(
      cards,
      new Set(['__unassigned__', 'user-bob']),
    )
    expect(result.map((c) => c.id)).toEqual(['2', '3', '4'])
  })

  it('returns empty when no cards match', () => {
    const result = filterCardsByAssignees(cards, new Set(['user-nobody']))
    expect(result).toHaveLength(0)
  })
})

describe('combined filtering (search + tags + assignees)', () => {
  it('search + tag filter together', () => {
    let result = filterCardsBySearch(cards, 'docs', assigneeNameMap)
    result = filterCardsByTags(result, new Set(['tag-bug']))
    expect(result.map((c) => c.id)).toEqual(['3'])
  })

  it('search + assignee filter together', () => {
    let result = filterCardsBySearch(cards, 'card', assigneeNameMap)
    result = filterCardsByAssignees(result, new Set(['user-alice']))
    // No card has "card" in title/description/tags/assignee, so empty
    expect(result).toHaveLength(0)
  })

  it('tag + assignee filter together', () => {
    let result = filterCardsByTags(cards, new Set(['tag-bug']))
    result = filterCardsByAssignees(result, new Set(['user-bob']))
    expect(result.map((c) => c.id)).toEqual(['3'])
  })

  it('all three filters combined', () => {
    let result = filterCardsBySearch(cards, 'a', assigneeNameMap)
    result = filterCardsByTags(result, new Set(['tag-feature']))
    result = filterCardsByAssignees(result, new Set(['user-alice']))
    // Cards matching "a": 1 (Alice), 2 (dark), 3 (Alice+Bob), 4 (database), 5 (Charlie)
    // With tag-feature: 2, 3
    // With assignee alice: 3
    expect(result.map((c) => c.id)).toEqual(['3'])
  })

  it('no filters returns all cards', () => {
    let result = filterCardsBySearch(cards, '', assigneeNameMap)
    result = filterCardsByTags(result, new Set())
    result = filterCardsByAssignees(result, new Set())
    expect(result).toHaveLength(5)
  })

  it('filter that excludes everything', () => {
    let result = filterCardsBySearch(cards, 'login', assigneeNameMap)
    result = filterCardsByTags(result, new Set(['tag-design']))
    expect(result).toHaveLength(0)
  })
})
