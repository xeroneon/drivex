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

/** "Jane Doe" → "JD"; falls back to the first letter of the email. */
export function initialsOf(name: string, email = ''): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  if (words.length >= 2) {
    return `${words[0]![0] ?? ''}${words[words.length - 1]![0] ?? ''}`.toUpperCase()
  }
  const first = (words[0] ?? email.trim())[0] ?? '?'
  return first.toUpperCase()
}
