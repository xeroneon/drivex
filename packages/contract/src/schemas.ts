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
  invalidTwoFactorCode: 'invalid_two_factor_code',
  twoFactorChallengeInvalid: 'two_factor_challenge_invalid',
  emailTaken: 'email_taken',
  signupDisabled: 'signup_disabled',
  accountDisabled: 'account_disabled',
  csrfRejected: 'csrf_rejected',
  notFound: 'not_found',
  forbidden: 'forbidden',
  conflict: 'conflict',
  quotaExceeded: 'quota_exceeded',
  payloadTooLarge: 'payload_too_large',
  rateLimited: 'rate_limited',
  linkPasswordRequired: 'link_password_required',
  invalidLinkPassword: 'invalid_link_password',
  onlyOfficeUnavailable: 'onlyoffice_unavailable',
  readOnly: 'read_only',
  aiUnavailable: 'ai_unavailable',
  aiUpstreamError: 'ai_upstream_error',
  mailUnavailable: 'mail_unavailable',
  resetTokenInvalid: 'reset_token_invalid',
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
export const loginTwoFactorRequestSchema = z.object({
  challengeToken: z.string().min(10).max(200),
  code: z.string().min(1).max(64),
  client: clientKindSchema.optional(),
  deviceName: z.string().max(80).optional(),
})
export const twoFactorCodeRequestSchema = z.object({ code: z.string().min(1).max(64) })
export const twoFactorDisableRequestSchema = z.object({
  password: z.string().min(1).max(200),
  code: z.string().min(1).max(64),
})
export const changePasswordRequestSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: z.string().min(1).max(200),
})
export const forgotPasswordRequestSchema = z.object({
  email: z.string().min(3).max(254),
})
export const resetPasswordRequestSchema = z.object({
  token: z.string().min(10).max(400),
  newPassword: z.string().min(1).max(200),
})
export const authConfigSchema = z.object({
  passwordReset: z.boolean(),
  signup: z.boolean(),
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
export const twoFactorChallengeDataSchema = z.object({
  twoFactorRequired: z.literal(true),
  challengeToken: z.string(),
  expiresAt: isoTimestampSchema,
})
export const loginResultSchema = z.union([authDataSchema, twoFactorChallengeDataSchema])
export const loginResponseSchema = okEnvelope(loginResultSchema)
export const twoFactorStatusSchema = z.object({ enabled: z.boolean(), pending: z.boolean() })
export const twoFactorSetupSchema = z.object({
  secret: z.string(),
  otpauthUrl: z.string(),
  recoveryCodes: z.array(z.string()),
})
export const twoFactorEnabledSchema = z.object({ enabled: z.boolean() })
export const aiStatusSchema = z.object({
  configured: z.boolean(),
  model: z.string().nullable(),
})
export const askRequestSchema = z.object({ question: z.string().trim().min(1).max(1000) })
export const askCitationSchema = z.object({
  nodeId: z.string(),
  name: z.string(),
  mime: z.string().nullable(),
  snippet: z.string(),
})
export const askAnswerSchema = z.object({
  answer: z.string(),
  citations: z.array(askCitationSchema),
  usedContext: z.number().int().nonnegative(),
  model: z.string().nullable(),
})
export const takeoutImportDataSchema = z.object({
  parentId: z.string(),
  folders: z.number().int().nonnegative(),
  files: z.number().int().nonnegative(),
  bytes: z.number().int().nonnegative(),
  skipped: z.number().int().nonnegative(),
})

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
export const authConfigResponseSchema = okEnvelope(authConfigSchema)
export const passwordChangedDataSchema = z.object({ changed: z.literal(true) })
export const passwordChangedResponseSchema = okEnvelope(passwordChangedDataSchema)
export const forgotPasswordDataSchema = z.object({ sent: z.literal(true) })
export const forgotPasswordResponseSchema = okEnvelope(forgotPasswordDataSchema)
export const passwordResetDataSchema = z.object({ reset: z.literal(true) })
export const passwordResetResponseSchema = okEnvelope(passwordResetDataSchema)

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
  /** True when the node (or an ancestor) carries any grant. */
  shared: z.boolean().optional(),
  /** True for nodes on read-only mounted volumes (M7). */
  readOnly: z.boolean().optional(),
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

// ── Sharing & permissions (M4) ────────────────────────────────────────────────
export const grantRoleSchema = z.enum(['viewer', 'commenter', 'editor'])
export const granteeKindSchema = z.enum(['user', 'group', 'link'])

export const grantSummarySchema = z.object({
  id: z.string(),
  nodeId: z.string(),
  granteeType: granteeKindSchema,
  role: grantRoleSchema,
  granteeId: z.string().nullable(),
  email: z.string().nullable(),
  displayName: z.string().nullable(),
  groupName: z.string().nullable(),
  /** Group members / user count for display, when known. */
  memberCount: z.number().int().nonnegative().nullable(),
  createdAt: isoTimestampSchema,
})
export type GrantSummary = z.infer<typeof grantSummarySchema>

export const linkGrantSummarySchema = z.object({
  id: z.string(),
  nodeId: z.string(),
  role: grantRoleSchema,
  token: z.string(),
  url: z.string(),
  expiresAt: isoTimestampSchema.nullable(),
  requiresPassword: z.boolean(),
  allowDownload: z.boolean(),
  allowComments: z.boolean(),
  createdAt: isoTimestampSchema,
})
export const grantsDataSchema = z.object({
  nodeId: z.string(),
  grants: z.array(grantSummarySchema),
  link: linkGrantSummarySchema.nullable(),
})
export const grantsResponseSchema = okEnvelope(grantsDataSchema)

export const addGrantRequestSchema = z
  .object({
    email: z.string().min(3).max(254).optional(),
    groupId: z.string().min(1).optional(),
    role: grantRoleSchema,
  })
  .refine((value) => (value.email !== undefined) !== (value.groupId !== undefined), {
    message: 'Provide exactly one of email or groupId',
  })
export const addGrantResponseSchema = okEnvelope(
  z.object({ grant: grantSummarySchema, grants: grantsDataSchema }),
)

export const linkShareRequestSchema = z.object({
  role: grantRoleSchema,
  expiresAt: isoTimestampSchema.nullable().optional(),
  password: z.string().min(1).max(200).nullable().optional(),
  allowDownload: z.boolean().optional(),
  allowComments: z.boolean().optional(),
})
export const linkShareResponseSchema = okEnvelope(
  z.object({ link: linkGrantSummarySchema, grants: grantsDataSchema }),
)

export const revokeGrantResponseSchema = okEnvelope(z.object({ id: z.string() }))

export const sharedWithMeItemSchema = nodeSummarySchema.extend({
  owner: z.object({ id: z.string(), displayName: z.string(), email: z.string() }),
  role: grantRoleSchema,
})
export const sharedWithMeDataSchema = z.object({
  items: z.array(sharedWithMeItemSchema),
})
export const sharedWithMeResponseSchema = okEnvelope(sharedWithMeDataSchema)

// Groups (groups-lite)
export const groupMemberSchema = z.object({
  userId: z.string(),
  displayName: z.string(),
  email: z.string(),
})
export const groupSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  createdBy: z.string(),
  createdAt: isoTimestampSchema,
  members: z.array(groupMemberSchema),
})
export const groupsDataSchema = z.object({ groups: z.array(groupSummarySchema) })
export const groupsResponseSchema = okEnvelope(groupsDataSchema)
export const groupResponseSchema = okEnvelope(z.object({ group: groupSummarySchema }))
export const createGroupRequestSchema = z.object({ name: z.string().min(1).max(80) })
export const addGroupMemberRequestSchema = z.object({ email: z.string().min(3).max(254) })

// Public link endpoints
export const publicLinkInfoSchema = z.object({
  role: grantRoleSchema,
  allowDownload: z.boolean(),
  allowComments: z.boolean(),
  expiresAt: isoTimestampSchema.nullable(),
  requiresPassword: z.boolean(),
  unlocked: z.boolean(),
  node: nodeSummarySchema,
})
export const publicLinkResponseSchema = okEnvelope(publicLinkInfoSchema)
export const unlockLinkRequestSchema = z.object({ password: z.string().min(1).max(200) })
export const publicCommentAuthorSchema = z.object({ displayName: z.string() })
export const publicCommentSchema = z.object({
  id: z.string(),
  author: publicCommentAuthorSchema,
  body: z.string(),
  createdAt: isoTimestampSchema,
})
export const publicCommentThreadSchema = z.object({
  id: z.string(),
  body: z.string(),
  createdBy: publicCommentAuthorSchema,
  createdAt: isoTimestampSchema,
  resolvedAt: isoTimestampSchema.nullable(),
  replies: z.array(publicCommentSchema),
})
export const publicCommentsDataSchema = z.object({ threads: z.array(publicCommentThreadSchema) })
export const unlockLinkResponseSchema = okEnvelope(z.object({ unlocked: z.literal(true) }))

// Admin users & quotas
export const adminUserSchema = publicUserSchema.extend({
  status: z.enum(['active', 'disabled']),
  usedBytes: z.number().int().nonnegative(),
  fileCount: z.number().int().nonnegative(),
})
export const adminUsersDataSchema = z.object({ users: z.array(adminUserSchema) })
export const adminUsersResponseSchema = okEnvelope(adminUsersDataSchema)
export const adminUserResponseSchema = okEnvelope(z.object({ user: adminUserSchema }))
export const adminCreateUserRequestSchema = z.object({
  email: z.string().min(3).max(254),
  /** Omit (or set sendInvite) to create the account with an invite/reset link. */
  password: z.string().min(1).max(200).optional(),
  displayName: z.string().max(80).optional(),
  role: userRoleSchema.optional(),
  quotaBytes: z.number().int().nonnegative().optional(),
  sendInvite: z.boolean().optional(),
})
export const adminCreateUserDataSchema = z.object({
  user: adminUserSchema,
  inviteUrl: z.string().optional(),
  emailed: z.boolean().optional(),
})
export const adminCreateUserResponseSchema = okEnvelope(adminCreateUserDataSchema)
export const adminResetPasswordRequestSchema = z.object({
  password: z.string().min(1).max(200),
  revokeSessions: z.boolean().optional(),
})
export const adminUpdateUserRequestSchema = z
  .object({
    role: userRoleSchema.optional(),
    status: z.enum(['active', 'disabled']).optional(),
    quotaBytes: z.number().int().nonnegative().optional(),
    displayName: z.string().max(80).optional(),
  })
  .refine(
    (value) =>
      value.role !== undefined ||
      value.status !== undefined ||
      value.quotaBytes !== undefined ||
      value.displayName !== undefined,
    { message: 'Provide at least one field to update' },
  )


// ── M8: runtime server settings + admin audit log ─────────────────────────────
export const serverSettingsSchema = z.object({
  trashRetentionDays: z.number().int().min(1).max(3650),
  mountPurgeDays: z.number().int().min(1).max(3650),
  defaultQuotaBytes: z.number().int().nonnegative(),
  maxUploadBytes: z.number().int().min(1024),
  allowSignup: z.boolean(),
})
export const adminSettingsDataSchema = z.object({ settings: serverSettingsSchema })
export const adminSettingsResponseSchema = okEnvelope(adminSettingsDataSchema)
export const updateServerSettingsRequestSchema = z
  .object({
    trashRetentionDays: z.number().int().min(1).max(3650).optional(),
    mountPurgeDays: z.number().int().min(1).max(3650).optional(),
    defaultQuotaBytes: z.number().int().nonnegative().optional(),
    maxUploadBytes: z.number().int().min(1024).optional(),
    allowSignup: z.boolean().optional(),
  })
  .refine(
    (value) =>
      value.trashRetentionDays !== undefined ||
      value.mountPurgeDays !== undefined ||
      value.defaultQuotaBytes !== undefined ||
      value.maxUploadBytes !== undefined ||
      value.allowSignup !== undefined,
    { message: 'Provide at least one setting to update' },
  )
export const auditEntrySchema = z.object({
  id: z.number().int(),
  actorEmail: z.string(),
  action: z.string(),
  targetType: z.string().nullable(),
  targetId: z.string().nullable(),
  detail: z.record(z.string(), z.unknown()).nullable(),
  ip: z.string().nullable(),
  createdAt: isoTimestampSchema,
})
export const auditLogDataSchema = z.object({
  entries: z.array(auditEntrySchema),
  nextBefore: z.number().int().nullable(),
})
export const auditLogResponseSchema = okEnvelope(auditLogDataSchema)

// ── Collaboration (M5): comments, templates, OnlyOffice, notifications ───────
export const commentAuthorSchema = z.object({
  id: z.string(),
  displayName: z.string(),
  email: z.string(),
})
export const commentSchema = z.object({
  id: z.string(),
  threadId: z.string(),
  author: commentAuthorSchema,
  body: z.string(),
  createdAt: isoTimestampSchema,
})
export const commentThreadSchema = z.object({
  id: z.string(),
  nodeId: z.string(),
  body: z.string(),
  createdBy: commentAuthorSchema,
  createdAt: isoTimestampSchema,
  resolvedAt: isoTimestampSchema.nullable(),
  resolvedBy: commentAuthorSchema.nullable(),
  replies: z.array(commentSchema),
})
export const commentsDataSchema = z.object({ threads: z.array(commentThreadSchema) })
export const commentsResponseSchema = okEnvelope(commentsDataSchema)
export const createCommentRequestSchema = z.object({ body: z.string().trim().min(1).max(4000) })
export const commentThreadResponseSchema = okEnvelope(z.object({ thread: commentThreadSchema }))
export const commentReplyResponseSchema = okEnvelope(z.object({ comment: commentSchema }))
export const resolveCommentRequestSchema = z.object({ resolved: z.boolean() })
export const deleteCommentResponseSchema = okEnvelope(z.object({ id: z.string(), deleted: z.boolean() }))

export const templateKindSchema = z.enum(['doc', 'sheet', 'slide'])
export const createTemplateRequestSchema = z.object({
  parentId: z.string().min(1),
  kind: templateKindSchema,
  name: z.string().min(1).max(255).optional(),
})
export const createTemplateResponseSchema = okEnvelope(z.object({ node: nodeSummarySchema }))

export const onlyOfficeConfigDataSchema = z.object({
  documentServerUrl: z.string(),
  documentType: z.enum(['word', 'cell', 'slide']),
  mode: z.enum(['edit', 'view']),
  config: z.record(z.string(), z.unknown()),
})
export const onlyOfficeConfigResponseSchema = okEnvelope(onlyOfficeConfigDataSchema)
export const onlyOfficeCallbackAckSchema = z.object({ error: z.literal(0) })
export const onlyOfficeLinkDataSchema = z.object({
  url: z.string(),
  expiresAt: isoTimestampSchema,
})
export const onlyOfficeLinkResponseSchema = okEnvelope(onlyOfficeLinkDataSchema)

export const notificationActorSchema = z.object({
  id: z.string(),
  displayName: z.string(),
  email: z.string(),
})
export const notificationSchema = z.object({
  id: z.string(),
  kind: z.string(),
  title: z.string(),
  body: z.string(),
  nodeId: z.string().nullable(),
  threadId: z.string().nullable(),
  createdAt: isoTimestampSchema,
  readAt: isoTimestampSchema.nullable(),
  actor: notificationActorSchema.nullable(),
})
export const notificationsDataSchema = z.object({
  items: z.array(notificationSchema),
  unreadCount: z.number().int().nonnegative(),
})
export const notificationsResponseSchema = okEnvelope(notificationsDataSchema)
export const notificationReadDataSchema = z.object({ id: z.string(), read: z.boolean() })
export const notificationReadResponseSchema = okEnvelope(notificationReadDataSchema)
export const markAllNotificationsReadDataSchema = z.object({ updated: z.number().int().nonnegative() })
export const markAllNotificationsReadResponseSchema = okEnvelope(markAllNotificationsReadDataSchema)
export const pushRegisterRequestSchema = z.object({
  endpoint: z.string().url().max(1000),
  instance: z.string().max(200).optional(),
})
export const pushRegisterResponseSchema = okEnvelope(z.object({ id: z.string() }))
export const pushUnregisterRequestSchema = z.object({ endpoint: z.string().min(1).max(1000) })
export const pushUnregisterResponseSchema = okEnvelope(z.object({ removed: z.boolean() }))

// ── M6: app passwords / API tokens ──────────────────────────────────────────
export const apiTokenScopeSchema = z.enum(['webdav', 'api'])
export const apiTokenSchema = z.object({
  id: z.string(),
  name: z.string(),
  scopes: z.array(apiTokenScopeSchema),
  createdAt: isoTimestampSchema,
  lastUsedAt: isoTimestampSchema.nullable(),
})
export const apiTokensDataSchema = z.object({ tokens: z.array(apiTokenSchema) })
export const apiTokensResponseSchema = okEnvelope(apiTokensDataSchema)
export const createApiTokenRequestSchema = z.object({
  name: z.string().trim().min(1).max(80),
  scopes: z.array(apiTokenScopeSchema).min(1).max(2).default(['webdav', 'api']),
})
export const createdApiTokenSchema = z.object({
  token: z.string(),
  apiToken: apiTokenSchema,
})
export const createApiTokenResponseSchema = okEnvelope(createdApiTokenSchema)
export const revokeApiTokenDataSchema = z.object({ id: z.string(), revoked: z.literal(true) })
export const revokeApiTokenResponseSchema = okEnvelope(revokeApiTokenDataSchema)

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
export type LoginTwoFactorRequest = z.infer<typeof loginTwoFactorRequestSchema>
export type TwoFactorCodeRequest = z.infer<typeof twoFactorCodeRequestSchema>
export type TwoFactorDisableRequest = z.infer<typeof twoFactorDisableRequestSchema>
export type ChangePasswordRequest = z.infer<typeof changePasswordRequestSchema>
export type ForgotPasswordRequest = z.infer<typeof forgotPasswordRequestSchema>
export type ResetPasswordRequest = z.infer<typeof resetPasswordRequestSchema>
export type AuthConfig = z.infer<typeof authConfigSchema>
export type AuthConfigResponse = z.infer<typeof authConfigResponseSchema>
export type PasswordChangedData = z.infer<typeof passwordChangedDataSchema>
export type ForgotPasswordData = z.infer<typeof forgotPasswordDataSchema>
export type PasswordResetData = z.infer<typeof passwordResetDataSchema>
export type TwoFactorChallengeData = z.infer<typeof twoFactorChallengeDataSchema>
export type LoginResult = z.infer<typeof loginResultSchema>
export type TwoFactorStatus = z.infer<typeof twoFactorStatusSchema>
export type TwoFactorSetup = z.infer<typeof twoFactorSetupSchema>
export type TwoFactorEnabled = z.infer<typeof twoFactorEnabledSchema>
export type TakeoutImportData = z.infer<typeof takeoutImportDataSchema>
export type AiStatus = z.infer<typeof aiStatusSchema>
export type AskRequest = z.infer<typeof askRequestSchema>
export type AskCitation = z.infer<typeof askCitationSchema>
export type AskAnswer = z.infer<typeof askAnswerSchema>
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
export type GrantRole = z.infer<typeof grantRoleSchema>
export type GranteeKind = z.infer<typeof granteeKindSchema>
export type LinkGrantSummary = z.infer<typeof linkGrantSummarySchema>
export type GrantsData = z.infer<typeof grantsDataSchema>
export type GrantsResponse = z.infer<typeof grantsResponseSchema>
export type AddGrantRequest = z.infer<typeof addGrantRequestSchema>
export type LinkShareRequest = z.infer<typeof linkShareRequestSchema>
export type SharedWithMeItem = z.infer<typeof sharedWithMeItemSchema>
export type SharedWithMeData = z.infer<typeof sharedWithMeDataSchema>
export type SharedWithMeResponse = z.infer<typeof sharedWithMeResponseSchema>
export type GroupSummary = z.infer<typeof groupSummarySchema>
export type GroupsData = z.infer<typeof groupsDataSchema>
export type GroupsResponse = z.infer<typeof groupsResponseSchema>
export type GroupResponse = z.infer<typeof groupResponseSchema>
export type PublicLinkInfo = z.infer<typeof publicLinkInfoSchema>
export type PublicLinkResponse = z.infer<typeof publicLinkResponseSchema>
export type PublicCommentsData = z.infer<typeof publicCommentsDataSchema>
export type AdminUser = z.infer<typeof adminUserSchema>
export type AdminUsersData = z.infer<typeof adminUsersDataSchema>
export type AdminUsersResponse = z.infer<typeof adminUsersResponseSchema>
export type AdminUserResponse = z.infer<typeof adminUserResponseSchema>
export type AdminCreateUserRequest = z.infer<typeof adminCreateUserRequestSchema>
export type AdminCreateUserData = z.infer<typeof adminCreateUserDataSchema>
export type AdminCreateUserResponse = z.infer<typeof adminCreateUserResponseSchema>
export type AdminResetPasswordRequest = z.infer<typeof adminResetPasswordRequestSchema>
export type AdminUpdateUserRequest = z.infer<typeof adminUpdateUserRequestSchema>
export type ServerSettings = z.infer<typeof serverSettingsSchema>
export type AdminSettingsData = z.infer<typeof adminSettingsDataSchema>
export type UpdateServerSettingsRequest = z.infer<typeof updateServerSettingsRequestSchema>
export type AuditEntry = z.infer<typeof auditEntrySchema>
export type AuditLogData = z.infer<typeof auditLogDataSchema>
export type TrashData = z.infer<typeof trashDataSchema>
export type TrashResponse = z.infer<typeof trashResponseSchema>
export type CreateUploadRequest = z.infer<typeof createUploadRequestSchema>
export type UploadStatus = z.infer<typeof uploadStatusSchema>
export type UploadStatusResponse = z.infer<typeof uploadStatusResponseSchema>
export type CompleteUploadResponse = z.infer<typeof completeUploadResponseSchema>
export type DeleteUploadResponse = z.infer<typeof deleteUploadResponseSchema>
export type CommentAuthor = z.infer<typeof commentAuthorSchema>
export type Comment = z.infer<typeof commentSchema>
export type CommentThread = z.infer<typeof commentThreadSchema>
export type CommentsData = z.infer<typeof commentsDataSchema>
export type CommentsResponse = z.infer<typeof commentsResponseSchema>
export type CreateCommentRequest = z.infer<typeof createCommentRequestSchema>
export type TemplateKind = z.infer<typeof templateKindSchema>
export type CreateTemplateRequest = z.infer<typeof createTemplateRequestSchema>
export type OnlyOfficeConfigData = z.infer<typeof onlyOfficeConfigDataSchema>
export type OnlyOfficeLinkData = z.infer<typeof onlyOfficeLinkDataSchema>
export type NotificationItem = z.infer<typeof notificationSchema>
export type NotificationsData = z.infer<typeof notificationsDataSchema>
export type NotificationsResponse = z.infer<typeof notificationsResponseSchema>
export type PushRegisterRequest = z.infer<typeof pushRegisterRequestSchema>
export type PushUnregisterRequest = z.infer<typeof pushUnregisterRequestSchema>
export type ApiTokenScope = z.infer<typeof apiTokenScopeSchema>
export type ApiTokenSummary = z.infer<typeof apiTokenSchema>
export type ApiTokensData = z.infer<typeof apiTokensDataSchema>
export type ApiTokensResponse = z.infer<typeof apiTokensResponseSchema>
export type CreateApiTokenRequest = z.infer<typeof createApiTokenRequestSchema>
export type CreatedApiToken = z.infer<typeof createdApiTokenSchema>
export type RevokeApiTokenResponse = z.infer<typeof revokeApiTokenResponseSchema>


// ── M7: mounted volumes, shared drives ────────────────────────────────────────
export const volumeDriverSchema = z.enum(['local', 'agent'])
export const volumeStatusSchema = z.enum(['online', 'scanning', 'offline'])
export const volumeSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  driver: volumeDriverSchema,
  readOnly: z.boolean(),
  status: volumeStatusSchema,
  lastScanAt: isoTimestampSchema.nullable(),
  rootPath: z.string().nullable(),
  url: z.string().nullable(),
  driveId: z.string().nullable(),
  driveName: z.string().nullable(),
  rootNodeId: z.string().nullable(),
})
export const adminVolumesDataSchema = z.object({ volumes: z.array(volumeSummarySchema) })
export const adminVolumesResponseSchema = okEnvelope(adminVolumesDataSchema)
export const createVolumeRequestSchema = z.object({
  name: z.string().trim().min(1).max(80),
  driveName: z.string().trim().min(1).max(80).optional(),
  driver: volumeDriverSchema,
  root: z.string().trim().min(1).max(500).optional(),
  url: z.string().trim().url().max(500).optional(),
})
export const createVolumeResponseSchema = okEnvelope(z.object({ volume: volumeSummarySchema }))
export const volumeScanDataSchema = z.object({
  volumeId: z.string(),
  scanned: z.number().int().nonnegative(),
  created: z.number().int().nonnegative(),
  updated: z.number().int().nonnegative(),
  missing: z.number().int().nonnegative(),
  durationMs: z.number().int().nonnegative(),
})
export const volumeScanResponseSchema = okEnvelope(volumeScanDataSchema)
export const deleteVolumeResponseSchema = okEnvelope(z.object({ id: z.string(), deleted: z.literal(true) }))

export const driveMemberRoleSchema = z.enum(['viewer', 'commenter', 'editor', 'organizer'])
export const driveMemberSchema = z.object({
  userId: z.string(),
  email: z.string(),
  displayName: z.string(),
  role: driveMemberRoleSchema,
  addedAt: isoTimestampSchema,
})
export const driveMembersDataSchema = z.object({ members: z.array(driveMemberSchema) })
export const driveMembersResponseSchema = okEnvelope(driveMembersDataSchema)
export const addDriveMemberRequestSchema = z.object({
  email: z.string().trim().min(3).max(254),
  role: driveMemberRoleSchema,
})
export const updateDriveMemberRequestSchema = z.object({ role: driveMemberRoleSchema })
export const createSharedDriveRequestSchema = z.object({ name: z.string().trim().min(1).max(80) })
export const createSharedDriveResponseSchema = okEnvelope(z.object({ drive: driveSummarySchema }))
export const driveMemberResponseSchema = okEnvelope(z.object({ member: driveMemberSchema }))
export const deleteDriveMemberResponseSchema = okEnvelope(z.object({ userId: z.string(), removed: z.literal(true) }))

export type VolumeDriver = z.infer<typeof volumeDriverSchema>
export type VolumeSummary = z.infer<typeof volumeSummarySchema>
export type AdminVolumesData = z.infer<typeof adminVolumesDataSchema>
export type CreateVolumeRequest = z.infer<typeof createVolumeRequestSchema>
export type VolumeScanData = z.infer<typeof volumeScanDataSchema>
export type DriveMemberRole = z.infer<typeof driveMemberRoleSchema>
export type DriveMember = z.infer<typeof driveMemberSchema>
export type DriveMembersData = z.infer<typeof driveMembersDataSchema>
export type AddDriveMemberRequest = z.infer<typeof addDriveMemberRequestSchema>
export type UpdateDriveMemberRequest = z.infer<typeof updateDriveMemberRequestSchema>
export type CreateSharedDriveRequest = z.infer<typeof createSharedDriveRequestSchema>
