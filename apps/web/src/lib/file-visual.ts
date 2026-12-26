import type { NodeSummary } from '@drivex/contract'

export type FileCategory =
  | 'folder'
  | 'image'
  | 'pdf'
  | 'doc'
  | 'sheet'
  | 'slide'
  | 'text'
  | 'code'
  | 'audio'
  | 'video'
  | 'archive'
  | 'other'

export type FileVisual = {
  category: FileCategory
  /** Short human label, e.g. "PNG image", "PDF document". */
  label: string
  /** True when the grid may render the file's own content as a thumbnail. */
  thumbnail: boolean
}

const IMAGE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'image/avif',
  'image/bmp',
  'image/svg+xml',
  'image/x-icon',
])

const TEXT_EXT = new Set(['txt', 'md', 'markdown', 'log', 'csv', 'tsv', 'rtf'])
const CODE_EXT = new Set([
  'js', 'mjs', 'jsx', 'ts', 'tsx', 'py', 'rb', 'go', 'rs', 'sh', 'css', 'html', 'htm', 'json',
  'yaml', 'yml', 'xml', 'sql', 'toml', 'ini', 'conf', 'c', 'h', 'cpp', 'java', 'kt',
])

function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : ''
}

const EXT_LABEL: Record<string, string> = {
  png: 'PNG image',
  jpg: 'JPEG image',
  jpeg: 'JPEG image',
  gif: 'GIF image',
  webp: 'WebP image',
  avif: 'AVIF image',
  bmp: 'BMP image',
  svg: 'SVG image',
  ico: 'Icon',
  heic: 'HEIC image',
  pdf: 'PDF document',
  doc: 'Word document',
  docx: 'Word document',
  odt: 'Document',
  rtf: 'Rich text',
  xls: 'Excel spreadsheet',
  xlsx: 'Excel spreadsheet',
  ods: 'Spreadsheet',
  ppt: 'PowerPoint presentation',
  pptx: 'PowerPoint presentation',
  odp: 'Presentation',
  zip: 'ZIP archive',
  tar: 'TAR archive',
  gz: 'Gzip archive',
  tgz: 'Gzip archive',
  '7z': '7z archive',
  rar: 'RAR archive',
  mp3: 'MP3 audio',
  wav: 'WAV audio',
  flac: 'FLAC audio',
  aac: 'AAC audio',
  m4a: 'M4A audio',
  ogg: 'OGG audio',
  mp4: 'MP4 video',
  m4v: 'MP4 video',
  webm: 'WebM video',
  mov: 'QuickTime video',
  mkv: 'MKV video',
  avi: 'AVI video',
  md: 'Markdown',
  txt: 'Text file',
  log: 'Log file',
  csv: 'CSV file',
  json: 'JSON file',
  html: 'HTML file',
  htm: 'HTML file',
  epub: 'EPUB book',
}

/** Classify a node for the UI: category, label and thumbnail eligibility. */
export function fileVisual(node: Pick<NodeSummary, 'kind' | 'mime' | 'name'>): FileVisual {
  if (node.kind === 'folder') return { category: 'folder', label: 'Folder', thumbnail: false }
  const mime = (node.mime ?? '').toLowerCase()
  const ext = extensionOf(node.name)

  if (IMAGE_MIMES.has(mime) || (mime.startsWith('image/') && mime !== 'image/heic')) {
    return { category: 'image', label: EXT_LABEL[ext] ?? 'Image', thumbnail: true }
  }
  if (mime === 'application/pdf' || ext === 'pdf') {
    return { category: 'pdf', label: 'PDF document', thumbnail: false }
  }
  if (
    mime.includes('wordprocessingml') ||
    mime === 'application/msword' ||
    mime.includes('opendocument.text') ||
    ['doc', 'docx', 'odt', 'rtf'].includes(ext)
  ) {
    return { category: 'doc', label: EXT_LABEL[ext] ?? 'Document', thumbnail: false }
  }
  if (
    mime.includes('spreadsheetml') ||
    mime === 'application/vnd.ms-excel' ||
    mime.includes('opendocument.spreadsheet') ||
    ['xls', 'xlsx', 'ods', 'csv', 'tsv'].includes(ext)
  ) {
    return { category: 'sheet', label: EXT_LABEL[ext] ?? 'Spreadsheet', thumbnail: false }
  }
  if (
    mime.includes('presentationml') ||
    mime === 'application/vnd.ms-powerpoint' ||
    mime.includes('opendocument.presentation') ||
    ['ppt', 'pptx', 'odp'].includes(ext)
  ) {
    return { category: 'slide', label: EXT_LABEL[ext] ?? 'Presentation', thumbnail: false }
  }
  if (mime.startsWith('audio/') || ['mp3', 'wav', 'flac', 'aac', 'm4a', 'ogg', 'opus'].includes(ext)) {
    return { category: 'audio', label: EXT_LABEL[ext] ?? 'Audio', thumbnail: false }
  }
  if (mime.startsWith('video/') || ['mp4', 'm4v', 'webm', 'mov', 'mkv', 'avi', 'ogv'].includes(ext)) {
    return { category: 'video', label: EXT_LABEL[ext] ?? 'Video', thumbnail: false }
  }
  if (
    mime.includes('zip') ||
    mime.includes('gzip') ||
    mime.includes('tar') ||
    mime.includes('compressed') ||
    mime.includes('rar') ||
    ['zip', 'tar', 'gz', 'tgz', 'bz2', 'xz', '7z', 'rar', 'iso'].includes(ext)
  ) {
    return { category: 'archive', label: EXT_LABEL[ext] ?? 'Archive', thumbnail: false }
  }
  if (CODE_EXT.has(ext)) {
    return { category: 'code', label: `${ext.toUpperCase()} file`, thumbnail: false }
  }
  if (mime.startsWith('text/') || TEXT_EXT.has(ext) || mime === 'application/json') {
    return { category: 'text', label: EXT_LABEL[ext] ?? 'Text file', thumbnail: false }
  }
  return { category: 'other', label: ext ? `${ext.toUpperCase()} file` : 'File', thumbnail: false }
}

/** True when the preview modal can show the file inline (with our safe mapping). */
export function isPreviewable(node: Pick<NodeSummary, 'kind' | 'mime' | 'name'>): boolean {
  if (node.kind !== 'file') return false
  const { category } = fileVisual(node)
  return ['image', 'pdf', 'text', 'code', 'audio', 'video'].includes(category)
}

/**
 * Keep both uploads when a name collides: "report.pdf" → "report (1).pdf".
 * Used by the web client before starting an upload into a folder that
 * already contains a file with the same name.
 */
export function dedupeName(name: string, existing: Iterable<string>): string {
  const taken = new Set(existing)
  if (!taken.has(name)) return name
  const dot = name.lastIndexOf('.')
  const hasExt = dot > 0 && dot < name.length - 1
  const base = hasExt ? name.slice(0, dot) : name
  const ext = hasExt ? name.slice(dot) : ''
  for (let i = 1; i < 10000; i += 1) {
    const candidate = `${base} (${i})${ext}`
    if (!taken.has(candidate)) return candidate
  }
  return `${base} (${Date.now()})${ext}`
}
