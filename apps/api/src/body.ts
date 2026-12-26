import type { ZodType } from 'zod'

export type ParseResult<T> =
  | { ok: true; data: T }
  | { ok: false; details: Record<string, unknown> }

/** Parse a JSON body with a zod schema; failures map to the API error details. */
export function parseBody<T>(schema: ZodType<T>, body: unknown): ParseResult<T> {
  const result = schema.safeParse(body ?? {})
  if (result.success) return { ok: true, data: result.data }
  return {
    ok: false,
    details: {
      issues: result.error.issues.map((issue) => ({
        path: issue.path.join('.') || '(body)',
        message: issue.message,
      })),
    },
  }
}
