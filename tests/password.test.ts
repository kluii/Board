import { describe, expect, it } from 'vitest'
import {
  MIN_PASSWORD_LENGTH,
  assertPassword,
  validatePassword,
} from '~/lib/password'

describe('validatePassword', () => {
  it('rejects empty string', () => {
    const r = validatePassword('')
    expect(r.valid).toBe(false)
    expect(r.rules.every((rule) => !rule.passed)).toBe(true)
  })

  it('rejects too-short password even with all char classes', () => {
    const r = validatePassword('Ab1!')
    expect(r.valid).toBe(false)
    const minRule = r.rules.find((rule) => rule.id === 'minLength')
    expect(minRule?.passed).toBe(false)
  })

  it('accepts a password meeting every rule', () => {
    const r = validatePassword('Str0ng!Pass')
    expect(r.valid).toBe(true)
    expect(r.rules.every((rule) => rule.passed)).toBe(true)
  })

  it('rejects missing uppercase', () => {
    const r = validatePassword('str0ng!pass')
    expect(r.valid).toBe(false)
    expect(r.rules.find((r2) => r2.id === 'uppercase')?.passed).toBe(false)
  })

  it('rejects missing lowercase', () => {
    const r = validatePassword('STR0NG!PASS')
    expect(r.valid).toBe(false)
    expect(r.rules.find((r2) => r2.id === 'lowercase')?.passed).toBe(false)
  })

  it('rejects missing digit', () => {
    const r = validatePassword('Strong!Pass')
    expect(r.valid).toBe(false)
    expect(r.rules.find((r2) => r2.id === 'digit')?.passed).toBe(false)
  })

  it('rejects missing symbol', () => {
    const r = validatePassword('Str0ngPass1')
    expect(r.valid).toBe(false)
    expect(r.rules.find((r2) => r2.id === 'symbol')?.passed).toBe(false)
  })

  it('accepts exactly at the minimum length', () => {
    // 10 chars: 1 upper, 1 lower, 1 digit, 1 symbol, 6 filler
    const pwd = 'Aa1!' + 'x'.repeat(MIN_PASSWORD_LENGTH - 4)
    const r = validatePassword(pwd)
    expect(r.valid).toBe(true)
  })

  it('treats space as a symbol', () => {
    const r = validatePassword('Abcdefgh1 ')
    expect(r.rules.find((r2) => r2.id === 'symbol')?.passed).toBe(true)
  })

  it('returns all five rules in stable order', () => {
    const r = validatePassword('anything')
    expect(r.rules.map((rule) => rule.id)).toEqual([
      'minLength',
      'uppercase',
      'lowercase',
      'digit',
      'symbol',
    ])
  })

  it('each rule has a non-empty label', () => {
    const r = validatePassword('x')
    for (const rule of r.rules) {
      expect(rule.label.length).toBeGreaterThan(0)
    }
  })
})

describe('assertPassword', () => {
  it('does not throw for a valid password', () => {
    expect(() => assertPassword('Str0ng!Pass')).not.toThrow()
  })

  it('throws for an invalid password', () => {
    expect(() => assertPassword('weak')).toThrow()
  })

  it('error message lists every failed rule', () => {
    try {
      assertPassword('short')
      expect.unreachable('should have thrown')
    } catch (err) {
      const msg = (err as Error).message
      expect(msg).toContain('Password does not meet requirements')
      // 'short' fails minLength, uppercase, digit, symbol — but passes lowercase
      expect(msg).toContain('At least 10 characters')
      expect(msg).toContain('At least 1 uppercase letter')
      expect(msg).toContain('At least 1 digit')
      expect(msg).toContain('At least 1 symbol')
      expect(msg).not.toContain('At least 1 lowercase letter')
    }
  })
})
