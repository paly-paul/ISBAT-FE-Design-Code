'use client'

interface Props {
  open: boolean
  onStay: () => void
  onLeave: () => void
}

// "Discard changes?" confirmation, shown above an open form modal when the
// browser Back button would lose its input (see useBackNavigationGuard).
// Only the buttons close it, never a click on the backdrop.
export function UnsavedChangesDialog({ open, onStay, onLeave }: Props) {
  if (!open) return null
  return (
    <div className="perm-delete-overlay" style={{ position: 'fixed', zIndex: 600 }}>
      <div className="perm-delete-card tab-panel-in" role="alertdialog" aria-modal="true" aria-labelledby="unsaved-changes-title">
        <div className="perm-delete-icon"><i className="lni lni-warning"></i></div>
        <div className="perm-delete-title" id="unsaved-changes-title">Discard changes?</div>
        <div className="perm-delete-sub">
          You have unsaved details in this form. If you go back now, they&apos;ll be lost.
        </div>
        <div className="perm-delete-actions">
          <button className="btn btn-neu" onClick={onStay} autoFocus>Keep editing</button>
          <button className="btn btn-danger" onClick={onLeave}>
            <i className="lni lni-exit"></i> Discard &amp; go back
          </button>
        </div>
      </div>
    </div>
  )
}
