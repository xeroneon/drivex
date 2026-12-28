import type { ApiConfig } from './config.ts'

type Operation = {
  method: 'get' | 'post' | 'put' | 'patch' | 'delete'
  path: string
  summary: string
  auth?: 'session' | 'api' | 'public' | 'basic'
  requestBody?: string
}

const JSON_BODY = 'application/json'

/**
 * Small hand-maintained OpenAPI 3.0 description of the DriveX API. Kept next
 * to the routes so both `/api/v1/openapi.json` and the web Developers page can
 * render a useful, offline-readable API reference.
 */
export function buildOpenApiDocument(config: ApiConfig): Record<string, unknown> {
  const operations: Operation[] = [
    { method: 'get', path: '/api/v1/health', summary: 'Service health', auth: 'public' },
    { method: 'get', path: '/api/v1/auth/config', summary: 'Public auth feature flags (password reset, signup)', auth: 'public' },
    { method: 'post', path: '/api/v1/auth/signup', summary: 'Create an account (first account becomes admin)', auth: 'public' },
    { method: 'post', path: '/api/v1/auth/login', summary: 'Sign in (cookie or device bearer)', auth: 'public' },
    { method: 'post', path: '/api/v1/auth/logout', summary: 'Sign out the current session', auth: 'session' },
    { method: 'post', path: '/api/v1/auth/password', summary: 'Change the signed-in user password', auth: 'session', requestBody: JSON_BODY },
    { method: 'post', path: '/api/v1/auth/password/forgot', summary: 'Email a password reset link (requires SMTP)', auth: 'public', requestBody: JSON_BODY },
    { method: 'post', path: '/api/v1/auth/password/reset', summary: 'Redeem a reset/invite token for a new password', auth: 'public', requestBody: JSON_BODY },
    { method: 'get', path: '/api/v1/auth/me', summary: 'Current user, drives and storage', auth: 'session' },
    { method: 'get', path: '/api/v1/auth/sessions', summary: 'List signed-in devices', auth: 'session' },
    { method: 'post', path: '/api/v1/auth/login/2fa', summary: 'Finish a two-factor login challenge', auth: 'public' },
    { method: 'get', path: '/api/v1/auth/2fa', summary: 'Two-factor authentication status', auth: 'session' },
    { method: 'post', path: '/api/v1/auth/2fa/setup', summary: 'Start TOTP two-factor enrollment', auth: 'session' },
    { method: 'post', path: '/api/v1/auth/2fa/enable', summary: 'Confirm and enable two-factor authentication', auth: 'session' },
    { method: 'post', path: '/api/v1/auth/2fa/disable', summary: 'Disable two-factor authentication', auth: 'session' },
    { method: 'delete', path: '/api/v1/auth/sessions/{id}', summary: 'Revoke a device session', auth: 'session' },
    { method: 'get', path: '/api/v1/tokens', summary: 'List app passwords / API tokens', auth: 'session' },
    { method: 'post', path: '/api/v1/tokens', summary: 'Create an app password / API token', auth: 'session' },
    { method: 'delete', path: '/api/v1/tokens/{id}', summary: 'Revoke an app password / API token', auth: 'session' },
    { method: 'get', path: '/api/v1/admin/settings', summary: 'Runtime server settings (admin)', auth: 'session' },
    { method: 'patch', path: '/api/v1/admin/settings', summary: 'Update server settings (admin)', auth: 'session', requestBody: JSON_BODY },
    { method: 'post', path: '/api/v1/admin/users', summary: 'Create a user (password or invite link) (admin)', auth: 'session', requestBody: JSON_BODY },
    { method: 'post', path: '/api/v1/admin/users/{id}/password', summary: 'Admin reset a user password', auth: 'session', requestBody: JSON_BODY },
    { method: 'get', path: '/api/v1/admin/backup', summary: 'Download a full backup archive (.tar.gz) (admin, signed-in session)', auth: 'session' },
    { method: 'get', path: '/api/v1/admin/audit', summary: 'Admin audit log (newest first)', auth: 'session' },
    { method: 'get', path: '/api/v1/nodes/{id}', summary: 'Node details + breadcrumb + role', auth: 'api' },
    { method: 'get', path: '/api/v1/nodes/{id}/children', summary: 'List folder children', auth: 'api' },
    { method: 'post', path: '/api/v1/nodes', summary: 'Create a folder', auth: 'api' },
    { method: 'patch', path: '/api/v1/nodes/{id}', summary: 'Rename and/or move a node', auth: 'api' },
    { method: 'delete', path: '/api/v1/nodes/{id}', summary: 'Move a node to trash', auth: 'api' },
    { method: 'post', path: '/api/v1/nodes/{id}/restore', summary: 'Restore from trash', auth: 'api' },
    { method: 'get', path: '/api/v1/nodes/{id}/content', summary: 'Download / stream content (Range, ETag)', auth: 'api' },
    { method: 'get', path: '/api/v1/nodes/{id}/export', summary: 'Download a file or folder subtree as a ZIP archive', auth: 'api' },
    { method: 'get', path: '/api/v1/nodes/{id}/versions', summary: 'List versions', auth: 'api' },
    { method: 'post', path: '/api/v1/nodes/{id}/versions/{version}/restore', summary: 'Restore a version', auth: 'api' },
    { method: 'get', path: '/api/v1/nodes/{id}/activity', summary: 'Activity feed for a node', auth: 'api' },
    { method: 'get', path: '/api/v1/nodes/{id}/comments', summary: 'List comment threads', auth: 'api' },
    { method: 'post', path: '/api/v1/nodes/{id}/comments', summary: 'Start a comment thread', auth: 'api' },
    { method: 'post', path: '/api/v1/nodes/{id}/grants', summary: 'Share with a user/group', auth: 'api' },
    { method: 'post', path: '/api/v1/nodes/{id}/link', summary: 'Create or update a public link', auth: 'api' },
    { method: 'post', path: '/api/v1/nodes/templates', summary: 'Create a blank Document/Spreadsheet/Presentation', auth: 'api' },
    { method: 'post', path: '/api/v1/nodes/{id}/onlyoffice/config', summary: 'Signed OnlyOffice editor config', auth: 'api' },
    { method: 'post', path: '/api/v1/uploads', summary: 'Start a resumable upload', auth: 'api' },
    { method: 'post', path: '/api/v1/import/takeout', summary: 'Import a Google Takeout ZIP archive into a folder', auth: 'session' },
    { method: 'get', path: '/api/v1/ai/status', summary: 'Whether Ask DriveX inference is configured', auth: 'session' },
    { method: 'post', path: '/api/v1/ai/ask', summary: 'Ask a question grounded in your accessible files', auth: 'session', requestBody: JSON_BODY },
    { method: 'put', path: '/api/v1/uploads/{id}', summary: 'Append a chunk (raw body, Content-Range)', auth: 'api' },
    { method: 'post', path: '/api/v1/uploads/{id}/complete', summary: 'Finish an upload (hash + node)', auth: 'api' },
    { method: 'delete', path: '/api/v1/uploads/{id}', summary: 'Cancel a pending upload', auth: 'api' },
    { method: 'get', path: '/api/v1/starred', summary: 'Starred nodes', auth: 'api' },
    { method: 'get', path: '/api/v1/recent', summary: 'Recently opened nodes', auth: 'api' },
    { method: 'get', path: '/api/v1/search', summary: 'Full-text search with operators', auth: 'api' },
    { method: 'get', path: '/api/v1/storage', summary: 'Storage overview', auth: 'api' },
    { method: 'get', path: '/api/v1/trash', summary: 'Trashed nodes + retention', auth: 'api' },
    { method: 'post', path: '/api/v1/trash/empty', summary: 'Empty trash', auth: 'api' },
    { method: 'get', path: '/api/v1/shared-with-me', summary: 'Nodes shared with the caller', auth: 'api' },
    { method: 'get', path: '/api/v1/notifications', summary: 'In-app notifications', auth: 'api' },
    { method: 'post', path: '/api/v1/notifications/{id}/read', summary: 'Mark notification read', auth: 'api' },
    { method: 'post', path: '/api/v1/notifications/read-all', summary: 'Mark all notifications read', auth: 'api' },
    { method: 'post', path: '/api/v1/push/register', summary: 'Register a UnifiedPush endpoint', auth: 'api' },
    { method: 'get', path: '/api/v1/links/{token}', summary: 'Public link metadata', auth: 'public' },
    { method: 'get', path: '/api/v1/links/{token}/content', summary: 'Public link file content', auth: 'public' },
  ]

  const paths: Record<string, Record<string, unknown>> = {}
  for (const op of operations) {
    const params = [...op.path.matchAll(/\{([^}]+)\}/g)].map((match) => ({
      name: match[1],
      in: 'path',
      required: true,
      schema: { type: 'string' },
    }))
    const security =
      op.auth === 'public'
        ? []
        : op.auth === 'session'
          ? [{ cookieAuth: [] }, { bearerAuth: [] }]
          : [{ cookieAuth: [] }, { bearerAuth: [] }, { apiToken: [] }]
    paths[op.path] = paths[op.path] ?? {}
    paths[op.path]![op.method] = {
      summary: op.summary,
      security,
      ...(params.length > 0 ? { parameters: params } : {}),
      ...(op.method === 'post' || op.method === 'put' || op.method === 'patch'
        ? {
            requestBody: {
              content: { [JSON_BODY]: { schema: { type: 'object' } } },
            },
          }
        : {}),
      responses: {
        '200': { description: 'Success envelope: { ok: true, data }' },
        '400': { description: 'Validation error / api error envelope' },
        '401': { description: 'Authentication required' },
        '404': { description: 'Not found (also used for unauthorized nodes)' },
      },
    }
  }

  // WebDAV is a non-OpenAPI protocol; document its mount point explicitly.
  paths['/dav/{path}'] = {
    get: {
      summary: 'WebDAV gateway (HTTP Basic with an app password; OPTIONS/PROPFIND/GET/PUT/MKCOL/MOVE/COPY/DELETE/LOCK/UNLOCK)',
      security: [{ basicAuth: [] }],
      parameters: [{ name: 'path', in: 'path', required: true, schema: { type: 'string' } }],
      responses: { '207': { description: 'WebDAV multistatus or file bytes' } },
    },
  }

  return {
    openapi: '3.0.3',
    info: {
      title: 'DriveX API',
      version: config.version,
      description:
        'Self-hosted file drive API. Use a session cookie (web), a device bearer token (Android), or create an app password on the Developers page and send it as `Authorization: Bearer dx_…` for scripts. WebDAV lives at `/dav/` with HTTP Basic (email + WebDAV app password).',
    },
    servers: [{ url: config.publicUrl }],
    components: {
      securitySchemes: {
        cookieAuth: { type: 'apiKey', in: 'cookie', name: 'dx_session' },
        bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'device session dxs_…' },
        apiToken: { type: 'http', scheme: 'bearer', bearerFormat: 'app password dx_… (api scope)' },
        basicAuth: { type: 'http', scheme: 'basic', description: 'Email + WebDAV app password' },
      },
    },
    paths,
  }
}

export function renderOpenApiHtml(config: ApiConfig): string {
  const spec = buildOpenApiDocument(config) as {
    info: { title: string; version: string; description: string }
    servers: Array<{ url: string }>
    paths: Record<string, Record<string, { summary?: string; security?: unknown[] }>>
  }
  const rows: string[] = []
  for (const [path, methods] of Object.entries(spec.paths)) {
    for (const [method, op] of Object.entries(methods)) {
      const lock = Array.isArray(op.security) && op.security.length === 0 ? 'public' : 'auth'
      rows.push(
        `<tr><td><code>${method.toUpperCase()}</code></td><td><code>${escapeHtml(path)}</code></td><td>${escapeHtml(op.summary ?? '')}</td><td>${lock}</td></tr>`,
      )
    }
  }
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(spec.info.title)} ${escapeHtml(spec.info.version)}</title>
<style>body{font:15px/1.55 system-ui,sans-serif;background:#09090d;color:#e8e8ee;margin:0;padding:32px}main{max-width:1000px;margin:0 auto}a{color:#a5abfb}code{background:#1a1a24;padding:2px 5px;border-radius:4px}table{border-collapse:collapse;width:100%;margin-top:20px}td,th{border-bottom:1px solid #262634;text-align:left;padding:8px 10px;vertical-align:top}th{color:#a1a1b5}</style></head>
<body><main><h1>${escapeHtml(spec.info.title)} <small>${escapeHtml(spec.info.version)}</small></h1>
<p>${escapeHtml(spec.info.description)}</p>
<p>Base URL: <code>${escapeHtml(spec.servers[0]?.url ?? '')}</code> · <a href="/api/v1/openapi.json">OpenAPI JSON</a> · <a href="/developers">Manage app passwords</a></p>
<table><thead><tr><th>Method</th><th>Path</th><th>Summary</th><th>Access</th></tr></thead><tbody>${rows.join('')}</tbody></table>
</main></body></html>`
}

function escapeHtml(input: string): string {
  return input
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}
