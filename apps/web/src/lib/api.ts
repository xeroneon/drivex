import type {
  ApiError,
  AuthData,
  LoginRequest,
  LogoutResponse,
  MeData,
  RevokeResponse,
  SignupRequest,
} from '@drivex/contract'

export class ApiClientError extends Error {
  readonly status: number
  readonly code: string
  readonly details?: Record<string, unknown>

  constructor(status: number, error: ApiError) {
    super(error.message)
    this.name = 'ApiClientError'
    this.status = status
    this.code = error.code
    this.details = error.details
  }
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'DELETE' | 'PATCH'
  body?: unknown
  signal?: AbortSignal
}

/** Fetch a `/api/v1` JSON endpoint on the same origin. Cookies ride along. */
export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, signal } = options
  const headers: Record<string, string> = { accept: 'application/json' }
  if (body !== undefined) headers['content-type'] = 'application/json'

  let res: Response
  try {
    res = await fetch(path, {
      method,
      headers,
      credentials: 'same-origin',
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    })
  } catch (err) {
    if ((err as { name?: string }).name === 'AbortError') throw err
    throw new ApiClientError(0, {
      code: 'network_error',
      message: 'Could not reach the DriveX server. Check your connection and try again.',
    })
  }

  let payload: unknown = null
  try {
    payload = await res.json()
  } catch {
    payload = null
  }

  if (payload && typeof payload === 'object' && 'ok' in payload) {
    const envelope = payload as { ok: boolean; data?: unknown; error?: ApiError }
    if (envelope.ok === true) return envelope.data as T
    if (envelope.error) throw new ApiClientError(res.status, envelope.error)
  }
  throw new ApiClientError(res.status, {
    code: 'unexpected_response',
    message: `Unexpected response from the server (${res.status}).`,
  })
}

/** Current user, or `null` when not signed in. */
export async function fetchMe(signal?: AbortSignal): Promise<MeData | null> {
  try {
    return await apiRequest<MeData>('/api/v1/auth/me', { signal })
  } catch (err) {
    if (err instanceof ApiClientError && err.code === 'auth_required') return null
    throw err
  }
}

export function apiLogin(payload: LoginRequest): Promise<AuthData> {
  return apiRequest<AuthData>('/api/v1/auth/login', { method: 'POST', body: payload })
}

export function apiSignup(payload: SignupRequest): Promise<AuthData> {
  return apiRequest<AuthData>('/api/v1/auth/signup', { method: 'POST', body: payload })
}

export function apiLogout(): Promise<LogoutResponse> {
  return apiRequest<{ revoked: boolean }>('/api/v1/auth/logout', { method: 'POST' }).then((data) => ({
    ok: true as const,
    data,
  }))
}

export function apiRevokeSession(id: string): Promise<RevokeResponse> {
  return apiRequest<{ id: string }>(`/api/v1/auth/sessions/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  }).then((data) => ({ ok: true as const, data }))
}
