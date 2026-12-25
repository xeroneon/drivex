import { randomBytes } from 'node:crypto'

/** Opaque prefixed identifier, e.g. `usr_3f…`. 128 bits of randomness. */
export function newId(prefix: string): string {
  return `${prefix}_${randomBytes(16).toString('hex')}`
}
