import { useEffect, useRef, useState } from 'react'
import { Link } from '@tanstack/react-router'
import type { OnlyOfficeConfigData } from '@drivex/contract'
import { useNodeDetail } from '~/hooks/collab'
import { fetchOnlyOfficeConfig } from '~/lib/api'
import { Logo } from './Logo'
import { ArrowUpIcon, RefreshIcon } from './icons'

declare global {
  interface Window {
    DocsAPI?: {
      DocEditor: new (id: string, config: Record<string, unknown>) => {
        destroyEditor?: () => void
      }
    }
  }
}

const scriptPromises = new Map<string, Promise<void>>()

function loadDocsApi(documentServerUrl: string): Promise<void> {
  const existing = scriptPromises.get(documentServerUrl)
  if (existing) return existing
  const promise = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = `${documentServerUrl.replace(/\/+$/, '')}/web-apps/apps/api/documents/api.js`
    script.async = true
    script.onload = () => resolve()
    script.onerror = () => reject(new Error('Could not load the OnlyOffice editor script.'))
    document.head.appendChild(script)
  })
  scriptPromises.set(documentServerUrl, promise)
  promise.catch(() => scriptPromises.delete(documentServerUrl))
  return promise
}

export function OnlyOfficeEditor({ nodeId, ticket }: { nodeId: string; ticket?: string }) {
  const detail = useNodeDetail(nodeId, !ticket)
  const [config, setConfig] = useState<OnlyOfficeConfigData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [editorError, setEditorError] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  const editorRef = useRef<{ destroyEditor?: () => void } | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    setEditorError(null)
    setReady(false)
    fetchOnlyOfficeConfig(nodeId, ticket)
      .then((data) => {
        if (!cancelled) setConfig(data)
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Could not open the editor.')
          setConfig(null)
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [nodeId, ticket, attempt])

  useEffect(() => {
    if (!config) return
    let cancelled = false
    loadDocsApi(config.documentServerUrl)
      .then(() => {
        if (cancelled) return
        if (!window.DocsAPI) throw new Error('The OnlyOffice editor API did not load.')
        // Destroy a previous instance if this effect reruns.
        editorRef.current?.destroyEditor?.()
        editorRef.current = new window.DocsAPI.DocEditor('dx-office-editor', {
          ...config.config,
          events: {
            onDocumentReady: () => {
              if (!cancelled) setReady(true)
            },
            onError: (event: { data?: { errorDescription?: string } }) => {
              if (!cancelled) {
                setEditorError(event?.data?.errorDescription ?? 'The editor reported an error.')
              }
            },
          },
        })
      })
      .catch((err: unknown) => {
        if (!cancelled) setEditorError(err instanceof Error ? err.message : 'Could not start the editor.')
      })
    return () => {
      cancelled = true
      editorRef.current?.destroyEditor?.()
      editorRef.current = null
    }
  }, [config])

  const node = detail.data?.node
  const breadcrumb = detail.data?.breadcrumb ?? []
  const parent = breadcrumb.length >= 2 ? breadcrumb[breadcrumb.length - 2] : null
  const backTo = parent ? `/f/${parent.id}` : node && node.kind === 'folder' ? `/f/${node.id}` : '/'
  const title = node?.name ?? config?.config?.document
    ? (node?.name ?? (config?.config?.document as { title?: string } | undefined)?.title ?? 'Document')
    : 'Document'

  return (
    <div className="dx-office">
      <header className="dx-office-head">
        <div className="dx-office-left">
          <Link to="/" className="dx-brand dx-office-brand">
            <Logo size={24} />
          </Link>
          <Link to={backTo} className="dx-btn dx-btn-secondary dx-btn-sm dx-office-back">
            <ArrowUpIcon size={14} />
            Back to Drive
          </Link>
          <span className="dx-office-title" title={title}>
            {title}
          </span>
          {config?.mode === 'view' ? <span className="dx-chip">Read only</span> : null}
          {config && !ready && !editorError ? (
            <span className="dx-office-status">Connecting to editor…</span>
          ) : null}
        </div>
        <div className="dx-office-right">
          <button
            type="button"
            className="dx-btn dx-btn-secondary dx-btn-sm"
            onClick={() => setAttempt((value) => value + 1)}
          >
            <RefreshIcon size={14} />
            Reload
          </button>
        </div>
      </header>

      {loading ? (
        <div className="dx-office-state">
          <p className="dx-office-state-title">Opening editor…</p>
        </div>
      ) : error ? (
        <div className="dx-office-state" role="alert">
          <p className="dx-office-state-title">The editor isn’t available</p>
          <p className="dx-office-state-text">{error}</p>
          <Link to={backTo} className="dx-btn dx-btn-primary">
            Back to Drive
          </Link>
        </div>
      ) : (
        <div className="dx-office-body">
          {editorError ? (
            <div className="dx-office-error" role="alert">
              <span>{editorError}</span>
              <button
                type="button"
                className="dx-btn dx-btn-secondary dx-btn-sm"
                onClick={() => setAttempt((value) => value + 1)}
              >
                Retry
              </button>
            </div>
          ) : null}
          <div id="dx-office-editor" className="dx-office-editor" />
        </div>
      )}
    </div>
  )
}
