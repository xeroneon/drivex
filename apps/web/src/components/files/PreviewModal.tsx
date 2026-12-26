import type { NodeSummary } from '@drivex/contract'
import { useEffect, useState, type ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { nodeContentUrl } from '~/lib/api'
import { fileVisual } from '~/lib/file-visual'
import { formatBytes } from '~/lib/format'
import { CloseIcon, DownloadIcon, PencilIcon } from '../icons'
import { FileGlyph } from './FileGlyph'
import { isOnlyOfficeEditable } from './DetailsPanel'

const TEXT_PREVIEW_LIMIT = 256 * 1024

export function PreviewModal({ node, onClose }: { node: NodeSummary; onClose: () => void }) {
  const visual = fileVisual(node)
  const isText = visual.category === 'text' || visual.category === 'code'
  const [text, setText] = useState<string | null>(null)
  const [textError, setTextError] = useState<string | null>(null)
  const [truncated, setTruncated] = useState(false)

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  useEffect(() => {
    if (!isText) return
    let cancelled = false
    const controller = new AbortController()
    const big = (node.sizeBytes ?? 0) > TEXT_PREVIEW_LIMIT
    fetch(nodeContentUrl(node.id, 'inline'), {
      signal: controller.signal,
      credentials: 'same-origin',
      headers: big ? { Range: `bytes=0-${TEXT_PREVIEW_LIMIT - 1}` } : undefined,
    })
      .then(async (res) => {
        if (!res.ok) throw new Error(`Preview failed (${res.status}).`)
        const body = await res.text()
        if (!cancelled) {
          setText(body)
          setTruncated(big)
        }
      })
      .catch((err: unknown) => {
        if (cancelled || (err as { name?: string }).name === 'AbortError') return
        setTextError(err instanceof Error ? err.message : 'Could not load this file.')
      })
    return () => {
      cancelled = true
      controller.abort()
    }
  }, [node.id, node.sizeBytes, isText])

  const inlineUrl = nodeContentUrl(node.id, 'inline')
  const downloadUrl = nodeContentUrl(node.id, 'attachment')

  let body: ReactNode
  if (visual.category === 'image') {
    body = <img className="dx-preview-image" src={inlineUrl} alt={node.name} />
  } else if (visual.category === 'pdf') {
    body = <iframe className="dx-preview-frame" src={inlineUrl} title={node.name} />
  } else if (visual.category === 'video') {
    body = <video className="dx-preview-media" controls preload="metadata" src={inlineUrl} />
  } else if (visual.category === 'audio') {
    body = (
      <div className="dx-preview-audio">
        <FileGlyph visual={visual} size="lg" />
        <audio controls preload="metadata" src={inlineUrl} />
      </div>
    )
  } else if (isText) {
    if (textError) {
      body = <p className="dx-preview-note">{textError}</p>
    } else if (text === null) {
      body = <p className="dx-preview-note">Loading preview…</p>
    } else {
      body = (
        <>
          <pre className="dx-preview-text">{text}</pre>
          {truncated ? (
            <p className="dx-preview-note dx-preview-truncated">
              Showing the first 256 KB — download the file to see everything.
            </p>
          ) : null}
        </>
      )
    }
  } else {
    body = (
      <div className="dx-preview-unsupported">
        <FileGlyph visual={visual} size="lg" />
        <p className="dx-preview-note">Preview isn’t available for this file type.</p>
        <a className="dx-btn dx-btn-secondary" href={downloadUrl} download={node.name}>
          <DownloadIcon size={15} />
          Download
        </a>
      </div>
    )
  }

  return (
    <div
      className="dx-preview-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="dx-preview" role="dialog" aria-modal="true" aria-label={`Preview of ${node.name}`}>
        <header className="dx-preview-head">
          <div className="dx-preview-title">
            <FileGlyph visual={visual} size="sm" />
            <span className="dx-preview-name" title={node.name}>
              {node.name}
            </span>
            <span className="dx-preview-meta">{formatBytes(node.sizeBytes ?? 0)}</span>
          </div>
          <div className="dx-preview-actions">
            {isOnlyOfficeEditable(node) ? (
              <Link
                to="/edit/$nodeId"
                params={{ nodeId: node.id }}
                search={{ ticket: undefined }}
                className="dx-btn dx-btn-primary dx-btn-sm"
                onClick={onClose}
              >
                <PencilIcon size={14} />
                Edit in OnlyOffice
              </Link>
            ) : null}
            <a className="dx-btn dx-btn-secondary dx-btn-sm" href={downloadUrl} download={node.name}>
              <DownloadIcon size={15} />
              Download
            </a>
            <button type="button" className="dx-icon-btn" aria-label="Close preview" onClick={onClose}>
              <CloseIcon size={18} />
            </button>
          </div>
        </header>
        <div className={`dx-preview-body is-${visual.category}`}>{body}</div>
      </div>
    </div>
  )
}
