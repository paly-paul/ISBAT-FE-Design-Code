'use client'
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ModalProps } from '../types'
import { SearchSelect } from '@/components/SearchSelect'
import { useStudentRefugeeDetails, useAssignRefugeeStatus, useUpdateRefugeeStatus, useRemoveRefugeeStatus } from '@/hooks/student/useRefugee'
import { useCountryDropdown } from '@/hooks/config/useCountries'
import { usePagePermissions } from '@/hooks/users/usePagePermissions'
import { FieldError } from '@/components/FieldError'
import { FailurePopup } from '../shared/FailurePopup'
import { scrollToFirstError } from '@/lib/scrollToFirstError'

interface Props extends ModalProps {
  studentGuid: string | null
  studentName?: string
}

// Same refugee-status assign/remove workflow already on the Student Profile
// page (students/student-refugee/*.md), pulled out into its own modal so
// Student Master's row action menu can grant/view/edit/remove refugee status
// without a trip through Profile first. Reuses the same hooks, so both
// entry points share one cache — granting status here is reflected on
// Profile's own refugee row immediately (react-query invalidation, see
// useRefugee.ts) and vice versa.
export function StudentRefugeeModal({ isOpen, onClose, studentGuid, studentName }: Props) {
  const router = useRouter()
  const refugeePermissions = usePagePermissions('/finance/refugee-status', { fallbackToFullAccess: false })
  const canCreate = Boolean(refugeePermissions.add || refugeePermissions.create)
  const canEdit = Boolean(refugeePermissions.edit || refugeePermissions.update)
  const canDelete = Boolean(refugeePermissions.delete)
  // No status on record comes back as null (a 404); any other failure is an
  // error and must not read as "no status" (that would offer the Grant form).
  const { data: refugeeDetail, isLoading, isError: isDetailError, error: detailError, refetch: refetchDetail, isFetching: isDetailFetching } = useStudentRefugeeDetails(studentGuid, isOpen)
  const assignRefugeeStatus = useAssignRefugeeStatus()
  const updateRefugeeStatus = useUpdateRefugeeStatus()
  const removeRefugeeStatus = useRemoveRefugeeStatus()
  // Existing refugees open read-only; Edit swaps in the same form as assign
  // (PUT takes the same fields, document included).
  const [editing, setEditing] = useState(false)
  // CountryGuid — confirmed (post-assign-refugee-status.md) as a real guid
  // field on the student entity, not a legacy numeric code, so the option's
  // own countryGuid is sent as-is; no index/position workaround needed.
  const { data: countries = [] } = useCountryDropdown(isOpen)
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
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [failure, setFailure] = useState<{ title: string; msg: string } | null>(null)
  // Remove Status asks first, as on Finance's Refugee Status page.
  const [confirmRemove, setConfirmRemove] = useState(false)
  function clearError(field: string) { setErrors(prev => (prev[field] ? { ...prev, [field]: '' } : prev)) }
  // Supporting-document preview — same popup as Student Profile's refugee
  // row. Images render as <img>; anything else (PDF, etc.) goes in an
  // iframe and relies on the browser's viewer.
  const [docPreviewOpen, setDocPreviewOpen] = useState(false)
  const refugeeDocUrl = refugeeDetail?.documentUrl ?? null
  const refugeeDocIsImage = !!refugeeDocUrl && /\.(png|jpe?g|gif|webp|bmp|svg)(\?|#|$)/i.test(refugeeDocUrl)

  useEffect(() => {
    if (!isOpen) return
    setCountryGuid('')
    setRefugeeId('')
    setRemarks('')
    setDocFile(null)
    setDocPreviewOpen(false)
    setEditing(false)
    setErrors({})
    setFailure(null)
    setConfirmRemove(false)
  }, [isOpen])

  // Ask before ✕ / Close / Cancel / browser Back throw away the form. Edit
  // prefills it, so the starting values are taken again on Edit and Cancel.
  const guard = useUnsavedChangesGuard({
    isOpen: isOpen && !!studentGuid,
    ready: !isLoading,
    resetKey: editing ? 'edit' : 'view',
    snapshot: JSON.stringify({ countryGuid, refugeeId, remarks, doc: docFile ? `${docFile.name}:${docFile.size}` : null }),
    onDiscard: () => onClose(),
  })

  if (!isOpen || !studentGuid) return null

  // Assign/edit only raise a request, so they continue to the approval page
  // with this student's review open; Fee Structure Transfer follows once it's
  // approved there. Remove takes effect immediately, so it still goes
  // straight to Fee Structure Transfer. `notice` carries the success message
  // across — the toast here would unmount with this page.
  function goToApproval(guid: string, notice: 'submitted' | 'updated') {
    guard.leaveNow(() => {
      onClose()
      router.push(`/student/refugee-approval?studentGuid=${encodeURIComponent(guid)}&notice=${notice}`)
    })
  }

  function goToFeeTransfer(guid: string) {
    guard.leaveNow(() => {
      onClose()
      router.push(`/student/fee-structure-transfer?studentGuid=${encodeURIComponent(guid)}&notice=refugee-removed`)
    })
  }

  function startEdit() {
    // Prefilled from the detail's countryGuid (null when none is saved).
    setCountryGuid(refugeeDetail?.countryGuid ?? '')
    setRefugeeId(refugeeDetail?.refugeeId ?? '')
    setRemarks(refugeeDetail?.remarks ?? '')
    setDocFile(null)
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

  if (failure) {
    return (
      <div className="modal-overlay open">
        <div className="modal" style={{ maxWidth: 420 }} onClick={e => e.stopPropagation()}>
          <FailurePopup title={failure.title} subtitle={failure.msg} onClose={() => setFailure(null)} />
        </div>
        {guard.dialog}
      </div>
    )
  }

  return (
    <>
    <div className="modal-overlay open">
      <div className="modal modal-md" onClick={e => e.stopPropagation()}>
        <div className="modal-hdr modal-hdr-blue"><div className="modal-title"><i className="lni lni-shield"></i> Refugee Status</div><button className="modal-close" onClick={guard.requestClose}>✕</button></div>
        <div>
          {studentName && <div className="fg"><label className="lbl">Student</label><input className="ctrl" readOnly value={studentName} /></div>}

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
          ) : refugeeDetail && !editing ? (
            <>
              <div className="info-box mb-3"><i className="lni lni-information" style={{ color: 'var(--b700)', fontSize: 15, flexShrink: 0 }}></i><div style={{ fontSize: 12.5 }}>
                {refugeeDetail.refugeeAssignmentStatus === 1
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
                <SearchSelect
                  placeholder="-- Select Country --"
                  options={countryOptions}
                  value={countryGuid}
                  onChange={v => { setCountryGuid(v); clearError('country') }}
                />
                <FieldError msg={errors.country} />
              </div>
              <div className="fg"><label className="lbl">Refugee ID <span className="req">*</span></label><input className="ctrl" maxLength={20} value={refugeeId} aria-invalid={!!errors.refugeeId} onChange={e => { setRefugeeId(e.target.value); clearError('refugeeId') }} placeholder="Refugee document/registration number" /><FieldError msg={errors.refugeeId} /></div>
              <div className="fg"><label className="lbl">Remarks <span className="req">*</span></label><textarea className="ctrl" rows={2} value={remarks} aria-invalid={!!errors.remarks} onChange={e => { setRemarks(e.target.value); clearError('remarks') }} placeholder="e.g. UNHCR verified" /><FieldError msg={errors.remarks} /></div>
              <div className="fg">
                <label className="lbl">Supporting Document <span className="req">*</span></label>
                <div className="file-zone">
                  <input type="file" onChange={e => { setDocFile(e.target.files?.[0] ?? null); clearError('document') }} />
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
        </div>
        <div className="modal-footer">
          {editing
            ? <button className="btn btn-neu" onClick={() => guard.confirmThen(() => { setEditing(false); setErrors({}) }, 'close')} disabled={saving}>Cancel</button>
            : <button className="btn btn-neu" onClick={guard.requestClose}>Close</button>}
          {!isLoading && !isDetailError && (
            refugeeDetail && !editing ? (
              <>
                {canEdit && (
                  <button className="btn btn-neu" onClick={startEdit} disabled={removeRefugeeStatus.isPending}>
                    <i className="lni lni-pencil"></i> Edit
                  </button>
                )}
                {canDelete && (
                  <button className="btn btn-primary" style={{ background: 'var(--red)' }} onClick={() => setConfirmRemove(true)} disabled={removeRefugeeStatus.isPending}>
                    <i className="lni lni-close"></i> Remove Status
                  </button>
                )}
              </>
            ) : (editing ? canEdit : canCreate) ? (
              <button className="btn btn-primary" onClick={handleSave} disabled={saving}>
                <i className="lni lni-checkmark"></i> {saving ? 'Saving…' : editing ? 'Save Changes' : 'Grant Status'}
              </button>
            ) : null
          )}
        </div>
      </div>
    </div>

    {/* Sibling of the main overlay (not nested) so a click on this
        overlay doesn't bubble up and close the Refugee Status modal too. */}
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
    {confirmRemove && (
      <div className="perm-delete-overlay" style={{ position: 'fixed', zIndex: 500 }}>
        <div className="perm-delete-card tab-panel-in" role="alertdialog" aria-modal="true" aria-labelledby="student-refugee-remove-title">
          <div className="perm-delete-icon"><i className="lni lni-close"></i></div>
          <div className="perm-delete-title" id="student-refugee-remove-title">
            Remove refugee status for {studentName || refugeeDetail?.studentName || 'this student'}?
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
    {guard.dialog}
    </>
  )
}
