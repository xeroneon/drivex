import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { bootstrap, openDatabase } from '@drivex/db'
import { buildApp } from './app.ts'
import { loadConfig } from './config.ts'
import { runMaintenance } from './maintenance.ts'
import { startMountServices } from './volumes/service.ts'

const config = loadConfig()

mkdirSync(join(config.dataDir, 'blobs'), { recursive: true })
mkdirSync(join(config.dataDir, 'tmp'), { recursive: true })
mkdirSync(join(config.dataDir, 'thumbs'), { recursive: true })

const db = openDatabase(join(config.dataDir, 'drivex.db'))
bootstrap(db)

const app = buildApp({ config, db })

let closing = false
async function shutdown(signal: string): Promise<void> {
  if (closing) return
  closing = true
  app.log.info({ signal }, 'shutting down')
  try {
    await app.close()
    db.close()
  } finally {
    process.exit(0)
  }
}

process.on('SIGINT', () => void shutdown('SIGINT'))
process.on('SIGTERM', () => void shutdown('SIGTERM'))

try {
  await app.listen({ port: config.port, host: config.host })
  app.log.info({ dataDir: config.dataDir, publicUrl: config.publicUrl }, 'drivex api ready')
  const sweep = () => {
    try {
      app.log.info(runMaintenance(db, config), 'maintenance sweep')
    } catch (err) {
      app.log.error({ err }, 'maintenance sweep failed')
    }
  }
  startMountServices(db, app.log)
  sweep()
  const timer = setInterval(sweep, 60 * 60 * 1000)
  timer.unref()
} catch (err) {
  app.log.error({ err }, 'failed to start drivex api')
  process.exit(1)
}
