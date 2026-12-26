/**
 * DriveX API contract (docs/PLAN.md §7). Source of truth for the `/api/v1`
 * JSON surface, shared by the API, the web app and (from M2) the Android
 * client. JSON fixtures under `fixtures/` are validated against these schemas
 * in both the TS and Kotlin test suites so the clients cannot drift.
 */
import { z } from 'zod'

export const API_VERSION = 'v1'
export const API_PREFIX = `/api/${API_VERSION}`

export const ERROR_CODES = {
  validation: 'validation_error',
  authRequired: 'auth_required',
  invalidCredentials: 'invalid_credentials',
  emailTaken: 'email_taken',
  signupDisabled: 'signup_disabled',
  accountDisabled: 'account_disabled',
  csrfRejected: 'csrf_rejected',
  notFound: 'not_found',
  forbidden: 'forbidden',
  conflict: 'conflict',
  quotaExceeded: 'quota_exceeded',
  payloadTooLarge: 'payload_too_large',
  internal: 'internal_error',
} as const
export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES]

/** All timestamps in JSON are ISO-8601 UTC strings; DB stores unix ms. */
export const isoTimestampSchema = z.iso.datetime()

// ── Envelopes ────────────────────────────────────────────────────────────────
export const apiErrorSchema = z.object({
  code: z.string(),
  message: z.string(),
  details: z.record(z.string(), z.unknown()).optional(),
})
export const apiErrorEnvelopeSchema = z.object({
  ok: z.literal(false),
  error: apiErrorSchema,
})
export const okEnvelope = <T extends z.ZodType>(data: T) =>
  z.object({ ok: z.literal(true), data })

// ── Health ───────────────────────────────────────────────────────────────────
export const healthDataSchema = z.object({
  name: z.literal('drivex'),
  version: z.string(),
  status: z.literal('ok'),
})
export const healthResponseSchema = okEnvelope(healthDataSchema)

// ── Identity ─────────────────────────────────────────────────────────────────
export const userRoleSchema = z.enum(['admin', 'user'])
export const publicUserSchema = z.object({
  id: z.string(),
  email: z.string(),
  displayName: z.string(),
  role: userRoleSchema,
  quotaBytes: z.number().int().nonnegative(),
  createdAt: isoTimestampSchema,
})

export const storageSchema = z.object({
  usedBytes: z.number().int().nonnegative(),
  quotaBytes: z.number().int().nonnegative(),
})

export const clientKindSchema = z.enum(['browser', 'device'])
export const roleSchema = z.enum(['viewer', 'commenter', 'editor', 'organizer', 'owner'])
export const driveKindSchema = z.enum(['personal', 'shared', 'mount'])
export const driveSummarySchema = z.object({
  id: z.string(),
  kind: driveKindSchema,
  name: z.string(),
  role: roleSchema,
  rootNodeId: z.string(),
})

export const sessionInfoSchema = z.object({
  id: z.string(),
  kind: clientKindSchema,
  deviceName: z.string().nullable(),
  createdAt: isoTimestampSchema,
  lastUsedAt: isoTimestampSchema,
  expiresAt: isoTimestampSchema,
})

// ── Auth requests ────────────────────────────────────────────────────────────
export const signupRequestSchema = z.object({
  email: z.string().min(3).max(254),
  password: z.string().min(1).max(200),
  displayName: z.string().max(80).optional(),
  client: clientKindSchema.optional(),
  deviceName: z.string().max(80).optional(),
})
export const loginRequestSchema = z.object({
  email: z.string().min(3).max(254),
  password: z.string().min(1).max(200),
  client: clientKindSchema.optional(),
  deviceName: z.string().max(80).optional(),
})

// ── Auth responses ───────────────────────────────────────────────────────────
export const authDataSchema = z.object({
  user: publicUserSchema,
  drives: z.array(driveSummarySchema),
  storage: storageSchema,
  session: sessionInfoSchema,
  /** Present once for `client: "device"` logins only; never for browser logins. */
  token: z.string().optional(),
})
export const authResponseSchema = okEnvelope(authDataSchema)

export const meDataSchema = z.object({
  user: publicUserSchema,
  drives: z.array(driveSummarySchema),
  storage: storageSchema,
  session: sessionInfoSchema,
})
export const meResponseSchema = okEnvelope(meDataSchema)

export const sessionListItemSchema = sessionInfoSchema.extend({ current: z.boolean() })
export const sessionsDataSchema = z.object({ sessions: z.array(sessionListItemSchema) })
export const sessionsResponseSchema = okEnvelope(sessionsDataSchema)

export const logoutDataSchema = z.object({ revoked: z.boolean() })
export const logoutResponseSchema = okEnvelope(logoutDataSchema)

export const revokeDataSchema = z.object({ id: z.string() })
export const revokeResponseSchema = okEnvelope(revokeDataSchema)

// ── Nodes ────────────────────────────────────────────────────────────────────
export const nodeKindSchema = z.enum(['folder', 'file'])
export const nodeSummarySchema = z.object({
  id: z.string(),
  driveId: z.string(),
  parentId: z.string().nullable(),
  kind: nodeKindSchema,
  name: z.string(),
  mime: z.string().nullable(),
  sizeBytes: z.number().int().nonnegative().nullable(),
  version: z.number().int().nonnegative(),
  createdAt: isoTimestampSchema,
  modifiedAt: isoTimestampSchema,
  trashedAt: isoTimestampSchema.nullable(),
  inTrash: z.boolean(),
  /** Whether the signed-in caller has starred this node. */
  starred: z.boolean(),
})
export const breadcrumbItemSchema = z.object({ id: z.string(), name: z.string() })

export const nodeDetailDataSchema = z.object({
  node: nodeSummarySchema,
  breadcrumb: z.array(breadcrumbItemSchema),
  role: roleSchema,
})
export const nodeDetailResponseSchema = okEnvelope(nodeDetailDataSchema)

export const listNodesDataSchema = z.object({
  parent: nodeSummarySchema,
  breadcrumb: z.array(breadcrumbItemSchema),
  children: z.array(nodeSummarySchema),
})
export const listNodesResponseSchema = okEnvelope(listNodesDataSchema)

export const sortFieldSchema = z.enum(['name', 'modified', 'size'])
export const sortOrderSchema = z.enum(['asc', 'desc'])
export const listNodesQuerySchema = z.object({
  sort: sortFieldSchema.optional(),
  order: sortOrderSchema.optional(),
})

export const createNodeRequestSchema = z.object({
  parentId: z.string().min(1),
  kind: z.literal('folder'),
  name: z.string().min(1).max(255),
})
export const updateNodeRequestSchema = z
  .object({
    name: z.string().min(1).max(255).optional(),
    parentId: z.string().min(1).optional(),
  })
  .refine((value) => value.name !== undefined || value.parentId !== undefined, {
    message: 'Provide name and/or parentId',
  })

export const nodeActionResponseSchema = okEnvelope(z.object({ node: nodeSummarySchema }))
export const deleteNodeDataSchema = z.object({ id: z.string(), trashed: z.boolean() })
export const deleteNodeResponseSchema = okEnvelope(deleteNodeDataSchema)

export const trashDataSchema = z.object({
  items: z.array(nodeSummarySchema),
  /** Days a trashed item is kept before automatic purge. */
  retentionDays: z.number().int().positive(),
})
export const trashResponseSchema = okEnvelope(trashDataSchema)

// ── Discovery (M3): star, copy, forever-delete, versions, activity, search ───
export const starDataSchema = z.object({ id: z.string(), starred: z.boolean() })
export const starResponseSchema = okEnvelope(starDataSchema)

export const copyNodeRequestSchema = z
  .object({
    name: z.string().min(1).max(255).optional(),
    parentId: z.string().min(1).optional(),
  })
  .optional()
export const copyNodeResponseSchema = okEnvelope(z.object({ node: nodeSummarySchema }))

export const deleteForeverDataSchema = z.object({ id: z.string(), deleted: z.boolean() })
export const deleteForeverResponseSchema = okEnvelope(deleteForeverDataSchema)

export const emptyTrashDataSchema = z.object({ deleted: z.number().int().nonnegative() })
export const emptyTrashResponseSchema = okEnvelope(emptyTrashDataSchema)

export const versionSummarySchema = z.object({
  id: z.string(),
  version: z.number().int().positive(),
  sizeBytes: z.number().int().nonnegative(),
  mime: z.string().nullable(),
  createdBy: z.string(),
  createdByName: z.string().nullable(),
  createdAt: isoTimestampSchema,
  note: z.string().nullable(),
  current: z.boolean(),
})
export const versionsDataSchema = z.object({ versions: z.array(versionSummarySchema) })
export const versionsResponseSchema = okEnvelope(versionsDataSchema)
export const restoreVersionResponseSchema = okEnvelope(z.object({ node: nodeSummarySchema }))

export const activityActorSchema = z.object({
  id: z.string(),
  displayName: z.string(),
  email: z.string(),
})
export const activityItemSchema = z.object({
  id: z.number().int(),
  action: z.string(),
  detail: z.record(z.string(), z.unknown()).nullable(),
  createdAt: isoTimestampSchema,
  actor: activityActorSchema.nullable(),
})
export const activityDataSchema = z.object({ items: z.array(activityItemSchema) })
export const activityResponseSchema = okEnvelope(activityDataSchema)

export const nodeListDataSchema = z.object({ items: z.array(nodeSummarySchema) })
export const starredResponseSchema = okEnvelope(nodeListDataSchema)
export const recentResponseSchema = okEnvelope(nodeListDataSchema)

export const searchQuerySchema = z.object({
  q: z.string().max(500).optional(),
})
export const searchDataSchema = z.object({
  items: z.array(nodeSummarySchema),
  query: z.string(),
  errors: z.array(z.string()),
})
export const searchResponseSchema = okEnvelope(searchDataSchema)

export const storageOverviewDataSchema = z.object({
  usedBytes: z.number().int().nonnegative(),
  quotaBytes: z.number().int().nonnegative(),
  trashedBytes: z.number().int().nonnegative(),
  versionsBytes: z.number().int().nonnegative(),
  fileCount: z.number().int().nonnegative(),
  folderCount: z.number().int().nonnegative(),
  trashedCount: z.number().int().nonnegative(),
  disk: z.object({
    totalBytes: z.number().int().nonnegative(),
    freeBytes: z.number().int().nonnegative(),
  }),
})
export const storageOverviewResponseSchema = okEnvelope(storageOverviewDataSchema)

// ── Uploads ──────────────────────────────────────────────────────────────────
export const createUploadRequestSchema = z.object({
  parentId: z.string().min(1),
  name: z.string().min(1).max(255),
  sizeBytes: z.number().int().nonnegative(),
  mime: z.string().max(255).optional(),
  /** When set, the completed upload becomes a new version of this file node. */
  replaceNodeId: z.string().min(1).optional(),
})
export const uploadStatusSchema = z.object({
  id: z.string(),
  parentId: z.string(),
  name: z.string(),
  sizeBytes: z.number().int().nonnegative(),
  receivedBytes: z.number().int().nonnegative(),
  chunkSize: z.number().int().positive(),
  status: z.enum(['pending', 'complete']),
  nodeId: z.string().nullable(),
  expiresAt: isoTimestampSchema,
})
export const uploadStatusResponseSchema = okEnvelope(z.object({ upload: uploadStatusSchema }))
export const completeUploadResponseSchema = okEnvelope(z.object({ node: nodeSummarySchema }))
export const deleteUploadResponseSchema = okEnvelope(z.object({ id: z.string() }))

// ── Inferred types ───────────────────────────────────────────────────────────
export type ApiError = z.infer<typeof apiErrorSchema>
export type ApiErrorEnvelope = z.infer<typeof apiErrorEnvelopeSchema>
export type HealthData = z.infer<typeof healthDataSchema>
export type HealthResponse = z.infer<typeof healthResponseSchema>
export type UserRole = z.infer<typeof userRoleSchema>
export type PublicUser = z.infer<typeof publicUserSchema>
export type Storage = z.infer<typeof storageSchema>
export type ClientKind = z.infer<typeof clientKindSchema>
export type Role = z.infer<typeof roleSchema>
export type DriveKind = z.infer<typeof driveKindSchema>
export type DriveSummary = z.infer<typeof driveSummarySchema>
export type SessionInfo = z.infer<typeof sessionInfoSchema>
export type SignupRequest = z.infer<typeof signupRequestSchema>
export type LoginRequest = z.infer<typeof loginRequestSchema>
export type AuthData = z.infer<typeof authDataSchema>
export type AuthResponse = z.infer<typeof authResponseSchema>
export type MeData = z.infer<typeof meDataSchema>
export type MeResponse = z.infer<typeof meResponseSchema>
export type SessionListItem = z.infer<typeof sessionListItemSchema>
export type SessionsData = z.infer<typeof sessionsDataSchema>
export type SessionsResponse = z.infer<typeof sessionsResponseSchema>
export type LogoutResponse = z.infer<typeof logoutResponseSchema>
export type RevokeResponse = z.infer<typeof revokeResponseSchema>
export type NodeKind = z.infer<typeof nodeKindSchema>
export type NodeSummary = z.infer<typeof nodeSummarySchema>
export type BreadcrumbItem = z.infer<typeof breadcrumbItemSchema>
export type NodeDetailData = z.infer<typeof nodeDetailDataSchema>
export type NodeDetailResponse = z.infer<typeof nodeDetailResponseSchema>
export type ListNodesData = z.infer<typeof listNodesDataSchema>
export type ListNodesResponse = z.infer<typeof listNodesResponseSchema>
export type SortField = z.infer<typeof sortFieldSchema>
export type SortOrder = z.infer<typeof sortOrderSchema>
export type CreateNodeRequest = z.infer<typeof createNodeRequestSchema>
export type UpdateNodeRequest = z.infer<typeof updateNodeRequestSchema>
export type NodeActionResponse = z.infer<typeof nodeActionResponseSchema>
export type DeleteNodeResponse = z.infer<typeof deleteNodeResponseSchema>
export type StarData = z.infer<typeof starDataSchema>
export type StarResponse = z.infer<typeof starResponseSchema>
export type CopyNodeRequest = z.infer<typeof copyNodeRequestSchema>
export type CopyNodeResponse = z.infer<typeof copyNodeResponseSchema>
export type DeleteForeverResponse = z.infer<typeof deleteForeverResponseSchema>
export type EmptyTrashResponse = z.infer<typeof emptyTrashResponseSchema>
export type VersionSummary = z.infer<typeof versionSummarySchema>
export type VersionsData = z.infer<typeof versionsDataSchema>
export type VersionsResponse = z.infer<typeof versionsResponseSchema>
export type RestoreVersionResponse = z.infer<typeof restoreVersionResponseSchema>
export type ActivityItem = z.infer<typeof activityItemSchema>
export type ActivityData = z.infer<typeof activityDataSchema>
export type ActivityResponse = z.infer<typeof activityResponseSchema>
export type NodeListData = z.infer<typeof nodeListDataSchema>
export type StarredResponse = z.infer<typeof starredResponseSchema>
export type RecentResponse = z.infer<typeof recentResponseSchema>
export type SearchData = z.infer<typeof searchDataSchema>
export type SearchResponse = z.infer<typeof searchResponseSchema>
export type StorageOverviewData = z.infer<typeof storageOverviewDataSchema>
export type StorageOverviewResponse = z.infer<typeof storageOverviewResponseSchema>
export type TrashData = z.infer<typeof trashDataSchema>
export type TrashResponse = z.infer<typeof trashResponseSchema>
export type CreateUploadRequest = z.infer<typeof createUploadRequestSchema>
export type UploadStatus = z.infer<typeof uploadStatusSchema>
export type UploadStatusResponse = z.infer<typeof uploadStatusResponseSchema>
export type CompleteUploadResponse = z.infer<typeof completeUploadResponseSchema>
export type DeleteUploadResponse = z.infer<typeof deleteUploadResponseSchema>
