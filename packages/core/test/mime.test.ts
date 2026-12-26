import { describe, expect, it } from 'vitest'
import { inlineContentType, mimeFromName, normalizeMime } from '../src/mime.ts'

describe('mimeFromName', () => {
  it('maps common extensions', () => {
    expect(mimeFromName('photo.PNG')).toBe('image/png')
    expect(mimeFromName('doc.pdf')).toBe('application/pdf')
    expect(mimeFromName('notes.md')).toBe('text/markdown')
    expect(mimeFromName('clip.mp4')).toBe('video/mp4')
    expect(mimeFromName('song.flac')).toBe('audio/flac')
    expect(mimeFromName('archive.tar.gz')).toBe('application/gzip')
  })

  it('falls back to octet-stream', () => {
    expect(mimeFromName('README')).toBe('application/octet-stream')
    expect(mimeFromName('.gitignore')).toBe('application/octet-stream')
    expect(mimeFromName('file.unknownext')).toBe('application/octet-stream')
  })
})

describe('normalizeMime', () => {
  it('prefers the extension over a client-supplied type', () => {
    expect(normalizeMime('image/png', 'evil.html')).toBe('text/html')
    expect(normalizeMime('text/html', 'safe.png')).toBe('image/png')
  })

  it('uses a syntactically valid client type for extension-less names only', () => {
    expect(normalizeMime('image/jpeg', 'noext')).toBe('image/jpeg')
    expect(normalizeMime('not a mime', 'noext')).toBe('application/octet-stream')
    expect(normalizeMime(undefined, 'noext')).toBe('application/octet-stream')
  })
})

describe('inlineContentType', () => {
  it('allows previews for safe media', () => {
    expect(inlineContentType('image/png')).toBe('image/png')
    expect(inlineContentType('video/mp4')).toBe('video/mp4')
    expect(inlineContentType('application/pdf')).toBe('application/pdf')
  })

  it('downgrades markup/text to plain text', () => {
    expect(inlineContentType('text/html')).toBe('text/plain; charset=utf-8')
    expect(inlineContentType('text/markdown')).toBe('text/plain; charset=utf-8')
    expect(inlineContentType('application/json')).toBe('text/plain; charset=utf-8')
  })

  it('refuses inline for active or unknown types', () => {
    expect(inlineContentType('application/zip')).toBeNull()
    expect(inlineContentType('application/javascript')).toBeNull()
    expect(inlineContentType('application/octet-stream')).toBeNull()
    expect(inlineContentType(null)).toBeNull()
  })
})
