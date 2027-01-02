'use client'
import { Suspense, useEffect, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Toast } from '@/components/Toast'
import { PageHelpButton } from '@/components/HelpPanel'
import { ResultPopup, ActionResult } from '@/components/modals/shared/ResultPopup'
import { Pagination } from '@/components/Pagination'
import { BaselinePanel } from '@/components/student/BaselinePanel'
import {
  usePendingLearningModeApprovals,
  useLearningModeApprovalDetail,
  useApproveLearningModeChange,
} from '@/hooks/student/useLearningMode'
import { useRecordPopups } from '@/hooks/useRecordPopups'
import { downloadDocument } from '@/lib/documentViewer'
import { DocumentPreviewModal } from '@/components/modals/shared/DocumentPreviewModal'
import { usePagePermissions } from '@/hooks/users/usePagePermissions'
import { useActionGuard } from '@/hooks/users/useActionGuard'
import { readableError } from '@/lib/loadError'
import { codeName } from '@/lib/codeName'

// Approval queue for learning-mode change requests raised on
// /student/learning-mode or from Student Master's row menu. Same list → review shape as Dropout Rejoin:
//  - List: GET /students/learning-mode/pending-approvals (server-paged,
//    every campus) — get-pending-learning-mode-approvals.md.
//  - Review: GET /students/learning-mode/{studentGuid}/approval-view for the
//    request's remarks and document, then POST .../{studentGuid}/approve.
// There is no reject endpoint, so a request can only be approved here.

const PAGE_SIZE = 10

function initials(name: string | null) {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean)
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || '?'
}

// useSearchParams() requires a Suspense boundary above it — see the default
// export at the bottom of this file.
function LearningModeApprovalContent() {
  const permissions = usePagePermissions()
  const guard = useActionGuard(showToast)
  const router = useRouter()
  const searchParams = useSearchParams()
  const [toast, setToast] = useState<{ msg: string; type: string } | null>(null)
  function showToast(msg: string, type = '') { setToast({ msg, type }); setTimeout(() => setToast(null), 3500) }
  const [result, setResult] = useState<ActionResult | null>(null)

  // Success message handed over by Student Master's Learning Mode modal,
  // which redirects here (?notice=submitted) and would otherwise unmount its
  // own toast. Ref-guarded so Strict Mode's double effect doesn't show it twice.
  const noticeShown = useRef(false)
  useEffect(() => {
    if (noticeShown.current) return
    noticeShown.current = true
    if (searchParams.get('notice') === 'submitted') showToast('Learning mode change submitted — pending approval', 'ok')
  }, [searchParams])

  // ---- List --------------------------------------------------------------
  const [page, setPage] = useState(1)
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  // Debounced — each keystroke would otherwise be its own request.
  useEffect(() => {
    const t = setTimeout(() => { if (searchInput.trim() !== search) { setSearch(searchInput.trim()); setPage(1) } }, 400)
    return () => clearTimeout(t)
  }, [searchInput, search])
  const listQuery = usePendingLearningModeApprovals(search, page, PAGE_SIZE)
  const { data, isLoading: listLoading, isError: listError } = listQuery
  const requests = data?.items ?? []
  const totalCount = data?.totalCount ?? 0
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE))
  // Approving the last row on the last page leaves that page empty.
  useEffect(() => { if (data && page > totalPages) setPage(totalPages) }, [data, page, totalPages])

  // ---- Review ------------------------------------------------------------
  // Picked from the list, or deep-linked as ?studentGuid=<guid> from Learning
  // Mode's "Review it →" link or Student Master's modal.
  const [selectedGuid, setSelectedGuid] = useState<string | null>(() => searchParams.get('studentGuid'))
  const { closeModal, openRecord } = useRecordPopups(listQuery, selectedGuid ? 'review' : null)
  const { data: detail, isLoading: detailLoading, isError: detailError, error: detailErrorObj } = useLearningModeApprovalDetail(selectedGuid)
  const approve = useApproveLearningModeChange()
  const [docPreviewOpen, setDocPreviewOpen] = useState(false)

  function openReview(studentGuid: string) { setSelectedGuid(studentGuid); openRecord('review') }

  function backToList() {
    closeModal('review')
    setSelectedGuid(null); setDocPreviewOpen(false)
    // Drop ?studentGuid= so a revisit doesn't reopen the same request.
    if (searchParams.get('studentGuid')) router.replace('/student/learning-mode-approval')
  }

  function handleApprove() {
    if (!permissions.approve || !selectedGuid || !detail) return
    approve.mutate(selectedGuid, {
      onSuccess: res => { setResult({ ok: true, title: 'Request Approved!', msg: `${res.studentName ?? 'The student'} is now in ${res.learningModeLabel ?? 'the requested mode'}.` }); backToList() },
      onError: (error: Error) => setResult({ ok: false, title: "Couldn't Approve Request", msg: error.message || 'Could not approve the request.' }),
    })
  }

  // Fills programme/semester when the detail leaves them blank.
  const listRow = requests.find(r => r.studentGuid === selectedGuid)
  const isPending = detail?.learningModeChangeStatus === 1
  const requestedLabel = detail?.requestedLearningModeLabel ?? detail?.learningModeLabel ?? '—'
  const docUrl = detail?.learningModeChangeDocumentUrl ?? null

  return (
    <>
      <div className="page active">
        <div className="pg-hdr">
          <div><div className="pg-title">Learning Mode Approval</div><div className="pg-sub">Review and approve requested learning mode changes</div></div>
          <PageHelpButton />
        </div>

        {!selectedGuid ? (
          <div className="card">
            <div className="card-hdr">
              <div className="card-title"><i className="lni lni-hourglass"></i> Awaiting Approval</div>
              <div className="flex gap-2" style={{ alignItems: 'center' }}>
                {totalCount > 0 && <span className="badge badge-amber">{totalCount} pending</span>}
                <div className="inp-wrap w-72">
                  <i className="lni lni-search-alt inp-icon"></i>
                  <input className="ctrl" placeholder="Search name, student or reg no." aria-label="Search pending requests by name, student number or reg number" value={searchInput} onChange={e => setSearchInput(e.target.value)} />
                </div>
              </div>
            </div>
            {listError ? (
              <div className="text-clr-red text-center" style={{ padding: 16, fontSize: 12.5 }}><i className="lni lni-warning"></i> Couldn&apos;t load pending requests. Please try again.</div>
            ) : listLoading ? (
              <div className="text-g400 text-center" style={{ padding: 16, fontSize: 12.5 }}>Loading pending requests…</div>
            ) : requests.length === 0 ? (
              <div className="empty">
                <div className="empty-icon"><i className="lni lni-checkmark-circle"></i></div>
                <div className="empty-title">{search ? 'No matches' : 'Nothing to approve'}</div>
                <div className="empty-sub">{search ? 'No pending request matches your search.' : 'No learning mode changes are waiting for approval.'}</div>
              </div>
            ) : (
              <>
                <div className="appr-list">
                  <div className="appr-row appr-head" aria-hidden="true">
                    <span>Student</span><span>Programme</span><span>Mode change</span><span>Remarks</span><span />
                  </div>
                  {requests.map(r => (
                    // The whole row opens the review for mouse users; the
                    // Review button stays the keyboard/screen-reader control.
                    <div key={r.studentGuid} className="appr-row" onClick={() => openReview(r.studentGuid)}>
                      <div className="appr-student">
                        <div className="person-row-av">{initials(r.studentName)}</div>
                        <div style={{ minWidth: 0 }}>
                          <div className="appr-name" title={r.studentName ?? undefined}>{r.studentName ?? '—'}</div>
                          {(r.studentNum || r.studentRegNo) && <div className="appr-num">{r.studentNum || r.studentRegNo}</div>}
                        </div>
                      </div>
                      <div className="appr-prog">
                        <div>{codeName(r.programCode, r.programName) || '—'}</div>
                        {(r.semesterName || r.batchCode) && <div className="appr-prog-sub">{[r.semesterName, r.batchCode].filter(Boolean).join(' · ')}</div>}
                      </div>
                      <div className="appr-change" aria-label={`${r.currentLearningModeLabel ?? 'Current mode'} to ${r.requestedLearningModeLabel ?? 'requested mode'}`}>
                        {r.currentLearningModeLabel && <>
                          <span className="badge badge-grey">{r.currentLearningModeLabel}</span>
                          <i className="lni lni-arrow-right" aria-hidden="true"></i>
                        </>}
                        <span className="badge badge-blue">{r.requestedLearningModeLabel ?? '—'}</span>
                      </div>
                      <div className={`appr-remarks${r.remarks ? '' : ' empty'}`} title={r.remarks ?? undefined}>{r.remarks || 'No remarks'}</div>
                      <button className="btn btn-primary btn-sm" onClick={e => { e.stopPropagation(); openReview(r.studentGuid) }} aria-label={`Review ${r.studentName ?? 'request'}`}>
                        <i className="lni lni-eye"></i> Review
                      </button>
                    </div>
                  ))}
                </div>
                {/* The header badge already carries the count, so the footer
                    only appears when there's more than one page to move between. */}
                {totalPages > 1 && <Pagination page={page} totalPages={totalPages} totalCount={totalCount} itemLabel="pending requests" onPageChange={setPage} />}
              </>
            )}
          </div>
        ) : (
          <>
            <button className="btn btn-neu btn-sm mb-4" onClick={backToList}><i className="lni lni-arrow-left"></i> Back to Approval List</button>

            {detailLoading ? (
              <div className="empty"><div className="empty-title">Loading request…</div></div>
            ) : detailError || !detail ? (
              <div className="empty">
                <div className="empty-icon"><i className="lni lni-warning"></i></div>
                <div className="empty-title">Couldn&apos;t Load Request</div>
                <div className="empty-sub">{readableError(detailErrorObj) ?? 'The student may not exist, or the request couldn’t be fetched.'}</div>
              </div>
            ) : !isPending ? (
              <div className="empty">
                <div className="empty-icon"><i className="lni lni-checkmark-circle"></i></div>
                <div className="empty-title">No Pending Request</div>
                <div className="empty-sub">
                  {detail.learningModeChangeStatus === 2
                    ? `${detail.studentName ?? 'This student'}'s change to ${detail.learningModeLabel ?? 'the requested mode'} has already been approved.`
                    : `${detail.studentName ?? 'This student'} has no learning mode change awaiting approval.`}
                </div>
              </div>
            ) : (
              <>
                <BaselinePanel
                  label="Request Details (Read-Only)"
                  items={[
                    { label: 'Student', value: detail.studentName ?? '—' },
                    { label: 'Student No.', value: detail.studentNum || detail.studentRegNo || '—', accent: true },
                    { label: 'Programme', value: detail.programName || listRow?.programName || '—' },
                    { label: 'Semester', value: detail.semesterName || listRow?.semesterName || '—' },
                    { label: 'Requested Mode', value: <span style={{ color: 'var(--b700)', fontWeight: 700 }}>{requestedLabel}</span> },
                    { label: 'Status', value: <span style={{ color: 'var(--amber)' }}>{detail.learningModeChangeStatusLabel ?? 'Applied'} — pending approval</span> },
                  ]}
                />

                <div className="card">
                  <div className="card-hdr"><div className="card-title"><i className="lni lni-comments"></i> Remarks &amp; Document</div></div>
                  <div className="fg">
                    <label className="lbl">Remarks</label>
                    <div className="ctrl" style={{ height: 'auto', minHeight: 60, whiteSpace: 'pre-wrap', background: 'var(--g100)' }}>
                      {detail.learningModeChangeRemarks || <span className="text-g400">No remarks provided.</span>}
                    </div>
                  </div>
                  <div className="fg">
                    <label className="lbl">Supporting Document</label>
                    {docUrl ? (
                      <div className="flex gap-2">
                        <button className="btn btn-neu" onClick={() => setDocPreviewOpen(true)}><i className="lni lni-eye"></i> View Document</button>
                        <button className="btn btn-neu" onClick={() => guard('download', () => downloadDocument(docUrl), 'this document')}><i className="lni lni-download"></i> Download</button>
                      </div>
                    ) : (
                      <input className="ctrl" readOnly value="No document found" />
                    )}
                  </div>
                </div>

                <div className="card">
                  <div className="card-hdr"><div className="card-title"><i className="lni lni-checkmark-circle"></i> Decision</div></div>
                  <div style={{ fontSize: 12.5, color: 'var(--g600)', marginBottom: 12 }}>
                    Approving makes <strong>{requestedLabel}</strong> the student&apos;s active learning mode for attendance, finance and exam eligibility.
                  </div>
                  <div className="flex gap-2" style={{ justifyContent: 'flex-end' }}>
                    <button className="btn btn-neu" onClick={backToList} disabled={approve.isPending}>Cancel</button>
                    <button className="btn btn-primary" onClick={handleApprove} disabled={approve.isPending || !permissions.approve}>
                      <i className="lni lni-checkmark"></i> {approve.isPending ? 'Approving…' : 'Approve'}
                    </button>
                  </div>
                </div>
              </>
            )}
          </>
        )}
      </div>
      <Toast toast={toast} />
      <ResultPopup result={result} onClose={() => setResult(null)} />
      <DocumentPreviewModal
        isOpen={docPreviewOpen && !!docUrl}
        onClose={() => setDocPreviewOpen(false)}
        url={docUrl}
        title={`Supporting Document — ${detail?.studentName ?? 'Student'}`}
      />
    </>
  )
}

export default function Page() {
  return (
    <Suspense>
      <LearningModeApprovalContent />
    </Suspense>
  )
}
