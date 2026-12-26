import { describe, expect, it } from 'vitest'
import { parseRangeHeader } from '../src/range.ts'

describe('parseRangeHeader', () => {
  it('returns full when no header or unknown unit', () => {
    expect(parseRangeHeader(undefined, 100)).toEqual({ kind: 'full' })
    expect(parseRangeHeader('', 100)).toEqual({ kind: 'full' })
    expect(parseRangeHeader('items=0-10', 100)).toEqual({ kind: 'full' })
  })

  it('parses explicit, open-ended and suffix ranges', () => {
    expect(parseRangeHeader('bytes=0-9', 100)).toEqual({ kind: 'partial', start: 0, end: 9 })
    expect(parseRangeHeader('bytes=10-', 100)).toEqual({ kind: 'partial', start: 10, end: 99 })
    expect(parseRangeHeader('bytes=-20', 100)).toEqual({ kind: 'partial', start: 80, end: 99 })
    expect(parseRangeHeader('bytes=50-500', 100)).toEqual({ kind: 'partial', start: 50, end: 99 })
    expect(parseRangeHeader('bytes=-500', 100)).toEqual({ kind: 'partial', start: 0, end: 99 })
  })

  it('rejects unsatisfiable or malformed ranges', () => {
    expect(parseRangeHeader('bytes=100-', 100)).toEqual({ kind: 'unsatisfiable' })
    expect(parseRangeHeader('bytes=20-10', 100)).toEqual({ kind: 'unsatisfiable' })
    expect(parseRangeHeader('bytes=-', 100)).toEqual({ kind: 'unsatisfiable' })
    expect(parseRangeHeader('bytes=0-1,4-5', 100)).toEqual({ kind: 'unsatisfiable' })
    expect(parseRangeHeader('bytes=0-', 0)).toEqual({ kind: 'unsatisfiable' })
    expect(parseRangeHeader('bytes=abc', 100)).toEqual({ kind: 'unsatisfiable' })
  })
})
