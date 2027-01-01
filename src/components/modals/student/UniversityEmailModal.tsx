'use client'
import { useState } from 'react'
import { useUpdateStudentUniversityEmail } from '@/hooks/student/useStudents'
import { extractApiErrorMessage } from '@/lib/errorMessages'

// Sets the student's university email (student-detail-page.md, "University
// email"). No OTP step; the personal email has its own ChangeStudentEmailModal.
interface Props {
  studentGuid: string
  // Only known once saved on this page: GET /students/{guid} doesn't return it.
  initialEmail: string
  onClose: () => void
  onSaved: (email: string) => void
}

// Mount only while open, so each opening starts fresh.
export function UniversityEmailModal({ studentGuid, initialEmail, onClose, onSaved }: Props) {
  const update = useUpdateStudentUniversityEmail(studentGuid)
  const [email, setEmail] = useState(initialEmail)
  const [error, setError] = useState<string | null>(null)

  function handleSave(e: React.FormEvent) {
    e.preventDefault()
    if (update.isPending) return
    const value = email.trim()
    setError(null)
    update.mutate(value, {
      onSuccess: () => onSaved(value),
      onError: err => setError(extractApiErrorMessage(err, 'Could not save the university email.')),
    })
  }

  return (
    <div className="modal-overlay open">
      <div className="modal" style={{ maxWidth: 440 }} role="dialog" aria-modal="true" aria-labelledby="uni-email-title">
        <div className="modal-hdr modal-hdr-blue">
          <div className="modal-title" id="uni-email-title"><i className="lni lni-envelope" aria-hidden="true"></i> University Email</div>
          <button type="button" className="modal-close" onClick={onClose} aria-label="Close"><i className="lni lni-close" aria-hidden="true"></i></button>
        </div>
        <form id="uni-email-form" style={{ padding: 20 }} noValidate onSubmit={handleSave}>
          <div className="fg m-0">
            <label className="lbl" htmlFor="uni-email-input">University Email <span className="req">*</span></label>
            <input id="uni-email-input" className="ctrl" type="email" maxLength={100} autoComplete="off" value={email} onChange={e => { setEmail(e.target.value); setError(null) }} />
            {error && <p className="field-err" role="alert" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{error}</p>}
          </div>
        </form>
        <div className="modal-footer">
          <button type="button" className="btn btn-neu" onClick={onClose}>Cancel</button>
          <button type="submit" form="uni-email-form" className="btn btn-primary" disabled={update.isPending}>{update.isPending ? 'Saving…' : 'Save'}</button>
        </div>
      </div>
    </div>
  )
}
