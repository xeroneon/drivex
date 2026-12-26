import type { NodeSummary, PublicCommentsData } from '@drivex/contract'
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  ApiClientError,
  fetchPublicChildren,
  fetchPublicComments,
  fetchPublicLink,
  publicContentUrl,
  unlockPublicLink,
} from '~/lib/api'
import { fileVisual } from '~/lib/file-visual'
import { formatBytes, formatDate } from '~/lib/format'
import { Logo } from './Logo'
import {
  ArrowUpIcon,
  DownloadIcon,
  FolderIcon,
  LockIcon,
  RefreshIcon,
} from './icons'
import { FileGlyph } from './files/FileGlyph'

const TEXT_PREVIEW_LIMIT = 256 * 1024

function isTextPreview(node: NodeSummary): boolean {
  const mime = (node.mime ?? '').toLowerCase()
  if (mime.startsWith('text/')) return true
  return [
    'application/json',
    'application/xml',
    'application/yaml',
    'application/javascript',
    'application/sql',
    'text/typescript',
  ].includes(mime)
}

function isImage(node: NodeSummary): boolean {
  const mime = (node.mime ?? '').toLowerCase()
  return mime.startsWith('image/') && mime !== 'image/svg+xml'
}

function isVideo(node: NodeSummary): boolean {
  return (node.mime ?? '').toLowerCase().startsWith('video/')
}

function isAudio(node: NodeSummary): boolean {
  return (node.mime ?? '').toLowerCase().startsWith('audio/')
}

export function PublicLinkView({ token }: { token: string }) {
  const [info, setInfo] = useState<Awaited<ReturnType<typeof fetchPublicLink>> | null>(null)
  const [passwordRequired, setPasswordRequired] = useState(false)
  const [password, setPassword] = useState('')
  const [passwordError, setPasswordError] = useState<string | null>(null)
  const [unlocking, setUnlocking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const [stack, setStack] = useState<Array<{ id: string; name: string }>>([])
  const [children, setChildren] = useState<NodeSummary[]>([])
  const [childrenError, setChildrenError] = useState<string | null>(null)
  const [childrenLoading, setChildrenLoading] = useState(false)
  const [selectedFile, setSelectedFile] = useState<NodeSummary | null>(null)
  const [previewText, setPreviewText] = useState<string | null>(null)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewError, setPreviewError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [comments, setComments] = useState<PublicCommentsData | null>(null)
  const [commentsLoading, setCommentsLoading] = useState(false)
  const [commentsError, setCommentsError] = useState<string | null>(null)

  const loadInfo = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await fetchPublicLink(token)
      setInfo(data)
      setPasswordRequired(false)
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'link_password_required') {
        setPasswordRequired(true)
      } else {
        setError(err instanceof Error ? err.message : 'This link is unavailable.')
      }
    } finally {
      setLoading(false)
    }
  }, [token])

  useEffect(() => {
    void loadInfo()
  }, [loadInfo, attempt])

  const loadChildren = useCallback(
    async (nodeId: string) => {
      setChildrenLoading(true)
      setChildrenError(null)
      try {
        const data = await fetchPublicChildren(token, nodeId)
        setChildren(data.children)
      } catch (err) {
        setChildrenError(err instanceof Error ? err.message : 'Could not load this folder.')
      } finally {
        setChildrenLoading(false)
      }
    },
    [token],
  )

  // When a folder link opens, load its root children.
  useEffect(() => {
    if (!info || info.node.kind !== 'folder') return
    setStack([{ id: info.node.id, name: info.node.name }])
    setSelectedFile(null)
    void loadChildren(info.node.id)
  }, [info, loadChildren])

  const currentFolder = stack[stack.length - 1] ?? null

  // Text previews are fetched through the public content endpoint (Range capped).
  useEffect(() => {
    if (!selectedFile || !isTextPreview(selectedFile)) {
      setPreviewText(null)
      setPreviewError(null)
      return
    }
    let cancelled = false
    setPreviewLoading(true)
    setPreviewError(null)
    fetch(publicContentUrl(token, selectedFile.id, 'inline'), { credentials: 'same-origin' })
      .then(async (res) => {
        if (!res.ok) throw new Error(`Could not load preview (${res.status}).`)
        const text = await res.text()
        if (!cancelled) setPreviewText(text.slice(0, TEXT_PREVIEW_LIMIT))
      })
      .catch((err) => {
        if (!cancelled) setPreviewError(err instanceof Error ? err.message : 'Could not load preview.')
      })
      .finally(() => {
        if (!cancelled) setPreviewLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [selectedFile, token])

  async function submitPassword(event: FormEvent) {
    event.preventDefault()
    if (!password.trim()) return
    setUnlocking(true)
    setPasswordError(null)
    try {
      await unlockPublicLink(token, password)
      setPassword('')
      setPasswordRequired(false)
      setAttempt((n) => n + 1)
    } catch (err) {
      setPasswordError(
        err instanceof ApiClientError ? err.message : 'Could not unlock this link.',
      )
    } finally {
      setUnlocking(false)
    }
  }

  function openFolder(node: NodeSummary) {
    setSelectedFile(null)
    setStack((current) => [...current, { id: node.id, name: node.name }])
    void loadChildren(node.id)
  }

  function goUp() {
    if (stack.length <= 1) return
    const next = stack.slice(0, -1)
    setStack(next)
    setSelectedFile(null)
    const parent = next[next.length - 1]
    if (parent) void loadChildren(parent.id)
  }

  const commentsNodeId = selectedFile?.id ?? currentFolder?.id ?? (info?.node.kind === 'file' ? info.node.id : null)
  const allowComments = info?.allowComments ?? false

  useEffect(() => {
    if (!allowComments || !commentsNodeId) {
      setComments(null)
      setCommentsError(null)
      return
    }
    let cancelled = false
    setCommentsLoading(true)
    setCommentsError(null)
    fetchPublicComments(token, commentsNodeId)
      .then((data) => {
        if (!cancelled) setComments(data)
      })
      .catch((err) => {
        if (!cancelled) setCommentsError(err instanceof Error ? err.message : 'Could not load comments.')
      })
      .finally(() => {
        if (!cancelled) setCommentsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [allowComments, commentsNodeId, token])

  const allowDownload = info?.allowDownload ?? false
  const visual = useMemo(
    () => (selectedFile ? fileVisual(selectedFile) : null),
    [selectedFile],
  )

  return (
    <div className="dx-public">
      <header className="dx-public-head">
        <div className="dx-public-brand">
          <Logo size={28} />
          <span>DriveX</span>
        </div>
        <span className="dx-public-tag">Shared link</span>
      </header>

      <main className="dx-public-main">
        {loading && !info && !passwordRequired ? (
          <div className="dx-public-card dx-public-center">
            <p className="dx-muted-text">Loading shared item…</p>
          </div>
        ) : passwordRequired ? (
          <form className="dx-public-card" onSubmit={(event) => void submitPassword(event)}>
            <div className="dx-public-card-icon">
              <LockIcon size={26} />
            </div>
            <h1 className="dx-public-title">This link is password protected</h1>
            <p className="dx-muted-text">Enter the password you were given to view this item.</p>
            <input
              className="dx-input"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Link password"
              aria-label="Link password"
              autoFocus
              autoComplete="off"
            />
            {passwordError ? <p className="dx-share-error">{passwordError}</p> : null}
            <button type="submit" className="dx-btn dx-btn-primary" disabled={unlocking}>
              {unlocking ? 'Unlocking…' : 'Unlock'}
            </button>
          </form>
        ) : error || !info ? (
          <div className="dx-public-card dx-public-center">
            <div className="dx-public-card-icon">
              <RefreshIcon size={26} />
            </div>
            <h1 className="dx-public-title">This link isn’t available</h1>
            <p className="dx-muted-text">{error ?? 'The link may have expired or been revoked.'}</p>
          </div>
        ) : info.node.kind === 'file' ? (
          <div className="dx-public-card dx-public-file">
            {selectedFile ? (
              <>
                <button type="button" className="dx-btn dx-btn-secondary dx-btn-sm" onClick={() => setSelectedFile(null)}>
                  Back
                </button>
                <h1 className="dx-public-title">{selectedFile.name}</h1>
                {visual ? <div className="dx-public-type">{visual.label}</div> : null}
              </>
            ) : (
              <>
                <div className="dx-public-file-head">
                  <FileGlyph visual={fileVisual(info.node)} size="lg" />
                  <div>
                    <h1 className="dx-public-title">{info.node.name}</h1>
                    <div className="dx-public-type">
                      {fileVisual(info.node).label}
                      {info.node.kind === 'file' ? ` · ${formatBytes(info.node.sizeBytes ?? 0)}` : ''}
                      {info.node.modifiedAt ? ` · ${formatDate(info.node.modifiedAt)}` : ''}
                    </div>
                  </div>
                </div>
                <FilePreview
                  token={token}
                  node={info.node}
                  allowDownload={allowDownload}
                />
                {allowDownload ? (
                  <a
                    className="dx-btn dx-btn-primary dx-public-download"
                    href={publicContentUrl(token, info.node.id, 'attachment')}
                    download={info.node.name}
                  >
                    <DownloadIcon size={15} />
                    Download
                  </a>
                ) : (
                  <p className="dx-muted-text">Downloads are disabled for this link.</p>
                )}
              </>
            )}
          </div>
        ) : (
          <div className="dx-public-card dx-public-folder">
            <div className="dx-public-folder-head">
              <div>
                <div className="dx-public-type">Shared folder</div>
                <h1 className="dx-public-title">{currentFolder?.name ?? info.node.name}</h1>
              </div>
              {stack.length > 1 ? (
                <button type="button" className="dx-btn dx-btn-secondary dx-btn-sm" onClick={goUp}>
                  <ArrowUpIcon size={14} />
                  Up
                </button>
              ) : null}
            </div>
            {stack.length > 0 ? (
              <nav className="dx-public-crumbs" aria-label="Breadcrumb">
                {stack.map((crumb, index) => (
                  <span key={crumb.id} className="dx-public-crumb">
                    {index > 0 ? <span className="dx-public-crumb-sep">/</span> : null}
                    <button
                      type="button"
                      className={index === stack.length - 1 ? 'dx-crumb-current' : 'dx-crumb'}
                      onClick={() => {
                        if (index === stack.length - 1) return
                        const next = stack.slice(0, index + 1)
                        setStack(next)
                        setSelectedFile(null)
                        void loadChildren(crumb.id)
                      }}
                    >
                      {crumb.name}
                    </button>
                  </span>
                ))}
              </nav>
            ) : null}

            {childrenLoading ? (
              <p className="dx-muted-text">Loading folder…</p>
            ) : childrenError ? (
              <div className="dx-public-note">
                <p className="dx-share-error">{childrenError}</p>
                {currentFolder ? (
                  <button type="button" className="dx-btn dx-btn-secondary dx-btn-sm" onClick={() => void loadChildren(currentFolder.id)}>
                    Try again
                  </button>
                ) : null}
              </div>
            ) : children.length === 0 ? (
              <p className="dx-muted-text">This folder is empty.</p>
            ) : (
              <ul className="dx-public-list">
                {children.map((child) => {
                  const childVisual = fileVisual(child)
                  return (
                    <li key={child.id} className="dx-public-row">
                      <span className="dx-public-row-glyph">
                        <FileGlyph visual={childVisual} size="md" />
                      </span>
                      <button
                        type="button"
                        className="dx-public-row-name"
                        onClick={() => {
                          if (child.kind === 'folder') openFolder(child)
                          else {
                            setSelectedFile(child)
                            setPreviewText(null)
                          }
                        }}
                      >
                        <span className="dx-public-row-title">{child.name}</span>
                        <span className="dx-public-row-meta">
                          {childVisual.label}
                          {child.kind === 'file' ? ` · ${formatBytes(child.sizeBytes ?? 0)}` : ''} ·{' '}
                          {formatDate(child.modifiedAt)}
                        </span>
                      </button>
                      {child.kind === 'file' && allowDownload ? (
                        <a
                          className="dx-icon-btn dx-icon-btn-sm"
                          href={publicContentUrl(token, child.id, 'attachment')}
                          download={child.name}
                          aria-label={`Download ${child.name}`}
                          title="Download"
                        >
                          <DownloadIcon size={15} />
                        </a>
                      ) : child.kind === 'folder' ? (
                        <FolderIcon size={16} />
                      ) : null}
                    </li>
                  )
                })}
              </ul>
            )}

            {selectedFile ? (
              <div className="dx-public-preview-panel">
                <div className="dx-public-folder-head">
                  <div>
                    <div className="dx-public-type">Preview</div>
                    <h2 className="dx-public-title">{selectedFile.name}</h2>
                  </div>
                  <button type="button" className="dx-btn dx-btn-secondary dx-btn-sm" onClick={() => setSelectedFile(null)}>
                    Close preview
                  </button>
                </div>
                <FilePreview token={token} node={selectedFile} allowDownload={allowDownload} />
                {allowDownload ? (
                  <a
                    className="dx-btn dx-btn-primary dx-public-download"
                    href={publicContentUrl(token, selectedFile.id, 'attachment')}
                    download={selectedFile.name}
                  >
                    <DownloadIcon size={15} />
                    Download
                  </a>
                ) : null}
              </div>
            ) : null}
            {!allowDownload ? (
              <p className="dx-muted-text">Downloads are disabled for this link; previews remain available when supported.</p>
            ) : null}
          </div>
        )}
        {allowComments && commentsNodeId ? (
          <section className="dx-public-card dx-public-comments" aria-label="Comments">
            <h2 className="dx-public-title">Comments</h2>
            {commentsLoading ? (
              <p className="dx-muted-text">Loading comments…</p>
            ) : commentsError ? (
              <p className="dx-share-error">{commentsError}</p>
            ) : !comments || comments.threads.length === 0 ? (
              <p className="dx-muted-text">No comments on this item.</p>
            ) : (
              <div className="dx-public-thread-list">
                {comments.threads.map((thread) => (
                  <article key={thread.id} className="dx-public-thread">
                    <div className="dx-public-thread-head">
                      <strong>{thread.createdBy.displayName}</strong>
                      <span>{formatDate(thread.createdAt)}</span>
                      {thread.resolvedAt ? <span className="dx-chip">Resolved</span> : null}
                    </div>
                    <p>{thread.body}</p>
                    {thread.replies.map((reply) => (
                      <div key={reply.id} className="dx-public-reply">
                        <div className="dx-public-thread-head">
                          <strong>{reply.author.displayName}</strong>
                          <span>{formatDate(reply.createdAt)}</span>
                        </div>
                        <p>{reply.body}</p>
                      </div>
                    ))}
                  </article>
                ))}
              </div>
            )}
          </section>
        ) : null}
      </main>
      <footer className="dx-public-foot">Shared securely from a self-hosted DriveX server.</footer>
    </div>
  )
}

function FilePreview({
  token,
  node,
  allowDownload,
}: {
  token: string
  node: NodeSummary
  allowDownload: boolean
}) {
  if (isImage(node)) {
    return <img className="dx-public-image" src={publicContentUrl(token, node.id, 'inline')} alt={node.name} />
  }
  if ((node.mime ?? '').toLowerCase() === 'application/pdf') {
    return (
      <iframe
        className="dx-public-frame"
        src={publicContentUrl(token, node.id, 'inline')}
        title={node.name}
      />
    )
  }
  if (isVideo(node)) {
    return (
      <video className="dx-public-media" controls preload="metadata" src={publicContentUrl(token, node.id, 'inline')} />
    )
  }
  if (isAudio(node)) {
    return <audio className="dx-public-audio" controls src={publicContentUrl(token, node.id, 'inline')} />
  }
  if (isTextPreview(node)) {
    return <TextPreview token={token} node={node} />
  }
  return (
    <p className="dx-muted-text">
      {allowDownload
        ? 'This type can’t be previewed here — download it to open locally.'
        : 'This type can’t be previewed here, and downloads are disabled for this link.'}
    </p>
  )
}

function TextPreview({ token, node }: { token: string; node: NodeSummary }) {
  const [text, setText] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let cancelled = false
    setText(null)
    setError(null)
    fetch(publicContentUrl(token, node.id, 'inline'), { credentials: 'same-origin' })
      .then(async (res) => {
        if (!res.ok) throw new Error(`Could not load preview (${res.status}).`)
        const value = await res.text()
        if (!cancelled) setText(value.slice(0, TEXT_PREVIEW_LIMIT))
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load preview.')
      })
    return () => {
      cancelled = true
    }
  }, [token, node.id, node.version])
  if (error) return <p className="dx-share-error">{error}</p>
  if (text === null) return <p className="dx-muted-text">Loading preview…</p>
  return <pre className="dx-public-text">{text}</pre>
}
