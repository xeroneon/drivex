/** Helpers for parsing local/agent volume driver config JSON. */
export function parseDriverConfig(raw: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

export function parseConfigRoot(raw: string): string | null {
  const root = parseDriverConfig(raw).root
  return typeof root === 'string' && root.trim().length > 0 ? root.trim() : null
}

export function parseConfigUrl(raw: string): string | null {
  const url = parseDriverConfig(raw).url
  return typeof url === 'string' && url.trim().length > 0 ? url.trim() : null
}
