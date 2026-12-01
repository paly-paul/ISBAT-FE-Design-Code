import { useSyncExternalStore } from 'react'

// App-wide "a sidebar navigation is still loading" flag. Sidebar links report
// into it (SbLinkPending, via next/link's useLinkStatus) and RouteGuard reads
// it to show the page-area loader. A counter rather than a boolean so an
// overlapping start/end pair (one link's cleanup running after the next
// link's start) can't clear it early.
let pendingCount = 0
const listeners = new Set<() => void>()

function emit() { listeners.forEach(l => l()) }

export function startNavPending() {
  pendingCount += 1
  emit()
}

export function endNavPending() {
  pendingCount = Math.max(0, pendingCount - 1)
  emit()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function useNavPending(): boolean {
  return useSyncExternalStore(subscribe, () => pendingCount > 0, () => false)
}
