import type {
  ApiError,
  AuthData,
  CreateNodeRequest,
  CreateUploadRequest,
  ListNodesData,
  LoginRequest,
  LogoutResponse,
  MeData,
  NodeDetailData,
  NodeSummary,
  RevokeResponse,
  SignupRequest,
  SortField,
  SortOrder,
  TrashData,
  UpdateNodeRequest,
  UploadStatus,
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

/** Thrown when an upload chunk request was aborted by the user. */
export class UploadAbortedError extends Error {
  constructor() {
    super('Upload cancelled.')
    this.name = 'UploadAbortedError'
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

// ── Files (M1) ───────────────────────────────────────────────────────────────

export function fetchChildren(
  nodeId: string,
  opts: { sort?: SortField; order?: SortOrder } = {},
  signal?: AbortSignal,
): Promise<ListNodesData> {
  const params = new URLSearchParams()
  if (opts.sort) params.set('sort', opts.sort)
  if (opts.order) params.set('order', opts.order)
  const query = params.toString()
  return apiRequest<ListNodesData>(
    `/api/v1/nodes/${encodeURIComponent(nodeId)}/children${query ? `?${query}` : ''}`,
    { signal },
  )
}

export function fetchNodeDetail(nodeId: string, signal?: AbortSignal): Promise<NodeDetailData> {
  return apiRequest<NodeDetailData>(`/api/v1/nodes/${encodeURIComponent(nodeId)}`, { signal })
}

export function createFolder(parentId: string, name: string): Promise<{ node: NodeSummary }> {
  const body: CreateNodeRequest = { parentId, kind: 'folder', name }
  return apiRequest<{ node: NodeSummary }>('/api/v1/nodes', { method: 'POST', body })
}

export function updateNode(id: string, patch: UpdateNodeRequest): Promise<{ node: NodeSummary }> {
  return apiRequest<{ node: NodeSummary }>(`/api/v1/nodes/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: patch,
  })
}

export function trashNode(id: string): Promise<{ id: string; trashed: boolean }> {
  return apiRequest<{ id: string; trashed: boolean }>(`/api/v1/nodes/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
}

export function restoreNode(id: string): Promise<{ node: NodeSummary }> {
  return apiRequest<{ node: NodeSummary }>(
    `/api/v1/nodes/${encodeURIComponent(id)}/restore`,
    { method: 'POST' },
  )
}

export function fetchTrash(signal?: AbortSignal): Promise<TrashData> {
  return apiRequest<TrashData>('/api/v1/trash', { signal })
}

/** Same-origin URL that streams a file's content (safe to use in img/video/src). */
export function nodeContentUrl(id: string, disposition: 'inline' | 'attachment' = 'inline'): string {
  return `/api/v1/nodes/${encodeURIComponent(id)}/content?disposition=${disposition}`
}

export function createUploadSession(body: CreateUploadRequest): Promise<{ upload: UploadStatus }> {
  return apiRequest<{ upload: UploadStatus }>('/api/v1/uploads', { method: 'POST', body })
}

export function getUploadStatus(id: string): Promise<{ upload: UploadStatus }> {
  return apiRequest<{ upload: UploadStatus }>(`/api/v1/uploads/${encodeURIComponent(id)}`)
}

export function completeUpload(id: string): Promise<{ node: NodeSummary }> {
  return apiRequest<{ node: NodeSummary }>(
    `/api/v1/uploads/${encodeURIComponent(id)}/complete`,
    { method: 'POST' },
  )
}

export function cancelUpload(id: string): Promise<{ id: string }> {
  return apiRequest<{ id: string }>(`/api/v1/uploads/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
}

/**
 * Append one chunk with XHR so upload progress is observable and the request
 * can be aborted. Returns the refreshed upload status (including the new
 * `receivedBytes` offset).
 */
export function putUploadChunk(
  uploadId: string,
  chunk: Blob,
  contentRange: string,
  opts: { onProgress?: (loaded: number) => void; onXhr?: (xhr: XMLHttpRequest) => void } = {},
): Promise<{ upload: UploadStatus }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', `/api/v1/uploads/${encodeURIComponent(uploadId)}`)
    xhr.withCredentials = true
    xhr.setRequestHeader('Content-Type', 'application/octet-stream')
    xhr.setRequestHeader('Content-Range', contentRange)
    opts.onXhr?.(xhr)
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) opts.onProgress?.(event.loaded)
    }
    xhr.onload = () => {
      let payload: unknown = null
      try {
        payload = JSON.parse(xhr.responseText)
      } catch {
        payload = null
      }
      const envelope = payload as
        | { ok?: boolean; data?: { upload: UploadStatus }; error?: ApiError }
        | null
      if (xhr.status >= 200 && xhr.status < 300 && envelope?.ok && envelope.data) {
        resolve(envelope.data)
        return
      }
      reject(
        new ApiClientError(
          xhr.status,
          envelope?.error ?? {
            code: 'unexpected_response',
            message: `Upload failed (${xhr.status}).`,
          },
        ),
      )
    }
    xhr.onerror = () =>
      reject(
        new ApiClientError(0, {
          code: 'network_error',
          message: 'Network error while uploading. Check your connection.',
        }),
      )
    xhr.onabort = () => reject(new UploadAbortedError())
    xhr.send(chunk)
  })
}
