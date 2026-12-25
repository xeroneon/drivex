import { describe, expect, it } from 'vitest'
import {
  displayNameFromEmail,
  isValidEmail,
  normalizeEmail,
  validateDisplayName,
  validateNodeName,
  validatePassword,
} from '../src/names.ts'

describe('email', () => {
  it('normalizes case and whitespace', () => {
    expect(normalizeEmail('  Jane.Doe@Example.COM ')).toBe('jane.doe@example.com')
  })

  it('accepts sane addresses and rejects junk', () => {
    expect(isValidEmail('jane@example.com')).toBe(true)
    expect(isValidEmail('jane@localhost')).toBe(false)
    expect(isValidEmail('no spaces@example.com')).toBe(false)
    expect(isValidEmail('@example.com')).toBe(false)
  })

  it('derives a readable display name', () => {
    expect(displayNameFromEmail('jane.doe@example.com')).toBe('Jane Doe')
    expect(displayNameFromEmail('x@example.com')).toBe('X')
    expect(displayNameFromEmail('weird---name@example.com')).toBe('Weird Name')
  })
})

describe('password', () => {
  it('enforces length bounds', () => {
    expect(validatePassword('short').ok).toBe(false)
    expect(validatePassword('longenough1').ok).toBe(true)
    expect(validatePassword('x'.repeat(201)).ok).toBe(false)
  })
})

describe('display name', () => {
  it('collapses whitespace and enforces bounds', () => {
    expect(validateDisplayName('  Ada   Lovelace ')).toEqual({ ok: true, value: 'Ada Lovelace' })
    expect(validateDisplayName('   ').ok).toBe(false)
    expect(validateDisplayName('x'.repeat(81)).ok).toBe(false)
  })
})

describe('node name', () => {
  it('accepts ordinary names and trims them', () => {
    expect(validateNodeName('  Report 2026.pdf ')).toEqual({ ok: true, value: 'Report 2026.pdf' })
    expect(validateNodeName('reports.archive.tar.gz').ok).toBe(true)
    expect(validateNodeName('naïve.txt').ok).toBe(true)
  })

  it('rejects empty, reserved, path and control characters', () => {
    expect(validateNodeName('').ok).toBe(false)
    expect(validateNodeName('   ').ok).toBe(false)
    expect(validateNodeName('.').ok).toBe(false)
    expect(validateNodeName('..').ok).toBe(false)
    expect(validateNodeName('a/b').ok).toBe(false)
    expect(validateNodeName('bad\u0000name').ok).toBe(false)
    expect(validateNodeName('line\nbreak').ok).toBe(false)
  })

  it('caps the UTF-8 byte length at 255', () => {
    expect(validateNodeName('a'.repeat(255)).ok).toBe(true)
    expect(validateNodeName('a'.repeat(256)).ok).toBe(false)
    // multi-byte characters count by byte, not code unit
    expect(validateNodeName('é'.repeat(128)).ok).toBe(false)
  })
})
