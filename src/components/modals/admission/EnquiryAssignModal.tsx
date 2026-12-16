'use client'
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard'
import { useEffect, useMemo, useState } from 'react'
import { ModalProps } from '../types'
import { SuccessPopup } from '../shared/SuccessPopup'
import { FailurePopup } from '../shared/FailurePopup'
import { SearchSelect } from '@/components/SearchSelect'
import { EnquiryScope, EnquiryUpdateInput, formatEnquiryPhone } from '@/lib/api/admission/enquiry'
import { useEnquiry, useEnquiryGenders } from '@/hooks/admission/useEnquiries'
import { useEmployeeDropdown } from '@/hooks/employee/useEmployees'
import { useProgramDropdown } from '@/hooks/academic/useProgramMaster'
import { useCampusDropdown } from '@/hooks/config/useCampuses'
import { AuthError } from '@/lib/api/client'
import { scrollToFirstError } from '@/lib/scrollToFirstError'

interface EnquiryAssignModalProps extends ModalProps {
  enquiryGuid: string | null
  updateEnquiry: {
    mutate: (variables: { guid: string; input: EnquiryUpdateInput }, options?: { onSuccess?: () => void; onError?: (error: Error) => void }) => void
    isPending: boolean
  }
  // The menu's `assign` key (`assign` or `edit` on Enquiry List). Without it the details are view-only: the
  // fields are disabled and Save Assignment is hidden. Defaults to true.
  canAssign?: boolean
  // Which page's enquiry route to load from (updateEnquiry must match it).
  scope?: EnquiryScope
}

// put-enquiry.md: campusGuid required; enquiryStatusGuid, programGuid and
// advisorGuid optional. advisorGuid reassigns the enquiry's own advisor (the
// list's advisor filter and the follow-up worklists read it straight away);
// it adds no follow-up history entry. This is a staff assignment
// action, not a full edit of the enquiry's original details, which are
// shown read-only above the editable fields. enquiryStatus is left out —
// see the note on EnquiryUpdateInput in lib/api/admission/enquiry.ts.
export function EnquiryAssignModal({ isOpen, onClose, showToast, enquiryGuid, updateEnquiry, canAssign = true, scope = 'enquiries' }: EnquiryAssignModalProps) {
  const { data: enquiry, isLoading, isError, error } = useEnquiry(enquiryGuid, isOpen, scope)
  const { data: campuses = [] }  = useCampusDropdown(isOpen)
  // Intake and the phone's dial code come on the enquiry itself (intakeCode /
  // intakeName / mobileDialCode, get-enquiry-by-guid.md 2026-12-01), so no
  // intakes or countries lookup is needed.
  function intakeLabel(code: string | null | undefined, name: string | null | undefined) {
    return [code, name].filter(Boolean).join(' — ') || '—'
  }
  // enquiry.campusName is confirmed null on both GET and this modal's own
  // PUT response (a live sample: campusGuid populated, campusName null) —
  // same "guid real, name field null" gap Intake already had to work around
  // above. campuses is already loaded here for the editable Campus dropdown
  // below, so resolving against it costs nothing extra.
  function resolveCampusName(guid: string | null) {
    if (!guid) return '—'
    return campuses.find(c => c.campusGuid === guid)?.campusName ?? '—'
  }
  // Gender is an editable, required field since 2026-12-02 (put-enquiry.md).
  const { data: genders = [] } = useEnquiryGenders(isOpen)
  const genderOptions = genders.map(g => ({ value: String(g.value), label: g.name }))

  const [saved, setSaved]     = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [advisorGuid, setAdvisorGuid] = useState('')
  const [programGuid, setProgramGuid] = useState('')
  const [campusGuid, setCampusGuid]   = useState('')
  // '' when the enquiry has no gender yet (every enquiry created before
  // 2026-12-02) — the user has to pick one before saving.
  const [gender, setGender]           = useState('')
  const [errors, setErrors]   = useState<Record<string, string>>({})

  // Both from their dropdown APIs (GET /employees/dropdown,
  // /program-master/dropdown): one cached call each, filtered in the browser.
  const programQuery = useProgramDropdown(undefined, isOpen)
  const advisorQuery = useEmployeeDropdown(isOpen)
  // The dropdown lists approved staff only, so the enquiry's own advisor is
  // added when it isn't there, to keep its name showing.
  const advisorOptions = useMemo(() => {
    const options = (advisorQuery.data ?? []).map(e => ({ value: e.employeeGuid, label: e.displayName }))
    if (enquiry?.advisorGuid && enquiry.advisorName && !options.some(o => o.value === enquiry.advisorGuid)) {
      options.unshift({ value: enquiry.advisorGuid, label: enquiry.advisorName })
    }
    return options
  }, [advisorQuery.data, enquiry?.advisorGuid, enquiry?.advisorName])
  const programs = useMemo(() => {
    const items = [...(programQuery.data ?? [])]
    if (enquiry?.programGuid && enquiry.programName && !items.some(p => p.programGuid === enquiry.programGuid)) {
      items.unshift({ programGuid: enquiry.programGuid, programName: enquiry.programName, programCode: enquiry.programCode ?? '' })
    }
    return items
  }, [enquiry?.programCode, enquiry?.programGuid, enquiry?.programName, programQuery.data])

  const programOptions = programs.map(p => ({ value: p.programGuid, label: `${p.programName} (${p.programCode})` }))
  const campusOptions  = campuses.map(c => ({ value: c.campusGuid, label: c.campusName }))

  // Prefill once the enquiry loads. Re-runs whenever a different guid is
  // fetched (react-query resets `enquiry` to undefined when enquiryGuid
  // changes, so stale data never leaks between rows).
  useEffect(() => {
    if (!isOpen || !enquiry) return
    setAdvisorGuid(enquiry.advisorGuid ?? '')
    setProgramGuid(enquiry.programGuid ?? '')
    setCampusGuid(enquiry.campusGuid)
    setGender(enquiry.gender != null ? String(enquiry.gender) : '')
    setErrors({})
  }, [isOpen, enquiry])

  // Ask before ✕ / Cancel / browser Back throw away changes.
  const guard = useUnsavedChangesGuard({
    isOpen,
    saved,
    ready: !!enquiry,
    snapshot: JSON.stringify({ advisorGuid, programGuid, campusGuid, gender }),
    onDiscard: () => handleClose(),
  })

  if (!isOpen) return null

  function handleClose() { setSaved(false); setFailure(null); setErrors({}); onClose() }

  function validate() {
    const e: Record<string, string> = {}
    if (!campusGuid) e.campusGuid = 'Please select a Campus'
    if (gender === '') e.gender = 'Gender is required.'
    setErrors(e)
    scrollToFirstError(e)
    return Object.keys(e).length === 0
  }

  function handleSubmit() {
    if (!enquiryGuid || !validate()) return
    updateEnquiry.mutate(
      { guid: enquiryGuid, input: { advisorGuid: advisorGuid || null, programGuid: programGuid || null, campusGuid, gender: +gender } },
      {
        onSuccess: () => setSaved(true),
        onError: (error: Error) => {
          // Campus (validation_error) and advisor (validation_error or 404
          // "Advisor not found.") have fields to point at; the rest go to the popup.
          const code = error instanceof AuthError ? error.code : undefined
          const field =
            code === 'validation_error' && /campus/i.test(error.message) ? 'campusGuid'
            : code === 'validation_error' && /^gender/i.test(error.message) ? 'gender'
            : (code === 'validation_error' || code === 'not_found') && /advisor/i.test(error.message) ? 'advisorGuid'
            : null
          if (field) {
            const e = { [field]: error.message }
            setErrors(prev => ({ ...prev, ...e }))
            scrollToFirstError(e)
            return
          }
          setFailure(
            code === 'forbidden' && (!error.message || error.message === 'forbidden')
              ? 'You do not have permission to assign enquiries.'
              : error.message || 'Failed to update enquiry. Please try again.',
          )
        },
      },
    )
  }

  if (saved) {
    return (
      <div className="modal-overlay open">
        <div className="modal" style={{ maxWidth: 400 }}>
          <SuccessPopup title="Enquiry Updated!" subtitle="Your changes have been saved successfully." onClose={handleClose} />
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
          <FailurePopup title="Couldn't Update Enquiry" subtitle={failure} onClose={() => setFailure(null)} />
        </div>
      </div>
      </>
    )
  }

  if (isError) {
    return (
      <div className="modal-overlay open">
        <div className="modal" style={{ maxWidth: 400 }}>
          <FailurePopup
            title="Couldn't Load Enquiry"
            subtitle={error instanceof AuthError ? (error.message || 'Failed to load enquiry details.') : 'Failed to load enquiry details.'}
            onClose={handleClose}
          />
        </div>
      </div>
    )
  }

  if (isLoading || !enquiry) {
    return (
      <div className="modal-overlay open" id="enquiry-assign-modal">
        <div className="modal modal-md" onClick={e => e.stopPropagation()}>
          <div className="modal-hdr modal-hdr-blue">
            <div className="modal-title"><i className="lni lni-eye"></i> Enquiry Details</div>
            <button className="modal-close" onClick={handleClose}><i className="lni lni-close"></i></button>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 180 }}>
            <span style={{ color: 'var(--g400)' }}>Loading enquiry details…</span>
          </div>
        </div>
      </div>
    )
  }

  return (
    <>
    <div className="modal-overlay open" id="enquiry-assign-modal">
      {/* modal-flex + modal-scroll, not a directly-scrolling plain .modal —
          the base .modal class carries both border-radius and its own
          overflow-y: auto, and a container that scrolls itself doesn't clip
          its own native scrollbar to that radius (a real rendering quirk,
          worst on classic non-overlay Windows scrollbars) — the scrollbar
          track sits flush against the corner and pokes a small square notch
          out past the rounded edge. modal-flex keeps the outer box
          non-scrolling (overflow: hidden, safe with border-radius) and moves
          the actual scrolling to an inner plain-rectangle div, which is what
          ProgrammeModal/VettingReviewModal/EditIntakeModal already do.
          height: auto overrides modal-flex's own fixed `height: 85vh` (meant
          for tall multi-step wizards) — this modal's content is short, and
          85vh would leave most of it empty space. The base .modal class's
          own max-height: 90vh still applies underneath, so modal-scroll only
          actually starts scrolling if content ever genuinely exceeds that. */}
      <div className="modal modal-md modal-flex" style={{ height: 'auto' }} onClick={e => e.stopPropagation()}>
        <div className="modal-hdr modal-hdr-blue">
          <div className="modal-title"><i className="lni lni-eye"></i> Enquiry Details — {enquiry.enquiryCode}</div>
          <button className="modal-close" onClick={guard.requestClose}><i className="lni lni-close"></i></button>
        </div>

        {/* A disabled fieldset disables every control inside it at once. */}
        <fieldset className="modal-scroll" disabled={!canAssign} style={{ border: 0, margin: 0, minWidth: 0 }}>
          {/* Read-only — the update endpoint doesn't accept these fields at all */}
          <div className="g2" style={{ marginBottom: 18 }}>
            <div className="fg m-0"><div className="lbl">Name</div><div style={{ fontSize: 13.5, color: 'var(--g700)' }}>{enquiry.studentName}</div></div>
            <div className="fg m-0"><div className="lbl">Phone</div><div style={{ fontSize: 13.5, color: 'var(--g700)' }}>{formatEnquiryPhone(enquiry)}</div></div>
            <div className="fg m-0"><div className="lbl">Email</div><div style={{ fontSize: 13.5, color: 'var(--g700)' }}>{enquiry.email || '—'}</div></div>
            <div className="fg m-0"><div className="lbl">Enquiry Date</div><div style={{ fontSize: 13.5, color: 'var(--g700)' }}>{enquiry.enquiryDate.slice(0, 10)}</div></div>
            <div className="fg m-0"><div className="lbl">Source</div><div style={{ fontSize: 13.5, color: 'var(--g700)' }}>{enquiry.enquirySourceName || enquiry.sourceName || '—'}</div></div>
            {enquiry.isbatSourceName && <div className="fg m-0"><div className="lbl">Isbat Source</div><div style={{ fontSize: 13.5, color: 'var(--g700)' }}>{enquiry.isbatSourceName}</div></div>}
            <div className="fg m-0"><div className="lbl">Intake</div><div style={{ fontSize: 13.5, color: 'var(--g700)' }}>{intakeLabel(enquiry.intakeCode, enquiry.intakeName)}</div></div>
            <div className="fg m-0"><div className="lbl">Campus</div><div style={{ fontSize: 13.5, color: 'var(--g700)' }}>{resolveCampusName(enquiry.campusGuid)}</div></div>
            <div className="fg m-0"><div className="lbl">Status</div><div style={{ fontSize: 13.5, color: 'var(--g700)' }}>{enquiry.enquiryStatusName || '—'}</div></div>
            <div className="fg m-0"><div className="lbl">Remarks</div><div style={{ fontSize: 13.5, color: 'var(--g700)' }}>{enquiry.remarks || '—'}</div></div>
          </div>

          <div className="sec-divider">Assign</div>
          <div className="g2">
            <div className="fg">
              <div className="lbl">Advisor</div>
              {/* PUT can reassign the advisor but never clear it (null/omitted
                  = keep), so once one is set the picker has no placeholder —
                  and with it no ✕ — to clear back to. */}
              <SearchSelect placeholder={enquiry.advisorGuid ? undefined : '— unassigned —'} options={advisorOptions} isLoading={advisorQuery.isLoading} value={advisorGuid} onChange={v => { setAdvisorGuid(v); setErrors(prev => ({ ...prev, advisorGuid: '' })) }} />
              {errors.advisorGuid && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.advisorGuid}</p>}
            </div>
            <div className="fg">
              <div className="lbl">Programme</div>
              <SearchSelect
                placeholder="— select —"
                options={programOptions}
                value={programGuid}
                onChange={setProgramGuid}
                isLoading={programQuery.isLoading}
              />
            </div>
            <div className="fg">
              <div className="lbl">Campus <span className="req">*</span></div>
              <SearchSelect
                placeholder="— select —"
                options={campusOptions}
                value={campusGuid}
                onChange={val => { setCampusGuid(val); if (errors.campusGuid) setErrors(p => ({ ...p, campusGuid: '' })) }}
              />
              {errors.campusGuid && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.campusGuid}</p>}
            </div>
            <div className="fg">
              <div className="lbl">Gender <span className="req">*</span></div>
              <SearchSelect
                placeholder="— select —"
                options={genderOptions}
                value={gender}
                onChange={val => { setGender(val); if (errors.gender) setErrors(p => ({ ...p, gender: '' })) }}
              />
              {errors.gender && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.gender}</p>}
            </div>
          </div>
        </fieldset>

        <div className="modal-footer">
          {canAssign ? (
            <>
              <button className="btn btn-neu" onClick={guard.requestClose}>Cancel</button>
              <button className="btn btn-primary" disabled={updateEnquiry.isPending} onClick={handleSubmit}>
                <i className="lni lni-checkmark"></i> {updateEnquiry.isPending ? 'Saving…' : 'Save Assignment'}
              </button>
            </>
          ) : (
            <>
              <span className="text-sm text-g500 mr-auto"><i className="lni lni-eye" aria-hidden="true"></i> View only. You don&apos;t have permission to assign enquiries.</span>
              <button className="btn btn-neu" onClick={guard.requestClose}>Close</button>
            </>
          )}
        </div>
      </div>
    </div>
    {guard.dialog}
    </>
  )
}
