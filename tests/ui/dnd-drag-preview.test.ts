import { describe, expect, it } from 'vitest'
import { computeDragPreview } from '~/hooks/dnd-utils'

describe('computeDragPreview', () => {
  const columnIds = ['col-a', 'col-b', 'col-c']
  const cardColumnMap = new Map([
    ['card-1', 'col-a'],
    ['card-2', 'col-a'],
    ['card-3', 'col-b'],
  ])

  it('returns null when over is null', () => {
    const result = computeDragPreview(
      'card-1',
      'col-a',
      null,
      undefined,
      null,
      columnIds,
      cardColumnMap,
    )
    expect(result).toBeNull()
  })

  it('previews card moving to another column when over a card in that column', () => {
    const result = computeDragPreview(
      'card-1',
      'col-a',
      'card-3',
      'card',
      'col-b',
      columnIds,
      cardColumnMap,
    )
    expect(result).not.toBeNull()
    expect(result!.get('card-1')).toBe('col-b')
  })

  it('previews card moving to a column when over the column directly', () => {
    const result = computeDragPreview(
      'card-1',
      'col-a',
      'col-c',
      'column',
      null,
      columnIds,
      cardColumnMap,
    )
    expect(result).not.toBeNull()
    expect(result!.get('card-1')).toBe('col-c')
  })

  it('previews card staying in same column when over a card in same column', () => {
    const result = computeDragPreview(
      'card-1',
      'col-a',
      'card-2',
      'card',
      'col-a',
      columnIds,
      cardColumnMap,
    )
    expect(result).not.toBeNull()
    expect(result!.get('card-1')).toBe('col-a')
  })

  it('resolves target column from cardColumnMap when overType is undefined', () => {
    const result = computeDragPreview(
      'card-1',
      'col-a',
      'card-3',
      undefined,
      null,
      columnIds,
      cardColumnMap,
    )
    expect(result).not.toBeNull()
    expect(result!.get('card-1')).toBe('col-b')
  })

  it('resolves target column from columnIds when overType is undefined and over is a column', () => {
    const result = computeDragPreview(
      'card-1',
      'col-a',
      'col-b',
      undefined,
      null,
      columnIds,
      cardColumnMap,
    )
    expect(result).not.toBeNull()
    expect(result!.get('card-1')).toBe('col-b')
  })

  it('returns null when over id matches nothing', () => {
    const result = computeDragPreview(
      'card-1',
      'col-a',
      'nonexistent',
      undefined,
      null,
      columnIds,
      cardColumnMap,
    )
    expect(result).toBeNull()
  })
})
