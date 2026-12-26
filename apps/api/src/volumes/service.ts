import { watch, type FSWatcher } from 'node:fs'
import { parseConfigRoot } from './paths.ts'
import { listVolumes, type Db, type VolumeRecord } from '@drivex/db'
import { scanVolume } from './scan.ts'

type Logger = { info: (obj: unknown, msg?: string) => void; error: (obj: unknown, msg?: string) => void }

const watchers = new Map<string, FSWatcher>()
const debounces = new Map<string, NodeJS.Timeout>()
const periodic = new Set<NodeJS.Timeout>()

function logSafe(logger: Logger | undefined, level: 'info' | 'error', obj: Record<string, unknown>, msg: string) {
  if (!logger) return
  if (level === 'error') logger.error(obj, msg)
  else logger.info(obj, msg)
}

function rescan(db: Db, volume: VolumeRecord, logger?: Logger): void {
  void scanVolume(db, volume, { now: () => Date.now() }).catch((err) => {
    logSafe(logger, 'error', { err, volumeId: volume.id }, 'mount volume rescan failed')
  })
}

/** Start a debounced recursive watcher for a local mounted volume. */
export function watchMountVolume(db: Db, volume: VolumeRecord, logger?: Logger): void {
  if (volume.driver !== 'local') return
  if (watchers.has(volume.id)) return
  const root = parseConfigRoot(volume.driverConfig)
  if (!root) return
  try {
    const watcher = watch(root, { recursive: true }, () => {
      const existing = debounces.get(volume.id)
      if (existing) clearTimeout(existing)
      const timer = setTimeout(() => {
        debounces.delete(volume.id)
        const fresh = listVolumes(db).find((entry) => entry.id === volume.id)
        if (fresh) rescan(db, fresh, logger)
      }, 2000)
      timer.unref?.()
      debounces.set(volume.id, timer)
    })
    watcher.on('error', (err) => {
      logSafe(logger, 'error', { err, volumeId: volume.id }, 'mount volume watcher error')
    })
    watcher.unref?.()
    watchers.set(volume.id, watcher)
  } catch (err) {
    logSafe(logger, 'error', { err, volumeId: volume.id }, 'could not watch mount volume')
  }
}

/** Boot scan for all mount volumes, local watchers, and a periodic agent/local sweep. */
export function startMountServices(db: Db, logger?: Logger): void {
  const volumes = listVolumes(db).filter((volume) => volume.driver !== 'managed')
  for (const volume of volumes) {
    rescan(db, volume, logger)
    watchMountVolume(db, volume, logger)
  }
  const sweep = setInterval(() => {
    for (const volume of listVolumes(db).filter((entry) => entry.driver !== 'managed')) {
      rescan(db, volume, logger)
    }
  }, 30 * 60 * 1000)
  sweep.unref?.()
  periodic.add(sweep)
}

export function stopMountServices(): void {
  for (const watcher of watchers.values()) {
    try {
      watcher.close()
    } catch {
      // ignore
    }
  }
  watchers.clear()
  for (const timer of debounces.values()) clearTimeout(timer)
  debounces.clear()
  for (const timer of periodic) clearInterval(timer)
  periodic.clear()
}


export function unwatchMountVolume(volumeId: string): void {
  const watcher = watchers.get(volumeId)
  if (watcher) {
    try {
      watcher.close()
    } catch {
      // ignore
    }
    watchers.delete(volumeId)
  }
  const timer = debounces.get(volumeId)
  if (timer) clearTimeout(timer)
  debounces.delete(volumeId)
}
