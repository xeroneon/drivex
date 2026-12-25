import Database from 'better-sqlite3'
import { MANAGED_VOLUME_ID, SCHEMA_SQL } from './schema.ts'

export type Db = Database.Database

/** Open the SQLite database with the pragmas every DriveX process expects. */
export function openDatabase(path: string): Db {
  const db = new Database(path)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  db.pragma('busy_timeout = 5000')
  return db
}

/**
 * Apply the idempotent boot DDL and seed the built-in managed volume.
 * Safe to call on every startup and against a database that already holds rows.
 */
export function bootstrap(db: Db, now: number = Date.now()): void {
  for (const sql of SCHEMA_SQL) db.exec(sql)
  db.prepare(
    `INSERT INTO volumes (id, name, driver, driver_config, read_only, status, created_at)
     SELECT ?, 'Managed storage', 'managed', '{}', 0, 'online', ?
     WHERE NOT EXISTS (SELECT 1 FROM volumes WHERE id = ?)`,
  ).run(MANAGED_VOLUME_ID, now, MANAGED_VOLUME_ID)
}
