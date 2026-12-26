import type { CommentThread } from '@drivex/contract'
import { useState } from 'react'
import { useMe } from '~/hooks/useAuth'
import {
  useComments,
  useCreateComment,
  useDeleteThread,
  useNodeDetail,
  useReplyComment,
  useResolveThread,
} from '~/hooks/collab'
import { formatDateTime, initialsOf } from '~/lib/format'
import { useToast } from './Toast'
import { CheckIcon, CloseIcon, CommentIcon } from './icons'

export function CommentsPanel({ nodeId }: { nodeId: string }) {
  const toast = useToast()
  const me = useMe()
  const detail = useNodeDetail(nodeId)
  const query = useComments(nodeId)
  const createM = useCreateComment(nodeId)
  const replyM = useReplyComment(nodeId)
  const resolveM = useResolveThread(nodeId)
  const deleteM = useDeleteThread(nodeId)

  const [newBody, setNewBody] = useState('')
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({})
  const [busyKey, setBusyKey] = useState<string | null>(null)

  const role = detail.data?.role ?? null
  const canComment = role === 'commenter' || role === 'editor' || role === 'organizer' || role === 'owner'
  const canEdit = role === 'editor' || role === 'organizer' || role === 'owner'
  const threads = query.data?.threads ?? []

  async function submitNew(event: React.FormEvent) {
    event.preventDefault()
    const body = newBody.trim()
    if (!body || busyKey) return
    setBusyKey('new')
    try {
      await createM.mutateAsync(body)
      setNewBody('')
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not post comment.', 'error')
    } finally {
      setBusyKey(null)
    }
  }

  async function submitReply(thread: CommentThread) {
    const body = (replyDrafts[thread.id] ?? '').trim()
    if (!body || busyKey) return
    setBusyKey(`reply:${thread.id}`)
    try {
      await replyM.mutateAsync({ threadId: thread.id, body })
      setReplyDrafts((drafts) => ({ ...drafts, [thread.id]: '' }))
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not post reply.', 'error')
    } finally {
      setBusyKey(null)
    }
  }

  async function toggleResolved(thread: CommentThread) {
    if (busyKey) return
    setBusyKey(`resolve:${thread.id}`)
    try {
      await resolveM.mutateAsync({ threadId: thread.id, resolved: thread.resolvedAt === null })
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not update thread.', 'error')
    } finally {
      setBusyKey(null)
    }
  }

  async function removeThread(thread: CommentThread) {
    if (busyKey) return
    setBusyKey(`delete:${thread.id}`)
    try {
      await deleteM.mutateAsync(thread.id)
      toast('Comment thread deleted', 'success')
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not delete thread.', 'error')
    } finally {
      setBusyKey(null)
    }
  }

  return (
    <div className="dx-comments">
      {canComment ? (
        <form className="dx-comment-new" onSubmit={(event) => void submitNew(event)}>
          <textarea
            className="dx-input dx-comment-textarea"
            value={newBody}
            onChange={(event) => setNewBody(event.target.value)}
            placeholder="Add a comment…"
            rows={2}
            maxLength={4000}
            aria-label="New comment"
          />
          <button
            type="submit"
            className="dx-btn dx-btn-primary dx-btn-sm"
            disabled={!newBody.trim() || busyKey === 'new'}
          >
            <CommentIcon size={14} />
            {busyKey === 'new' ? 'Posting…' : 'Comment'}
          </button>
        </form>
      ) : (
        <p className="dx-details-muted">
          {role === null ? 'Loading permissions…' : 'Viewers can read comments but cannot post.'}
        </p>
      )}

      {query.isPending ? (
        <p className="dx-details-muted">Loading comments…</p>
      ) : query.isError ? (
        <p className="dx-details-muted">Could not load comments.</p>
      ) : threads.length === 0 ? (
        <p className="dx-details-muted">No comments yet.</p>
      ) : (
        <ul className="dx-thread-list">
          {threads.map((thread) => {
            const resolved = thread.resolvedAt !== null
            const canDelete = canEdit || me.data?.user.id === thread.createdBy.id
            return (
              <li
                key={thread.id}
                className={`dx-thread${resolved ? ' is-resolved' : ''}`}
              >
                <div className="dx-thread-head">
                  <span className="dx-thread-avatar" aria-hidden="true">
                    {initialsOf(thread.createdBy.displayName, thread.createdBy.email)}
                  </span>
                  <div className="dx-thread-meta">
                    <span className="dx-thread-author">{thread.createdBy.displayName}</span>
                    <span className="dx-thread-time">{formatDateTime(thread.createdAt)}</span>
                  </div>
                  {resolved ? (
                    <span className="dx-chip dx-chip-accent">
                      <CheckIcon size={11} />
                      Resolved
                    </span>
                  ) : null}
                </div>
                <p className="dx-thread-body">{thread.body}</p>

                {thread.replies.length > 0 ? (
                  <ul className="dx-reply-list">
                    {thread.replies.map((reply) => (
                      <li key={reply.id} className="dx-reply">
                        <div className="dx-reply-head">
                          <span className="dx-reply-author">{reply.author.displayName}</span>
                          <span className="dx-reply-time">{formatDateTime(reply.createdAt)}</span>
                        </div>
                        <p className="dx-reply-body">{reply.body}</p>
                      </li>
                    ))}
                  </ul>
                ) : null}

                <div className="dx-thread-actions">
                  {canComment ? (
                    <button
                      type="button"
                      className="dx-btn dx-btn-secondary dx-btn-sm"
                      disabled={busyKey === `resolve:${thread.id}`}
                      onClick={() => void toggleResolved(thread)}
                    >
                      {resolved ? 'Reopen' : 'Resolve'}
                    </button>
                  ) : null}
                  {canDelete ? (
                    <button
                      type="button"
                      className="dx-icon-btn dx-icon-btn-sm"
                      title="Delete thread"
                      aria-label="Delete comment thread"
                      disabled={busyKey === `delete:${thread.id}`}
                      onClick={() => void removeThread(thread)}
                    >
                      <CloseIcon size={14} />
                    </button>
                  ) : null}
                </div>

                {canComment ? (
                  <div className="dx-reply-form">
                    <textarea
                      className="dx-input dx-comment-textarea"
                      value={replyDrafts[thread.id] ?? ''}
                      onChange={(event) =>
                        setReplyDrafts((drafts) => ({ ...drafts, [thread.id]: event.target.value }))
                      }
                      placeholder="Reply…"
                      rows={1}
                      maxLength={4000}
                      aria-label={`Reply to ${thread.createdBy.displayName}`}
                    />
                    <button
                      type="button"
                      className="dx-btn dx-btn-secondary dx-btn-sm"
                      disabled={!(replyDrafts[thread.id] ?? '').trim() || busyKey === `reply:${thread.id}`}
                      onClick={() => void submitReply(thread)}
                    >
                      {busyKey === `reply:${thread.id}` ? 'Sending…' : 'Reply'}
                    </button>
                  </div>
                ) : null}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
