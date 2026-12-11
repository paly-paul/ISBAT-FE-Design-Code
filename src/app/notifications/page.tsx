'use client'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { NOTIFICATION_PAGE_SIZE, useMarkAllNotificationsRead, useMarkNotificationRead, useNotificationsByType, useNotificationsList, useUnreadCount } from '@/hooks/useNotifications'
import { notificationHref, notificationTypeLabel, notificationVisual, NotificationGroupItem, NotificationItem } from '@/lib/api/notifications'
import { timeAgo } from '@/lib/date'

type Tab = 'all' | 'unread'
const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'all', label: 'All', icon: 'lni-list' },
  { id: 'unread', label: 'Unread', icon: 'lni-envelope' },
]

function groupCode(g: NotificationGroupItem): string {
  return g.typeCode || (g.items?.[0]?.typeCode ?? '')
}

export default function NotificationsPage() {
  const router = useRouter()
  const { data: unreadCount = 0 } = useUnreadCount()
  const markRead = useMarkNotificationRead()
  const markAllRead = useMarkAllNotificationsRead()

  const [activeTab, setActiveTab] = useState<Tab>('all')
  const tabRefs = useRef<Partial<Record<Tab, HTMLButtonElement>>>({})
  const [indicator, setIndicator] = useState({ left: 0, width: 0 })

  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [items, setItems] = useState<NotificationItem[]>([])
  // Every group seen so far — a page only lists the groups it has rows for.
  const [groups, setGroups] = useState<NotificationGroupItem[]>([])
  const [selectedCategory, setSelectedCategory] = useState<string>('all')

  const unreadOnly = activeTab === 'unread'
  const { data: listResult, isLoading, isFetching, isError, isPlaceholderData } = useNotificationsList({ page, size: NOTIFICATION_PAGE_SIZE, search, unreadOnly })
  const totalCount = listResult?.totalCount ?? 0
  // Set when a page adds nothing new. The total alone can't end the paging:
  // it can be higher than the number of rows the endpoint actually returns,
  // which used to request pages forever.
  const [exhausted, setExhausted] = useState(false)
  const lastLoadedPage = useRef(0)
  const shownTotal = Math.max(totalCount, items.length)
  const hasMore = !exhausted && items.length < totalCount

  // The list above only previews each group, so opening one loads the group
  // itself. Search and the Unread tab keep filtering the list above.
  const byType = selectedCategory !== 'all' && !search && !unreadOnly
  const typeQuery = useNotificationsByType(selectedCategory, byType)
  const typeTotal = typeQuery.data?.pages.at(-1)?.totalCount
  // Not after an error: that would ask again and again.
  const canLoadMore = byType ? typeQuery.hasNextPage && !typeQuery.isError : hasMore
  const isBusy = byType ? typeQuery.isFetching : isFetching || isLoading
  const loadingMore = byType ? typeQuery.isLoading || typeQuery.isFetchingNextPage : isFetching && page > 1
  const loadFailed = byType ? typeQuery.isError : isError && page > 1
  const { fetchNextPage } = typeQuery

  // Infinite scroll observer setup
  const observerRef = useRef<IntersectionObserver | null>(null)
  const sentinelRef = useRef<HTMLDivElement | null>(null)
  const scrollContainerRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!sentinelRef.current) return
    if (observerRef.current) observerRef.current.disconnect()

    observerRef.current = new IntersectionObserver(
      entries => {
        if (entries[0].isIntersecting && canLoadMore && !isBusy) {
          if (byType) fetchNextPage()
          else setPage(page + 1)
        }
      },
      // The list scrolls inside its own panel, so the margin only loads ahead
      // when measured against that panel rather than the window.
      { root: scrollContainerRef.current, rootMargin: '400px 0px' }
    )

    observerRef.current.observe(sentinelRef.current)
    return () => observerRef.current?.disconnect()
  }, [canLoadMore, isBusy, byType, fetchNextPage, page])

  // Reset scroll to top when the list being shown changes
  useEffect(() => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0
    }
  }, [selectedCategory, activeTab, search])

  // Derive categories with counts & unread indicators (preferring backend groups if present)
  const categories = useMemo(() => {
    if (groups.length > 0) {
      return groups.map(g => {
        const typeCode = groupCode(g)
        const groupItems = items.filter(n => n.typeCode === typeCode)
        const count = g.totalCount ?? groupItems.length
        const unread = g.unreadCount ?? groupItems.filter(n => !n.isRead).length
        return {
          typeCode,
          label: g.groupName || notificationTypeLabel(typeCode),
          count,
          unreadCount: unread,
          visual: notificationVisual(typeCode),
        }
      })
    }

    const order: string[] = []
    const byType = new Map<string, NotificationItem[]>()
    for (const n of items) {
      if (!byType.has(n.typeCode)) {
        byType.set(n.typeCode, [])
        order.push(n.typeCode)
      }
      byType.get(n.typeCode)!.push(n)
    }

    return order.map(typeCode => {
      const group = byType.get(typeCode)!
      const unread = group.filter(n => !n.isRead).length
      return {
        typeCode,
        label: notificationTypeLabel(typeCode),
        count: group.length,
        unreadCount: unread,
        visual: notificationVisual(typeCode),
      }
    })
  }, [items, groups])

  // Filter items for the selected category on the right panel
  const displayedItems = useMemo(() => {
    if (selectedCategory === 'all') return items
    if (byType && typeQuery.data) {
      const seen = new Map(typeQuery.data.pages.flatMap(p => p.items).map(n => [n.notificationGuid, n]))
      return [...seen.values()]
    }
    // Until the group loads, show what the preview already has of it.
    return items.filter(n => n.typeCode === selectedCategory)
  }, [items, selectedCategory, byType, typeQuery.data])
  const displayedTotal = selectedCategory === 'all' ? shownTotal : Math.max((byType && typeTotal) || 0, displayedItems.length)

  // Total unread among currently loaded items
  const loadedUnreadCount = useMemo(() => items.filter(n => !n.isRead).length, [items])

  // Debounce search input
  useEffect(() => {
    if (searchInput === search) return
    const t = setTimeout(() => {
      setSearch(searchInput)
      setPage(1)
    }, 300)
    return () => clearTimeout(t)
  }, [searchInput, search])

  // The page resets together with the tab, so the new tab's list is never
  // asked for at the old tab's page number.
  function changeTab(tab: Tab) {
    if (tab === activeTab) return
    setActiveTab(tab)
    setPage(1)
  }

  // Append new items on infinite scroll page increment with deduplication
  useEffect(() => {
    // Placeholder rows belong to the previous page.
    if (!listResult || isPlaceholderData) return
    const newItems = listResult.items ?? []
    if (page === 1) {
      lastLoadedPage.current = 1
      setExhausted(false)
      setItems(newItems)
      setGroups(listResult.groups ?? [])
      return
    }
    const existingGuids = new Set(items.map(n => n.notificationGuid))
    const fresh = newItems.filter(n => !existingGuids.has(n.notificationGuid))
    // Only a page's first load counts: a refetch of it (e.g. a live
    // notification arriving) rightly brings nothing new.
    if (page > lastLoadedPage.current) {
      lastLoadedPage.current = page
      if (fresh.length === 0) setExhausted(true)
    }
    if (fresh.length > 0) setItems([...items, ...fresh])
    const pageGroups = listResult.groups
    if (pageGroups) {
      setGroups(prev => {
        const latest = new Map(pageGroups.map(g => [groupCode(g), g]))
        const known = new Set(prev.map(groupCode))
        return [...prev.map(g => latest.get(groupCode(g)) ?? g), ...pageGroups.filter(g => !known.has(groupCode(g)))]
      })
    }
    // `items` is read, not watched — appending to it must not re-run this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listResult, isPlaceholderData, page])

  useLayoutEffect(() => {
    const el = tabRefs.current[activeTab]
    if (el) setIndicator({ left: el.offsetLeft, width: el.offsetWidth })
  }, [activeTab])

  function openNotification(n: NotificationItem) {
    if (!n.isRead) markRead.mutate(n.notificationGuid)
    router.push(notificationHref(n))
  }

  // Opened directly (new tab, bookmark): nothing to go back to, so land on
  // Profile, which every signed-in user can open.
  function goBack() {
    if (window.history.length > 1) router.back()
    else router.push('/profile')
  }

  const activeCategoryMeta = useMemo(() => {
    if (selectedCategory === 'all') return null
    return categories.find(c => c.typeCode === selectedCategory) ?? null
  }, [categories, selectedCategory])

  return (
    <div id="page-notifications">
      <div className="pg-hdr">
        <div>
          <div className="pg-title">Notifications</div>
          <div className="pg-sub">Enquiries, payments, and academic updates across every module</div>
        </div>
        <div className="flex gap-2">
          <button className="btn btn-neu" onClick={goBack}><i className="lni lni-arrow-left"></i> Back</button>
          <button
            className="btn btn-neu"
            disabled={unreadCount === 0 || markAllRead.isPending}
            onClick={() => markAllRead.mutate()}
          >
            <i className="lni lni-checkmark-circle"></i> {markAllRead.isPending ? 'Marking…' : 'Mark all as read'}
          </button>
        </div>
      </div>

      <div className="card p-0 overflow-hidden">
        {/* ── Two-Panel Master-Detail Layout ──────────────────────────── */}
        <div className="ntf-layout">
          {/* ── Left Sidebar (Categories / Groups Grid) ───────────────── */}
          <div className="ntf-sidebar">
            <div className="ntf-sidebar-hdr">
              <span>Groups ({categories.length})</span>
              <span className="badge badge-grey">{shownTotal} total</span>
            </div>

            <div className="ntf-sidebar-list">
              {/* All Notifications Option */}
              <button
                type="button"
                className={`ntf-group-nav-item${selectedCategory === 'all' ? ' active' : ''}`}
                onClick={() => setSelectedCategory('all')}
              >
                <div
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: '50%',
                    background: selectedCategory === 'all' ? 'rgba(255,255,255,0.2)' : 'var(--b100)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    color: selectedCategory === 'all' ? '#fff' : 'var(--b700)',
                    fontSize: 13,
                  }}
                >
                  <i className="lni lni-grid-alt" />
                </div>
                <div className="ntf-group-nav-title">All Notifications</div>
                <div className="flex items-center" style={{ gap: 6, flexShrink: 0 }}>
                  {loadedUnreadCount > 0 && (
                    <span className="badge badge-blue" style={{ fontSize: 10, padding: '1px 6px' }}>
                      {loadedUnreadCount} new
                    </span>
                  )}
                  <span className="badge badge-grey">{shownTotal}</span>
                </div>
              </button>

              {/* Categorized Groups */}
              {categories.map(cat => {
                const isSelected = selectedCategory === cat.typeCode
                return (
                  <button
                    key={cat.typeCode}
                    type="button"
                    className={`ntf-group-nav-item${isSelected ? ' active' : ''}`}
                    onClick={() => setSelectedCategory(cat.typeCode)}
                  >
                    <div
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: '50%',
                        background: isSelected ? 'rgba(255,255,255,0.2)' : 'var(--b100)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        color: isSelected ? '#fff' : 'var(--b700)',
                        fontSize: 13,
                      }}
                    >
                      <i className={`lni ${cat.visual.icon}`} />
                    </div>
                    <div className="ntf-group-nav-title">{cat.label}</div>
                    <div className="flex items-center" style={{ gap: 6, flexShrink: 0 }}>
                      {cat.unreadCount > 0 && (
                        <span className="badge badge-blue" style={{ fontSize: 10, padding: '1px 6px' }}>
                          {cat.unreadCount} new
                        </span>
                      )}
                      <span className="badge badge-grey">{cat.count}</span>
                    </div>
                  </button>
                )
              })}
            </div>
          </div>

          {/* ── Right Stream (Notifications for selected group) ───────── */}
          <div className="ntf-main">
            {/* Top Toolbar: Search + Filter Tabs */}
            <div className="ntf-main-header">
              <div className="inp-wrap" style={{ maxWidth: 280, width: '100%' }}>
                <span className="inp-icon"><i className="lni lni-search-alt"></i></span>
                <input
                  className="ctrl"
                  placeholder="Search notifications…"
                  value={searchInput}
                  onChange={e => setSearchInput(e.target.value)}
                />
              </div>

              <div className="tab-bar" style={{ margin: 0, border: 'none' }}>
                {TABS.map(t => (
                  <button
                    key={t.id}
                    ref={el => { if (el) tabRefs.current[t.id] = el }}
                    className={`tab-btn${activeTab === t.id ? ' active' : ''}`}
                    onClick={() => changeTab(t.id)}
                  >
                    <i className={`lni ${t.icon}`} /> {t.label}
                    {t.id === 'unread' && <span className="badge badge-grey" style={{ marginLeft: 2 }}>{unreadCount}</span>}
                  </button>
                ))}
                <span className="tab-indicator" style={{ left: indicator.left, width: indicator.width }} />
              </div>
            </div>

            {/* Scrollable Notification Stream with Infinite Scroll */}
            <div
              ref={scrollContainerRef}
              className="ntf-main-body"
            >
              {/* Active Category Banner */}
              <div className="ntf-category-banner">
                <div className="flex items-center" style={{ gap: 10 }}>
                  <div
                    style={{
                      width: 26,
                      height: 26,
                      borderRadius: '50%',
                      background: 'var(--b100)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: 'var(--b700)',
                      fontSize: 12,
                    }}
                  >
                    <i className={`lni ${activeCategoryMeta ? activeCategoryMeta.visual.icon : 'lni-grid-alt'}`} />
                  </div>
                  <div>
                    <span style={{ fontWeight: 700, fontSize: 13, color: 'var(--b800)' }}>
                      {activeCategoryMeta ? activeCategoryMeta.label : 'All Notifications'}
                    </span>
                    <span style={{ fontSize: 12, color: 'var(--g500)', marginLeft: 8 }}>
                      ({displayedTotal} {displayedTotal === 1 ? 'item' : 'items'})
                    </span>
                  </div>
                </div>

                {selectedCategory !== 'all' && (
                  <button
                    type="button"
                    className="btn btn-neu btn-xs"
                    onClick={() => setSelectedCategory('all')}
                    style={{ fontSize: 11.5 }}
                  >
                    View All
                  </button>
                )}
              </div>

              {/* Items List or Empty States */}
              {isLoading && page === 1 ? (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 220 }}>
                  <span style={{ color: 'var(--g400)' }}>Loading notifications…</span>
                </div>
              ) : displayedItems.length === 0 && (canLoadMore || isBusy) ? null : displayedItems.length === 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', padding: '48px 24px' }}>
                  <div className="tbl-empty-icon-wrap">
                    <i className="lni lni-inbox" />
                  </div>
                  <div className="tbl-empty-title">
                    {search.trim()
                      ? 'No matching notifications'
                      : activeTab === 'unread'
                      ? "You're all caught up in this section"
                      : 'No notifications in this group'}
                  </div>
                  <div className="tbl-empty-sub">
                    {search.trim()
                      ? 'Try a different search term or select another category.'
                      : activeTab === 'unread'
                      ? 'There are no unread notifications right now.'
                      : 'New updates will appear here as they occur.'}
                  </div>
                </div>
              ) : (
                <div className="ntf-list">
                  {displayedItems.map((n, i) => {
                    const visual = notificationVisual(n.typeCode)
                    return (
                      <button
                        key={n.notificationGuid}
                        className={`ntf-item${n.isRead ? '' : ' unread'}`}
                        // Only the first page fades in; rows added while scrolling just appear.
                        style={i < NOTIFICATION_PAGE_SIZE ? { animationDelay: `${Math.min(i, 8) * 30}ms` } : { animation: 'none' }}
                        onClick={() => openNotification(n)}
                      >
                        <span className={`ntf-dot ${visual.tone}`}><i className={`lni ${visual.icon}`}></i></span>
                        <span className="ntf-content">
                          <span className="ntf-top-row">
                            <span className="ntf-title">{n.title}</span>
                            {!n.isRead && <span className="ntf-unread-mark"></span>}
                            <span className="ntf-time">{timeAgo(n.createdDate)}</span>
                          </span>
                          <span className="ntf-body">{n.body}</span>
                        </span>
                      </button>
                    )
                  })}
                </div>
              )}

              {/* Infinite scroll sentinel & Loading indicator */}
              <div ref={sentinelRef} className="ntf-more">
                {loadingMore ? (
                  <><i className="lni lni-spinner-arrow animate-spin" /> Loading more…</>
                ) : loadFailed ? (
                  'Could not load more notifications.'
                ) : !canLoadMore && displayedItems.length > 0 ? (
                  displayedItems.length < displayedTotal
                    ? `Showing ${displayedItems.length} of ${displayedTotal} notifications`
                    : `Showing all ${displayedItems.length} notifications`
                ) : null}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
