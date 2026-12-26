import { useEffect, useRef, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import {
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotifications,
} from '~/hooks/collab'
import { fetchNodeDetail } from '~/lib/api'
import { formatDateTime } from '~/lib/format'
import { BellIcon } from './icons'

export function NotificationsBell() {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()
  const query = useNotifications()
  const markOne = useMarkNotificationRead()
  const markAll = useMarkAllNotificationsRead()
  const unread = query.data?.unreadCount ?? 0
  const items = query.data?.items ?? []

  useEffect(() => {
    if (!open) return
    function onPointerDown(event: MouseEvent) {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false)
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  async function openNotification(id: string, nodeId: string | null) {
    if (nodeId) {
      void markOne.mutate(id)
      setOpen(false)
      try {
        const detail = await fetchNodeDetail(nodeId)
        if (detail.node.kind === 'folder') {
          void navigate({ to: '/f/$nodeId', params: { nodeId } })
        } else {
          const parent = detail.breadcrumb.length >= 2 ? detail.breadcrumb[detail.breadcrumb.length - 2] : null
          if (parent) void navigate({ to: '/f/$nodeId', params: { nodeId: parent.id } })
        }
      } catch {
        // Notification still marked read; target may have been deleted.
      }
      return
    }
    void markOne.mutate(id)
  }

  return (
    <div className="dx-notif" ref={ref}>
      <button
        type="button"
        className="dx-icon-btn dx-notif-btn"
        aria-label={unread > 0 ? `${unread} unread notifications` : 'Notifications'}
        title="Notifications"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <BellIcon size={18} />
        {unread > 0 ? <span className="dx-notif-dot">{unread > 99 ? '99+' : unread}</span> : null}
      </button>
      {open ? (
        <div className="dx-notif-panel" role="dialog" aria-label="Notifications">
          <div className="dx-notif-head">
            <span className="dx-notif-title">Notifications</span>
            <button
              type="button"
              className="dx-btn dx-btn-secondary dx-btn-sm"
              disabled={unread === 0 || markAll.isPending}
              onClick={() => void markAll.mutate()}
            >
              Mark all read
            </button>
          </div>
          {query.isPending ? (
            <p className="dx-notif-empty">Loading…</p>
          ) : items.length === 0 ? (
            <p className="dx-notif-empty">You’re all caught up.</p>
          ) : (
            <ul className="dx-notif-list">
              {items.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className={`dx-notif-item${item.readAt === null ? ' is-unread' : ''}`}
                    onClick={() => void openNotification(item.id, item.nodeId)}
                  >
                    <span className="dx-notif-kind">{item.kind}</span>
                    <span className="dx-notif-item-title">{item.title}</span>
                    <span className="dx-notif-item-body">{item.body}</span>
                    <span className="dx-notif-time">{formatDateTime(item.createdAt)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  )
}
