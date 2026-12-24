'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { SearchSelect } from '@/components/SearchSelect'
import { PageHelpButton } from '@/components/HelpPanel'
import { StudentLookup } from '@/components/student/StudentLookup'
import { BaselinePanel } from '@/components/student/BaselinePanel'
import { useStudentRefugeeDetails, useAssignRefugeeStatus, useUpdateRefugeeStatus, useRemoveRefugeeStatus } from '@/hooks/student/useRefugee'
import { useCountryDropdown } from '@/hooks/config/useCountries'
import { StudentDto } from '@/lib/api/student/student'
import { usePagePermissions } from '@/hooks/users/usePagePermissions'
import { FieldError } from '@/components/FieldError'
import { FailurePopup } from '@/components/modals/shared/FailurePopup'
import { scrollToFirstError } from '@/lib/scrollToFirstError'

// Finance's own entry point to the refugee-status workflow — the same
// grant / view / edit / remove operations as Student Master's
// StudentRefugeeModal (students/student-refugee/*.md), laid out as a page:
// look a student up, then manage their status inline. Same hooks, so both
// entry points share one cache (useRefugee.ts invalidation).

export default function FinanceRefugeeStatusPage() {
  const router = useRouter()
  // Grant → add, Edit → edit, Remove → delete (menu permissions).
  const permissions = usePagePermissions()
  // Field checks show under each field; a refused save shows the failure popup.
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [failure, setFailure] = useState<{ title: string; msg: string } | null>(null)
  function clearError(field: string) { setErrors(prev => (prev[field] ? { ...prev, [field]: '' } : prev)) }

  const [student, setStudent] = useState<StudentDto | null>(null)
  const studentGuid = student?.studentGuid ?? null
  // "Not found" comes back as null (no status). Any other failure is an
  // error: the page must not offer Grant as if the student had no status.
  const { data: refugeeDetail, isLoading, isError: isDetailError, error: detailError, refetch: refetchDetail, isFetching: isDetailFetching } = useStudentRefugeeDetails(studentGuid, !!studentGuid)
  const assignRefugeeStatus = useAssignRefugeeStatus()
  const updateRefugeeStatus = useUpdateRefugeeStatus()
  const removeRefugeeStatus = useRemoveRefugeeStatus()

  // Existing refugees open read-only; Edit swaps in the same form as assign
  // (PUT takes the same fields, document included).
  const [editing, setEditing] = useState(false)
  const { data: countries = [] } = useCountryDropdown(!!studentGuid)
  const countryOptions = countries.map(c => ({ value: c.countryGuid, label: c.countryName }))
  // The saved country, labelled from the detail's countryName, in case the
  // dropdown doesn't list it.
  if (refugeeDetail?.countryGuid && refugeeDetail.countryName && !countryOptions.some(o => o.value === refugeeDetail.countryGuid)) {
    countryOptions.unshift({ value: refugeeDetail.countryGuid, label: refugeeDetail.countryName })
  }
  const [countryGuid, setCountryGuid] = useState('')
  const [refugeeId, setRefugeeId] = useState('')
  const [remarks, setRemarks] = useState('')
  const [docFile, setDocFile] = useState<File | null>(null)
  // Bumped to clear the native file input, which can't be reset via state.
  const [fileInputKey, setFileInputKey] = useState(0)
  const [docPreviewOpen, setDocPreviewOpen] = useState(false)
  const refugeeDocUrl = refugeeDetail?.documentUrl ?? null
  const refugeeDocIsImage = !!refugeeDocUrl && /\.(png|jpe?g|gif|webp|bmp|svg)(\?|#|$)/i.test(refugeeDocUrl)

  function resetForm() {
    setCountryGuid('')
    setRefugeeId('')
    setRemarks('')
    setDocFile(null)
    setFileInputKey(k => k + 1)
    setDocPreviewOpen(false)
    setEditing(false)
    setErrors({})
  }

  function handleLoad(s: StudentDto) { setStudent(s); resetForm() }
  function handleClear() { setStudent(null); resetForm() }

  // Same redirects as the Student Master modal: assign/edit → approval page
  // (Fee Structure Transfer follows the approval), remove → Fee Structure
  // Transfer. `notice` carries the success message to the next page.
  function goToApproval(guid: string, notice: 'submitted' | 'updated') {
    router.push(`/student/refugee-approval?studentGuid=${encodeURIComponent(guid)}&notice=${notice}`)
  }

  function goToFeeTransfer(guid: string) {
    router.push(`/student/fee-structure-transfer?studentGuid=${encodeURIComponent(guid)}&notice=refugee-removed`)
  }

  function startEdit() {
    // Prefilled from the detail's countryGuid (null when none is saved).
    setCountryGuid(refugeeDetail?.countryGuid ?? '')
    setRefugeeId(refugeeDetail?.refugeeId ?? '')
    setRemarks(refugeeDetail?.remarks ?? '')
    setDocFile(null)
    setFileInputKey(k => k + 1)
    setErrors({})
    setEditing(true)
  }

  function handleSave() {
    if (!studentGuid) return
    const e: Record<string, string> = {}
    if (!countryGuid) e.country = 'Country is required.'
    if (!refugeeId.trim()) e.refugeeId = 'Refugee ID is required.'
    else if (refugeeId.trim().length > 20) e.refugeeId = 'Refugee ID must be 20 characters or fewer.'
    if (!remarks.trim()) e.remarks = 'Remarks are required.'
    if (!docFile) e.document = 'A supporting document is required.'
    setErrors(e)
    if (Object.keys(e).length || !docFile) { scrollToFirstError(e); return }
    const guid = studentGuid
    const payload = { studentGuid: guid, countryGuid, refugeeId: refugeeId.trim(), remarks: remarks.trim(), document: docFile }
    // Both assign and edit only raise a request now — it takes effect once
    // approved on /student/refugee-approval.
    if (editing) {
      updateRefugeeStatus.mutate(payload, {
        onSuccess: () => goToApproval(guid, 'updated'),
        onError: (error: Error) => setFailure({ title: "Couldn't Update Refugee Status", msg: error.message || 'Could not update refugee status' }),
      })
    } else {
      assignRefugeeStatus.mutate(payload, {
        onSuccess: () => goToApproval(guid, 'submitted'),
        onError: (error: Error) => setFailure({ title: "Couldn't Grant Refugee Status", msg: error.message || 'Could not assign refugee status' }),
      })
    }
  }

  // Remove Status asks first; the confirm popup closes on failure so the
  // failure popup shows.
  const [confirmRemove, setConfirmRemove] = useState(false)
  function handleRemove() {
    if (!studentGuid) return
    const guid = studentGuid
    removeRefugeeStatus.mutate(guid, {
      onSuccess: () => goToFeeTransfer(guid),
      onError: (error: Error) => {
        setConfirmRemove(false)
        setFailure({ title: "Couldn't Remove Refugee Status", msg: error.message || 'Could not remove refugee status' })
      },
    })
  }

  const saving = assignRefugeeStatus.isPending || updateRefugeeStatus.isPending
  const hasStatus = !!refugeeDetail
  const isPendingApproval = refugeeDetail?.refugeeAssignmentStatus === 1

  return (
    <>
      <div className="page active">
        <div className="pg-hdr">
          <div><div className="pg-title">Refugee Status</div><div className="pg-sub">Grant, update or remove a student&apos;s refugee status</div></div>
          <PageHelpButton />
        </div>

        <StudentLookup onLoad={handleLoad} onClear={handleClear} loaded={!!student} />

        {!student ? (
          <div className="empty">
            <div className="empty-icon"><i className="lni lni-shield"></i></div>
            <div className="empty-title">No Student Loaded</div>
            <div className="empty-sub">Search for a student to view or manage their refugee status.</div>
          </div>
        ) : (
          <>
            <BaselinePanel
              label="Student (Read-Only)"
              items={[
                { label: 'Student', value: student.studentName || '—' },
                { label: 'Reg No.', value: student.studentRegNo || student.studentNum || '—', accent: true },
                // The lookup's search result can come back without these, so
                // fall back to the refugee-details response, which carries them.
                { label: 'Programme', value: student.programName || refugeeDetail?.programName || '—' },
                { label: 'Semester', value: student.semesterName || refugeeDetail?.semesterName || '—' },
                { label: 'Refugee Status', value: isLoading ? '…' : isDetailError ? <span className="text-g500">Couldn&apos;t load</span> : isPendingApproval ? <span style={{ color: 'var(--amber)', fontWeight: 700 }}>Pending approval</span> : hasStatus ? <span style={{ color: 'var(--green)', fontWeight: 700 }}>Refugee</span> : <span className="text-g500">Not a refugee</span> },
              ]}
            />

            <div className="card">
              <div className="card-hdr">
                <div className="card-title"><i className="lni lni-shield"></i> {isDetailError ? 'Refugee Status' : hasStatus && !editing ? 'Refugee Status on Record' : editing ? 'Edit Refugee Status' : 'Grant Refugee Status'}</div>
              </div>

              {isLoading ? (
                <div className="text-g400 text-center" style={{ padding: 16, fontSize: 12.5 }}>Loading refugee status…</div>
              ) : isDetailError ? (
                <div className="text-center" style={{ padding: 16, fontSize: 12.5 }}>
                  <div style={{ color: 'var(--red)', fontWeight: 600, marginBottom: 4 }}><i className="lni lni-warning"></i> Couldn&apos;t load this student&apos;s refugee status</div>
                  <div className="text-g500" style={{ marginBottom: 12 }}>{detailError instanceof Error && detailError.message ? detailError.message : 'Something went wrong. Please try again.'}</div>
                  <button className="btn btn-neu btn-sm" onClick={() => refetchDetail()} disabled={isDetailFetching}>
                    <i className={`lni ${isDetailFetching ? 'lni-spinner-arrow spin' : 'lni-reload'}`}></i> Retry
                  </button>
                </div>
              ) : hasStatus && !editing ? (
                <>
                  <div className="info-box mb-3"><i className="lni lni-information" style={{ color: 'var(--b700)', fontSize: 15, flexShrink: 0 }}></i><div style={{ fontSize: 12.5 }}>
                    {isPendingApproval
                      ? 'A refugee status request for this student is pending approval.'
                      : 'This student already has refugee status on record.'}
                  </div></div>
                  <div className="fg"><label className="lbl">Refugee ID</label><input className="ctrl" readOnly value={refugeeDetail.refugeeId ?? '—'} /></div>
                  <div className="fg"><label className="lbl">Remarks</label><input className="ctrl" readOnly value={refugeeDetail.remarks || '—'} /></div>
                  <div className="fg">
                    <label className="lbl">Supporting Document</label>
                    {refugeeDocUrl
                      ? <div><button className="btn btn-neu" onClick={() => setDocPreviewOpen(true)}><i className="lni lni-eye"></i> View Document</button></div>
                      : <input className="ctrl" readOnly value="—" />}
                  </div>
                </>
              ) : (
                <>
                  <div className="fg">
                    <label className="lbl">Country <span className="req">*</span></label>
                    <SearchSelect placeholder="-- Select Country --" options={countryOptions} value={countryGuid} onChange={v => { setCountryGuid(v); clearError('country') }} />
                    <FieldError msg={errors.country} />
                  </div>
                  <div className="fg"><label className="lbl">Refugee ID <span className="req">*</span></label><input className="ctrl" maxLength={20} value={refugeeId} aria-invalid={!!errors.refugeeId} onChange={e => { setRefugeeId(e.target.value); clearError('refugeeId') }} placeholder="Refugee document/registration number" /><FieldError msg={errors.refugeeId} /></div>
                  <div className="fg"><label className="lbl">Remarks <span className="req">*</span></label><textarea className="ctrl" rows={2} value={remarks} aria-invalid={!!errors.remarks} onChange={e => { setRemarks(e.target.value); clearError('remarks') }} placeholder="e.g. UNHCR verified" /><FieldError msg={errors.remarks} /></div>
                  <div className="fg">
                    <label className="lbl">Supporting Document <span className="req">*</span></label>
                    <div className="file-zone">
                      <input key={fileInputKey} type="file" onChange={e => { setDocFile(e.target.files?.[0] ?? null); clearError('document') }} />
                      <div className="file-zone-icon"><i className="lni lni-files"></i></div>
                      {docFile
                        // .fz-uploaded is display:none by default (the old
                        // prototype toggled it from script) — show it here.
                        ? <p className="fz-uploaded" style={{ display: 'block' }}><i className="lni lni-checkmark-circle"></i> {docFile.name}</p>
                        : <p>Click to upload a supporting document</p>}
                      <p className="text-g400" style={{ fontSize: 'var(--fs-xs)' }}>
                        {editing ? 'Required — upload the document again, it replaces the one on record' : 'Required — the request is rejected without it'}
                      </p>
                    </div>
                    <FieldError msg={errors.document} />
                  </div>
                </>
              )}

              {!isLoading && !isDetailError && (
                <div className="flex gap-2" style={{ justifyContent: 'flex-end', marginTop: 8 }}>
                  {hasStatus && !editing ? (
                    <>
                      {permissions.edit && (
                        <button className="btn btn-neu" onClick={startEdit} disabled={removeRefugeeStatus.isPending}>
                          <i className="lni lni-pencil"></i> Edit
                        </button>
                      )}
                      {permissions.delete && (
                        <button className="btn btn-primary" style={{ background: 'var(--red)' }} onClick={() => setConfirmRemove(true)} disabled={removeRefugeeStatus.isPending}>
                          <i className="lni lni-close"></i> Remove Status
                        </button>
                      )}
                    </>
                  ) : (
                    <>
                      {editing && <button className="btn btn-neu" onClick={() => { setEditing(false); setErrors({}) }} disabled={saving}>Cancel</button>}
                      {/* Edit mode is only reachable through Edit (edit); granting is add. */}
                      {(editing || permissions.add) && (
                        <button className="btn btn-primary" onClick={handleSave} disabled={saving}>
                          <i className="lni lni-checkmark"></i> {saving ? 'Saving…' : editing ? 'Save Changes' : 'Grant Status'}
                        </button>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {docPreviewOpen && refugeeDocUrl && (
        <div className="modal-overlay open">
          <div className="modal modal-xl" onClick={e => e.stopPropagation()}>
            <div className="modal-hdr modal-hdr-blue"><div className="modal-title"><i className="lni lni-files"></i> Refugee Supporting Document</div><button className="modal-close" onClick={() => setDocPreviewOpen(false)}>✕</button></div>
            <div style={{ height: '70vh', background: 'var(--g100)', borderRadius: 'var(--rsm)', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              {refugeeDocIsImage
                ? <img src={refugeeDocUrl} alt="Refugee supporting document" style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />
                : <iframe src={refugeeDocUrl} title="Refugee supporting document" style={{ width: '100%', height: '100%', border: 0 }} />}
            </div>
            <div className="modal-footer">
              <a className="btn btn-neu" href={refugeeDocUrl} target="_blank" rel="noopener noreferrer"><i className="lni lni-exit-up"></i> Open in New Tab</a>
              <button className="btn btn-primary" onClick={() => setDocPreviewOpen(false)}>Close</button>
            </div>
          </div>
        </div>
      )}
      {/* No onClick on the overlay — only Cancel closes it (app-wide rule). */}
      {confirmRemove && student && (
        <div className="perm-delete-overlay" style={{ position: 'fixed', zIndex: 500 }}>
          <div className="perm-delete-card tab-panel-in" role="alertdialog" aria-modal="true" aria-labelledby="refugee-remove-title">
            <div className="perm-delete-icon"><i className="lni lni-close"></i></div>
            <div className="perm-delete-title" id="refugee-remove-title">
              Remove refugee status for {student.studentName || 'this student'}?
            </div>
            <div className="perm-delete-sub">
              The student will no longer be treated as a refugee, and you&apos;ll be taken to Fee Structure Transfer to update their fees.
            </div>
            <div className="perm-delete-actions">
              <button className="btn btn-neu" disabled={removeRefugeeStatus.isPending} onClick={() => setConfirmRemove(false)}>Cancel</button>
              <button className="btn btn-danger" disabled={removeRefugeeStatus.isPending} onClick={handleRemove}>
                <i className="lni lni-close"></i> {removeRefugeeStatus.isPending ? 'Removing…' : 'Remove Status'}
              </button>
            </div>
          </div>
        </div>
      )}
      {failure && (
        <div className="modal-overlay open">
          <div className="modal" style={{ maxWidth: 420 }} onClick={e => e.stopPropagation()}>
            <FailurePopup title={failure.title} subtitle={failure.msg} onClose={() => setFailure(null)} />
          </div>
        </div>
      )}
    </>
  )
}
