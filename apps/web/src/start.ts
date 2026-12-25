import { createMiddleware, createStart } from '@tanstack/react-start'
import { setResponseHeader } from '@tanstack/react-start/server'

const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  // No third-party origins. SSR emits inline hydration scripts/styles.
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "object-src 'none'",
  ].join('; '),
}

/**
 * Security headers on every response, and an explicit http → https redirect
 * only when a proxy told us the public request came in over http.
 */
const securityHeaders = createMiddleware({ type: 'request' }).server(async ({ next, request }) => {
  const url = new URL(request.url)
  const forwarded = (request.headers.get('x-forwarded-proto') ?? '').split(',')[0]?.trim().toLowerCase()
  const host = (request.headers.get('host') ?? url.host).split(':')[0] ?? ''
  const isPublicHost = /\.xeroneon\.dev$/i.test(host)

  if (isPublicHost && forwarded === 'http') {
    return new Response(null, {
      status: 308,
      headers: { location: `https://${url.host}${url.pathname}${url.search}` },
    })
  }

  const result = await next()
  try {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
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
