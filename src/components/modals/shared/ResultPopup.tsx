'use client'
import { SuccessPopupModal } from './SuccessPopup'
import { FailurePopup } from './FailurePopup'

// The outcome of a page-level action (no modal of its own to swap into a
// popup): ok → SuccessPopupModal (auto-closes), otherwise FailurePopup (stays
// until closed). Renders nothing while result is null.
export interface ActionResult {
  ok: boolean
  title: string
  msg: string
}

export function ResultPopup({ result, onClose }: { result: ActionResult | null; onClose: () => void }) {
  if (!result) return null
  if (result.ok) return <SuccessPopupModal title={result.title} subtitle={result.msg} onClose={onClose} />
  return (
    <div className="modal-overlay open">
      <div className="modal" style={{ maxWidth: 420 }} role="alertdialog" aria-modal="true" onClick={e => e.stopPropagation()}>
        <FailurePopup title={result.title} subtitle={result.msg} onClose={onClose} />
      </div>
    </div>
  )
}
