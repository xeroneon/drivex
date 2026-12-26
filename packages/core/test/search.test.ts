import { describe, expect, it } from 'vitest'
import { buildFtsQuery, copyName, parseSearchQuery } from '../src/search.ts'

describe('parseSearchQuery', () => {
  it('collects free text and quoted phrases', () => {
    const parsed = parseSearchQuery('quarterly "tax return" pdf')
    expect(parsed.text).toEqual(['quarterly', 'tax return', 'pdf'])
    expect(parsed.errors).toEqual([])
  })

  it('parses type filters and aliases', () => {
    const parsed = parseSearchQuery('type:image type:sheets type:pdf')
    expect(parsed.types).toEqual(['image', 'spreadsheet', 'pdf'])
    expect(parsed.text).toEqual([])
  })

  it('parses is: and owner: operators', () => {
    const parsed = parseSearchQuery('is:starred is:trashed owner:me notes')
    expect(parsed.starred).toBe(true)
    expect(parsed.trashed).toBe(true)
    expect(parsed.ownerMe).toBe(true)
    expect(parsed.text).toEqual(['notes'])
  })

  it('parses modified: date ranges in UTC', () => {
    const after = parseSearchQuery('modified:>2026-01-01')
    expect(after.modifiedAfter).toBe(Date.UTC(2026, 0, 1))
    expect(after.modifiedBefore).toBeUndefined()
    const before = parseSearchQuery('modified:<2026-02-01')
    expect(before.modifiedBefore).toBe(Date.UTC(2026, 1, 1))
    const day = parseSearchQuery('modified:2026-01-15')
    expect(day.modifiedAfter).toBe(Date.UTC(2026, 0, 15))
    expect(day.modifiedBefore).toBe(Date.UTC(2026, 0, 16))
  })

  it('reports invalid operators instead of throwing', () => {
    const parsed = parseSearchQuery('type:blob is:nope modified:soon')
    expect(parsed.types).toEqual([])
    expect(parsed.errors.length).toBe(3)
  })

  it('keeps unknown prefix:value as text', () => {
    const parsed = parseSearchQuery('report:final')
    expect(parsed.text).toEqual(['report:final'])
  })

  it('rejects an empty modified range', () => {
    const parsed = parseSearchQuery('modified:>2026-02-01 modified:<2026-01-01')
    expect(parsed.errors).toContain('The modified: range is empty.')
  })
})

describe('buildFtsQuery', () => {
  it('prefixes single words and keeps phrases quoted', () => {
    expect(buildFtsQuery(['report', 'tax return'])).toBe('report* AND "tax return"')
  })

  it('sanitizes FTS syntax and returns null without terms', () => {
    expect(buildFtsQuery(['a-b', 'c"d'])).toBe('a* AND b* AND cd*')
    expect(buildFtsQuery(['***'])).toBeNull()
    expect(buildFtsQuery([])).toBeNull()
  })
})

describe('copyName', () => {
  it('inserts (copy) before the extension for files', () => {
    expect(copyName('report.docx', 'file')).toBe('report (copy).docx')
    expect(copyName('photo', 'file')).toBe('photo (copy)')
    expect(copyName('archive.tar.gz', 'file')).toBe('archive.tar (copy).gz')
  })

  it('appends (copy) to folders', () => {
    expect(copyName('Projects', 'folder')).toBe('Projects (copy)')
  })
})
