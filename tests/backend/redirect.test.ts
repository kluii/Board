import { describe, expect, it } from 'vitest'
import { safeRedirect } from '~/lib/redirect'

describe('safeRedirect', () => {
  // Valid relative paths
  it('accepts simple relative paths', () => {
    expect(safeRedirect('/invite/abc')).toBe('/invite/abc')
    expect(safeRedirect('/boards/foo/bar')).toBe('/boards/foo/bar')
    expect(safeRedirect('/')).toBe('/')
    expect(safeRedirect('/settings')).toBe('/settings')
  })

  it('accepts paths with query strings', () => {
    expect(safeRedirect('/invite/abc?foo=bar')).toBe('/invite/abc?foo=bar')
  })

  // Invalid: protocol-relative URLs (open redirect)
  it('rejects protocol-relative URLs', () => {
    expect(safeRedirect('//evil.com')).toBe('/')
    expect(safeRedirect('//evil.com/path')).toBe('/')
  })

  // Invalid: absolute URLs with protocol
  it('rejects absolute URLs with protocol', () => {
    expect(safeRedirect('https://evil.com')).toBe('/')
    expect(safeRedirect('http://evil.com')).toBe('/')
    expect(safeRedirect('https://evil.com/path')).toBe('/')
  })

  // Invalid: javascript: and data: URLs
  it('rejects javascript: and data: URLs', () => {
    expect(safeRedirect('javascript:alert(1)')).toBe('/')
    expect(safeRedirect('data:text/html,<script>alert(1)</script>')).toBe('/')
    expect(safeRedirect('JavaScript:alert(1)')).toBe('/')
  })

  // Invalid: backslash bypass attempts
  it('rejects backslash bypass attempts', () => {
    expect(safeRedirect('/\\evil.com')).toBe('/')
    expect(safeRedirect('/foo\\bar')).toBe('/')
  })

  // Invalid: control characters
  it('rejects control characters', () => {
    expect(safeRedirect('/foo\x00bar')).toBe('/')
    expect(safeRedirect('/foo\nbar')).toBe('/')
    expect(safeRedirect('/foo\rbar')).toBe('/')
  })

  // Edge cases: null, undefined, empty
  it('returns fallback for null, undefined, empty', () => {
    expect(safeRedirect(null)).toBe('/')
    expect(safeRedirect(undefined)).toBe('/')
    expect(safeRedirect('')).toBe('/')
    expect(safeRedirect('   ')).toBe('/')
  })

  // Custom fallback
  it('uses custom fallback when provided', () => {
    expect(safeRedirect('https://evil.com', '/home')).toBe('/home')
    expect(safeRedirect(null, '/home')).toBe('/home')
    expect(safeRedirect('//evil.com', '/home')).toBe('/home')
  })

  // Does not start with /
  it('rejects paths not starting with /', () => {
    expect(safeRedirect('evil.com')).toBe('/')
    expect(safeRedirect('foo/bar')).toBe('/')
  })
})
