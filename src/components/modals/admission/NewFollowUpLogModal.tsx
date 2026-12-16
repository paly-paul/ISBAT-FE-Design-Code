'use client'
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard'
import { useEffect, useState } from 'react'
import { ModalProps } from '../types'
import { SuccessPopup } from '../shared/SuccessPopup'
import { FailurePopup } from '../shared/FailurePopup'
import { SearchSelect } from '@/components/SearchSelect'
import DatePicker from '@/components/DatePicker'
import { EnquiryFollowUpInput } from '@/lib/api/admission/enquiryFollowUp'
import { useMyProfile } from '@/hooks/users/useMyProfile'
import { useEnquiryDropdown } from '@/hooks/admission/useEnquiries'
import { useFollowUpStatusesDropdown } from '@/hooks/config/useFollowUpStatuses'
import { useFollowUpModesDropdown } from '@/hooks/admission/useFollowUpModes'
import { useEnquiryStatusesDropdown } from '@/hooks/config/useEnquiryStatuses'
import { useInterestLevelsDropdown } from '@/hooks/admission/useInterestLevels'
import { scrollToFirstError } from '@/lib/scrollToFirstError'
import { AuthError } from '@/lib/api/client'

export interface InitialFollowUpData {
  enquiryGuid?: string
  enquiryCode?: string
  studentName?: string
  enquiryStatusName?: string | null
  followUpStatusName?: string | null
  nextFollowDate?: string | null
}

interface NewFollowUpLogModalProps extends ModalProps {
  createFollowUp: {
    mutate: (input: EnquiryFollowUpInput, options?: { onSuccess?: () => void; onError?: (error: Error) => void }) => void
    isPending: boolean
  }
  initialData?: InitialFollowUpData | null
}



// The API checks follow-up dates against today's *UTC* date
// (post-enquiry-followup.md) — not the local one, which in Uganda (UTC+3) is
// a day ahead between midnight and 03:00.
function todayUtcYmd() {
  return new Date().toISOString().slice(0, 10)
}

const REMARKS_MAX = 300

// The enquiry lookup isn't paged and returns every match, so it waits for a
// few typed characters, and only the first matches are listed: a search like
// "EQ2" can match thousands.
const MIN_ENQUIRY_SEARCH = 3
const MAX_ENQUIRY_OPTIONS = 100

export function NewFollowUpLogModal({ isOpen, onClose, showToast, createFollowUp, initialData }: NewFollowUpLogModalProps) {
  const { data: followUpStatuses = [], isLoading: followUpStatusesLoading } = useFollowUpStatusesDropdown(isOpen)
  const { data: followUpModes = [] }   = useFollowUpModesDropdown(isOpen)
  const { data: enquiryStatuses = [], isLoading: enquiryStatusesLoading } = useEnquiryStatusesDropdown(isOpen)
  const { data: interestLevels = [] }  = useInterestLevelsDropdown(isOpen)

  // The advisor is the signed-in user (GET /employees/me, shared with the
  // header). advisorGuid must be an employee guid, which the login session
  // doesn't always hold.
  const { data: me, isLoading: meLoading } = useMyProfile()
  const advisorGuid = me?.employeeGuid ?? ''

  const followUpStatusOptions = followUpStatuses.map(s => ({ value: s.followUpStatusGuid, label: s.followUpStatusName }))
  const followUpModeOptions   = followUpModes.map(m => ({ value: m.followUpModeGuid, label: m.followUpModeName }))
  const enquiryStatusOptions  = enquiryStatuses.map(s => ({ value: s.enquiryStatusGuid, label: s.enquiryStatusName }))
  const interestLevelOptions  = interestLevels.map(l => ({ value: l.interestLevelGuid, label: l.interestLevelName }))

  const [saved, setSaved]     = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [enquiryGuid, setEnquiryGuid]               = useState('')
  const [enquiryTyped, setEnquiryTyped]             = useState('')
  const [enquirySearch, setEnquirySearch]           = useState('')
  const [followUpStatusGuid, setFollowUpStatusGuid] = useState('')
  const [followUpModeGuid, setFollowUpModeGuid]     = useState('')
  const [enquiryStatusGuid, setEnquiryStatusGuid]   = useState('')
  const [interestLevelGuid, setInterestLevelGuid]   = useState('')
  const [nextFollowDate, setNextFollowDate]         = useState('')
  const [remarks, setRemarks]                       = useState('')
  const [errors, setErrors]                         = useState<Record<string, string>>({})

  // Opened from a row, the enquiry is already chosen and locked; otherwise the
  // user searches for one.
  const enquiryLocked = !!initialData?.enquiryGuid
  const typed = enquiryTyped.trim()
  const canSearchEnquiry = typed.length >= MIN_ENQUIRY_SEARCH
  useEffect(() => {
    const t = setTimeout(() => setEnquirySearch(typed), 400)
    return () => clearTimeout(t)
  }, [typed])
  const enquiryQuery = useEnquiryDropdown(enquirySearch, isOpen && !enquiryLocked && enquirySearch.length >= MIN_ENQUIRY_SEARCH)
  const enquiryOptions = canSearchEnquiry
    ? (enquiryQuery.data ?? []).slice(0, MAX_ENQUIRY_OPTIONS).map(q => ({ value: q.enquiryGuid, label: `${q.enquiryCode} — ${q.studentName}` }))
    : []

  // Follow-up date isn't a choice — the API only accepts today.
  const today = todayUtcYmd()
  const todayLabel = new Date(`${today}T00:00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })

  // Handle initial data prefilling when opened from a row
  useEffect(() => {
    if (!isOpen) return
    if (initialData?.enquiryGuid) {
      setEnquiryGuid(initialData.enquiryGuid)
    }
    if (initialData?.nextFollowDate) {
      const ymd = initialData.nextFollowDate.slice(0, 10)
      if (ymd >= today) {
        setNextFollowDate(ymd)
      }
    }
  }, [isOpen, initialData, today])

  // Resolve matching enquiry status and follow-up status from initial data
  useEffect(() => {
    if (!isOpen || !initialData) return
    if (initialData.enquiryStatusName && enquiryStatuses.length > 0) {
      const matched = enquiryStatuses.find(s =>
        s.enquiryStatusName.trim().toLowerCase() === initialData.enquiryStatusName?.trim().toLowerCase()
      )
      if (matched) setEnquiryStatusGuid(matched.enquiryStatusGuid)
    }
    if (initialData.followUpStatusName && followUpStatuses.length > 0) {
      const matched = followUpStatuses.find(s =>
        s.followUpStatusName.trim().toLowerCase() === initialData.followUpStatusName?.trim().toLowerCase()
      )
      if (matched) setFollowUpStatusGuid(matched.followUpStatusGuid)
    }
  }, [isOpen, initialData, enquiryStatuses, followUpStatuses])

  // Ask before ✕ / Cancel / browser Back throw away changes.
  const guard = useUnsavedChangesGuard({
    isOpen,
    saved,
    ready: !initialData || (!enquiryStatusesLoading && !followUpStatusesLoading),
    snapshot: JSON.stringify({ enquiryGuid, followUpStatusGuid, followUpModeGuid, enquiryStatusGuid, interestLevelGuid, nextFollowDate, remarks }),
    onDiscard: () => handleClose(),
  })

  if (!isOpen) return null

  function handleClose() {
    setSaved(false); setFailure(null)
    setEnquiryGuid(''); setEnquiryTyped(''); setEnquirySearch('')
    setFollowUpStatusGuid(''); setFollowUpModeGuid(''); setEnquiryStatusGuid(''); setInterestLevelGuid('')
    setNextFollowDate(''); setRemarks(''); setErrors({})
    onClose()
  }

  function clearError(field: string) {
    setErrors(prev => (prev[field] ? { ...prev, [field]: '' } : prev))
  }

  function validate() {
    const e: Record<string, string> = {}
    // Any GUID shape: a version/variant-strict pattern rejected real
    // database GUIDs that aren't RFC v1–v5 (e.g. sequential ones).
    if (!enquiryGuid || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(enquiryGuid)) {
      e.enquiryIdx = 'Please select a valid Enquiry'
    }
    if (!advisorGuid) {
      setFailure('Advisor identity could not be resolved from your account.')
      return false
    }
    if (!followUpStatusGuid) e.followUpStatusGuid = 'Please select a Follow-up Status'
    if (!followUpModeGuid)   e.followUpModeGuid = 'Please select a Follow-up Mode'
    if (!enquiryStatusGuid)  e.enquiryStatusGuid = 'Please select an Enquiry Status'
    if (nextFollowDate && nextFollowDate < today) e.nextFollowDate = `Next follow-up date can’t be before the follow-up date (${todayLabel})`
    if (!remarks.trim())     e.remarks = 'Remarks are required'
    else if (remarks.trim().length > REMARKS_MAX) e.remarks = `Remarks can be at most ${REMARKS_MAX} characters`
    setErrors(e)
    scrollToFirstError(e)
    return Object.keys(e).length === 0
  }

  function handleSubmit() {
    if (!validate()) return
    createFollowUp.mutate(
      {
        enquiryGuid,
        advisorGuid,
        followUpDate: `${today}T00:00:00`,
        followUpStatusGuid,
        followUpModeGuid,
        enquiryStatusGuid,
        interestLevelGuid: interestLevelGuid || null,
        nextFollowDate: nextFollowDate ? `${nextFollowDate}T00:00:00` : null,
        remarks: remarks.trim(),
      },
      {
        onSuccess: () => setSaved(true),
        onError: (error: Error) => {
          // Documented create errors that belong to one field, by message.
          const code = error instanceof AuthError ? error.code : undefined
          const msg = error.message || ''
          const field =
            code === 'not_found' && /^enquiry not found/i.test(msg) ? 'enquiryIdx'
            : code === 'not_found' && /^follow-up status/i.test(msg) ? 'followUpStatusGuid'
            : code === 'not_found' && /^follow-up mode/i.test(msg) ? 'followUpModeGuid'
            : code === 'not_found' && /^enquiry status/i.test(msg) ? 'enquiryStatusGuid'
            : code === 'not_found' && /^interest level/i.test(msg) ? 'interestLevelGuid'
            : code === 'validation_error' && /next follow-up date/i.test(msg) ? 'nextFollowDate'
            : code === 'validation_error' && /remarks/i.test(msg) ? 'remarks'
            : null
          if (field) {
            const e = { [field]: msg }
            setErrors(prev => ({ ...prev, ...e }))
            scrollToFirstError(e)
            return
          }
          // "Follow-up date must be today's date." can only happen if the
          // modal stayed open across midnight UTC; reopening fixes it.
          setFailure(/follow-up date must be today/i.test(msg)
            ? 'The day changed while this form was open. Close it, reopen, and save again.'
            : msg || 'Failed to log follow-up. Please try again.')
        },
      },
    )
  }

  if (saved) {
    return (
      <div className="modal-overlay open">
        <div className="modal" style={{ maxWidth: 400 }}>
          <SuccessPopup title="Follow-up Logged!" subtitle="The follow-up has been saved successfully." onClose={handleClose} />
        </div>
      </div>
    )
  }

  if (failure) {
    return (
      <>
      {guard.dialog}
      <div className="modal-overlay open">
        <div className="modal" style={{ maxWidth: 400 }}>
          <FailurePopup title="Couldn't Log Follow-up" subtitle={failure} onClose={() => setFailure(null)} />
        </div>
      </div>
      </>
    )
  }

  return (
    <>
    <div className="modal-overlay open" id="new-followup-log-modal">
      <div className="modal modal-md" onClick={e => e.stopPropagation()}>
        <div className="modal-hdr modal-hdr-blue">
          <div className="modal-title"><i className="lni lni-phone"></i> Log Follow-up</div>
          <button className="modal-close" onClick={guard.requestClose}><i className="lni lni-close"></i></button>
        </div>

        <div className="g2">
          <div className="fg" style={{ gridColumn: 'span 2' }}>
            <div className="lbl">Enquiry <span className="req">*</span></div>
            {enquiryLocked ? <input
              type="text"
              name="enquiryIdx"
              data-field="enquiryIdx"
              className="ctrl"
              value={
                initialData?.enquiryCode && initialData?.studentName
                  ? `${initialData.enquiryCode} — ${initialData.studentName}`
                  : (initialData?.enquiryCode || initialData?.studentName || enquiryGuid || '—')
              }
              readOnly
              tabIndex={-1}
              style={{
                cursor: 'default',
                fontWeight: 600,
                background: '#f8fafc',
                ...(errors.enquiryIdx ? { borderColor: 'var(--red)' } : {}),
              }}
              title="Enquiry cannot be changed"
            /> : <SearchSelect
              placeholder="— search enquiry ref or student name —"
              options={enquiryOptions}
              value={enquiryGuid}
              onChange={v => { setEnquiryGuid(v); clearError('enquiryIdx') }}
              onSearch={setEnquiryTyped}
              isLoading={canSearchEnquiry && (typed !== enquirySearch || enquiryQuery.isLoading)}
              emptyText={!canSearchEnquiry
                ? `Type at least ${MIN_ENQUIRY_SEARCH} characters to search`
                : enquiryQuery.isError ? 'Could not load enquiries' : undefined}
            />}
            {errors.enquiryIdx && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.enquiryIdx}</p>}
          </div>
          <div className="fg">
            <div className="lbl">Follow-up Date</div>
            {/* Locked to today — same read-only lock style as the current-intake fields. */}
            <div className="inp-wrap">
              <i className="lni lni-lock-alt inp-icon"></i>
              <input className="ctrl" value={todayLabel} readOnly tabIndex={-1} style={{ cursor: 'default', fontWeight: 600, background: '#f8fafc' }} title="A follow-up is always logged for today" />
            </div>
          </div>
          <div className="fg">
            <div className="lbl">Next Follow-up Date</div>
            {/* Can't be before this follow-up's own date (always today — see
                followUpDate in handleSave). Same day is allowed. */}
            <DatePicker
              value={nextFollowDate}
              onChange={v => { setNextFollowDate(v); setErrors(p => ({ ...p, nextFollowDate: '' })) }}
              minYmd={today}
              rangeMessage={`Next follow-up date can’t be before the follow-up date (${todayLabel})`}
              hasError={!!errors.nextFollowDate}
            />
            {errors.nextFollowDate && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.nextFollowDate}</p>}
          </div>
          <div className="fg">
            <div className="lbl">Follow-up Status <span className="req">*</span></div>
            <SearchSelect placeholder="— select —" options={followUpStatusOptions} value={followUpStatusGuid} onChange={v => { setFollowUpStatusGuid(v); clearError('followUpStatusGuid') }} />
            {errors.followUpStatusGuid && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.followUpStatusGuid}</p>}
          </div>
          <div className="fg">
            <div className="lbl">Follow-up Mode <span className="req">*</span></div>
            <SearchSelect placeholder="— select —" options={followUpModeOptions} value={followUpModeGuid} onChange={v => { setFollowUpModeGuid(v); clearError('followUpModeGuid') }} />
            {errors.followUpModeGuid && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.followUpModeGuid}</p>}
          </div>
          <div className="fg">
            <div className="lbl">Enquiry Status <span className="req">*</span></div>
            <SearchSelect placeholder="— select —" options={enquiryStatusOptions} value={enquiryStatusGuid} onChange={v => { setEnquiryStatusGuid(v); clearError('enquiryStatusGuid') }} />
            {errors.enquiryStatusGuid && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.enquiryStatusGuid}</p>}
          </div>
          <div className="fg">
            <div className="lbl">Interest Level</div>
            <SearchSelect placeholder="— optional —" options={interestLevelOptions} value={interestLevelGuid} onChange={v => { setInterestLevelGuid(v); clearError('interestLevelGuid') }} />
            {errors.interestLevelGuid && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.interestLevelGuid}</p>}
          </div>
          <div className="fg" style={{ gridColumn: 'span 2' }}>
            <div className="lbl">Remarks <span className="req">*</span> <span className="text-g400" style={{ fontWeight: 400 }}>({remarks.trim().length}/{REMARKS_MAX})</span></div>
            <textarea className="ctrl" rows={3} maxLength={REMARKS_MAX} placeholder="e.g. Called student, interested in Diploma program." value={remarks} onChange={e => { setRemarks(e.target.value); clearError('remarks') }} />
            {errors.remarks && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.remarks}</p>}
          </div>
        </div>

        <div className="modal-footer">
          <button className="btn btn-neu" onClick={guard.requestClose}>Cancel</button>
          <button className="btn btn-primary" disabled={createFollowUp.isPending || meLoading} onClick={handleSubmit}>
            <i className="lni lni-checkmark"></i> {createFollowUp.isPending ? 'Saving…' : 'Save Follow-up'}
          </button>
        </div>
      </div>
    </div>
    {guard.dialog}
    </>
  )
}
