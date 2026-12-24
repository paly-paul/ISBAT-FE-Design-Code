import { useSyncExternalStore } from 'react'

// Whether the page-help panel is open. Shared between the page's own
// "How this page works" button (PageHelpButton) and the panel, which the
// Header renders. Remembers which button opened it, so focus goes back there
// on close.
let open = false
let opener: HTMLElement | null = null
const listeners = new Set<() => void>()

function emit() { listeners.forEach(l => l()) }

export function openPageHelp(from?: HTMLElement | null) {
  opener = from ?? null
  if (!open) { open = true; emit() }
}

export function closePageHelp() {
  if (open) { open = false; emit() }
}

export function togglePageHelp(from?: HTMLElement | null) {
  if (open) closePageHelp()
  else openPageHelp(from)
}

// Where focus returns when the panel closes; null when that button is gone.
export function pageHelpOpener(): HTMLElement | null {
  return opener && opener.isConnected ? opener : null
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function usePageHelpOpen(): boolean {
  return useSyncExternalStore(subscribe, () => open, () => false)
}
