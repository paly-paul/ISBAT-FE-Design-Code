'use client'
import { useRef, useState } from 'react'
import { NOTIFICATION_PAGE_SIZE, useNotificationsPreview } from '@/hooks/useNotifications'
import { getNotifications, notificationVisual, NotificationItem } from '@/lib/api/notifications'
import { timeAgo } from '@/lib/date'

const LOAD_AHEAD_PX = 160

// The bell dropdown's rows. The first page is the cached preview, so opening
// the bell sends no request; scrolling near the bottom loads the next page.
// Mounted only while the dropdown is open, so each opening starts at the top.
export default function NotificationBellList({ onOpen }: { onOpen: (n: NotificationItem) => void }) {
  const { data: preview, isLoading } = useNotificationsPreview()
  const [more, setMore] = useState<NotificationItem[]>([])
  const [loadingMore, setLoadingMore] = useState(false)
  const [ended, setEnded] = useState(false)
  const [failed, setFailed] = useState(false)
  const busy = useRef(false)
  const nextPage = useRef(0)

  const first = preview?.items ?? []
  const firstGuids = new Set(first.map(n => n.notificationGuid))
  const rows = [...first, ...more.filter(n => !firstGuids.has(n.notificationGuid))]
  const hasMore = !ended && rows.length < (preview?.totalCount ?? 0)

  async function loadMore() {
    if (busy.current || !hasMore) return
    busy.current = true
    setLoadingMore(true)
    // Reading a notification drops it from the preview and shifts the server's
    // unread pages up by one, so a short first page is asked for again.
    if (nextPage.current === 0) nextPage.current = first.length < NOTIFICATION_PAGE_SIZE ? 1 : 2
    try {
      const result = await getNotifications({ page: nextPage.current, size: NOTIFICATION_PAGE_SIZE, unreadOnly: true })
      nextPage.current += 1
      const seen = new Set(rows.map(n => n.notificationGuid))
      const fresh = result.items.filter(n => !seen.has(n.notificationGuid))
      if (fresh.length === 0) setEnded(true)
      else setMore(prev => [...prev, ...fresh])
    } catch {
      setEnded(true)
      setFailed(true)
    } finally {
      busy.current = false
      setLoadingMore(false)
    }
  }

  function handleScroll(e: React.UIEvent<HTMLDivElement>) {
    const el = e.currentTarget
    if (el.scrollHeight - el.scrollTop - el.clientHeight < LOAD_AHEAD_PX) loadMore()
  }

  return (
    <div className="hdr-bell-list" onScroll={handleScroll}>
      {isLoading ? (
        <div className="hdr-bell-dropdown-empty">Loading…</div>
      ) : rows.length === 0 ? (
        <div className="hdr-bell-dropdown-empty">You&apos;re all caught up</div>
      ) : (
        <>
          {rows.map(n => {
            const visual = notificationVisual(n.typeCode)
            return (
              <button key={n.notificationGuid} className={`hdr-bell-item${n.isRead ? '' : ' unread'}`} onClick={() => onOpen(n)}>
                <span className={`ntf-dot ${visual.tone}`} style={{ width: 30, height: 30, fontSize: 14 }}><i className={`lni ${visual.icon}`}></i></span>
                <span className="hdr-bell-item-content">
                  <span className="hdr-bell-item-title">{n.title}</span>
                  <span className="hdr-bell-item-time">{timeAgo(n.createdDate)}</span>
                </span>
              </button>
            )
          })}
          {(hasMore || failed) && (
            <div className="ntf-more">
              {failed ? 'Could not load more notifications.' : loadingMore && <><i className="lni lni-spinner-arrow animate-spin" /> Loading more…</>}
            </div>
          )}
        </>
      )}
    </div>
  )
}
