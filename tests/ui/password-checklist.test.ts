import { describe, expect, it } from 'vitest'
import { validatePassword } from '~/lib/password'

/**
 * Tests for the password checklist state used by the Sign Up page.
 * The UI renders `validatePassword(password).rules` as a live checklist.
 */
describe('password checklist state', () => {
  it('all rules fail for empty password', () => {
    const result = validatePassword('')
    expect(result.valid).toBe(false)
    expect(result.rules.every((r) => !r.passed)).toBe(true)
    expect(result.rules).toHaveLength(5)
  })

  it('minLength passes at 10 chars', () => {
    const result = validatePassword('a'.repeat(10))
    const minLength = result.rules.find((r) => r.id === 'minLength')
    expect(minLength?.passed).toBe(true)
  })

  it('minLength fails at 9 chars', () => {
    const result = validatePassword('a'.repeat(9))
    const minLength = result.rules.find((r) => r.id === 'minLength')
    expect(minLength?.passed).toBe(false)
  })

  it('uppercase rule detects uppercase letters', () => {
    expect(
      validatePassword('A').rules.find((r) => r.id === 'uppercase')?.passed,
    ).toBe(true)
    expect(
      validatePassword('a').rules.find((r) => r.id === 'uppercase')?.passed,
    ).toBe(false)
  })

  it('lowercase rule detects lowercase letters', () => {
    expect(
      validatePassword('a').rules.find((r) => r.id === 'lowercase')?.passed,
    ).toBe(true)
    expect(
      validatePassword('A').rules.find((r) => r.id === 'lowercase')?.passed,
    ).toBe(false)
  })

  it('digit rule detects digits', () => {
    expect(
      validatePassword('1').rules.find((r) => r.id === 'digit')?.passed,
    ).toBe(true)
    expect(
      validatePassword('a').rules.find((r) => r.id === 'digit')?.passed,
    ).toBe(false)
  })

  it('symbol rule detects symbols', () => {
    expect(
      validatePassword('!').rules.find((r) => r.id === 'symbol')?.passed,
    ).toBe(true)
    expect(
      validatePassword('a').rules.find((r) => r.id === 'symbol')?.passed,
    ).toBe(false)
  })

  it('strong password passes all rules', () => {
    const result = validatePassword('Str0ng!Pass')
    expect(result.valid).toBe(true)
    expect(result.rules.every((r) => r.passed)).toBe(true)
  })

  it('partial password shows mixed checklist state', () => {
    // Has length + lowercase + digit, missing uppercase + symbol.
    const result = validatePassword('abcdefgh1i')
    expect(result.valid).toBe(false)
    const passed = result.rules.filter((r) => r.passed).map((r) => r.id)
    const failed = result.rules.filter((r) => !r.passed).map((r) => r.id)
    expect(passed).toContain('minLength')
    expect(passed).toContain('lowercase')
    expect(passed).toContain('digit')
    expect(failed).toContain('uppercase')
    expect(failed).toContain('symbol')
  })

  it('every rule has a human-readable label', () => {
    const result = validatePassword('test')
    for (const rule of result.rules) {
      expect(rule.label.length).toBeGreaterThan(0)
    }
  })
})
