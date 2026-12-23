/**
 * Board-level permission helpers.
 *
 * Three roles exist per board membership:
 * - `owner`  — read + write + manage board settings & members
 * - `member` — read + write
 * - `viewer` — read only
 *
 * Server-wide `admin` role (on the user table) implicitly grants owner-level
 * access to every board; helpers accept an optional `isAdmin` flag.
 */

export type BoardRole = 'owner' | 'member' | 'viewer'

/** Permissions for a given board role. */
export interface BoardPermissions {
  canRead: boolean
  canWrite: boolean
  canManageBoard: boolean
}

const ROLE_PERMISSIONS: Record<BoardRole, BoardPermissions> = {
  owner: { canRead: true, canWrite: true, canManageBoard: true },
  member: { canRead: true, canWrite: true, canManageBoard: false },
  viewer: { canRead: true, canWrite: false, canManageBoard: false },
}

/**
 * Resolve the effective permissions for a board role.
 * Server admins are treated as owners on every board.
 *
 * @param role - The member's board role, or null when not a member.
 * @param isAdmin - Whether the user is a server-wide admin.
 */
export function getPermissions(
  role: BoardRole | null | undefined,
  isAdmin = false,
): BoardPermissions {
  if (isAdmin) return ROLE_PERMISSIONS.owner
  if (!role) return { canRead: false, canWrite: false, canManageBoard: false }
  return ROLE_PERMISSIONS[role]
}

/** True when the role (or admin flag) grants read access. */
export function canRead(role: BoardRole | null | undefined, isAdmin = false): boolean {
  return getPermissions(role, isAdmin).canRead
}

/** True when the role (or admin flag) grants write access. */
export function canWrite(role: BoardRole | null | undefined, isAdmin = false): boolean {
  return getPermissions(role, isAdmin).canWrite
}

/** True when the role (or admin flag) grants board management access. */
export function canManageBoard(
  role: BoardRole | null | undefined,
  isAdmin = false,
): boolean {
  return getPermissions(role, isAdmin).canManageBoard
}
