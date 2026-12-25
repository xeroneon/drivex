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

export const clientKindSchema = z.enum(['browser', 'device'])
export const roleSchema = z.enum(['viewer', 'commenter', 'editor', 'organizer', 'owner'])
export const driveKindSchema = z.enum(['personal', 'shared', 'mount'])
export const driveSummarySchema = z.object({
  id: z.string(),
  kind: driveKindSchema,
  name: z.string(),
  role: roleSchema,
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
  session: sessionInfoSchema,
  /** Present once for `client: "device"` logins only; never for browser logins. */
  token: z.string().optional(),
})
export const authResponseSchema = okEnvelope(authDataSchema)

export const meDataSchema = z.object({
  user: publicUserSchema,
  drives: z.array(driveSummarySchema),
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

// ── Inferred types ───────────────────────────────────────────────────────────
export type ApiError = z.infer<typeof apiErrorSchema>
export type ApiErrorEnvelope = z.infer<typeof apiErrorEnvelopeSchema>
export type HealthData = z.infer<typeof healthDataSchema>
export type HealthResponse = z.infer<typeof healthResponseSchema>
export type UserRole = z.infer<typeof userRoleSchema>
export type PublicUser = z.infer<typeof publicUserSchema>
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
