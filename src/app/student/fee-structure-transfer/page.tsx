'use client'
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard'
import { Suspense, useEffect, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Toast } from '@/components/Toast'
import { PageHelpButton } from '@/components/HelpPanel'
import { ResultPopup, ActionResult } from '@/components/modals/shared/ResultPopup'
import { SearchSelect } from '@/components/SearchSelect'
import { ScrollTable } from '@/components/ScrollTable'
import { EmptyState, TableErrorState } from '@/components/EmptyState'
import { Pagination } from '@/components/Pagination'
import { StudentLookup } from '@/components/student/StudentLookup'
import { BaselinePanel } from '@/components/student/BaselinePanel'
import { StudentDto, normalizeStudentDetail } from '@/lib/api/student/student'
import { useStudent } from '@/hooks/student/useStudents'
import { SuccessPopup } from '@/components/modals/shared/SuccessPopup'
import { useFeeTransferContext, useFeeTransferHistory, useExecuteFeeTransfer } from '@/hooks/student/useFeeTransfer'
import { useProgramTransferFeeStructures } from '@/hooks/student/useProgramTransfer'
import { FieldError } from '@/components/FieldError'
import { optionsLoadError, studentLoadErrorMessage } from '@/lib/loadError'
import { usePagePermissions } from '@/hooks/users/usePagePermissions'

// useSearchParams() requires a Suspense boundary above it (Next.js App
// Router) — see the wrapping default export at the bottom of this file.
function FeeStructureTransferContent() {
  const permissions = usePagePermissions()
  const router = useRouter()
  const searchParams = useSearchParams()
  // The refugee flow redirects here as
  // /student/fee-structure-transfer?studentGuid=<guid> after an approval
  // (Refugee Status Approval) or a removal — same deep-link convention as
  // Batch Transfer.
  const studentGuidParam = searchParams.get('studentGuid')
  const [toast, setToast] = useState<{ msg: string; type: string } | null>(null)
  function showToast(msg: string, type = '') { setToast({ msg, type }); setTimeout(() => setToast(null), 3500) }
  const [result, setResult] = useState<ActionResult | null>(null)

  // Success message handed over by the refugee flow's redirect
  // (?notice=refugee-approved|refugee-removed) — the previous page's own
  // toast unmounts on navigation. Ref-guarded against Strict Mode's double
  // effect.
  const noticeShown = useRef(false)
  useEffect(() => {
    if (noticeShown.current) return
    noticeShown.current = true
    const notice = searchParams.get('notice')
    if (notice === 'refugee-approved') showToast('Refugee status approved — review the fee structure below', 'ok')
    else if (notice === 'refugee-removed') showToast('Refugee status removed — review the fee structure below', 'ok')
  }, [searchParams])

  const [student, setStudent] = useState<StudentDto | null>(null)

  const { data: guidLoadedStudent, isError: linkFailed, error: linkError } = useStudent(studentGuidParam, !student && !!studentGuidParam)
  useEffect(() => {
    if (!student && studentGuidParam && guidLoadedStudent) setStudent(normalizeStudentDetail(guidLoadedStudent, studentGuidParam))
  }, [student, studentGuidParam, guidLoadedStudent])
  const [targetFeeStructure, setTargetFeeStructure] = useState('')
  const [applyPrevious, setApplyPrevious] = useState(false)
  const [remarks, setRemarks] = useState('')
  const [showSuccess, setShowSuccess] = useState(false)
  const [transferCode, setTransferCode] = useState('')
  const [confirmOpen, setConfirmOpen] = useState(false)
  
  const [page, setPage] = useState(1)
  const itemsPerPage = 10
  
  // Queries
  const { data: ctx, isFetching: loadingCtx, isError: ctxFailed, error: ctxError } = useFeeTransferContext(student?.studentGuid || null, !!student)
  const { data: history = [], isFetching: loadingHistory, isError: historyError, error: historyErrorObj, refetch: refetchHistory } = useFeeTransferHistory(student?.studentGuid || null, !!student)
  // Back to page 1 whenever another student is loaded.
  useEffect(() => { setPage(1) }, [student?.studentGuid])
  const executeTransfer = useExecuteFeeTransfer()

  // Target fee structures from API
  const { data: feeStructuresRaw = [], isFetching: loadingFeeStructures, isError: feesFailed, error: feesError } = useProgramTransferFeeStructures(ctx?.programGuid || null)
  
  const feeStructures = feeStructuresRaw
    .filter(f => f.feeHdGuid !== ctx?.currentFeeGuid)
    .map(f => ({
      value: f.feeHdGuid,
      label: f.feeCode
    }))

  // "Discard changes?" on the browser Back button, Clear and the app's links.
  const guard = useUnsavedChangesGuard({
    isOpen: !!student,
    resetKey: student?.studentGuid ?? '',
    snapshot: JSON.stringify({ targetFeeStructure, applyPrevious, remarks }),
  })

  // Each student starts from an empty form; nothing picked for the last one stays.
  function resetForm() { setTargetFeeStructure(''); setApplyPrevious(false); setRemarks('') }
  function handleLoad(s: StudentDto) { resetForm(); setStudent(s); showToast(`${s.studentName} loaded`, 'ok') }
  function handleClear() {
    setStudent(null)
    resetForm()
    // Drop ?studentGuid= so the effect above doesn't reload the same student.
    if (studentGuidParam) router.replace('/student/fee-structure-transfer')
  }

  const totalCount = history.length
  const totalPages = Math.max(1, Math.ceil(totalCount / itemsPerPage))
  const paginatedHistory = history.slice((page - 1) * itemsPerPage, page * itemsPerPage)

  const canExecute = !!(student && targetFeeStructure && remarks.trim() && !executeTransfer.isPending)

  function handleSubmit() {
    if (!permissions.execute || !canExecute || !student) return
    executeTransfer.mutate({
      studentGuid: student.studentGuid,
      payload: {
        newFeeGuid: targetFeeStructure,
        changeAllSemesters: applyPrevious,
        remarks: remarks.trim()
      }
    }, {
      onSuccess: res => {
        setConfirmOpen(false)
        setTransferCode(res?.transferCode ?? '')
        setShowSuccess(true)
        setTargetFeeStructure('')
        setApplyPrevious(false)
        setRemarks('')
      },
      onError: (err: any) => {
        setConfirmOpen(false)
        setResult({ ok: false, title: "Couldn't Transfer Fee Structure", msg: err.message || 'Transfer failed' })
      }
    })
  }

  return (
    <>
      <div className="page active">
        <div className="pg-hdr">
          <div>
            <div className="pg-title">Fee Structure Transfer</div>
            <div className="pg-sub">Transfer student to a new fee structure</div>
          </div>
          <PageHelpButton />
        </div>

        <StudentLookup onLoad={s => guard.confirmThen(() => handleLoad(s))} onClear={() => guard.confirmThen(handleClear, 'clear')} loaded={!!student} />

        {!student && studentGuidParam && linkFailed && (
          <div className="danger-box" role="alert" style={{ marginBottom: 16 }}>
            <i className="lni lni-warning" aria-hidden="true"></i>
            <span>Couldn&apos;t load this student. {studentLoadErrorMessage(linkError)}</span>
          </div>
        )}

        {!student && (
          <div className="empty">
            <div className="empty-icon"><i className="lni lni-dollar"></i></div>
            <div className="empty-title">No Student Loaded</div>
            <div className="empty-sub">Search for a student to view and transfer their fee structure.</div>
          </div>
        )}

        {student && (
          <>
            <BaselinePanel
              label={loadingCtx ? "Student Details (Loading...)" : "Student Details (Read-Only)"}
              items={[
                { label: 'Name', value: ctx?.studentName || student.studentName },
                { label: 'Student Number', value: ctx?.studentRegNo || student.studentNum || student.studentRegNo || '—' },
                { label: 'Programme', value: ctx?.programName || student.programName || '—' },
                { label: 'Campus', value: ctx?.campusName || '—' },
                { label: 'Semester', value: ctx?.semesterName || student.semesterName || '—' },
                { label: 'Batch', value: ctx?.batchName || student.batchCode || '—', accent: true },
                { label: 'Intake', value: ctx?.intakeName || '—' },
                { label: 'Fee Structure', value: ctx?.currentFeeDesc || '—' },
              ]}
            />
            
            {/* 
            <div style={{ color: 'var(--red)', fontWeight: 700, marginBottom: 16, marginTop: -8, marginLeft: 20 }}>
              Discount : 011230354-100%
            </div>
            */}

            <div className="card">
              <div className="card-hdr"><div className="card-title"><i className="lni lni-shuffle"></i> Transfer Parameters</div></div>
              <div className="g2">
                <div className="fg">
                  <label className="lbl">New Fee Structure <span className="req">*</span></label>
                  <SearchSelect
                    placeholder="-Select-"
                    options={feeStructures}
                    value={targetFeeStructure}
                    onChange={setTargetFeeStructure}
                  />
                  {/* The list needs the student's programme, so it stays empty when their details fail too. */}
                  <FieldError msg={optionsLoadError('this student’s details', ctxFailed, ctxError) ?? optionsLoadError('fee structures', feesFailed, feesError)} />
                </div>
                <div className="fg" style={{ alignSelf: 'center', marginTop: 24 }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13, color: 'var(--g700)', fontWeight: 500 }}>
                    <input type="checkbox" checked={applyPrevious} onChange={e => setApplyPrevious(e.target.checked)} />
                    Fee change apply to previous semester also
                  </label>
                </div>
                <div className="fg" style={{ gridColumn: '1 / -1' }}>
                  <label className="lbl">Remarks <span className="req">*</span></label>
                  {/* post-fee-transfer.md: remarks max 500 characters. */}
                  <textarea className="ctrl" rows={3} maxLength={500} placeholder="Provide details for this transfer..." value={remarks} onChange={e => setRemarks(e.target.value)} />
                </div>
              </div>
              <div className="flex gap-2" style={{ justifyContent: 'flex-start', marginTop: 8 }}>
                {permissions.execute && (
                  <button className="btn btn-primary" disabled={!canExecute} onClick={() => setConfirmOpen(true)}>
                    {executeTransfer.isPending ? <i className="lni lni-spinner lni-spin"></i> : <i className="lni lni-checkmark"></i>} Submit
                  </button>
                )}
                <button className="btn btn-neu" onClick={() => guard.confirmThen(handleClear, 'clear')}>Cancel</button>
              </div>
            </div>

            <div className="card">
              <div className="card-hdr">
                <div className="card-title">
                  <i className="lni lni-alarm-clock"></i> Fee Structure Transfers
                  {loadingHistory && <span style={{ marginLeft: 8, fontSize: 13, color: 'var(--g500)', fontWeight: 400 }}>(Loading...)</span>}
                </div>
              </div>
              <ScrollTable>
                <table>
                  <thead>
                    <tr>
                      <th>Transfer Code</th>
                      <th>Transfer Date</th>
                      <th>Old Fee</th>
                      <th>New Fee</th>
                    </tr>
                  </thead>
                  <tbody>
                    {historyError ? (
                      <TableErrorState colSpan={4} title="Couldn't load transfer history" error={historyErrorObj} onRetry={() => refetchHistory()} />
                    ) : loadingHistory && history.length === 0 ? (
                      <tr><td colSpan={4} style={{ textAlign: 'center', padding: 16, color: 'var(--g400)', fontSize: 12.5 }}>Loading transfer history…</td></tr>
                    ) : paginatedHistory.length === 0 ? (
                      <EmptyState colSpan={4} title="No transfers found" subtitle="This student has no fee structure transfer history." />
                    ) : (
                      paginatedHistory.map(r => (
                        <tr key={r.feeTransferGuid}>
                          <td className="font-mono text-blue">{r.transferCode}</td>
                          <td>{new Date(r.transferDate).toLocaleDateString('en-GB')}</td>
                          <td>{r.oldFeeDesc || r.oldFeeCode || '—'}</td>
                          <td>{r.newFeeDesc || r.newFeeCode || '—'}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </ScrollTable>
              {!historyError && history.length > 0 && (
                <div style={{ padding: '0 16px 16px' }}>
                  <Pagination page={page} totalPages={totalPages} totalCount={totalCount} itemLabel="entries" onPageChange={setPage} />
                </div>
              )}
            </div>
          </>
        )}
      </div>
      {confirmOpen && student && (
        <div className="modal-overlay open">
          <div className="modal modal-md">
            <div className="modal-hdr"><div className="modal-title"><i className="lni lni-warning" style={{ color: 'var(--amber)' }}></i> Confirm Fee Structure Transfer</div><button className="modal-close" onClick={() => setConfirmOpen(false)} disabled={executeTransfer.isPending}>✕</button></div>
            <div>
              {applyPrevious && (
                <div className="warn-box" style={{ marginBottom: 16 }}><i className="lni lni-warning" style={{ color: 'var(--amber)', fontSize: 16, flexShrink: 0 }}></i><div><strong>Previous semesters will change too.</strong> The new fee structure will also be applied to this student&apos;s earlier semesters.</div></div>
              )}
              <div style={{ fontSize: 13, color: 'var(--g700)', display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ display: 'flex', gap: 12 }}><span style={{ fontWeight: 600, width: 160, color: 'var(--g500)' }}>Student</span><span>{ctx?.studentName || student.studentName}</span></div>
                <div style={{ display: 'flex', gap: 12 }}><span style={{ fontWeight: 600, width: 160, color: 'var(--g500)' }}>From fee structure</span><span>{ctx?.currentFeeDesc || '—'}</span></div>
                <div style={{ display: 'flex', gap: 12 }}><span style={{ fontWeight: 600, width: 160, color: 'var(--g500)' }}>To fee structure</span><span style={{ color: 'var(--b700)', fontWeight: 700 }}>{feeStructures.find(f => f.value === targetFeeStructure)?.label ?? '—'}</span></div>
                <div style={{ display: 'flex', gap: 12 }}><span style={{ fontWeight: 600, width: 160, color: 'var(--g500)' }}>Previous semesters</span><span>{applyPrevious ? 'Also changed' : 'Not changed'}</span></div>
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-neu" onClick={() => setConfirmOpen(false)} disabled={executeTransfer.isPending}>Cancel</button>
              <button className="btn btn-primary" onClick={handleSubmit} disabled={!canExecute || !permissions.execute}>
                <i className="lni lni-checkmark"></i> {executeTransfer.isPending ? 'Executing…' : 'Confirm & Execute'}
              </button>
            </div>
          </div>
        </div>
      )}
      {showSuccess && (
        <div className="modal-overlay open" style={{ zIndex: 9999 }}>
          <div className="modal" style={{ maxWidth: 400 }}>
            <SuccessPopup 
              title="Transfer Successful" 
              subtitle={`The student's fee structure has been transferred successfully.${transferCode ? ` Transfer code: ${transferCode}.` : ''}`}
              onClose={() => setShowSuccess(false)} 
            />
          </div>
        </div>
      )}
      <Toast toast={toast} />
      <ResultPopup result={result} onClose={() => setResult(null)} />
      {guard.dialog}
    </>
  )
}

export default function Page() {
  return (
    <Suspense>
      <FeeStructureTransferContent />
    </Suspense>
  )
}
