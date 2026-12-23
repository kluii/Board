import { describe, expect, it } from 'vitest'
import {
  canManageBoard,
  canRead,
  canWrite,
  getPermissions,
} from '~/lib/permissions'

describe('getPermissions', () => {
  it('owner has full permissions', () => {
    const p = getPermissions('owner')
    expect(p).toEqual({ canRead: true, canWrite: true, canManageBoard: true })
  })

  it('member can read and write but not manage', () => {
    const p = getPermissions('member')
    expect(p).toEqual({ canRead: true, canWrite: true, canManageBoard: false })
  })

  it('viewer can only read', () => {
    const p = getPermissions('viewer')
    expect(p).toEqual({ canRead: true, canWrite: false, canManageBoard: false })
  })

  it('null role has no permissions', () => {
    const p = getPermissions(null)
    expect(p).toEqual({ canRead: false, canWrite: false, canManageBoard: false })
  })

  it('undefined role has no permissions', () => {
    const p = getPermissions(undefined)
    expect(p).toEqual({ canRead: false, canWrite: false, canManageBoard: false })
  })

  it('admin flag grants owner permissions regardless of role', () => {
    expect(getPermissions(null, true)).toEqual({
      canRead: true,
      canWrite: true,
      canManageBoard: true,
    })
    expect(getPermissions('viewer', true)).toEqual({
      canRead: true,
      canWrite: true,
      canManageBoard: true,
    })
  })
})

describe('canRead', () => {
  it('true for all roles', () => {
    expect(canRead('owner')).toBe(true)
    expect(canRead('member')).toBe(true)
    expect(canRead('viewer')).toBe(true)
  })

  it('false for null/undefined without admin', () => {
    expect(canRead(null)).toBe(false)
    expect(canRead(undefined)).toBe(false)
  })

  it('true for null role with admin flag', () => {
    expect(canRead(null, true)).toBe(true)
  })
})

describe('canWrite', () => {
  it('true for owner and member', () => {
    expect(canWrite('owner')).toBe(true)
    expect(canWrite('member')).toBe(true)
  })

  it('false for viewer', () => {
    expect(canWrite('viewer')).toBe(false)
  })

  it('false for null role', () => {
    expect(canWrite(null)).toBe(false)
  })

  it('true for viewer with admin flag', () => {
    expect(canWrite('viewer', true)).toBe(true)
  })
})

describe('canManageBoard', () => {
  it('true only for owner', () => {
    expect(canManageBoard('owner')).toBe(true)
    expect(canManageBoard('member')).toBe(false)
    expect(canManageBoard('viewer')).toBe(false)
    expect(canManageBoard(null)).toBe(false)
  })

  it('true for any role with admin flag', () => {
    expect(canManageBoard('viewer', true)).toBe(true)
    expect(canManageBoard(null, true)).toBe(true)
  })
})
