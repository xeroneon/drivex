import type { ServerSettings, UpdateServerSettingsRequest } from '@drivex/contract'
import { getAllSettings, setSettings, type Db } from '@drivex/db'
import type { ApiConfig } from './config.ts'

const KEYS = {
  trashRetentionDays: 'trash_retention_days',
  mountPurgeDays: 'mount_purge_days',
  defaultQuotaBytes: 'default_quota_bytes',
  maxUploadBytes: 'max_upload_bytes',
  allowSignup: 'allow_signup',
} as const

function intSetting(raw: string | undefined, fallback: number, min: number, max: number): number {
  if (raw === undefined) return fallback
  const parsed = Number(raw)
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) return fallback
  return Math.floor(parsed)
}

function boolSetting(raw: string | undefined, fallback: boolean): boolean {
  if (raw === 'true') return true
  if (raw === 'false') return false
  return fallback
}

/** Effective settings: stored overrides on top of env-derived config defaults. */
export function readServerSettings(db: Db, config: ApiConfig): ServerSettings {
  const raw = getAllSettings(db)
  return {
    trashRetentionDays: intSetting(raw[KEYS.trashRetentionDays], config.trashRetentionDays, 1, 3650),
    mountPurgeDays: intSetting(raw[KEYS.mountPurgeDays], config.mountPurgeDays, 1, 3650),
    defaultQuotaBytes: intSetting(raw[KEYS.defaultQuotaBytes], config.defaultQuotaBytes, 0, 1024 ** 4),
    maxUploadBytes: intSetting(raw[KEYS.maxUploadBytes], config.maxUploadBytes, 1024, 1024 ** 4),
    allowSignup: boolSetting(raw[KEYS.allowSignup], config.allowSignup),
  }
}

/** Load stored settings into the live config object so route/module reads see them. */
export function applyServerSettings(db: Db, config: ApiConfig): ServerSettings {
  const settings = readServerSettings(db, config)
  config.trashRetentionDays = settings.trashRetentionDays
  config.mountPurgeDays = settings.mountPurgeDays
  config.defaultQuotaBytes = settings.defaultQuotaBytes
  config.maxUploadBytes = settings.maxUploadBytes
  config.allowSignup = settings.allowSignup
  return settings
}

export function updateServerSettings(
  db: Db,
  config: ApiConfig,
  patch: UpdateServerSettingsRequest,
  now: number,
): { settings: ServerSettings; changes: Partial<ServerSettings> } {
  const before = readServerSettings(db, config)
  const next: ServerSettings = { ...before }
  if (patch.trashRetentionDays !== undefined) next.trashRetentionDays = patch.trashRetentionDays
  if (patch.mountPurgeDays !== undefined) next.mountPurgeDays = patch.mountPurgeDays
  if (patch.defaultQuotaBytes !== undefined) next.defaultQuotaBytes = patch.defaultQuotaBytes
  if (patch.maxUploadBytes !== undefined) next.maxUploadBytes = patch.maxUploadBytes
  if (patch.allowSignup !== undefined) next.allowSignup = patch.allowSignup

  const store: Record<string, string> = {}
  for (const key of Object.keys(KEYS) as Array<keyof ServerSettings>) {
    if (next[key] !== before[key]) store[KEYS[key]] = String(next[key])
  }
  if (Object.keys(store).length > 0) setSettings(db, store, now)
  const applied = applyServerSettings(db, config)
  const changes: Partial<ServerSettings> = {}
  for (const key of Object.keys(KEYS) as Array<keyof ServerSettings>) {
    if (before[key] !== applied[key]) {
      ;(changes as Record<string, boolean | number>)[key] = applied[key]
    }
  }
  return { settings: applied, changes }
}
