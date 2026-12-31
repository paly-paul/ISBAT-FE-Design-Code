'use client'
import { useEffect } from 'react'

// What going ahead does; only the wording changes. 'back' = the browser
// Back button, 'close' = the form's ✕ / Cancel, 'leave' = a link or button
// that opens another page, 'clear' = a page form's Clear, 'signout' = the
// header's Sign Out, 'import' = an Excel import that replaces what's on screen.
export type DiscardAction = 'back' | 'close' | 'leave' | 'clear' | 'signout' | 'import'

interface Props {
  open: boolean
  onStay: () => void
  onLeave: () => void
  action?: DiscardAction
}

const COPY: Record<DiscardAction, { when: string; button: string; icon: string }> = {
  back: { when: 'If you go back now', button: 'Discard & go back', icon: 'lni-exit' },
  close: { when: 'If you close it now', button: 'Discard & close', icon: 'lni-close' },
  leave: { when: 'If you leave this page now', button: 'Discard & leave', icon: 'lni-exit' },
  clear: { when: 'If you clear the form now', button: 'Discard & clear', icon: 'lni-trash-can' },
  signout: { when: 'If you sign out now', button: 'Discard & sign out', icon: 'lni-exit' },
  import: { when: 'If you import now', button: 'Discard & import', icon: 'lni-upload' },
}

// "Discard changes?" confirmation, shown above a form when the browser Back
// button (see useBackNavigationGuard), the form's own ✕ / Cancel, or another
// action would lose its input. Use it through useUnsavedChangesGuard.
// A click on the backdrop never closes it; Esc does the safe thing (stay),
// as does "Keep editing", which has focus when it opens.
export function UnsavedChangesDialog({ open, onStay, onLeave, action = 'back' }: Props) {
  useEffect(() => {
    if (!open) return
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onStay() }
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [open, onStay])

  if (!open) return null
  const copy = COPY[action]
  return (
    <div className="ucd-overlay">
      <div className="ucd-card" role="alertdialog" aria-modal="true" aria-labelledby="ucd-title" aria-describedby="ucd-desc">
        <div className="ucd-icon" aria-hidden="true"><i className="lni lni-warning"></i></div>
        <h2 className="ucd-title" id="ucd-title">Discard changes?</h2>
        <p className="ucd-desc" id="ucd-desc">
          You have unsaved details in this form. {copy.when}, they&apos;ll be lost.
        </p>
        <div className="ucd-actions">
          <button type="button" className="btn btn-neu ucd-btn" onClick={onStay} autoFocus>Keep editing</button>
          <button type="button" className="btn btn-danger ucd-btn" onClick={onLeave}>
            <i className={`lni ${copy.icon}`} aria-hidden="true"></i> {copy.button}
          </button>
        </div>
      </div>
    </div>
  )
}
