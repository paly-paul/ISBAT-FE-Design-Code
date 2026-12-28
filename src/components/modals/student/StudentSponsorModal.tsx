'use client'
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard'
import { useEffect, useState } from 'react'
import { ModalProps } from '../types'
import { SearchSelect } from '@/components/SearchSelect'
import { useSponsorDetails, useSponsorCategoriesDropdown, useAssignSponsorCategory } from '@/hooks/student/useSponsor'
import { AuthError } from '@/lib/api/client'
import { FieldError } from '@/components/FieldError'
import { SuccessPopupModal } from '../shared/SuccessPopup'
import { FailurePopup } from '../shared/FailurePopup'

interface Props extends ModalProps {
  studentGuid: string | null
  studentName?: string
}

// Sponsor-category assignment (students/sponsor-assignment/*.md), moved off the
// Student Profile page's inline editor so Student Master's row action menu
// owns it — same split as StudentRefugeeModal. Profile's Sponsor field is
// read-only and deep-links here. Shares useSponsor's cache, so a change here
// shows on Profile straight away. There's no un-assign endpoint — re-posting
// a different category is how a sponsor is changed.
export function StudentSponsorModal({ isOpen, onClose, studentGuid, studentName }: Props) {
  // An error from useSponsorDetails is a real 401
  // ("not authorized to view sponsor details for students in this campus",
  // seen live 2026-08-25), not "no assignment" (that resolves to null).
  const { data: sponsorDetail, isLoading, error, refetch, isFetching } = useSponsorDetails(studentGuid, isOpen)
  const { data: categories = [], isLoading: isCategoriesLoading } = useSponsorCategoriesDropdown(isOpen)
  const categoryOptions = categories.map(c => ({ value: c.sponsorCategoryGuid, label: c.category }))
  const assignSponsorCategory = useAssignSponsorCategory()

  const [choice, setChoice] = useState('')
  const [choiceError, setChoiceError] = useState<string | null>(null)
  // Success popup title once saved ("assigned" flips after the refetch, so
  // it's captured at save time); failure popup message on a refused save.
  const [savedTitle, setSavedTitle] = useState<string | null>(null)
  const [failure, setFailure] = useState<string | null>(null)

  useEffect(() => {
    if (!isOpen) return
    setChoice(sponsorDetail?.sponsorCategoryGuid ?? '')
  }, [isOpen, sponsorDetail])

  useEffect(() => {
    if (!isOpen) return
    setChoiceError(null)
    setSavedTitle(null)
    setFailure(null)
  }, [isOpen])

  // Ask before ✕ / Close / browser Back throw away a changed category. The
  // starting value is the student's current one, once it has loaded.
  const guard = useUnsavedChangesGuard({
    isOpen: isOpen && !!studentGuid,
    ready: !isLoading,
    saved: !!savedTitle,
    snapshot: JSON.stringify({ choice }),
    onDiscard: () => onClose(),
  })

  if (!isOpen || !studentGuid) return null

  if (savedTitle) {
    return <SuccessPopupModal title={savedTitle} subtitle="The student's sponsor category has been saved." onClose={onClose} />
  }

  if (failure) {
    return (
      <div className="modal-overlay open">
        <div className="modal" style={{ maxWidth: 420 }} onClick={e => e.stopPropagation()}>
          <FailurePopup title="Couldn't Save Sponsor Category" subtitle={failure} onClose={() => setFailure(null)} />
        </div>
        {guard.dialog}
      </div>
    )
  }

  // An access denial hides the form for good. Any other failure hides it
  // until Retry works: showing "Unassigned" would invite overwriting a
  // sponsor the page simply couldn't load.
  const errorCode = error instanceof AuthError ? error.code : null
  const restricted = errorCode === 'unauthorized' || errorCode === 'forbidden'
  const loadFailed = !!error && !restricted
  const errorMessage = error instanceof Error ? error.message : null
  // Assigned = the response names a category (it may come back with nulls).
  const assigned = !!sponsorDetail?.sponsorCategoryGuid
  const unchanged = assigned && choice === sponsorDetail?.sponsorCategoryGuid

  function handleSave() {
    if (!studentGuid) return
    if (!choice) { setChoiceError('Please select a sponsor category.'); return }
    assignSponsorCategory.mutate(
      { studentGuid, sponsorCategoryGuid: choice },
      {
        onSuccess: () => setSavedTitle(assigned ? 'Sponsor Category Updated!' : 'Sponsor Category Assigned!'),
        onError: (err: Error) => setFailure(err.message || 'Could not update sponsor category'),
      }
    )
  }

  return (
    <div className="modal-overlay open">
      <div className="modal modal-md" onClick={e => e.stopPropagation()}>
        <div className="modal-hdr modal-hdr-blue"><div className="modal-title"><i className="lni lni-handshake"></i> Sponsor Assignment</div><button className="modal-close" onClick={guard.requestClose}>✕</button></div>
        <div>
          {studentName && <div className="fg"><label className="lbl">Student</label><input className="ctrl" readOnly value={studentName} /></div>}

          {isLoading ? (
            <div className="text-g400 text-center" style={{ padding: 16, fontSize: 12.5 }}>Loading sponsor details…</div>
          ) : restricted ? (
            <div className="info-box"><i className="lni lni-lock-alt" style={{ color: 'var(--b700)', fontSize: 15, flexShrink: 0 }}></i><div style={{ fontSize: 12.5 }}>{errorMessage || 'You are not authorized to view or change sponsor details for students in this campus.'}</div></div>
          ) : loadFailed ? (
            <div className="text-center" style={{ padding: 16, fontSize: 12.5 }} role="alert">
              <div style={{ color: 'var(--red)', fontWeight: 600, marginBottom: 4 }}><i className="lni lni-warning"></i> Couldn&apos;t load this student&apos;s sponsor</div>
              <div className="text-g500" style={{ marginBottom: 12 }}>{errorMessage || 'Something went wrong. Please try again.'}</div>
              <button className="btn btn-neu btn-sm" onClick={() => refetch()} disabled={isFetching}>
                <i className={`lni ${isFetching ? 'lni-spinner-arrow spin' : 'lni-reload'}`}></i> Retry
              </button>
            </div>
          ) : (
            <>
              <div className="fg"><label className="lbl">Current Sponsor</label><input className="ctrl" readOnly value={sponsorDetail?.sponsorCategory || 'Unassigned'} /></div>
              <div className="fg">
                <label className="lbl">{assigned ? 'Change To' : 'Sponsor Category'} <span className="req">*</span></label>
                <SearchSelect
                  placeholder={isCategoriesLoading ? 'Loading categories…' : '-- Select Sponsor Category --'}
                  options={categoryOptions}
                  value={choice}
                  onChange={v => { setChoice(v); setChoiceError(null) }}
                />
                <FieldError msg={choiceError} />
              </div>
            </>
          )}
        </div>
        <div className="modal-footer">
          <button className="btn btn-neu" onClick={guard.requestClose}>Close</button>
          {!isLoading && !restricted && !loadFailed && (
            <button className="btn btn-primary" onClick={handleSave} disabled={assignSponsorCategory.isPending || unchanged}>
              <i className="lni lni-checkmark"></i> {assignSponsorCategory.isPending ? 'Saving…' : assigned ? 'Update Sponsor' : 'Assign Sponsor'}
            </button>
          )}
        </div>
      </div>
      {guard.dialog}
    </div>
  )
}
