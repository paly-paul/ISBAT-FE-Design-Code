'use client'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useBackNavigationGuard } from '@/hooks/useBackNavigationGuard'
import { UnsavedChangesDialog, type DiscardAction } from '@/components/UnsavedChangesDialog'
import { isUnloadAllowed, registerLeaveGuard } from '@/lib/leaveGuard'

interface Options {
  // The form is on screen. A modal passes its isOpen; a page form leaves it
  // out (always open).
  isOpen?: boolean
  // The form holds its starting values: true at once for New, and once the
  // record has loaded and been put into the form for Edit. Default true.
  ready?: boolean
  // The values the user can change, serialised (JSON.stringify of them).
  snapshot?: string
  // Instead of a snapshot: the page already knows whether there's unsaved
  // work (e.g. Payment, Filing).
  changed?: boolean
  // The save went through — nothing is unsaved any more.
  saved?: boolean
  // Closes the form for real (the modal's own close/reset).
  onDiscard?: () => void
  // Optional: change it when part of the form has been saved mid-way (e.g.
  // step 1 of a two-step form), so only what's changed since then counts.
  resetKey?: string | number
}

// "Discard changes?" for a form, as on Intake Master. The browser Back
// button, the form's ✕ / Cancel (requestClose) and any other action that
// throws the input away (confirmThen) ask first, but only when there is
// unsaved input: by default, when the values differ from how the form
// opened. So do the sidebar and header links (lib/leaveGuard).
// An untouched form closes straight away. Render `dialog` wherever the form
// (or its failure popup) is on screen.
export function useUnsavedChangesGuard({
  isOpen = true, ready = true, snapshot = '', changed, saved = false, onDiscard, resetKey,
}: Options) {
  const [baseline, setBaseline] = useState<string | null>(null)
  const [arming, setArming] = useState(false)
  const [pending, setPending] = useState<{ action: DiscardAction; run: () => void } | null>(null)

  // The starting snapshot is taken one render after the form is ready, so
  // values the form fills in from that same render (its open/record
  // effects) are already in it.
  useEffect(() => {
    if (!isOpen) {
      setBaseline(null)
      setArming(false)
      setPending(null)
    } else if (ready && baseline === null && !arming) {
      setArming(true)
    }
  }, [isOpen, ready, baseline, arming])
  // A mid-way save: take the snapshot again from what's on screen now.
  const lastResetKey = useRef(resetKey)
  useEffect(() => {
    if (resetKey === lastResetKey.current) return
    lastResetKey.current = resetKey
    if (isOpen && baseline !== null) setArming(true)
  }, [resetKey, isOpen, baseline])
  useEffect(() => {
    if (!arming) return
    setBaseline(snapshot)
    setArming(false)
  }, [arming, snapshot])

  const dirty = isOpen && !saved && (changed ?? (baseline !== null && snapshot !== baseline))
  const backGuard = useBackNavigationGuard(dirty)

  // Runs `run` at once, or after "Discard" when there is unsaved input.
  // The Back guard's extra history entry is dropped first, so a run that
  // changes the URL (router.push / replace) can't be undone by that entry's
  // removal landing after it, and Back from the next page doesn't land here
  // twice.
  function confirmThen(run: () => void, action: DiscardAction = 'leave') {
    const go = () => backGuard.release(run)
    if (dirty) setPending({ action, run: go })
    else go()
  }

  // While there is unsaved input, the app shell's links ask here first.
  const confirmRef = useRef(confirmThen)
  useEffect(() => { confirmRef.current = confirmThen })
  useEffect(() => {
    if (!dirty) return
    return registerLeaveGuard((run, action) => confirmRef.current(run, action))
  }, [dirty])

  // Reload, tab close and typing another address never reach the app, and
  // browsers allow no custom dialog there: while there is unsaved input,
  // ask for the browser's own "Leave site? / Reload site?" prompt instead.
  useEffect(() => {
    if (!dirty) return
    function onBeforeUnload(e: BeforeUnloadEvent) {
      if (isUnloadAllowed()) return
      e.preventDefault()
      e.returnValue = '' // older Chrome / Edge need it set
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [dirty])

  function requestClose() {
    confirmThen(() => onDiscard?.(), 'close')
  }

  // Leaves without asking, for a save that goes on to another page
  // (onSuccess → router.push): drops the Back guard's extra history entry
  // first, so that removal can't land after the new page and bounce back.
  function leaveNow(run: () => void) {
    backGuard.release(run)
  }

  const dialog: ReactNode = pending ? (
    <UnsavedChangesDialog open action={pending.action} onStay={() => setPending(null)} onLeave={() => { setPending(null); pending.run() }} />
  ) : (
    <UnsavedChangesDialog open={backGuard.confirmOpen} onStay={backGuard.stay} onLeave={backGuard.leave} />
  )

  return { dirty, requestClose, confirmThen, leaveNow, dialog }
}
