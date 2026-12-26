import { readFileSync } from 'node:fs'
import { extname } from 'node:path'
import { inflateRawSync, inflateSync } from 'node:zlib'
import { ftsIndexNode, getBlob, type NodeRecord } from '@drivex/db'
import type { RouteDeps } from './deps.ts'
import { blobPath } from './storage/blobs.ts'

/** Hard input caps so uploads never block on huge parsers. */
export const MAX_EXTRACT_INPUT_BYTES = 12 * 1024 * 1024
export const MAX_INDEXED_TEXT_CHARS = 200_000

const TEXT_EXTENSIONS = new Set([
  '.txt', '.text', '.md', '.markdown', '.rst', '.csv', '.tsv', '.json', '.jsonl', '.xml',
  '.yaml', '.yml', '.toml', '.ini', '.cfg', '.conf', '.log', '.html', '.htm', '.xhtml',
  '.css', '.scss', '.less', '.js', '.mjs', '.cjs', '.jsx', '.ts', '.tsx', '.vue', '.svelte',
  '.py', '.rb', '.go', '.rs', '.java', '.kt', '.kts', '.c', '.h', '.cc', '.cpp', '.hpp',
  '.cs', '.php', '.swift', '.sh', '.bash', '.zsh', '.ps1', '.sql', '.graphql', '.gql',
  '.svg', '.ics', '.vcf', '.srt', '.vtt', '.tex', '.org', '.diff', '.patch', '.env',
])

const TEXT_MIMES = new Set([
  'application/json',
  'application/jsonl',
  'application/xml',
  'application/xhtml+xml',
  'application/javascript',
  'application/x-javascript',
  'application/ecmascript',
  'application/typescript',
  'application/x-yaml',
  'application/yaml',
  'application/toml',
  'application/sql',
  'application/graphql',
  'application/rtf',
  'image/svg+xml',
  'text/csv',
  'text/tab-separated-values',
  'text/markdown',
  'text/plain',
  'text/html',
  'text/css',
  'text/javascript',
  'text/xml',
])

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex: string) => safeCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_m, dec: string) => safeCodePoint(Number.parseInt(dec, 10)))
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
}

function safeCodePoint(code: number): string {
  if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return ''
  try {
    return String.fromCodePoint(code)
  } catch {
    return ''
  }
}

/** Decode XML/HTML-ish markup to plain text (keeps block boundaries as newlines). */
function stripMarkup(input: string): string {
  const withoutScripts = input
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
  const withBreaks = withoutScripts
    .replace(/<\/(?:p|div|li|tr|h[1-6]|section|article|td|th|w:p)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
  return decodeXmlEntities(withBreaks)
}

function normalizeExtractedText(input: string): string {
  let controlSafe = ''
  for (const ch of input) {
    const code = ch.charCodeAt(0)
    const isControl =
      code === 0 ||
      (code >= 1 && code <= 8) ||
      code === 11 ||
      code === 12 ||
      (code >= 14 && code <= 31) ||
      code === 127
    controlSafe += isControl ? ' ' : ch
  }
  const cleaned = controlSafe
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  return cleaned.length > MAX_INDEXED_TEXT_CHARS ? cleaned.slice(0, MAX_INDEXED_TEXT_CHARS) : cleaned
}

type ZipEntry = { name: string; data: Buffer }

/** Minimal ZIP reader (central directory; stored + deflate entries). */
export function readZipEntries(bytes: Buffer): ZipEntry[] {
  try {
    let eocd = -1
    const minPos = Math.max(0, bytes.length - 66_000)
    for (let i = bytes.length - 22; i >= minPos; i -= 1) {
      if (bytes.readUInt32LE(i) === 0x06054b50) {
        eocd = i
        break
      }
    }
    if (eocd < 0) return []
    const entryCount = bytes.readUInt16LE(eocd + 10)
    let pointer = bytes.readUInt32LE(eocd + 16)
    if (pointer + entryCount * 46 > bytes.length) return []
    const entries: ZipEntry[] = []
    for (let index = 0; index < entryCount; index += 1) {
      if (pointer + 46 > bytes.length || bytes.readUInt32LE(pointer) !== 0x02014b50) break
      const method = bytes.readUInt16LE(pointer + 10)
      const compressedSize = bytes.readUInt32LE(pointer + 20)
      const nameLen = bytes.readUInt16LE(pointer + 28)
      const extraLen = bytes.readUInt16LE(pointer + 30)
      const commentLen = bytes.readUInt16LE(pointer + 32)
      const localOffset = bytes.readUInt32LE(pointer + 42)
      const name = bytes.subarray(pointer + 46, pointer + 46 + nameLen).toString('utf8')
      pointer += 46 + nameLen + extraLen + commentLen
      if (localOffset + 30 > bytes.length || bytes.readUInt32LE(localOffset) !== 0x04034b50) continue
      const localNameLen = bytes.readUInt16LE(localOffset + 26)
      const localExtraLen = bytes.readUInt16LE(localOffset + 28)
      const dataStart = localOffset + 30 + localNameLen + localExtraLen
      const dataEnd = Math.min(bytes.length, dataStart + compressedSize)
      if (dataStart > bytes.length || dataEnd < dataStart) continue
      const raw = bytes.subarray(dataStart, dataEnd)
      if (method === 0) {
        entries.push({ name, data: raw })
      } else if (method === 8) {
        try {
          entries.push({ name, data: inflateRawSync(raw) })
        } catch {
          // ignore malformed entry
        }
      }
    }
    return entries
  } catch {
    return []
  }
}

function extractOoxmlText(bytes: Buffer, name: string): string {
  const ext = extname(name).toLowerCase()
  const lowerName = name.toLowerCase()
  const entries = readZipEntries(bytes)
  if (entries.length === 0) return ''
  const byName = new Map(entries.map((entry) => [entry.name.replace(/\\/g, '/'), entry.data]))

  if (ext === '.docx' || lowerName.endsWith('.docx')) {
    const parts: string[] = []
    for (const [entryName, data] of byName) {
      if (
        entryName === 'word/document.xml' ||
        /^word\/(header|footer)\d*\.xml$/.test(entryName) ||
        /^word\/(footnotes|endnotes|comments)\.xml$/.test(entryName)
      ) {
        const xml = data.toString('utf8')
        const text = [...xml.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)]
          .map((match) => decodeXmlEntities(match[1] ?? ''))
          .join(' ')
        if (text.trim()) parts.push(text)
      }
    }
    return parts.join('\n')
  }

  if (ext === '.xlsx' || lowerName.endsWith('.xlsx')) {
    const parts: string[] = []
    const shared = byName.get('xl/sharedStrings.xml')
    if (shared) {
      const xml = shared.toString('utf8')
      for (const match of xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)) {
        const text = decodeXmlEntities(match[1] ?? '')
        if (text) parts.push(text)
      }
    }
    for (const [entryName, data] of byName) {
      if (/^xl\/worksheets\/sheet\d*\.xml$/.test(entryName)) {
        const xml = data.toString('utf8')
        for (const match of xml.matchAll(/<is>[\s\S]*?<\/is>/g)) {
          const text = stripMarkup(match[0] ?? '')
          if (text.trim()) parts.push(text)
        }
      }
    }
    return parts.join(' ')
  }

  if (ext === '.pptx' || lowerName.endsWith('.pptx')) {
    const slides = [...byName.entries()]
      .filter(([entryName]) => /^ppt\/(slides\/slide|notesSlides\/notesSlide)\d*\.xml$/.test(entryName))
      .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
    const parts: string[] = []
    for (const [, data] of slides) {
      const xml = data.toString('utf8')
      const text = [...xml.matchAll(/<a:t(?:\s[^>]*)?>([\s\S]*?)<\/a:t>/g)]
        .map((match) => decodeXmlEntities(match[1] ?? ''))
        .join(' ')
      if (text.trim()) parts.push(text)
    }
    return parts.join('\n')
  }

  return ''
}

function decodePdfLiteral(inner: string): string {
  let out = ''
  for (let i = 0; i < inner.length; i += 1) {
    const ch = inner[i] as string
    if (ch !== '\\') {
      out += ch
      continue
    }
    const next = inner[i + 1]
    if (next === undefined) break
    i += 1
    if (next === 'n') out += '\n'
    else if (next === 'r') out += '\r'
    else if (next === 't') out += '\t'
    else if (next === 'b') out += '\b'
    else if (next === 'f') out += '\f'
    else if (next === '(' || next === ')' || next === '\\') out += next
    else if (next === '\n') continue
    else if (next === '\r') {
      if (inner[i + 1] === '\n') i += 1
    } else if (/[0-7]/.test(next)) {
      let oct = next
      for (let k = 0; k < 2; k += 1) {
        const digit = inner[i + 1]
        if (digit !== undefined && /[0-7]/.test(digit)) {
          oct += digit
          i += 1
        } else break
      }
      out += String.fromCharCode(Number.parseInt(oct, 8) & 0xff)
    } else {
      out += next
    }
  }
  return out
}

function decodePdfHex(hex: string): string {
  const compact = hex.replace(/\s+/g, '')
  const padded = compact.length % 2 === 0 ? compact : `${compact}0`
  const bytes = Buffer.from(padded, 'hex')
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    const swapped = Buffer.from(bytes.subarray(2))
    for (let i = 0; i + 1 < swapped.length; i += 2) {
      const tmp = swapped[i] as number
      swapped[i] = swapped[i + 1] as number
      swapped[i + 1] = tmp
    }
    return swapped.toString('utf16le')
  }
  return bytes.toString('latin1')
}

/** Pull text-showing strings from a PDF content stream (Tj/TJ/'/" sequences). */
function extractPdfStreamText(content: string): string {
  const parts: string[] = []
  const tokenRe = /\((?:\\(?:[nrtbf()\\]|[0-7]{1,3}|\r\n?|\n)|[^\\()])*\)|<[0-9A-Fa-f\s]+>/g
  for (const match of content.matchAll(tokenRe)) {
    const token = match[0]
    if (token.startsWith('(')) {
      const text = decodePdfLiteral(token.slice(1, -1))
      if (text.trim()) parts.push(text)
    } else if (token.startsWith('<')) {
      const hex = token.slice(1, -1)
      if (hex.replace(/\s+/g, '').length >= 2) {
        const text = decodePdfHex(hex)
        if (text.trim()) parts.push(text)
      }
    }
  }
  return parts.join(' ')
}

export function extractPdfText(bytes: Buffer): string {
  const latin = bytes.toString('latin1')
  const parts: string[] = []
  const streamRe = /<<([\s\S]*?)>>\s*stream\r?\n/g
  let match: RegExpExecArray | null
  while ((match = streamRe.exec(latin)) !== null) {
    const dict = match[1] ?? ''
    const dataStart = match.index + match[0].length
    const endMarker = latin.indexOf('endstream', dataStart)
    if (endMarker < 0) break
    let dataEnd = endMarker
    while (dataEnd > dataStart && (latin[dataEnd - 1] === '\n' || latin[dataEnd - 1] === '\r')) dataEnd -= 1
    const raw = bytes.subarray(dataStart, dataEnd)
    streamRe.lastIndex = endMarker + 9
    if (/\/Subtype\s*\/Image\b/.test(dict)) continue
    let decoded: Buffer | null = raw
    if (/\/FlateDecode\b/.test(dict)) {
      try {
        decoded = inflateSync(raw)
      } catch {
        try {
          decoded = inflateRawSync(raw)
        } catch {
          decoded = null
        }
      }
    } else if (/\/Filter\b/.test(dict)) {
      // Unsupported filter (DCT/JPX/etc.) — skip binary streams.
      decoded = null
    }
    if (!decoded) continue
    const text = extractPdfStreamText(decoded.toString('latin1'))
    if (text.trim()) parts.push(text)
    if (parts.join(' ').length > MAX_INDEXED_TEXT_CHARS) break
  }
  return parts.join('\n')
}

function isTextLike(mime: string, name: string): boolean {
  if (mime.startsWith('text/')) return true
  if (TEXT_MIMES.has(mime)) return true
  if (mime.includes('json') || mime.includes('xml') || mime.includes('javascript')) return true
  return TEXT_EXTENSIONS.has(extname(name).toLowerCase())
}

/** Pure text extraction for a managed file; returns '' when unsupported. */
export function extractTextFromBytes(bytes: Buffer, mime: string, name: string): string {
  const lowerMime = mime.toLowerCase()
  const lowerName = name.toLowerCase()
  const ext = extname(lowerName)
  try {
    if (
      ext === '.docx' || ext === '.xlsx' || ext === '.pptx' ||
      lowerMime.includes('openxmlformats-officedocument')
    ) {
      return normalizeExtractedText(extractOoxmlText(bytes, lowerName))
    }
    if (ext === '.pdf' || lowerMime === 'application/pdf') {
      return normalizeExtractedText(extractPdfText(bytes))
    }
    if (isTextLike(lowerMime, lowerName)) {
      const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes)
      if (lowerMime === 'text/html' || lowerMime === 'application/xhtml+xml' || ext === '.html' || ext === '.htm') {
        return normalizeExtractedText(stripMarkup(text))
      }
      return normalizeExtractedText(text)
    }
  } catch {
    return ''
  }
  return ''
}

/**
 * Extract and index a managed file's content for FTS. Best-effort: failures
 * never bubble up to the upload/save request.
 */
export function indexNodeContent(deps: RouteDeps, node: Pick<NodeRecord, 'id' | 'name' | 'mime' | 'blobId'>): void {
  try {
    if (!node.blobId) return
    const blob = getBlob(deps.db, node.blobId)
    if (!blob || blob.sizeBytes > MAX_EXTRACT_INPUT_BYTES) return
    const bytes = readFileSync(blobPath(deps.config.dataDir, node.blobId))
    const text = extractTextFromBytes(bytes, node.mime ?? '', node.name)
    ftsIndexNode(deps.db, node.id, node.name, text)
  } catch {
    // best-effort indexing
  }
}
