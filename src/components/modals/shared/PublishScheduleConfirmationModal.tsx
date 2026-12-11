'use client'

interface PublishScheduleConfirmationModalProps {
  isOpen: boolean
  onClose: () => void
  onConfirm: () => void
  isSubmitting?: boolean
}

export function PublishScheduleConfirmationModal({
  isOpen,
  onClose,
  onConfirm,
  isSubmitting = false,
}: PublishScheduleConfirmationModalProps) {
  if (!isOpen) return null

  return (
    <div className="modal-overlay open confirm-modal-overlay" style={{ zIndex: 700 }}>
      <div
        className="modal modal-sm confirm-modal-pop"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="publish-schedule-confirm-title"
        aria-describedby="publish-schedule-confirm-description"
        onClick={event => event.stopPropagation()}
      >
        <div className="modal-hdr modal-hdr-blue">
          <div className="modal-title" id="publish-schedule-confirm-title">
            <i className="lni lni-warning"></i> Confirm Publishing
          </div>
        </div>
        <div className="p-5">
          <p id="publish-schedule-confirm-description" className="text-sm text-g700 leading-relaxed">
            Once published, this schedule cannot be unpublished or rescheduled. Do you want to publish?
          </p>
          <div className="modal-footer flex justify-end gap-2 mt-5">
            <button type="button" className="btn btn-neu" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary" onClick={onConfirm} disabled={isSubmitting}>
              Publish
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
