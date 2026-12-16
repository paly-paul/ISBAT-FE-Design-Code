'use client'
import { useEffect, useRef, useState } from 'react'

// Marks the extra history entry this hook adds.
const GUARD_KEY = '__unsavedGuard'

function pushGuardEntry() {
  // Keep the current state (Next.js keeps its router data there) and add our mark.
  window.history.pushState({ ...window.history.state, [GUARD_KEY]: true }, '', window.location.href)
}

// Asks before the browser Back button throws away unsaved form input.
//
// While `active`, one extra history entry with the same URL sits on top.
// Back then lands on the entry below it, and the hook puts the extra entry
// back and opens the confirmation: the page and the form stay as they are.
// leave() goes back for real, past both entries; stay() just closes the
// confirmation. When `active` turns off (saved, closed), the extra entry is
// removed, so Back works normally again.
//
// Reload and closing the tab are not covered: browsers only allow their own
// built-in dialog there.
export function useBackNavigationGuard(active: boolean) {
  const [confirmOpen, setConfirmOpen] = useState(false)
  const pushed = useRef(false)
  const ignoreNextPop = useRef(false)
  const leaving = useRef(false)

  useEffect(() => {
    if (active && !pushed.current) {
      leaving.current = false
      pushGuardEntry()
      pushed.current = true
    } else if (!active && pushed.current && !leaving.current) {
      pushed.current = false
      setConfirmOpen(false)
      if (window.history.state?.[GUARD_KEY]) {
        ignoreNextPop.current = true
        window.history.back()
      }
    }
  }, [active])

  useEffect(() => {
    function onPopState() {
      if (ignoreNextPop.current) { ignoreNextPop.current = false; return }
      if (!pushed.current || leaving.current) return
      pushGuardEntry()
      setConfirmOpen(true)
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  function stay() {
    setConfirmOpen(false)
  }

  function leave() {
    leaving.current = true
    pushed.current = false
    setConfirmOpen(false)
    // Past the extra entry and the page itself: where Back was meant to go.
    window.history.go(-2)
  }

  return { confirmOpen, stay, leave }
}
