/**
 * Drive-style search query parser (docs/PLAN.md §5.4).
 *
 * Free text feeds FTS5; operators filter the candidate set:
 *   type:image|video|audio|pdf|text|document|spreadsheet|presentation|archive|folder|other
 *   is:starred  is:trashed  owner:me
 *   modified:>2026-01-01  modified:<2026-02-01  modified:2026-01-15
 *
 * Pure and dependency-free so both the API and tests share the exact rules.
 */
export type SearchTypeFilter =
  | 'folder'
  | 'image'
  | 'video'
  | 'audio'
  | 'pdf'
  | 'text'
  | 'document'
  | 'spreadsheet'
  | 'presentation'
  | 'archive'
  | 'other'

/** SQL-friendly description of a `type:` filter. */
export type SearchTypePredicate = {
  kind?: 'folder' | 'file'
  mimePrefixes?: string[]
  mimes?: string[]
  /** File must NOT start with any of these MIME prefixes (used by `other`). */
  excludeMimePrefixes?: string[]
  excludeMimes?: string[]
}

const OFFICE_DOC_MIMES = [
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.oasis.opendocument.text',
  'application/rtf',
]
const SHEET_MIMES = [
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.oasis.opendocument.spreadsheet',
  'text/csv',
  'text/tab-separated-values',
]
const SLIDES_MIMES = [
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.oasis.opendocument.presentation',
]
const ARCHIVE_MIMES = [
  'application/zip',
  'application/x-tar',
  'application/gzip',
  'application/x-bzip2',
  'application/x-xz',
  'application/x-7z-compressed',
  'application/vnd.rar',
  'application/x-iso9660-image',
]
const TEXT_EXTRA_MIMES = [
  'application/json',
  'application/yaml',
  'application/xml',
  'application/sql',
  'application/javascript',
]

export const SEARCH_TYPE_PREDICATES: Record<SearchTypeFilter, SearchTypePredicate> = {
  folder: { kind: 'folder' },
  image: { kind: 'file', mimePrefixes: ['image/'] },
  video: { kind: 'file', mimePrefixes: ['video/'] },
  audio: { kind: 'file', mimePrefixes: ['audio/'] },
  pdf: { kind: 'file', mimes: ['application/pdf'] },
  text: { kind: 'file', mimePrefixes: ['text/'], mimes: TEXT_EXTRA_MIMES },
  document: {
    kind: 'file',
    mimePrefixes: ['text/'],
    mimes: [...OFFICE_DOC_MIMES, 'application/pdf', ...TEXT_EXTRA_MIMES],
  },
  spreadsheet: { kind: 'file', mimes: SHEET_MIMES, mimePrefixes: [] },
  presentation: { kind: 'file', mimes: SLIDES_MIMES },
  archive: { kind: 'file', mimes: ARCHIVE_MIMES },
  other: {
    kind: 'file',
    excludeMimePrefixes: ['image/', 'video/', 'audio/', 'text/'],
    excludeMimes: [...OFFICE_DOC_MIMES, ...SHEET_MIMES, ...SLIDES_MIMES, ...ARCHIVE_MIMES, 'application/pdf', ...TEXT_EXTRA_MIMES],
  },
}

const TYPE_ALIASES: Record<string, SearchTypeFilter> = {
  folder: 'folder',
  folders: 'folder',
  image: 'image',
  images: 'image',
  photo: 'image',
  photos: 'image',
  video: 'video',
  videos: 'video',
  audio: 'audio',
  music: 'audio',
  pdf: 'pdf',
  text: 'text',
  txt: 'text',
  document: 'document',
  documents: 'document',
  doc: 'document',
  docs: 'document',
  spreadsheet: 'spreadsheet',
  spreadsheets: 'spreadsheet',
  sheet: 'spreadsheet',
  sheets: 'spreadsheet',
  presentation: 'presentation',
  presentations: 'presentation',
  slide: 'presentation',
  slides: 'presentation',
  archive: 'archive',
  archives: 'archive',
  other: 'other',
}

const DAY_MS = 24 * 60 * 60 * 1000

export type ParsedSearchQuery = {
  raw: string
  /** Free-text terms for FTS5 (quoted phrases keep spaces). */
  text: string[]
  types: SearchTypeFilter[]
  starred: boolean
  trashed: boolean
  ownerMe: boolean
  /** Inclusive lower bound on modified_at (unix ms). */
  modifiedAfter?: number
  /** Exclusive upper bound on modified_at (unix ms). */
  modifiedBefore?: number
  /** Human-readable operator problems (unknown type, bad date, …). */
  errors: string[]
}

function parseDay(value: string): { start: number; end: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  const start = Date.UTC(year, month - 1, day)
  const check = new Date(start)
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null
  }
  return { start, end: start + DAY_MS }
}

/** Split a raw query into whitespace-separated tokens, keeping "quoted phrases". */
function tokenize(raw: string): string[] {
  const tokens: string[] = []
  const pattern = /"([^"]*)"|(\S+)/g
  let match: RegExpExecArray | null
  while ((match = pattern.exec(raw)) !== null) {
    if (match[1] !== undefined) {
      const phrase = match[1].trim()
      if (phrase) tokens.push(`"${phrase}"`)
    } else if (match[2]) {
      tokens.push(match[2])
    }
  }
  return tokens
}

export function parseSearchQuery(raw: string): ParsedSearchQuery {
  const result: ParsedSearchQuery = {
    raw,
    text: [],
    types: [],
    starred: false,
    trashed: false,
    ownerMe: false,
    errors: [],
  }
  for (const token of tokenize(raw)) {
    if (token.startsWith('"') && token.endsWith('"') && token.length >= 2) {
      const phrase = token.slice(1, -1).trim()
      if (phrase) result.text.push(phrase)
      continue
    }
    const colon = token.indexOf(':')
    if (colon > 0) {
      const op = token.slice(0, colon).toLowerCase()
      const value = token.slice(colon + 1)
      if (op === 'type') {
        const mapped = TYPE_ALIASES[value.toLowerCase()]
        if (!mapped) {
          result.errors.push(`Unknown type filter: ${value}`)
        } else if (!result.types.includes(mapped)) {
          result.types.push(mapped)
        }
        continue
      }
      if (op === 'is') {
        const v = value.toLowerCase()
        if (v === 'starred' || v === 'favorite' || v === 'favourited') {
          result.starred = true
        } else if (v === 'trashed' || v === 'trash') {
          result.trashed = true
        } else {
          result.errors.push(`Unknown is: filter (try is:starred or is:trashed)`)
        }
        continue
      }
      if (op === 'owner') {
        if (value.toLowerCase() === 'me') {
          result.ownerMe = true
        } else {
          result.errors.push('Only owner:me is supported.')
        }
        continue
      }
      if (op === 'modified') {
        const first = value[0]
        if (first === '>' || first === '<') {
          const day = parseDay(value.slice(1))
          if (!day) {
            result.errors.push('Use modified:>YYYY-MM-DD or modified:<YYYY-MM-DD')
          } else if (first === '>') {
            result.modifiedAfter = Math.max(result.modifiedAfter ?? 0, day.start)
          } else {
            result.modifiedBefore = Math.min(result.modifiedBefore ?? Infinity, day.start)
          }
        } else {
          const day = parseDay(value)
          if (!day) {
            result.errors.push('Use modified:YYYY-MM-DD, modified:>YYYY-MM-DD or modified:<YYYY-MM-DD')
          } else {
            result.modifiedAfter = Math.max(result.modifiedAfter ?? 0, day.start)
            result.modifiedBefore = Math.min(result.modifiedBefore ?? Infinity, day.end)
          }
        }
        continue
      }
      // Unknown `word:value` — keep as ordinary text (e.g. a filename with a colon).
    }
    if (token.trim()) result.text.push(token)
  }
  if (result.modifiedAfter !== undefined && result.modifiedBefore !== undefined && result.modifiedAfter > result.modifiedBefore) {
    result.errors.push('The modified: range is empty.')
  }
  return result
}

/**
 * Build the FTS5 MATCH expression for free-text terms. Each term becomes a
 * quoted prefix token; quoted phrases stay exact. Returns null when there is
 * no text to search (operator-only queries list matching rows by date).
 */
export function buildFtsQuery(textTerms: string[]): string | null {
  const parts: string[] = []
  for (const raw of textTerms) {
    const cleaned = raw
      .split('')
      .filter((ch) => {
        const code = ch.charCodeAt(0)
        return code > 0x1f && code !== 0x7f && ch !== '"'
      })
      .join('')
      .trim()
    if (!cleaned) continue
    if (/\s/.test(cleaned)) {
      parts.push(`"${cleaned}"`)
      continue
    }
    const words = cleaned.split(/[^\p{L}\p{N}_]+/u).filter(Boolean)
    for (const word of words) parts.push(`${word}*`)
  }
  return parts.length > 0 ? parts.join(' AND ') : null
}

/** `report.docx` → `report (copy).docx`; folders become `Name (copy)`. */
export function copyName(name: string, kind: 'folder' | 'file'): string {
  if (kind === 'file') {
    const dot = name.lastIndexOf('.')
    if (dot > 0 && dot < name.length - 1) {
      return `${name.slice(0, dot)} (copy)${name.slice(dot)}`
    }
  }
  return `${name} (copy)`
}
