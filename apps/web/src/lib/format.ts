/** Human-readable byte size, e.g. 16106127360 → "15 GB". */
export function formatBytes(bytes: number, fractionDigits = 0): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  const digits = unit === 0 ? 0 : value >= 100 ? 0 : fractionDigits
  return `${value.toFixed(digits)} ${units[unit]}`
}

/** Fill percentage (0–100) for storage meters. */
export function usagePercent(used: number, quota: number): number {
  if (!Number.isFinite(used) || !Number.isFinite(quota) || quota <= 0) return 0
  return Math.max(0, Math.min(100, (used / quota) * 100))
}

/** "Jane Doe" → "JD"; falls back to the first letter of the email. */
export function initialsOf(name: string, email = ''): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  if (words.length >= 2) {
    return `${words[0]![0] ?? ''}${words[words.length - 1]![0] ?? ''}`.toUpperCase()
  }
  const first = (words[0] ?? email.trim())[0] ?? '?'
  return first.toUpperCase()
}

/** ISO timestamp → short local date, e.g. "Dec 25, 2026". */
export function formatDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date)
}

/** ISO timestamp → compact local date, e.g. "Dec 25" (card metadata). */
export function formatShortDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(date)
}

/** ISO timestamp → local date + time, e.g. "Dec 25, 2026, 3:12 PM". */
export function formatDateTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date)
}
