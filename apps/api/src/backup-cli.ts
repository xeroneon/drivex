import { createWriteStream, existsSync, mkdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { openDatabase } from '@drivex/db'
import { createBackupStream } from './archive.ts'
import { loadConfig } from './config.ts'

function argValue(args: string[], flag: string): string | undefined {
  const index = args.indexOf(flag)
  if (index >= 0 && index + 1 < args.length) return args[index + 1]
  const prefixed = args.find((arg) => arg.startsWith(`${flag}=`))
  return prefixed ? prefixed.slice(flag.length + 1) : undefined
}

async function main(): Promise<void> {
  const args = process.argv.slice(2)
  const config = loadConfig()
  const dataDir = resolve(argValue(args, '--data-dir') ?? config.dataDir)
  const dbPath = join(dataDir, 'drivex.db')
  if (!existsSync(dbPath)) {
    throw new Error(`No DriveX database found at ${dbPath}. Set DRIVEX_DATA_DIR or pass --data-dir.`)
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
  const out = argValue(args, '--out') ?? `drivex-backup-${stamp}.tar.gz`
  const db = openDatabase(dbPath)
  try {
    const stream = await createBackupStream(db, dataDir, { appVersion: config.version })
    if (out === '-') {
      await pipeline(stream, process.stdout)
      console.error(`drivex backup: wrote archive to stdout from ${dataDir}`)
      return
    }
    const destination = resolve(out)
    mkdirSync(dirname(destination), { recursive: true })
    await pipeline(stream, createWriteStream(destination))
    console.log(
      JSON.stringify({
        ok: true,
        archive: destination,
        dataDir,
        createdAt: new Date().toISOString(),
        hint: 'Restore with: node apps/api/dist/restore-cli.js <archive> --data-dir <dir> (API stopped)',
      }),
    )
  } finally {
    db.close()
  }
}

main().catch((err) => {
  console.error(`drivex backup failed: ${err instanceof Error ? err.message : String(err)}`)
  process.exit(1)
})
