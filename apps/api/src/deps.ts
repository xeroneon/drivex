import type { Db } from '@drivex/db'
import type { ApiConfig } from './config.ts'

export type RouteDeps = { db: Db; config: ApiConfig; now: () => number }
