import React, { useState, useEffect } from 'react'
import DatePicker from '@/components/DatePicker'
import { SuccessPopupModal } from '@/components/modals/shared/SuccessPopup'
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard'
import { extractApiErrorMessage } from '@/lib/errorMessages'
import {
  useCreateProjectReview,
  useUpdateProjectReview,
  useProjectReviewByGuid
} from '@/hooks/assessment/useProjectReviews'

interface ProjectReviewFormModalProps {
  isOpen: boolean
  onClose: () => void
  proposalGuid: string | null
  reviewGuid?: string | null
  onSuccess?: () => void
}

export function ProjectReviewFormModal({ isOpen, onClose, proposalGuid, reviewGuid, onSuccess }: ProjectReviewFormModalProps) {
  const [reviewDate, setReviewDate] = useState('')
  const [recommendations, setRecommendations] = useState('')
  const [currentStatus, setCurrentStatus] = useState('')
  const [errorMsg, setErrorMsg] = useState('')
  const [savedInfo, setSavedInfo] = useState<{ title: string; subtitle: string } | null>(null)

  const isEdit = !!reviewGuid

  const { data: existingData, isLoading: isLoadingExisting } = useProjectReviewByGuid(reviewGuid || null)
  
  const createMut = useCreateProjectReview()
  const updateMut = useUpdateProjectReview()

  const guard = useUnsavedChangesGuard({
    isOpen,
    saved: Boolean(savedInfo),
    ready: !isEdit || Boolean(existingData),
    snapshot: JSON.stringify({ reviewDate, recommendations, currentStatus }),
    onDiscard: onClose,
  })

  useEffect(() => {
    if (!isOpen) {
      setSavedInfo(null)
    } else if (!isEdit) {
      setReviewDate(new Date().toISOString().split('T')[0])
      setRecommendations('')
      setCurrentStatus('')
      setErrorMsg('')
    }
  }, [isOpen, isEdit])

  useEffect(() => {
    if (isEdit && existingData) {
      setReviewDate(existingData.reviewDate ? existingData.reviewDate.split('T')[0] : '')
      setRecommendations(existingData.recommendations || '')
      setCurrentStatus(existingData.currentStatus || '')
      setErrorMsg('')
    }
  }, [isEdit, existingData])

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg('')

    if (!reviewDate) {
      setErrorMsg('Please select a review date.')
      return
    }
    if (!proposalGuid) {
      setErrorMsg('Proposal is missing.')
      return
    }

    const reqData = {
      reviewDate,
      recommendations,
      currentStatus
    }

    if (isEdit) {
      updateMut.mutate({ reviewGuid: reviewGuid!, req: reqData }, {
        onSuccess: (res: any) => {
          if (onSuccess) onSuccess()
          setSavedInfo({
            title: 'Review Updated!',
            subtitle: res?.message || 'Project review updated successfully.',
          })
        },
        onError: (err: any) => {
          setErrorMsg(extractApiErrorMessage(err, 'Failed to update review.'))
        }
      })
    } else {
      createMut.mutate({ proposalGuid, req: reqData }, {
        onSuccess: (res: any) => {
          if (onSuccess) onSuccess()
          setSavedInfo({
            title: 'Review Added!',
            subtitle: res?.message || 'Project review added successfully.',
          })
        },
        onError: (err: any) => {
          setErrorMsg(extractApiErrorMessage(err, 'Failed to create review.'))
        }
      })
    }
  }

  if (!isOpen) return null

  if (savedInfo) {
    return (
      <SuccessPopupModal
        title={savedInfo.title}
        subtitle={savedInfo.subtitle}
        onClose={() => { setSavedInfo(null); onClose() }}
        zIndex={680}
      />
    )
  }

  return (
    <>
    <div className="modal-overlay open">
      <div className="modal modal-md" onClick={e => e.stopPropagation()}>
        <div className="modal-hdr modal-hdr-blue">
          <div className="modal-title">
            <i className={`lni ${isEdit ? 'lni-pencil' : 'lni-plus'}`}></i> {isEdit ? 'Edit Project Review' : 'Add Project Review'}
          </div>
          <button className="modal-close" type="button" onClick={guard.requestClose}><i className="lni lni-close"></i></button>
        </div>

        <div>
          {errorMsg && (
            <div className="p-3 mb-4 rounded-md bg-rose-50 text-rose-700 border border-rose-200 text-sm">
              <i className="lni lni-close mr-2"></i>{errorMsg}
            </div>
          )}
          
          {isEdit && isLoadingExisting ? (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 180 }}>
              <span style={{ color: 'var(--g400)' }}>Loading review details...</span>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4" style={{ maxHeight: '60vh', overflowY: 'auto', paddingRight: '10px' }}>
              <div className="fg mb-0">
                <div className="lbl">Review Date <span className="req">*</span></div>
                <DatePicker value={reviewDate} onChange={setReviewDate} />
              </div>

              <div className="fg mb-0">
                <div className="lbl">Current Status</div>
                <input 
                  type="text"
                  className="ctrl"
                  value={currentStatus}
                  onChange={e => setCurrentStatus(e.target.value)}
                  maxLength={500}
                  placeholder="e.g. Literature review in progress"
                />
              </div>

              <div className="fg mb-0">
                <div className="lbl">Recommendations</div>
                <textarea 
                  className="ctrl"
                  style={{ height: '80px', resize: 'none' }}
                  value={recommendations}
                  onChange={e => setRecommendations(e.target.value)}
                  maxLength={500}
                  placeholder="Supervisor's recommendations"
                ></textarea>
              </div>
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-neu" onClick={guard.requestClose} disabled={createMut.isPending || updateMut.isPending}>Cancel</button>
          <button type="button" className="btn btn-primary" disabled={createMut.isPending || updateMut.isPending || (isEdit && isLoadingExisting)} onClick={handleSubmit}>
            {createMut.isPending || updateMut.isPending ? (
              <><i className="lni lni-spinner-solid animate-spin mr-1"></i> Saving...</>
            ) : (
              <><i className="lni lni-checkmark mr-1"></i> {isEdit ? 'Update Review' : 'Save Review'}</>
            )}
          </button>
        </div>
      </div>
    </div>
    {guard.dialog}
    </>
  )
}
