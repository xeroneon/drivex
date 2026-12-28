import { hashToken, newSessionToken } from '@drivex/core'
import { createPasswordResetToken, deletePasswordResetTokensForUser, type Db } from '@drivex/db'

/** Password-reset / invite links live for 30 minutes. */
export const PASSWORD_RESET_TTL_MS = 30 * 60_000

export const PASSWORD_RESET_EMAIL_RULE = { limit: 5, windowMs: 15 * 60_000, lockMs: 15 * 60_000 }
export const PASSWORD_RESET_IP_RULE = { limit: 20, windowMs: 15 * 60_000, lockMs: 15 * 60_000 }

/**
 * Mint a single-use reset/invite token for a user. Any earlier outstanding
 * tokens for that user are discarded so only the newest link works.
 */
export function issuePasswordResetToken(db: Db, userId: string, now: number): string {
  deletePasswordResetTokensForUser(db, userId)
  const raw = newSessionToken()
  createPasswordResetToken(db, {
    tokenHash: hashToken(raw),
    userId,
    createdAt: now,
    expiresAt: now + PASSWORD_RESET_TTL_MS,
  })
  return raw
}
