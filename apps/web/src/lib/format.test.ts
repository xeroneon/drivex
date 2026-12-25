import { describe, expect, it } from 'vitest'
import { formatBytes, initialsOf } from './format'

describe('formatBytes', () => {
  it('formats zero and small values', () => {
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(1024)).toBe('1 KB')
  })

  it('formats common drive quantities', () => {
    expect(formatBytes(1024 * 1024)).toBe('1 MB')
    expect(formatBytes(15 * 1024 ** 3)).toBe('15 GB')
    expect(formatBytes(2.5 * 1024 ** 3, 1)).toBe('2.5 GB')
    expect(formatBytes(150 * 1024 ** 2)).toBe('150 MB')
  })

  it('is safe on invalid input', () => {
    expect(formatBytes(-5)).toBe('0 B')
    expect(formatBytes(Number.NaN)).toBe('0 B')
  })
})

describe('initialsOf', () => {
  it('derives initials from names and emails', () => {
    expect(initialsOf('Jane Doe')).toBe('JD')
    expect(initialsOf('prince')).toBe('P')
    expect(initialsOf('', 'jane@example.com')).toBe('J')
    expect(initialsOf('   ')).toBe('?')
  })
})
