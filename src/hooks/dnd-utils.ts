/**
 * Pure helpers for optimistic drag-and-drop reordering.
 *
 * These functions compute the new rank for a moved item using fractional
 * indexing (lexorank). They are pure — no side effects — so they can be
 * unit-tested in isolation and used inside TanStack Query `onMutate`
 * for instant cache updates.
 */

import { compareRanks, rankAfter, rankBefore, rankBetween } from '~/lib/lexorank'

/** An item with a stable id and a fractional rank position. */
export interface RankedItem {
  id: string
  position: string
}

/**
 * Compute the new position for an item moved within a sorted list.
 *
 * @param items - All items in the target list, sorted by position ascending.
 * @param activeId - The id of the item being moved.
 * @param overId - The id of the item being hovered over, or null for "end of list".
 * @returns The new rank string for the active item.
 *
 * @example
 *   // Move card A between B and C: [B, A, C] -> [B, C, A] means A goes after C
 *   computeMoveRank([{id:'B',position:'a'},{id:'C',position:'c'}], 'A', 'C')
 *   // returns rankAfter('c')
 */
export function computeMoveRank(
  items: RankedItem[],
  activeId: string,
  overId: string | null,
): string {
  const sorted = [...items].sort((a, b) => compareRanks(a.position, b.position))
  const activeIndex = sorted.findIndex((i) => i.id === activeId)

  if (overId === null) {
    // Drop at end of list.
    const withoutActive = sorted.filter((i) => i.id !== activeId)
    const last = withoutActive[withoutActive.length - 1]
    return last ? rankAfter(last.position) : rankBetween(null, null)
  }

  const overIndex = sorted.findIndex((i) => i.id === overId)
  if (overIndex === -1) {
    // Over id not found — treat as end of list.
    const withoutActive = sorted.filter((i) => i.id !== activeId)
    const last = withoutActive[withoutActive.length - 1]
    return last ? rankAfter(last.position) : rankBetween(null, null)
  }

  // Remove active from the list to compute neighbors correctly.
  const withoutActive = sorted.filter((i) => i.id !== activeId)
  const newOverIndex = withoutActive.findIndex((i) => i.id === overId)

  if (newOverIndex === -1) {
    const last = withoutActive[withoutActive.length - 1]
    return last ? rankAfter(last.position) : rankBetween(null, null)
  }

  // Determine if we're moving down or up relative to the over item.
  const movingDown = activeIndex < overIndex

  if (movingDown) {
    // Insert after the over item.
    const next = withoutActive[newOverIndex + 1]
    return next
      ? rankBetween(withoutActive[newOverIndex].position, next.position)
      : rankAfter(withoutActive[newOverIndex].position)
  } else {
    // Insert before the over item.
    const prev = withoutActive[newOverIndex - 1]
    return prev
      ? rankBetween(prev.position, withoutActive[newOverIndex].position)
      : rankBefore(withoutActive[newOverIndex].position)
  }
}

/**
 * Reorder a list optimistically: remove the active item and insert it
 * at the position relative to the over item. Returns a new array.
 *
 * @param items - The current list.
 * @param activeId - The id of the item being moved.
 * @param overId - The id of the item being hovered over, or null for end.
 * @returns A new array with the item repositioned.
 */
export function reorderList<T extends RankedItem>(
  items: T[],
  activeId: string,
  overId: string | null,
): T[] {
  const sorted = [...items].sort((a, b) => compareRanks(a.position, b.position))
  const active = sorted.find((i) => i.id === activeId)
  if (!active) return sorted

  const withoutActive = sorted.filter((i) => i.id !== activeId)

  if (overId === null) {
    return [...withoutActive, active]
  }

  const overIndex = withoutActive.findIndex((i) => i.id === overId)
  if (overIndex === -1) return [...withoutActive, active]

  const activeIndex = sorted.findIndex((i) => i.id === activeId)
  const originalOverIndex = sorted.findIndex((i) => i.id === overId)
  const movingDown = activeIndex < originalOverIndex

  const insertAt = movingDown ? overIndex + 1 : overIndex
  const result = [...withoutActive]
  result.splice(insertAt, 0, active)
  return result
}

/**
 * Compute the new position for a card moved to a different column.
 *
 * @param targetColumnCards - Cards already in the target column, sorted by position.
 * @param overCardId - The card being hovered over in the target column, or null for end.
 * @returns The new rank string for the moved card.
 */
export function computeCrossColumnRank(
  targetColumnCards: RankedItem[],
  overCardId: string | null,
): string {
  const sorted = [...targetColumnCards].sort((a, b) => compareRanks(a.position, b.position))

  if (sorted.length === 0) {
    return rankBetween(null, null)
  }

  if (overCardId === null) {
    return rankAfter(sorted[sorted.length - 1].position)
  }

  const overIndex = sorted.findIndex((i) => i.id === overCardId)
  if (overIndex === -1) {
    return rankAfter(sorted[sorted.length - 1].position)
  }

  const prev = sorted[overIndex - 1]
  const next = sorted[overIndex]

  return prev
    ? rankBetween(prev.position, next.position)
    : rankBefore(next.position)
}

/**
 * Filter cards by active tag ids. A card matches if it has ALL active tags
 * (AND semantics). When no tags are active, all cards match.
 *
 * @param cards - Cards with optional `tags` array.
 * @param activeTagIds - Set of tag ids to filter by.
 * @returns Filtered card list.
 */
export function filterCardsByTags<
  T extends { tags?: { id: string }[] },
>(cards: T[], activeTagIds: Set<string>): T[] {
  if (activeTagIds.size === 0) return cards
  return cards.filter((card) => {
    const cardTagIds = new Set((card.tags ?? []).map((t) => t.id))
    for (const tagId of activeTagIds) {
      if (!cardTagIds.has(tagId)) return false
    }
    return true
  })
}

/**
 * Filter cards by active assignee ids. A card matches if it has ANY of the
 * active assignees (OR semantics). Special value `'__unassigned__'` matches
 * cards with no assignees. When no assignees are active, all cards match.
 *
 * @param cards - Cards with optional `assigneeIds` array.
 * @param activeAssigneeIds - Set of user ids to filter by.
 * @returns Filtered card list.
 */
export function filterCardsByAssignees<
  T extends { assigneeIds?: string[] },
>(cards: T[], activeAssigneeIds: Set<string>): T[] {
  if (activeAssigneeIds.size === 0) return cards
  return cards.filter((card) => {
    const assignees = card.assigneeIds ?? []
    for (const id of activeAssigneeIds) {
      if (id === '__unassigned__') {
        if (assignees.length === 0) return true
      } else if (assignees.includes(id)) {
        return true
      }
    }
    return false
  })
}

/**
 * Filter cards by a search query string. Matches against card title,
 * description, tag names, and assignee names (case-insensitive substring).
 * Empty query matches all cards.
 *
 * @param cards - Cards to filter.
 * @param query - Search query string.
 * @param assigneeNameMap - Map of userId -> display name for assignee matching.
 * @returns Filtered card list.
 */
export function filterCardsBySearch<
  T extends {
    title: string
    description?: string | null
    tags?: { name: string }[]
    assigneeIds?: string[]
  },
>(
  cards: T[],
  query: string,
  assigneeNameMap: Map<string, string>,
): T[] {
  const q = query.trim().toLowerCase()
  if (!q) return cards
  return cards.filter((card) => {
    if (card.title.toLowerCase().includes(q)) return true
    if (card.description?.toLowerCase().includes(q)) return true
    for (const tag of card.tags ?? []) {
      if (tag.name.toLowerCase().includes(q)) return true
    }
    for (const assigneeId of card.assigneeIds ?? []) {
      const name = assigneeNameMap.get(assigneeId)
      if (name?.toLowerCase().includes(q)) return true
    }
    return false
  })
}

/**
 * Compute the live drag-preview column remap for a dragged card.
 *
 * During an active drag, this determines which column the dragged card
 * should visually appear in based on what is being hovered over. Returns
 * a Map of cardId -> targetColumnId, or null when no preview is needed.
 *
 * @param activeCardId - The id of the card being dragged.
 * @param activeColumnId - The card's original column id.
 * @param overId - The id of the droppable being hovered over.
 * @param overType - The type of the droppable ('card' | 'column' | other).
 * @param overCardColumnId - If over a card, that card's column id.
 * @param columnIds - All valid column ids on the board.
 * @param cardColumnMap - Map of cardId -> columnId for resolving card overs.
 * @returns Updated preview map, or null to clear.
 */
export function computeDragPreview(
  activeCardId: string,
  activeColumnId: string,
  overId: string | null,
  overType: string | undefined,
  overCardColumnId: string | null,
  columnIds: string[],
  cardColumnMap: Map<string, string>,
): Map<string, string> | null {
  if (!overId) return null

  let targetColumnId: string | null = null

  if (overType === 'card' && overCardColumnId) {
    targetColumnId = overCardColumnId
  } else if (overType === 'column') {
    targetColumnId = overId
  } else {
    // Over a card's sortable id directly, or a column id.
    const overCardCol = cardColumnMap.get(overId)
    if (overCardCol) {
      targetColumnId = overCardCol
    } else if (columnIds.includes(overId)) {
      targetColumnId = overId
    }
  }

  if (!targetColumnId) return null

  const preview = new Map<string, string>()
  preview.set(activeCardId, targetColumnId)
  return preview
}
