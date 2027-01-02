import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'

// Put `meta: POPUP_RECORD` on a query that loads the one record a View / Edit
// pop-up shows, so openRecord() below knows to fetch it again.
export const POPUP_RECORD = { popupRecord: true }

interface ListQuery {
  dataUpdatedAt: number
  refetch: (options?: { cancelRefetch?: boolean }) => unknown
}

// Open / close state for a page's pop-ups, with fresh data for View and Edit.
// The app caches everything until something invalidates it (app/providers.tsx),
// so without this a reopened record shows its old values.
//   openRecord(id)        View / Edit: forgets the cached records first, so the
//                         pop-up shows its loading state and then the latest
//                         values. An Edit form never prefills from old ones.
//   closeModal(id)        after openRecord, also reloads `list` — unless it
//                         already reloaded while the pop-up was open (a save).
//   switchRecord(from, to) View → Edit: swaps them without reloading the list.
//   openModal(id)         anything else (Add forms, pickers): no extra calls.
// `openAtStart` names a View / Edit pop-up the page's own link opens (?studentGuid=…).
export function useRecordPopups(list: ListQuery, openAtStart?: string | null) {
  const queryClient = useQueryClient()
  const [openModals, setOpenModals] = useState<Set<string>>(() => new Set(openAtStart ? [openAtStart] : []))
  // Never set again: a plain Map that lives as long as the page.
  const [openedAt] = useState(() => new Map<string, number>(openAtStart ? [[openAtStart, Date.now()]] : []))

  // The list as last rendered: a save's callback can close the pop-up from an
  // older render, which would miss a reload that has already finished.
  const latestList = useRef(list)
  useEffect(() => { latestList.current = list })

  function openModal(id: string) { setOpenModals(prev => new Set(prev).add(id)) }
  function hide(id: string) { setOpenModals(prev => { const s = new Set(prev); s.delete(id); return s }) }

  function openRecord(id: string) {
    queryClient.removeQueries({ predicate: q => q.meta?.popupRecord === true })
    openedAt.set(id, Date.now())
    openModal(id)
  }

  function closeModal(id: string) {
    hide(id)
    const at = openedAt.get(id)
    if (at === undefined) return
    openedAt.delete(id)
    // cancelRefetch: false joins a reload that a save has already started.
    if (latestList.current.dataUpdatedAt <= at) void latestList.current.refetch({ cancelRefetch: false })
  }

  function switchRecord(from: string, to: string) {
    openedAt.delete(from)
    hide(from)
    openRecord(to)
  }

  return { openModals, openModal, closeModal, openRecord, switchRecord }
}
