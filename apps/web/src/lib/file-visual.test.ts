import { describe, expect, it } from 'vitest'
import { dedupeName, fileVisual, isPreviewable } from './file-visual'

describe('fileVisual', () => {
  it('classifies folders', () => {
    expect(fileVisual({ kind: 'folder', mime: null, name: 'Reports' })).toEqual({
      category: 'folder',
      label: 'Folder',
      thumbnail: false,
    })
  })

  it('classifies images with thumbnails and labels', () => {
    const v = fileVisual({ kind: 'file', mime: 'image/png', name: 'shot.png' })
    expect(v.category).toBe('image')
    expect(v.thumbnail).toBe(true)
    expect(v.label).toBe('PNG image')
    expect(fileVisual({ kind: 'file', mime: 'image/svg+xml', name: 'logo.svg' }).thumbnail).toBe(true)
  })

  it('classifies documents, media, archives and code', () => {
    const cases: Array<[string, string, string]> = [
      ['a.pdf', 'application/pdf', 'pdf'],
      ['a.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'doc'],
      ['a.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'sheet'],
      ['a.pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'slide'],
      ['a.mp3', 'audio/mpeg', 'audio'],
      ['a.mp4', 'video/mp4', 'video'],
      ['a.zip', 'application/zip', 'archive'],
      ['a.ts', 'text/typescript', 'code'],
      ['a.md', 'text/markdown', 'text'],
      ['a.unknown', 'application/octet-stream', 'other'],
    ]
    for (const [name, mime, category] of cases) {
      expect(fileVisual({ kind: 'file', mime, name }).category).toBe(category)
    }
  })

  it('decides previewability', () => {
    expect(isPreviewable({ kind: 'file', mime: 'image/png', name: 'a.png' })).toBe(true)
    expect(isPreviewable({ kind: 'file', mime: 'application/pdf', name: 'a.pdf' })).toBe(true)
    expect(isPreviewable({ kind: 'file', mime: 'text/markdown', name: 'a.md' })).toBe(true)
    expect(isPreviewable({ kind: 'file', mime: 'application/zip', name: 'a.zip' })).toBe(false)
    expect(isPreviewable({ kind: 'folder', mime: null, name: 'a' })).toBe(false)
  })
})

describe('dedupeName', () => {
  it('keeps both names without clobbering', () => {
    expect(dedupeName('report.pdf', [])).toBe('report.pdf')
    expect(dedupeName('report.pdf', ['report.pdf'])).toBe('report (1).pdf')
    expect(dedupeName('report.pdf', ['report.pdf', 'report (1).pdf'])).toBe('report (2).pdf')
  })

  it('handles names without extensions and dotfiles', () => {
    expect(dedupeName('README', ['README'])).toBe('README (1)')
    expect(dedupeName('.gitignore', ['.gitignore'])).toBe('.gitignore (1)')
    expect(dedupeName('archive.tar.gz', ['archive.tar.gz'])).toBe('archive.tar (1).gz')
  })
})
