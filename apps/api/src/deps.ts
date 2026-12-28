import type { Db } from '@drivex/db'
import type { ApiConfig } from './config.ts'
import type { Mailer } from './mail.ts'

export type RouteDeps = {
  db: Db
  config: ApiConfig
  now: () => number
  mailer: Mailer | null
}
