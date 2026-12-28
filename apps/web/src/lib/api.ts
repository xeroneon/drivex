import type {
  ActivityData,
  ApiTokensData,
  AdminVolumesData,
  AddDriveMemberRequest,
  CreateVolumeRequest,
  DriveMember,
  DriveMembersData,
  DriveSummary,
  UpdateDriveMemberRequest,
  VolumeScanData,
  VolumeSummary,
  CreateApiTokenRequest,
  CreatedApiToken,
  Comment,
  CommentThread,
  CommentsData,
  CreateCommentRequest,
  CreateTemplateRequest,
  NotificationsData,
  OnlyOfficeConfigData,
  PushRegisterRequest,
  AddGrantRequest,
  AdminCreateUserRequest,
  AdminUpdateUserRequest,
  AdminUser,
  AiStatus,
  AskAnswer,
  AdminUsersData,
  AdminSettingsData,
  AuditLogData,
  ServerSettings,
  UpdateServerSettingsRequest,
  ApiError,
  AuthConfig,
  AuthData,
  AdminCreateUserData,
  AdminResetPasswordRequest,
  ChangePasswordRequest,
  ForgotPasswordRequest,
  ResetPasswordRequest,
  CopyNodeRequest,
  CreateNodeRequest,
  GrantSummary,
  GrantsData,
  GroupSummary,
  GroupsData,
  LinkGrantSummary,
  LinkShareRequest,
  PublicCommentsData,
  PublicLinkInfo,
  SharedWithMeData,
  CreateUploadRequest,
  ListNodesData,
  LoginRequest,
  LoginResult,
  LoginTwoFactorRequest,
  LogoutResponse,
  TwoFactorEnabled,
  TwoFactorSetup,
  TwoFactorStatus,
  MeData,
  NodeDetailData,
  NodeListData,
  NodeSummary,
  RevokeResponse,
  SearchData,
  SessionsData,
  TakeoutImportData,
  SignupRequest,
  SortField,
  SortOrder,
  StarData,
  StorageOverviewData,
  TrashData,
  UpdateNodeRequest,
  UploadStatus,
  VersionsData,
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

export function apiLogin(payload: LoginRequest): Promise<LoginResult> {
  return apiRequest<LoginResult>('/api/v1/auth/login', { method: 'POST', body: payload })
}

export function apiLoginTwoFactor(payload: LoginTwoFactorRequest): Promise<AuthData> {
  return apiRequest<AuthData>('/api/v1/auth/login/2fa', { method: 'POST', body: payload })
}

export function fetchTwoFactorStatus(signal?: AbortSignal): Promise<TwoFactorStatus> {
  return apiRequest<TwoFactorStatus>('/api/v1/auth/2fa', { signal })
}

export function apiTwoFactorSetup(): Promise<TwoFactorSetup> {
  return apiRequest<TwoFactorSetup>('/api/v1/auth/2fa/setup', { method: 'POST', body: {} })
}

export function apiTwoFactorEnable(code: string): Promise<TwoFactorEnabled> {
  return apiRequest<TwoFactorEnabled>('/api/v1/auth/2fa/enable', { method: 'POST', body: { code } })
}

export function apiTwoFactorDisable(password: string, code: string): Promise<TwoFactorEnabled> {
  return apiRequest<TwoFactorEnabled>('/api/v1/auth/2fa/disable', { method: 'POST', body: { password, code } })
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

export function fetchAuthConfig(signal?: AbortSignal): Promise<AuthConfig> {
  return apiRequest<AuthConfig>('/api/v1/auth/config', { signal })
}

export function apiChangePassword(body: ChangePasswordRequest): Promise<{ changed: true }> {
  return apiRequest<{ changed: true }>('/api/v1/auth/password', { method: 'POST', body })
}

export function apiForgotPassword(body: ForgotPasswordRequest): Promise<{ sent: true }> {
  return apiRequest<{ sent: true }>('/api/v1/auth/password/forgot', { method: 'POST', body })
}

export function apiResetPassword(body: ResetPasswordRequest): Promise<{ reset: true }> {
  return apiRequest<{ reset: true }>('/api/v1/auth/password/reset', { method: 'POST', body })
}

export function fetchSessions(signal?: AbortSignal): Promise<SessionsData> {
  return apiRequest<SessionsData>('/api/v1/auth/sessions', { signal })
}

export function apiRevokeSession(id: string): Promise<RevokeResponse> {
  return apiRequest<{ id: string }>(`/api/v1/auth/sessions/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  }).then((data) => ({ ok: true as const, data }))
}

export async function importTakeoutZip(parentId: string, file: File): Promise<TakeoutImportData> {
  let res: Response
  try {
    res = await fetch(`/api/v1/import/takeout?parentId=${encodeURIComponent(parentId)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/zip' },
      credentials: 'same-origin',
      body: file,
    })
  } catch {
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
    if (envelope.ok === true) return envelope.data as TakeoutImportData
    if (envelope.error) throw new ApiClientError(res.status, envelope.error)
  }
  throw new ApiClientError(res.status, {
    code: 'unexpected_response',
    message: `Unexpected response from the server (${res.status}).`,
  })
}

export function fetchAiStatus(signal?: AbortSignal): Promise<AiStatus> {
  return apiRequest<AiStatus>('/api/v1/ai/status', { signal })
}

export function askDriveX(question: string): Promise<AskAnswer> {
  return apiRequest<AskAnswer>('/api/v1/ai/ask', { method: 'POST', body: { question } })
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

// ── Discovery (M3) ───────────────────────────────────────────────────────────

export function setNodeStar(id: string, starred: boolean): Promise<StarData> {
  return apiRequest<StarData>(`/api/v1/nodes/${encodeURIComponent(id)}/star`, {
    method: starred ? 'POST' : 'DELETE',
  })
}

export function fetchStarred(signal?: AbortSignal): Promise<NodeListData> {
  return apiRequest<NodeListData>('/api/v1/starred', { signal })
}

export function fetchRecent(signal?: AbortSignal): Promise<NodeListData> {
  return apiRequest<NodeListData>('/api/v1/recent', { signal })
}

export function searchNodes(q: string, signal?: AbortSignal): Promise<SearchData> {
  const params = new URLSearchParams()
  if (q) params.set('q', q)
  return apiRequest<SearchData>(`/api/v1/search${params.toString() ? `?${params.toString()}` : ''}`, {
    signal,
  })
}

export function fetchStorageOverview(signal?: AbortSignal): Promise<StorageOverviewData> {
  return apiRequest<StorageOverviewData>('/api/v1/storage', { signal })
}

export function copyNode(id: string, body: CopyNodeRequest = {}): Promise<{ node: NodeSummary }> {
  return apiRequest<{ node: NodeSummary }>(`/api/v1/nodes/${encodeURIComponent(id)}/copy`, {
    method: 'POST',
    body,
  })
}

export function deleteNodeForever(id: string): Promise<{ id: string; deleted: boolean }> {
  return apiRequest<{ id: string; deleted: boolean }>(
    `/api/v1/nodes/${encodeURIComponent(id)}/permanent`,
    { method: 'DELETE' },
  )
}

export function emptyTrash(): Promise<{ deleted: number }> {
  return apiRequest<{ deleted: number }>('/api/v1/trash/empty', { method: 'POST' })
}

export function fetchVersions(id: string, signal?: AbortSignal): Promise<VersionsData> {
  return apiRequest<VersionsData>(`/api/v1/nodes/${encodeURIComponent(id)}/versions`, { signal })
}

export function restoreVersion(id: string, version: number): Promise<{ node: NodeSummary }> {
  return apiRequest<{ node: NodeSummary }>(
    `/api/v1/nodes/${encodeURIComponent(id)}/versions/${version}/restore`,
    { method: 'POST' },
  )
}

export function versionContentUrl(
  id: string,
  version: number,
  disposition: 'inline' | 'attachment' = 'attachment',
): string {
  return `/api/v1/nodes/${encodeURIComponent(id)}/versions/${version}/content?disposition=${disposition}`
}

export function fetchActivity(id: string, signal?: AbortSignal): Promise<ActivityData> {
  return apiRequest<ActivityData>(`/api/v1/nodes/${encodeURIComponent(id)}/activity`, { signal })
}

// ── Sharing (M4) ─────────────────────────────────────────────────────────────

export function fetchGrants(nodeId: string, signal?: AbortSignal): Promise<GrantsData> {
  return apiRequest<GrantsData>(`/api/v1/nodes/${encodeURIComponent(nodeId)}/grants`, { signal })
}

export function addGrant(
  nodeId: string,
  body: AddGrantRequest,
): Promise<{ grant: GrantSummary; grants: GrantsData }> {
  return apiRequest<{ grant: GrantSummary; grants: GrantsData }>(
    `/api/v1/nodes/${encodeURIComponent(nodeId)}/grants`,
    { method: 'POST', body },
  )
}

export function removeGrant(nodeId: string, grantId: string): Promise<{ id: string }> {
  return apiRequest<{ id: string }>(
    `/api/v1/nodes/${encodeURIComponent(nodeId)}/grants/${encodeURIComponent(grantId)}`,
    { method: 'DELETE' },
  )
}

export function shareLink(
  nodeId: string,
  body: LinkShareRequest,
): Promise<{ link: LinkGrantSummary; grants: GrantsData }> {
  return apiRequest<{ link: LinkGrantSummary; grants: GrantsData }>(
    `/api/v1/nodes/${encodeURIComponent(nodeId)}/link`,
    { method: 'POST', body },
  )
}

export function revokeLink(nodeId: string): Promise<{ id: string }> {
  return apiRequest<{ id: string }>(`/api/v1/nodes/${encodeURIComponent(nodeId)}/link`, {
    method: 'DELETE',
  })
}

export function fetchSharedWithMe(signal?: AbortSignal): Promise<SharedWithMeData> {
  return apiRequest<SharedWithMeData>('/api/v1/shared-with-me', { signal })
}

export function fetchGroups(signal?: AbortSignal): Promise<GroupsData> {
  return apiRequest<GroupsData>('/api/v1/groups', { signal })
}

export function createGroup(name: string): Promise<{ group: GroupSummary }> {
  return apiRequest<{ group: GroupSummary }>('/api/v1/groups', { method: 'POST', body: { name } })
}

export function addGroupMember(groupId: string, email: string): Promise<{ group: GroupSummary }> {
  return apiRequest<{ group: GroupSummary }>(
    `/api/v1/groups/${encodeURIComponent(groupId)}/members`,
    { method: 'POST', body: { email } },
  )
}

export function removeGroupMember(groupId: string, userId: string): Promise<{ group: GroupSummary }> {
  return apiRequest<{ group: GroupSummary }>(
    `/api/v1/groups/${encodeURIComponent(groupId)}/members/${encodeURIComponent(userId)}`,
    { method: 'DELETE' },
  )
}

// Public link endpoints (no auth; credentials carry the unlock cookie if set).
export function fetchPublicLink(token: string, signal?: AbortSignal): Promise<PublicLinkInfo> {
  return apiRequest<PublicLinkInfo>(`/api/v1/links/${encodeURIComponent(token)}`, { signal })
}

export function unlockPublicLink(token: string, password: string): Promise<{ unlocked: true }> {
  return apiRequest<{ unlocked: true }>(`/api/v1/links/${encodeURIComponent(token)}/unlock`, {
    method: 'POST',
    body: { password },
  })
}

export function fetchPublicChildren(
  token: string,
  nodeId: string,
  signal?: AbortSignal,
): Promise<{ parent: NodeSummary; breadcrumb: Array<{ id: string; name: string }>; children: NodeSummary[] }> {
  return apiRequest<{
    parent: NodeSummary
    breadcrumb: Array<{ id: string; name: string }>
    children: NodeSummary[]
  }>(
    `/api/v1/links/${encodeURIComponent(token)}/nodes/${encodeURIComponent(nodeId)}/children`,
    { signal },
  )
}

export function fetchPublicComments(
  token: string,
  nodeId: string,
  signal?: AbortSignal,
): Promise<PublicCommentsData> {
  return apiRequest<PublicCommentsData>(
    `/api/v1/links/${encodeURIComponent(token)}/nodes/${encodeURIComponent(nodeId)}/comments`,
    { signal },
  )
}

export function publicContentUrl(
  token: string,
  nodeId: string,
  disposition: 'inline' | 'attachment' = 'inline',
): string {
  return `/api/v1/links/${encodeURIComponent(token)}/nodes/${encodeURIComponent(nodeId)}/content?disposition=${disposition}`
}

// ── Admin (M4) ───────────────────────────────────────────────────────────────

export function fetchAdminUsers(signal?: AbortSignal): Promise<AdminUsersData> {
  return apiRequest<AdminUsersData>('/api/v1/admin/users', { signal })
}

export function adminCreateUser(body: AdminCreateUserRequest): Promise<AdminCreateUserData> {
  return apiRequest<AdminCreateUserData>('/api/v1/admin/users', { method: 'POST', body })
}

export function adminResetPassword(
  id: string,
  body: AdminResetPasswordRequest,
): Promise<{ user: AdminUser }> {
  return apiRequest<{ user: AdminUser }>(`/api/v1/admin/users/${encodeURIComponent(id)}/password`, {
    method: 'POST',
    body,
  })
}

export function adminUpdateUser(
  id: string,
  body: AdminUpdateUserRequest,
): Promise<{ user: AdminUser }> {
  return apiRequest<{ user: AdminUser }>(`/api/v1/admin/users/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body,
  })
}

export function fetchAdminSettings(signal?: AbortSignal): Promise<AdminSettingsData> {
  return apiRequest<AdminSettingsData>('/api/v1/admin/settings', { signal })
}

export function adminUpdateSettings(
  body: UpdateServerSettingsRequest,
): Promise<{ settings: ServerSettings }> {
  return apiRequest<{ settings: ServerSettings }>('/api/v1/admin/settings', {
    method: 'PATCH',
    body,
  })
}

export function fetchAdminAudit(
  params: { limit?: number; before?: number; action?: string; actor?: string } = {},
  signal?: AbortSignal,
): Promise<AuditLogData> {
  const query = new URLSearchParams()
  if (params.limit !== undefined) query.set('limit', String(params.limit))
  if (params.before !== undefined) query.set('before', String(params.before))
  if (params.action) query.set('action', params.action)
  if (params.actor) query.set('actor', params.actor)
  const suffix = query.toString()
  return apiRequest<AuditLogData>(`/api/v1/admin/audit${suffix ? `?${suffix}` : ''}`, { signal })
}

/** Same-origin URL that streams a file's content (safe to use in img/video/src). */
export function nodeContentUrl(id: string, disposition: 'inline' | 'attachment' = 'inline'): string {
  return `/api/v1/nodes/${encodeURIComponent(id)}/content?disposition=${disposition}`
}

/** Same-origin URL that downloads a file or folder subtree as a ZIP archive. */
export function nodeExportUrl(id: string): string {
  return `/api/v1/nodes/${encodeURIComponent(id)}/export`
}

/** Same-origin URL that streams a full server backup (admin only). */
export function adminBackupUrl(): string {
  return '/api/v1/admin/backup'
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


// ── Collaboration (M5) ───────────────────────────────────────────────────────

export function fetchComments(nodeId: string, signal?: AbortSignal): Promise<CommentsData> {
  return apiRequest<CommentsData>(`/api/v1/nodes/${nodeId}/comments`, { signal })
}

export function createComment(nodeId: string, body: string): Promise<{ thread: CommentThread }> {
  return apiRequest<{ thread: CommentThread }>(`/api/v1/nodes/${nodeId}/comments`, {
    method: 'POST',
    body: { body } satisfies CreateCommentRequest,
  })
}

export function replyComment(threadId: string, body: string): Promise<{ comment: Comment }> {
  return apiRequest<{ comment: Comment }>(`/api/v1/threads/${threadId}/replies`, {
    method: 'POST',
    body: { body } satisfies CreateCommentRequest,
  })
}

export function resolveCommentThread(threadId: string, resolved: boolean): Promise<{ thread: CommentThread }> {
  return apiRequest<{ thread: CommentThread }>(`/api/v1/threads/${threadId}`, {
    method: 'PATCH',
    body: { resolved },
  })
}

export function deleteCommentThread(threadId: string): Promise<{ id: string; deleted: boolean }> {
  return apiRequest<{ id: string; deleted: boolean }>(`/api/v1/threads/${threadId}`, {
    method: 'DELETE',
  })
}

export function createTemplate(
  body: CreateTemplateRequest,
): Promise<{ node: NodeSummary }> {
  return apiRequest<{ node: NodeSummary }>('/api/v1/nodes/templates', {
    method: 'POST',
    body,
  })
}

export function fetchOnlyOfficeConfig(nodeId: string, ticket?: string): Promise<OnlyOfficeConfigData> {
  const query = ticket ? `?ticket=${encodeURIComponent(ticket)}` : ''
  return apiRequest<OnlyOfficeConfigData>(`/api/v1/nodes/${nodeId}/onlyoffice/config${query}`, {
    method: 'POST',
    body: {},
  })
}

export function fetchNotifications(signal?: AbortSignal): Promise<NotificationsData> {
  return apiRequest<NotificationsData>('/api/v1/notifications', { signal })
}

export function markNotificationRead(id: string): Promise<{ id: string; read: boolean }> {
  return apiRequest<{ id: string; read: boolean }>(`/api/v1/notifications/${id}/read`, {
    method: 'POST',
    body: {},
  })
}

export function markAllNotificationsRead(): Promise<{ updated: number }> {
  return apiRequest<{ updated: number }>('/api/v1/notifications/read-all', {
    method: 'POST',
    body: {},
  })
}

export function registerPushEndpoint(body: PushRegisterRequest): Promise<{ id: string }> {
  return apiRequest<{ id: string }>('/api/v1/push/register', { method: 'POST', body })
}

export function unregisterPushEndpoint(endpoint: string): Promise<{ removed: boolean }> {
  return apiRequest<{ removed: boolean }>('/api/v1/push/unregister', {
    method: 'POST',
    body: { endpoint },
  })
}


// ── M6: app passwords / API tokens ──────────────────────────────────────────

export function fetchApiTokens(signal?: AbortSignal): Promise<ApiTokensData> {
  return apiRequest<ApiTokensData>('/api/v1/tokens', { signal })
}

export function createApiToken(body: CreateApiTokenRequest): Promise<CreatedApiToken> {
  return apiRequest<CreatedApiToken>('/api/v1/tokens', { method: 'POST', body })
}

export function revokeApiToken(id: string): Promise<{ id: string; revoked: true }> {
  return apiRequest<{ id: string; revoked: true }>(`/api/v1/tokens/${id}`, { method: 'DELETE' })
}

// ── M7: mounted volumes & shared drives ──────────────────────────────────────

export function fetchAdminVolumes(signal?: AbortSignal): Promise<AdminVolumesData> {
  return apiRequest<AdminVolumesData>('/api/v1/admin/volumes', { signal })
}

export function createVolume(body: CreateVolumeRequest): Promise<{ volume: VolumeSummary }> {
  return apiRequest<{ volume: VolumeSummary }>('/api/v1/admin/volumes', { method: 'POST', body })
}

export function scanVolume(id: string): Promise<VolumeScanData> {
  return apiRequest<VolumeScanData>(`/api/v1/admin/volumes/${id}/scan`, { method: 'POST' })
}

export function deleteVolume(id: string): Promise<{ id: string }> {
  return apiRequest<{ id: string }>(`/api/v1/admin/volumes/${id}`, { method: 'DELETE' })
}

export function fetchDrives(signal?: AbortSignal): Promise<{ drives: DriveSummary[] }> {
  return apiRequest<{ drives: DriveSummary[] }>('/api/v1/drives', { signal })
}

export function createSharedDrive(name: string): Promise<{ drive: DriveSummary }> {
  return apiRequest<{ drive: DriveSummary }>('/api/v1/drives', { method: 'POST', body: { name } })
}

export function renameDrive(id: string, name: string): Promise<{ drive: DriveSummary }> {
  return apiRequest<{ drive: DriveSummary }>(`/api/v1/drives/${id}`, { method: 'PATCH', body: { name } })
}

export function deleteSharedDrive(id: string): Promise<{ id: string; deleted: boolean }> {
  return apiRequest<{ id: string; deleted: boolean }>(`/api/v1/drives/${id}`, { method: 'DELETE' })
}

export function fetchDriveMembers(id: string, signal?: AbortSignal): Promise<DriveMembersData> {
  return apiRequest<DriveMembersData>(`/api/v1/drives/${id}/members`, { signal })
}

export function addDriveMember(id: string, body: AddDriveMemberRequest): Promise<{ member: DriveMember }> {
  return apiRequest<{ member: DriveMember }>(`/api/v1/drives/${id}/members`, { method: 'POST', body })
}

export function updateDriveMember(
  id: string,
  userId: string,
  body: UpdateDriveMemberRequest,
): Promise<{ member: DriveMember }> {
  return apiRequest<{ member: DriveMember }>(`/api/v1/drives/${id}/members/${userId}`, {
    method: 'PATCH',
    body,
  })
}

export function removeDriveMember(id: string, userId: string): Promise<{ id: string; removed: boolean }> {
  return apiRequest<{ id: string; removed: boolean }>(`/api/v1/drives/${id}/members/${userId}`, {
    method: 'DELETE',
  })
}

export function fetchDriveTrash(id: string, signal?: AbortSignal): Promise<TrashData> {
  return apiRequest<TrashData>(`/api/v1/drives/${id}/trash`, { signal })
}

export function emptyDriveTrash(id: string): Promise<{ deleted: number }> {
  return apiRequest<{ deleted: number }>(`/api/v1/drives/${id}/trash/empty`, { method: 'POST' })
}
