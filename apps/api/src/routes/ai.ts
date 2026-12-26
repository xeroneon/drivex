import { API_PREFIX, ERROR_CODES, askRequestSchema, type AskAnswer, type AskCitation } from '@drivex/contract'
import {
  getNodeIndexedText,
  listDrivesForUser,
  listGrantAccessibleNodeIds,
  searchNodes,
} from '@drivex/db'
import type { FastifyInstance } from 'fastify'
import { writeAudit } from '../audit.ts'
import { fail, requireAuth } from '../auth.ts'
import { parseBody } from '../body.ts'
import type { RouteDeps } from '../deps.ts'

const STOP_WORDS = new Set([
  'a', 'about', 'after', 'all', 'also', 'am', 'an', 'and', 'any', 'are', 'as', 'at', 'be',
  'been', 'before', 'being', 'between', 'both', 'but', 'by', 'can', 'could', 'did', 'do',
  'does', 'doing', 'done', 'each', 'few', 'find', 'for', 'from', 'get', 'give', 'had', 'has',
  'have', 'having', 'here', 'how', 'i', 'if', 'in', 'into', 'is', 'it', 'its', 'just', 'like',
  'make', 'many', 'me', 'might', 'more', 'most', 'much', 'must', 'my', 'need', 'no', 'not',
  'now', 'of', 'on', 'one', 'only', 'or', 'other', 'our', 'out', 'over', 'own', 'please',
  'same', 'say', 'see', 'should', 'show', 'so', 'some', 'such', 'take', 'tell', 'than', 'that',
  'the', 'their', 'them', 'then', 'there', 'these', 'they', 'this', 'those', 'through', 'to',
  'too', 'under', 'up', 'use', 'very', 'want', 'was', 'we', 'were', 'what', 'when', 'where',
  'which', 'while', 'who', 'whom', 'why', 'will', 'with', 'would', 'you', 'your', 'file',
  'files', 'drive', 'drivex', 'document', 'documents', 'folder', 'folders',
])

const MAX_SOURCES = 6
const MAX_EXCERPT_CHARS = 1800
const MAX_CONTEXT_CHARS = 8000

function questionTerms(question: string): string[] {
  const seen = new Set<string>()
  const terms: string[] = []
  for (const raw of question.toLowerCase().match(/[a-z0-9]+/g) ?? []) {
    if (raw.length < 2 || STOP_WORDS.has(raw) || seen.has(raw)) continue
    seen.add(raw)
    terms.push(raw)
    if (terms.length >= 12) break
  }
  return terms
}

function excerptFor(text: string, terms: string[]): string {
  const compact = text.replace(/\s+/g, ' ').trim()
  if (compact.length === 0) return ''
  const lower = compact.toLowerCase()
  let index = -1
  for (const term of terms) {
    const found = lower.indexOf(term)
    if (found >= 0 && (index < 0 || found < index)) index = found
  }
  if (index < 0) return compact.slice(0, MAX_EXCERPT_CHARS)
  const start = Math.max(0, index - Math.floor(MAX_EXCERPT_CHARS / 3))
  return compact.slice(start, start + MAX_EXCERPT_CHARS)
}

export function registerAiRoutes(app: FastifyInstance, deps: RouteDeps): void {
  const { db, config } = deps

  app.get(`${API_PREFIX}/ai/status`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    return reply.send({
      ok: true,
      data: { configured: config.ai !== null, model: config.ai?.model ?? null },
    })
  })

  // POST /ai/ask — retrieve accessible excerpts + ask the configured OpenAI-compatible model.
  app.post(`${API_PREFIX}/ai/ask`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const parsed = parseBody(askRequestSchema, req.body)
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Ask a question up to 1000 characters.', parsed.details)
    }
    const ai = config.ai
    if (!ai) {
      return fail(
        reply,
        503,
        ERROR_CODES.aiUnavailable,
        'Ask DriveX is not configured on this server. Set DRIVEX_AI_BASE_URL, DRIVEX_AI_MODEL and optionally DRIVEX_AI_API_KEY, then restart the API.',
      )
    }
    const question = parsed.data.question.trim()
    const terms = questionTerms(question)
    const now = deps.now()
    const driveIds = listDrivesForUser(db, auth.user.id).map((drive) => drive.id)
    const extraNodeIds = listGrantAccessibleNodeIds(db, auth.user.id, now)
    const nodes = driveIds.length === 0 || terms.length === 0
      ? []
      : searchNodes(db, {
          driveIds,
          extraNodeIds,
          userId: auth.user.id,
          ftsQuery: terms.map((term) => `"${term}"`).join(' OR '),
          limit: 24,
        })
        .filter((node) => node.kind === 'file' && !node.inTrash && node.present)
        .slice(0, MAX_SOURCES)

    const citations: AskCitation[] = []
    const excerpts: string[] = []
    let budget = MAX_CONTEXT_CHARS
    for (const node of nodes) {
      if (budget <= 0) break
      const indexed = getNodeIndexedText(db, node.id)
      const snippet = excerptFor(indexed, terms)
      const block = snippet
        ? `[${citations.length + 1}] ${node.name} (${node.mime ?? 'file'})\n${snippet.slice(0, Math.min(MAX_EXCERPT_CHARS, budget))}`
        : `[${citations.length + 1}] ${node.name} (${node.mime ?? 'file'})\n(no indexed text; matched by file name)`
      citations.push({
        nodeId: node.id,
        name: node.name,
        mime: node.mime,
        snippet: snippet.slice(0, 180) || (node.mime ?? 'file'),
      })
      excerpts.push(block)
      budget -= block.length
    }

    if (citations.length === 0) {
      const answer: AskAnswer = {
        answer: "I couldn't find anything in your files matching that question. Try different words or make sure the relevant file has been uploaded (text, PDF or Office documents are searchable).",
        citations: [],
        usedContext: 0,
        model: ai.model,
      }
      return reply.send({ ok: true, data: answer })
    }

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), ai.timeoutMs)
    let upstream: Response
    try {
      upstream = await fetch(`${ai.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(ai.apiKey ? { authorization: `Bearer ${ai.apiKey}` } : {}),
          ...(ai.sessionId ? { 'x-opencode-session': ai.sessionId } : {}),
        },
        body: JSON.stringify({
          model: ai.model,
          temperature: 0.2,
          max_tokens: 700,
          stream: false,
          messages: [
            {
              role: 'system',
              content:
                'You are DriveX Assistant. Answer the question using ONLY the numbered DriveX file excerpts supplied. If they do not contain the answer, say you could not find it in the files. Cite sources inline as [1], [2] matching the excerpts. Be concise and do not invent facts.',
            },
            { role: 'user', content: `Question: ${question}\n\nDriveX file excerpts:\n${excerpts.join('\n\n')}` },
          ],
        }),
        signal: controller.signal,
      })
    } catch (err) {
      clearTimeout(timer)
      writeAudit(deps, req, auth.user, 'ai.ask_failed', undefined, {
        reason: err instanceof Error && err.name === 'AbortError' ? 'timeout' : 'network',
      })
      return fail(reply, 502, ERROR_CODES.aiUpstreamError, 'The AI provider could not be reached.')
    }
    clearTimeout(timer)
    if (!upstream.ok) {
      writeAudit(deps, req, auth.user, 'ai.ask_failed', undefined, { reason: 'upstream_status', status: upstream.status })
      return fail(reply, 502, ERROR_CODES.aiUpstreamError, `The AI provider returned an error (${upstream.status}).`)
    }
    let payload: unknown
    try {
      payload = await upstream.json()
    } catch {
      return fail(reply, 502, ERROR_CODES.aiUpstreamError, 'The AI provider returned an unreadable response.')
    }
    const choice = (payload as { choices?: Array<{ message?: { content?: unknown } }> })?.choices?.[0]
    const rawContent = choice?.message?.content
    let content = ''
    if (typeof rawContent === 'string') content = rawContent
    else if (Array.isArray(rawContent)) {
      content = rawContent
        .map((part) => (typeof part === 'string' ? part : (part as { text?: string })?.text ?? ''))
        .join('')
    }
    content = content.trim().slice(0, 8000)
    if (!content) {
      return fail(reply, 502, ERROR_CODES.aiUpstreamError, 'The AI provider returned an empty answer.')
    }
    const answer: AskAnswer = {
      answer: content,
      citations,
      usedContext: citations.length,
      model: ai.model,
    }
    writeAudit(deps, req, auth.user, 'ai.ask', undefined, {
      model: ai.model,
      citations: citations.length,
      citationIds: citations.map((citation) => citation.nodeId),
    })
    return reply.send({ ok: true, data: answer })
  })
}
