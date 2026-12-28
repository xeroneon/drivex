import { createMiddleware, createStart } from '@tanstack/react-start'
import { setResponseHeader } from '@tanstack/react-start/server'

/** OnlyOffice origin (editor script + iframe); empty when not configured. */
const officeOrigin = (() => {
  const raw = process.env.DRIVEX_ONLYOFFICE_PUBLIC_URL?.trim()
  if (!raw) return ''
  try {
    return new URL(raw).origin
  } catch {
    return ''
  }
})()

function cspDirectives(): string {
  const office = officeOrigin ? [officeOrigin] : []
  const list = (base: string[]) => [...base, ...office].join(' ')
  return [
    "default-src 'self'",
    `script-src ${list(["'self'", "'unsafe-inline'"])}`,
    `style-src ${list(["'self'", "'unsafe-inline'"])}`,
    `img-src ${list(["'self'", "data:", "blob:"])}`,
    `font-src ${list(["'self'", "data:"])}`,
    `connect-src ${list(["'self'"])}`,
    `frame-src ${list(["'self'"])}`,
    `worker-src ${list(["'self'", "blob:"])}`,
    "form-action 'self'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "object-src 'none'",
  ].join('; ')
}

function securityHeadersMap(): Record<string, string> {
  return {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'same-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
    // No third-party origins except the configured OnlyOffice editor (SSR emits inline
    // hydration scripts/styles, hence 'unsafe-inline').
    'Content-Security-Policy': cspDirectives(),
  }
}

/**
 * True when this request's Host matches the configured public origin and that
 * origin uses https, so plain-http requests through a proxy get redirected.
 */
function isPublicHttpsHost(host: string): boolean {
  const raw = process.env.DRIVEX_PUBLIC_URL?.trim()
  if (!raw) return false
  try {
    const publicUrl = new URL(raw)
    return publicUrl.protocol === 'https:' && publicUrl.hostname.toLowerCase() === host.toLowerCase()
  } catch {
    return false
  }
}

/**
 * Security headers on every response, and an explicit http → https redirect
 * only when a proxy told us the public request came in over http.
 */
const securityHeaders = createMiddleware({ type: 'request' }).server(async ({ next, request }) => {
  const url = new URL(request.url)
  const forwarded = (request.headers.get('x-forwarded-proto') ?? '').split(',')[0]?.trim().toLowerCase()
  const host = (request.headers.get('host') ?? url.host).split(':')[0] ?? ''
  const isPublicHost = isPublicHttpsHost(host)

  if (isPublicHost && forwarded === 'http') {
    return new Response(null, {
      status: 308,
      headers: { location: `https://${url.host}${url.pathname}${url.search}` },
    })
  }

  const result = await next()
  try {
    for (const [name, value] of Object.entries(securityHeadersMap())) {
      setResponseHeader(name, value)
    }
    if (host && forwarded === 'https') {
      setResponseHeader('Strict-Transport-Security', 'max-age=31536000')
    }
  } catch {
    // Header setting is best-effort; never fail a request over it.
  }
  return result
})

export const startInstance = createStart(() => ({
  requestMiddleware: [securityHeaders],
}))
