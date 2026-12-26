import type { AuditEntry } from '@drivex/contract'
import { useEffect, useState } from 'react'
import { useMe } from '~/hooks/useAuth'
import { fetchAdminAudit } from '~/lib/api'
import { formatDate } from '~/lib/format'
import { RefreshIcon } from './icons'

const PAGE_SIZE = 30

function detailSummary(entry: AuditEntry): string {
  if (!entry.detail) return ''
  const text = JSON.stringify(entry.detail)
  return text.length > 180 ? `${text.slice(0, 177)}…` : text
}

export function AdminAuditLog() {
  const me = useMe()
  const isAdmin = me.data?.user.role === 'admin'
  const [actionInput, setActionInput] = useState('')
  const [actorInput, setActorInput] = useState('')
  const [filters, setFilters] = useState({ action: '', actor: '' })
  const [entries, setEntries] = useState<AuditEntry[]>([])
  const [nextBefore, setNextBefore] = useState<number | null>(null)
  const [loading, setLoading] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    if (!isAdmin) return
    let cancelled = false
    setLoading(true)
    setError(null)
    fetchAdminAudit({
      limit: PAGE_SIZE,
      action: filters.action || undefined,
      actor: filters.actor || undefined,
    })
      .then((data) => {
        if (cancelled) return
        setEntries(data.entries)
        setNextBefore(data.nextBefore)
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setError(err instanceof Error ? err.message : 'Could not load the audit log.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [isAdmin, filters.action, filters.actor, tick])

  async function loadMore() {
    if (nextBefore === null || loadingMore) return
    setLoadingMore(true)
    setError(null)
    try {
      const data = await fetchAdminAudit({
        limit: PAGE_SIZE,
        before: nextBefore,
        action: filters.action || undefined,
        actor: filters.actor || undefined,
      })
      setEntries((current) => [...current, ...data.entries])
      setNextBefore(data.nextBefore)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load more audit entries.')
    } finally {
      setLoadingMore(false)
    }
  }

  if (!isAdmin) return null

  return (
    <section className="dx-admin-section" aria-labelledby="dx-audit-log-title">
      <div className="dx-m7-head">
        <div>
          <h2 className="dx-m7-title" id="dx-audit-log-title">
            Audit log
          </h2>
          <p className="dx-m7-sub">
            Sign-ins, account changes, settings updates, sharing, tokens, drives and mounted
            volumes. Newest first.
          </p>
        </div>
        <button
          type="button"
          className="dx-icon-btn"
          aria-label="Refresh audit log"
          title="Refresh audit log"
          onClick={() => setTick((value) => value + 1)}
        >
          <RefreshIcon size={16} />
        </button>
      </div>

      <form
        className="dx-m7-form dx-audit-filters"
        onSubmit={(event) => {
          event.preventDefault()
          setFilters({ action: actionInput.trim(), actor: actorInput.trim() })
        }}
      >
        <label className="dx-field">
          <span>Action</span>
          <input
            className="dx-input"
            value={actionInput}
            onChange={(event) => setActionInput(event.target.value)}
            placeholder="admin.settings.update"
          />
        </label>
        <label className="dx-field">
          <span>Actor email contains</span>
          <input
            className="dx-input"
            value={actorInput}
            onChange={(event) => setActorInput(event.target.value)}
            placeholder="user@example.com"
          />
        </label>
        <button type="submit" className="dx-btn dx-btn-secondary">
          Apply filters
        </button>
        {filters.action || filters.actor ? (
          <button
            type="button"
            className="dx-btn dx-btn-secondary"
            onClick={() => {
              setActionInput('')
              setActorInput('')
              setFilters({ action: '', actor: '' })
            }}
          >
            Clear
          </button>
        ) : null}
      </form>

      {error ? <p className="dx-share-error">{error}</p> : null}

      {loading ? (
        <p className="dx-m7-hint">Loading audit log…</p>
      ) : entries.length === 0 && !error ? (
        <p className="dx-m7-hint">No audit events match these filters.</p>
      ) : (
        <div className="dx-audit-list">
          {entries.map((entry) => {
            const summary = detailSummary(entry)
            return (
              <div className="dx-audit-row" key={entry.id}>
                <div className="dx-audit-main">
                  <span className="dx-audit-action">{entry.action}</span>
                  <span className="dx-audit-actor">{entry.actorEmail}</span>
                  {entry.targetType || entry.targetId ? (
                    <span className="dx-audit-target">
                      {[entry.targetType, entry.targetId].filter(Boolean).join(' · ')}
                    </span>
                  ) : null}
                </div>
                {summary ? (
                  <code className="dx-audit-detail" title={summary}>
                    {summary}
                  </code>
                ) : null}
                <span className="dx-audit-meta" title={entry.ip ? `IP ${entry.ip}` : undefined}>
                  {formatDate(entry.createdAt)}
                  {entry.ip ? ` · ${entry.ip}` : ''}
                </span>
              </div>
            )
          })}
        </div>
      )}

      {nextBefore !== null ? (
        <div className="dx-audit-more">
          <button
            type="button"
            className="dx-btn dx-btn-secondary dx-btn-sm"
            disabled={loadingMore}
            onClick={() => void loadMore()}
          >
            {loadingMore ? 'Loading…' : 'Load older entries'}
          </button>
        </div>
      ) : null}
    </section>
  )
}
