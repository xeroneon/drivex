export type ParsedRange =
  | { kind: 'full' }
  | { kind: 'partial'; start: number; end: number }
  | { kind: 'unsatisfiable' }

/**
 * Parse a single-range `Range: bytes=…` header against a resource size.
 * Multi-range and malformed byte ranges are reported as unsatisfiable (416);
 * non-`bytes` units are ignored (full response).
 */
export function parseRangeHeader(header: string | null | undefined, size: number): ParsedRange {
  if (!header) return { kind: 'full' }
  const trimmed = header.trim()
  if (!trimmed.toLowerCase().startsWith('bytes=')) return { kind: 'full' }
  const spec = trimmed.slice(6).trim()
  const match = /^(\d*)-(\d*)$/.exec(spec)
  if (!match) return { kind: 'unsatisfiable' }
  const startRaw = match[1] ?? ''
  const endRaw = match[2] ?? ''
  if (startRaw === '' && endRaw === '') return { kind: 'unsatisfiable' }
  if (size <= 0) return { kind: 'unsatisfiable' }

  if (startRaw === '') {
    // suffix range: last N bytes
    const suffix = Number(endRaw)
    if (!Number.isSafeInteger(suffix) || suffix <= 0) return { kind: 'unsatisfiable' }
    const start = Math.max(0, size - suffix)
    return { kind: 'partial', start, end: size - 1 }
  }
  const start = Number(startRaw)
  if (!Number.isSafeInteger(start) || start < 0 || start >= size) return { kind: 'unsatisfiable' }
  if (endRaw === '') return { kind: 'partial', start, end: size - 1 }
  const endRequested = Number(endRaw)
  if (!Number.isSafeInteger(endRequested) || endRequested < start) return { kind: 'unsatisfiable' }
  return { kind: 'partial', start, end: Math.min(endRequested, size - 1) }
}
