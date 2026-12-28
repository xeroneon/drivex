import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { restoreBackupArchive } from './archive.ts'
import { loadConfig } from './config.ts'

function argValue(args: string[], flag: string): string | undefined {
  const index = args.indexOf(flag)
  if (index >= 0 && index + 1 < args.length) return args[index + 1]
  const prefixed = args.find((arg) => arg.startsWith(`${flag}=`))
  return prefixed ? prefixed.slice(flag.length + 1) : undefined
}

async function main(): Promise<void> {
  const args = process.argv.slice(2)
  const archive = args.find((arg) => !arg.startsWith('-') && args[args.indexOf(arg) - 1] !== '--data-dir')
  if (!archive) {
    throw new Error('Usage: restore-cli.js <backup.tar.gz> [--data-dir <dir>] [--force]')
  }
  const archivePath = resolve(archive)
  if (!existsSync(archivePath)) throw new Error(`Archive not found: ${archivePath}`)
  const config = loadConfig()
  const dataDir = resolve(argValue(args, '--data-dir') ?? config.dataDir)
  const force = args.includes('--force')
  const result = await restoreBackupArchive(archivePath, dataDir, { force })
  console.log(
    JSON.stringify({
      ok: true,
      restored: result.restored,
      dataDir,
      backupCreatedAt: result.manifest.createdAt,
      hint: 'Start DriveX again. If you used --force, previous DB/blobs are kept as *.bak-<timestamp>.',
    }),
  )
}

main().catch((err) => {
  console.error(`drivex restore failed: ${err instanceof Error ? err.message : String(err)}`)
  process.exit(1)
})
