'use client'
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard'
import { Suspense, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Toast } from '@/components/Toast'
import { PageHelpButton } from '@/components/HelpPanel'
import { ResultPopup, ActionResult } from '@/components/modals/shared/ResultPopup'
import { SearchSelect } from '@/components/SearchSelect'
import { ScrollTable } from '@/components/ScrollTable'
import { TableSearch } from '@/components/TableSearch'
import { TableLoadingState } from '@/components/TableLoadingState'
import { EmptyState } from '@/components/EmptyState'
import { Pagination } from '@/components/Pagination'
import { StudentLookup } from '@/components/student/StudentLookup'
import { BaselinePanel } from '@/components/student/BaselinePanel'
import { StudentFinancialRecord } from '@/components/student/StudentFinancialRecord'
import { StudentAcademicRecord } from '@/components/student/StudentAcademicRecord'
import { StudentDto } from '@/lib/api/student/student'
import type { DropoutStudentDto } from '@/lib/api/student/dropoutRejoin'
import { useDropoutStudents, useRejoinCandidate, useRejoinBatches, useRejoinStudent } from '@/hooks/student/useDropoutRejoin'
import { useBatchTimesDropdown } from '@/hooks/config/useBatchTimes'
import { FieldError } from '@/components/FieldError'
import { optionsLoadError, readableError } from '@/lib/loadError'
import { usePagePermissions } from '@/hooks/users/usePagePermissions'
import { codeName } from '@/lib/codeName'

// Ported from isbat_student_module.html's Intake Transfer page. Only the
// "Dropout Rejoin" reason has a real backend contract — students/dropout-
// rejoin/*.md, wired below via useDropoutRejoin — and it only applies to
// REGSTATUS = 3 (DropOut) students, so it gets its own picker (the dropout
// list) rather than the free-text StudentLookup used elsewhere. Deferment /
// period-shift transfers have no endpoint anywhere (confirmed against the
// students/ doc set) and stay page-local mock data below.
const TARGET_INTAKES = [
  { value: '20251', label: 'Spring 2025 (20251)', fee: '$780' },
  { value: '20252', label: 'Fall 2025 (20252)', fee: '$780' },
  { value: '20261', label: 'Spring 2026 (20261)', fee: '$800' },
]
const DEFERMENT_REASONS = ['Deferment — Medical', 'Deferment — Job / Relocation', 'Deferment — Personal', 'Administrative Correction']

type Mode = 'dropout' | 'deferment'

// useSearchParams() requires a Suspense boundary above it (Next.js App
// Router) — see the wrapping default export at the bottom of this file,
// same split Student Profile uses for the same reason.
function IntakeTransferContent() {
  const [toast, setToast] = useState<{ msg: string; type: string } | null>(null)
  function showToast(msg: string, type = '') { setToast({ msg, type }); setTimeout(() => setToast(null), 3500) }
  // Held here, not in the panel: a successful rejoin clears the panel back
  // to the dropout list, which would unmount a popup rendered inside it.
  const [result, setResult] = useState<ActionResult | null>(null)

  const [mode, setMode] = useState<Mode>('dropout')

  return (
    <>
      <div className="page active">
        <div className="pg-hdr">
          <div><div className="pg-title">Dropout Rejoin</div><div className="pg-sub">Move a dropped-out student back into an active intake cohort</div></div>
          <PageHelpButton />
        </div>

        <div className="flex gap-2 mb-4">
          <button className={`btn ${mode === 'dropout' ? 'btn-primary' : 'btn-neu'}`} onClick={() => setMode('dropout')}>
            <i className="lni lni-reload"></i> Dropout Rejoin
          </button>
          {/* Deferment / Period Shift — commented out per request, 2026-09-03.
          <button className={`btn ${mode === 'deferment' ? 'btn-primary' : 'btn-neu'}`} onClick={() => setMode('deferment')}>
            <i className="lni lni-calendar"></i> Deferment / Period Shift
          </button>
          */}
        </div>

        {mode === 'dropout' ? <DropoutRejoinPanel showToast={showToast} onResult={setResult} /> : <DefermentPanel showToast={showToast} />}
      </div>
      <Toast toast={toast} />
      <ResultPopup result={result} onClose={() => setResult(null)} />
    </>
  )
}

export default function Page() {
  return (
    <Suspense>
      <IntakeTransferContent />
    </Suspense>
  )
}

// ---------------------------------------------------------------------------
// Dropout Rejoin — real flow against students/dropout-rejoin/*.md.
// ---------------------------------------------------------------------------
type RejoinTab = 'academic' | 'financial' | 'rejoin'
const REJOIN_TABS: { id: RejoinTab; label: string; icon: string }[] = [
  { id: 'academic', label: 'Academic Record', icon: 'graduation' },
  { id: 'financial', label: 'Financial Record', icon: 'wallet' },
  { id: 'rejoin', label: 'Rejoin', icon: 'reload' },
]

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map(w => w[0] ?? '').join('').toUpperCase()
}

function DropoutRejoinPanel({ showToast, onResult }: { showToast: (msg: string, type?: string) => void; onResult: (r: ActionResult) => void }) {
  const permissions = usePagePermissions()
  const router = useRouter()
  const searchParams = useSearchParams()
  // Student Profile's action menu links here as
  // /student/intake-transfer?studentGuid=<guid> — unlike the free-text
  // StudentLookup pages, this panel picks students off a fixed dropout list
  // (GetEligibleDropoutStudents), so there's no "load by guid" step to
  // preload: seeding selectedGuid straight from the URL and letting
  // useRejoinCandidate below fetch it directly works whether or not that
  // guid happens to also be in the visible list. If the linked student
  // isn't actually a dropout, this resolves to the existing
  // "Couldn't Load Candidate" state below rather than a silent no-op.
  const [selectedGuid, setSelectedGuid] = useState<string | null>(() => searchParams.get('studentGuid'))
  const [searchInput, setSearchInput] = useState('')
  const [searchTerm, setSearchTerm] = useState('')
  const [page, setPage] = useState(1)
  const itemsPerPage = 10

  // Debounce typing, and start each new search from page 1.
  useEffect(() => {
    const timer = setTimeout(() => { setSearchTerm(searchInput.trim()); setPage(1) }, 400)
    return () => clearTimeout(timer)
  }, [searchInput])

  // isPlaceholderData: the rows on screen are the previous page/search's,
  // kept by keepPreviousData while the new one loads.
  const { data: dropoutPage, isLoading: listLoading, isPlaceholderData: listRefetching, isError: listError } = useDropoutStudents({ searchTerm, page, pageSize: itemsPerPage }, true)
  const { data: candidate, isLoading: candidateLoading, isError: candidateError, error: candidateErrorObj } = useRejoinCandidate(selectedGuid, !!selectedGuid)

  const paginatedDropouts = dropoutPage?.items ?? []
  const totalCount = dropoutPage?.totalCount ?? 0
  const totalPages = Math.max(1, Math.ceil(totalCount / itemsPerPage))
  // A rejoin takes the student off this list: when that empties the last
  // page, step back to the new last one instead of showing an empty page.
  useEffect(() => { if (dropoutPage && !listRefetching && page > totalPages) setPage(totalPages) }, [dropoutPage, listRefetching, page, totalPages])
  // Dropdown matches come from the same server search as the table. Until the
  // debounce settles and the request lands, the rows on screen belong to the
  // previous term, so the dropdown shows "Searching…" instead.
  const searchPending = searchInput.trim() !== searchTerm || listRefetching
  const searchMatches = searchPending ? [] : paginatedDropouts.slice(0, 8)
  const rejoin = useRejoinStudent()

  // The dropout-list row the student was picked from — the candidate has no
  // batch or fee-status of its own. A student reached via ?studentGuid= from
  // Student Profile may not be on the list page on screen, so their row is
  // looked up by reg no. (an exact match server-side).
  const [pickedRow, setPickedRow] = useState<DropoutStudentDto | null>(null)
  const listedRow = pickedRow?.studentGuid === selectedGuid
    ? pickedRow
    : paginatedDropouts.find(d => d.studentGuid === selectedGuid) ?? null
  const rowLookup = useDropoutStudents(
    { searchTerm: candidate?.studentRegNo, page: 1, pageSize: itemsPerPage },
    !!candidate?.studentRegNo && !listLoading && !listedRow,
  )
  const dropoutRow = listedRow ?? rowLookup.data?.items.find(d => d.studentGuid === selectedGuid) ?? null

  // A dropout rejoins only once their fees are paid (canRejoin). Unknown
  // counts as unpaid, so a failed lookup can't let an unpaid student through.
  const feesCleared = dropoutRow?.canRejoin === true
  const feeMessage = feesCleared ? null
    : dropoutRow ? 'Payment must be completed before the student can rejoin.'
    : listLoading || rowLookup.isFetching ? 'Checking the student\u2019s fee status…'
    : 'The student\u2019s fee payment couldn\u2019t be confirmed, so they can\u2019t rejoin yet.'

  const [targetSemester, setTargetSemester] = useState('')
  const [targetBatchTime, setTargetBatchTime] = useState('')
  const [targetBatch, setTargetBatch] = useState('')
  const [targetFeeHead, setTargetFeeHead] = useState('')
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [activeTab, setActiveTab] = useState<RejoinTab>('academic')

  // Batch Time — a plain global list (Morning/Evening/etc.), same source
  // Admission's own filing form uses, not something the candidate response
  // carries. Sits ahead of Target Batch in the form since get-rejoin-batches.md
  // needs both the semester and this before it can return anything.
  const { data: batchTimes = [], isError: batchTimesFailed, error: batchTimesError } = useBatchTimesDropdown(!!selectedGuid)
  // The real batch dropdown for this form (get-rejoin-batches.md) — replaces
  // candidate.availableBatches entirely rather than falling back to it, since
  // that list isn't scoped to a batch time at all. Only fires once both
  // targetSemester and targetBatchTime are picked.
  const { data: rejoinBatches = [], isFetching: isRejoinBatchesLoading, isError: batchesFailed, error: batchesError } = useRejoinBatches(candidate?.studentGuid ?? null, targetSemester || null, targetBatchTime || null, !!candidate)

  // Seed the dropdowns once the candidate's restricted option lists arrive.
  // Each list can come back missing entirely (not just empty) on a real
  // response — see the note on RejoinCandidateDto — so every read below
  // falls back to [] rather than assuming the array is always there. Batch
  // Time/Target Batch aren't seeded here — Batch Time has no candidate-
  // supplied default to seed from, and Target Batch now depends on it.
  useEffect(() => {
    if (!candidate) { setTargetSemester(''); setTargetBatchTime(''); setTargetBatch(''); setTargetFeeHead(''); return }
    setTargetSemester(candidate.currentSemesterGuid || candidate.availableSemesters?.[0]?.semesterGuid || '')
    setTargetFeeHead(candidate.availableFeeHeads?.[0]?.feeHdGuid || '')
  }, [candidate])

  // The batch list is scoped to (semester, batch time) together — whichever
  // one just changed, whatever was previously picked for Target Batch no
  // longer necessarily applies, same cascading-reset convention Programme
  // Transfer's own semester→batch chain uses.
  useEffect(() => { setTargetBatch('') }, [targetSemester, targetBatchTime])

  function handlePick(studentGuid: string) {
    setPickedRow(paginatedDropouts.find(d => d.studentGuid === studentGuid) ?? null)
    setSelectedGuid(studentGuid); setActiveTab('academic')
  }
  function handleClear() {
    setSelectedGuid(null); setPickedRow(null); setConfirmOpen(false)
    // Drop ?studentGuid= so a page revisit doesn't reseed the same guid.
    if (searchParams.get('studentGuid')) router.replace('/student/intake-transfer')
  }

  // "Discard changes?" for the rejoin form: Back to Dropout List / Cancel,
  // the browser Back button and the app's links. The starting values are
  // taken once the candidate's defaults are in the form.
  const guard = useUnsavedChangesGuard({
    isOpen: !!selectedGuid,
    ready: !!candidate,
    resetKey: selectedGuid ?? '',
    snapshot: JSON.stringify({ targetSemester, targetBatchTime, targetBatch, targetFeeHead }),
    onDiscard: () => handleClear(),
  })

  const targetSemesterOpt = candidate?.availableSemesters?.find(s => s.semesterGuid === targetSemester)
  const targetBatchOpt = rejoinBatches.find(b => b.batchGuid === targetBatch)
  const targetFeeHeadOpt = candidate?.availableFeeHeads?.find(f => f.feeHdGuid === targetFeeHead)
  const canExecute = feesCleared && !!(targetSemester && targetBatch && targetFeeHead)

  function executeRejoin() {
    if (!permissions.execute || !candidate || !canExecute) return
    rejoin.mutate(
      { studentGuid: candidate.studentGuid, payload: { newSemesterGuid: targetSemester, newBatchGuid: targetBatch, newFeeGuid: targetFeeHead } },
      {
        onSuccess: () => { onResult({ ok: true, title: 'Student Rejoined!', msg: `${candidate.studentName} has been moved back into an active intake.` }); setConfirmOpen(false); guard.leaveNow(handleClear) },
        onError: (error: Error) => onResult({ ok: false, title: "Couldn't Rejoin Student", msg: error.message || 'Could not rejoin student' }),
      },
    )
  }

  if (!selectedGuid) {
    return (
      <div className="card">
        <div className="card-hdr flex justify-between items-center">
          <div className="card-title"><i className="lni lni-reload"></i> Dropout Students</div>
          <TableSearch
            value={searchInput}
            onChange={setSearchInput}
            placeholder="Search by name, reg no. or student no."
            className="w-80"
            results={searchMatches.map(d => ({ id: d.studentGuid, primary: d.studentName, secondary: [d.studentRegNo, d.programName].filter(Boolean).join(' · ') }))}
            loading={searchPending}
            minChars={2}
            emptyLabel="No matching dropout students"
            onSelect={r => handlePick(r.id)}
          />
        </div>
        {listError ? (
          <div className="text-clr-red text-center" style={{ padding: 16, fontSize: 12.5 }}><i className="lni lni-warning"></i> Couldn&apos;t load the dropout list. Please try again.</div>
        ) : (
          <>
            <div className={`tbl-refetch-wrap${listRefetching ? ' is-refetching' : ''}`} aria-busy={listRefetching}>
            {listRefetching && (
              <div className="tbl-refetch-pill" role="status">
                <i className="lni lni-reload" /> {searchTerm ? 'Searching…' : `Loading page ${page}…`}
              </div>
            )}
            <ScrollTable>
              <table>
                <thead><tr><th style={{ textAlign: 'left' }}>Student</th><th>Reg No.</th><th>Programme</th><th>Semester</th><th>Batch</th><th>Eligibility</th><th></th></tr></thead>
                <tbody>
                  {listLoading ? (
                    <TableLoadingState colSpan={7} title={searchTerm ? 'Searching dropout students…' : 'Loading dropout students…'} />
                  ) : paginatedDropouts.length === 0 ? (
                    searchTerm
                      ? <EmptyState colSpan={7} title="No matching students" subtitle={`No dropout students match "${searchTerm}". Reg no. and student no. must match exactly.`} />
                      : <EmptyState colSpan={7} title="No dropout students" subtitle="There are no students currently marked as dropped out." />
                  ) : paginatedDropouts.map(d => (
                    <tr key={d.studentGuid}>
                      <td className="font-bold" style={{ textAlign: 'left' }}>{d.studentName}</td>
                      <td className="font-mono">{d.studentRegNo}</td>
                      <td>{codeName(d.programCode, d.programName) || '—'}</td>
                      <td>{d.semesterName || '—'}</td>
                      <td>{d.batchCode || '—'}</td>
                      <td>
                        {d.canRejoin
                          ? <span className="badge badge-green">Fees Cleared</span>
                          : <span className="badge badge-amber">Fees Pending</span>}
                      </td>
                      <td><button className="btn btn-neu btn-sm" onClick={() => handlePick(d.studentGuid)}><i className="lni lni-arrow-right"></i> Rejoin</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollTable>
            </div>
            {totalCount > 0 && (
              <Pagination page={page} totalPages={totalPages} totalCount={totalCount} itemLabel="dropout students" onPageChange={setPage} />
            )}
          </>
        )}
      </div>
    )
  }

  return (
    <>
      <button className="btn btn-neu btn-sm mb-4" onClick={guard.requestClose}><i className="lni lni-arrow-left"></i> Back to Dropout List</button>

      {candidateLoading && <div className="empty"><div className="empty-title">Loading candidate…</div></div>}

      {candidateError && (
        <div className="empty">
          <div className="empty-icon"><i className="lni lni-warning"></i></div>
          <div className="empty-title">Couldn&apos;t Load Candidate</div>
          <div className="empty-sub">{readableError(candidateErrorObj) ?? 'This student may no longer be a dropout, or has no active history/programme on record.'}</div>
        </div>
      )}

      {candidate && (
        <>
          {/* Current standing — the same .mp-hero banner as Student Profile
              (inside .sp-body for its layout rules): avatar, name, reg no. ·
              programme, status pills, then a facts row. Built only from the
              candidate and its dropout-list row; no extra lookups. */}
          <div className="sp-body">
            <section className="mp-hero" aria-label="Student summary">
              <div className="mp-hero-top">
                <div className="mp-avatar sp-hero-av" aria-hidden="true">
                  <span>{initials(candidate.studentName) || <i className="lni lni-user"></i>}</span>
                </div>
                <div className="mp-hero-id">
                  <h1 className="mp-hero-name" title={candidate.studentName}>{candidate.studentName}</h1>
                  <div className="mp-hero-sub">
                    <span className="font-mono">{candidate.studentRegNo || '—'}</span> · {candidate.currentProgramName || '—'}
                  </div>
                  <div className="mp-hero-pills">
                    <span className="mp-pill is-bad"><i className="lni lni-ban"></i> Dropped Out</span>
                    {dropoutRow && (
                      dropoutRow.canRejoin
                        ? <span className="mp-pill is-live"><i className="lni lni-checkmark-circle"></i> Fees Cleared</span>
                        : <span className="mp-pill is-warn"><i className="lni lni-warning"></i> Fees Pending</span>
                    )}
                  </div>
                </div>
              </div>
              <dl className="mp-meta">
                <div className="mp-meta-item"><dt><i className="lni lni-bookmark"></i> Registration No.</dt><dd title={candidate.studentRegNo}>{candidate.studentRegNo || '—'}</dd></div>
                <div className="mp-meta-item"><dt><i className="lni lni-graduation"></i> Programme</dt><dd title={candidate.currentProgramName}>{candidate.currentProgramName || '—'}</dd></div>
                <div className="mp-meta-item"><dt><i className="lni lni-graduation"></i> Current Semester</dt><dd title={candidate.currentSemesterName}>{candidate.currentSemesterName || '—'}</dd></div>
                <div className="mp-meta-item"><dt><i className="lni lni-users"></i> Batch</dt><dd title={dropoutRow?.batchCode || '—'}>{dropoutRow?.batchCode || '—'}</dd></div>
                <div className="mp-meta-item"><dt><i className="lni lni-flag"></i> Status</dt><dd style={{ color: 'var(--red)' }}>Dropped Out</dd></div>
              </dl>
            </section>
          </div>

          {/* Tabs — same horizontal tab strip as Programme Master's View
              modal: review the student's academic and financial record
              before running the rejoin itself. */}
          <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
            <div style={{ display: 'flex', background: '#fafafa' }}>
              {REJOIN_TABS.map(t => (
                <div
                  key={t.id}
                  onClick={() => setActiveTab(t.id)}
                  style={{
                    flex: 1, justifyContent: 'center', display: 'flex', alignItems: 'center', gap: 8, padding: '14px 0',
                    background: activeTab === t.id ? 'var(--b50)' : 'transparent',
                    borderBottom: activeTab === t.id ? '2px solid var(--b500)' : '2px solid transparent',
                    color: activeTab === t.id ? 'var(--b700)' : 'var(--g600)',
                    fontWeight: 600, fontSize: 13, cursor: 'pointer', transition: 'all .15s',
                  }}
                >
                  <i className={`lni lni-${t.icon}`} style={{ fontSize: 16 }}></i>
                  {t.label}
                </div>
              ))}
            </div>
          </div>

          {activeTab === 'academic' && <StudentAcademicRecord studentGuid={candidate.studentGuid} source="dropout-rejoin" />}

          {activeTab === 'financial' && <StudentFinancialRecord studentGuid={candidate.studentGuid} />}

          {activeTab === 'rejoin' && (
          <div className="g2">
            <div className="card">
              <div className="card-hdr"><div className="card-title"><i className="lni lni-reload"></i> Rejoin Parameters</div></div>
              <div className="fg">
                <label className="lbl">Target Semester <span className="req">*</span></label>
                <SearchSelect
                  placeholder="— Select semester —"
                  options={(candidate.availableSemesters ?? []).map(s => ({ value: s.semesterGuid, label: s.semName }))}
                  value={targetSemester}
                  onChange={setTargetSemester}
                />
                <div style={{ fontSize: 11.5, color: 'var(--g500)', marginTop: 4 }}>Restricted to the student&apos;s current semester and the next one.</div>
              </div>
              <div className="fg">
                <label className="lbl">Batch Time <span className="req">*</span></label>
                <SearchSelect
                  placeholder="— Select batch time —"
                  disabled={!targetSemester}
                  options={batchTimes.map(bt => ({ value: bt.batchTimeGuid, label: bt.batchTime }))}
                  value={targetBatchTime}
                  onChange={setTargetBatchTime}
                />
                <FieldError msg={optionsLoadError('batch times', batchTimesFailed, batchTimesError)} />
              </div>
              <div className="fg">
                <label className="lbl">Target Batch <span className="req">*</span></label>
                <SearchSelect
                  placeholder={isRejoinBatchesLoading ? 'Loading batches…' : '— Select batch —'}
                  disabled={!targetSemester || !targetBatchTime}
                  options={rejoinBatches.map(b => ({ value: b.batchGuid, label: b.batchCode }))}
                  value={targetBatch}
                  onChange={setTargetBatch}
                />
                <FieldError msg={optionsLoadError('batches', batchesFailed, batchesError)} />
              </div>
              <div className="fg">
                <label className="lbl">Fee Head <span className="req">*</span></label>
                <SearchSelect
                  placeholder="— Select fee head —"
                  options={(candidate.availableFeeHeads ?? []).map(f => ({ value: f.feeHdGuid, label: f.feeCode }))}
                  value={targetFeeHead}
                  onChange={setTargetFeeHead}
                />
              </div>
              {feeMessage && (
                <div className="warn-box" role="status" style={{ marginBottom: 12 }}><i className="lni lni-warning" aria-hidden="true"></i><div>{feeMessage}</div></div>
              )}
              <div className="flex gap-2" style={{ justifyContent: 'flex-end' }}>
                <button className="btn btn-neu" onClick={guard.requestClose}>Cancel</button>
                {permissions.execute && <button className="btn btn-primary" disabled={!canExecute} onClick={() => setConfirmOpen(true)}><i className="lni lni-checkmark"></i> Rejoin Student</button>}
              </div>
            </div>
            <div className="card">
              <div className="card-hdr"><div className="card-title"><i className="lni lni-information"></i> What Happens</div></div>
              <div style={{ fontSize: 12.5, color: 'var(--g700)', display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div>The student&apos;s active history row is deactivated and cloned into a new row under the target semester/batch/fee, marked <strong>&quot;DropOut Rejoined&quot;</strong>.</div>
                <div>Registration status on the new row is set based on whether registration fees are already paid.</div>
                <div>An audit record of this rejoin is written. This cannot be undone from this page.</div>
              </div>
            </div>
          </div>
          )}
        </>
      )}

      {confirmOpen && candidate && targetSemesterOpt && targetBatchOpt && targetFeeHeadOpt && (
        <div className="modal-overlay open">
          <div className="modal modal-md" onClick={e => e.stopPropagation()}>
            <div className="modal-hdr"><div className="modal-title"><i className="lni lni-warning" style={{ color: 'var(--red)' }}></i> Confirm Rejoin</div><button className="modal-close" onClick={() => setConfirmOpen(false)}>✕</button></div>
            <div>
              <div className="danger-box" style={{ marginBottom: 16 }}><i className="lni lni-warning" style={{ color: 'var(--red)', fontSize: 16, flexShrink: 0 }}></i><div><strong>This cannot be undone.</strong> The student&apos;s dropout history is closed and a new active row is opened under the destination semester/batch/fee.</div></div>
              <div style={{ fontSize: 13, color: 'var(--g700)', display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ display: 'flex', gap: 12 }}><span style={{ fontWeight: 600, width: 140, color: 'var(--g500)' }}>Student</span><span>{candidate.studentName} — {candidate.studentRegNo}</span></div>
                <div style={{ display: 'flex', gap: 12 }}><span style={{ fontWeight: 600, width: 140, color: 'var(--g500)' }}>To semester</span><span style={{ color: 'var(--b700)', fontWeight: 700 }}>{targetSemesterOpt.semName}</span></div>
                <div style={{ display: 'flex', gap: 12 }}><span style={{ fontWeight: 600, width: 140, color: 'var(--g500)' }}>To batch</span><span>{targetBatchOpt.batchCode}</span></div>
                <div style={{ display: 'flex', gap: 12 }}><span style={{ fontWeight: 600, width: 140, color: 'var(--g500)' }}>Fee head</span><span>{targetFeeHeadOpt.feeCode}</span></div>
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-neu" onClick={() => setConfirmOpen(false)} disabled={rejoin.isPending}>Cancel</button>
              <button className="btn btn-danger" onClick={executeRejoin} disabled={rejoin.isPending || !permissions.execute}><i className="lni lni-checkmark"></i> {rejoin.isPending ? 'Rejoining…' : 'Confirm & Rejoin'}</button>
            </div>
          </div>
        </div>
      )}
      {guard.dialog}
    </>
  )
}

// ---------------------------------------------------------------------------
// Deferment / Period Shift — no backend contract exists for this workflow
// anywhere in the students/ docs; target intakes/fee re-mapping stay
// page-local mock data, same as before this page grew a Dropout Rejoin mode.
// ---------------------------------------------------------------------------
function DefermentPanel({ showToast }: { showToast: (msg: string, type?: string) => void }) {
  const permissions = usePagePermissions()
  const [student, setStudent] = useState<StudentDto | null>(null)
  const [targetIntake, setTargetIntake] = useState(TARGET_INTAKES[0].value)
  const [targetBatch, setTargetBatch] = useState('BSc.IT-2025A · Day')
  const [reason, setReason] = useState(DEFERMENT_REASONS[0])
  const [discount, setDiscount] = useState(0)
  const [remarks, setRemarks] = useState('')
  const [confirmOpen, setConfirmOpen] = useState(false)

  function handleLoad(s: StudentDto) { setStudent(s); showToast(`${s.studentName} loaded`, 'ok') }
  function handleClear() { setStudent(null); setTargetIntake(TARGET_INTAKES[0].value); setTargetBatch('BSc.IT-2025A · Day'); setReason(DEFERMENT_REASONS[0]); setDiscount(0); setRemarks('') }

  const target = TARGET_INTAKES.find(i => i.value === targetIntake)

  return (
    <>
      <StudentLookup onLoad={handleLoad} onClear={handleClear} loaded={!!student} />

      {!student && (
        <div className="empty">
          <div className="empty-icon"><i className="lni lni-calendar"></i></div>
          <div className="empty-title">No Student Loaded</div>
          <div className="empty-sub">Search for a student to shift their enrollment intake period.</div>
        </div>
      )}

      {student && (
        <>
          <BaselinePanel
            label="Current Intake (Read-Only)"
            items={[
              { label: 'Student', value: student.studentName },
              { label: 'Current Intake', value: 'Spring 2024 (20241)' },
              { label: 'Current Batch', value: student.batchCode || '—', accent: true },
              { label: 'Semester', value: student.semesterName || '—' },
              { label: 'Fee Structure', value: 'Local · $750/sem' },
              { label: 'Status', value: <span style={{ color: 'var(--green)' }}>Active</span> },
            ]}
          />
          <div className="g2">
            <div className="card">
              <div className="card-hdr"><div className="card-title"><i className="lni lni-calendar"></i> Intake Transfer Parameters</div></div>
              <div className="fg"><label className="lbl">Target Intake Period <span className="req">*</span></label>
                <SearchSelect
                  placeholder="— Select target intake —"
                  options={TARGET_INTAKES.map(i => ({ value: i.value, label: i.label }))}
                  value={targetIntake}
                  onChange={setTargetIntake}
                />
              </div>
              {target && (
                <div className="fg"><label className="lbl">Assign to Batch in Target Intake <span className="req">*</span></label>
                  <SearchSelect
                    placeholder="— Select batch —"
                    options={['BSc.IT-2025A · Day', 'BSc.IT-2025B · Evening']}
                    value={targetBatch}
                    onChange={setTargetBatch}
                  />
                </div>
              )}
              <div className="fg"><label className="lbl">Transfer Reason <span className="req">*</span></label>
                <SearchSelect
                  placeholder="— Select reason —"
                  options={DEFERMENT_REASONS}
                  value={reason}
                  onChange={setReason}
                />
              </div>
              <div className="fg">
                <label className="lbl">Discount Override (%)</label>
                <input className="ctrl" type="number" min={0} max={100} value={discount} style={{ maxWidth: 100 }} onChange={e => setDiscount(Number(e.target.value))} />
                <div style={{ fontSize: 11.5, color: 'var(--g500)', marginTop: 4 }}>0 = no discount. Finance role required for any discount.</div>
              </div>
              <div className="fg"><label className="lbl">Mandatory Remarks <span className="req">*</span></label><textarea className="ctrl" rows={3} placeholder="Detail the circumstances leading to this intake shift…" value={remarks} onChange={e => setRemarks(e.target.value)} /></div>
              <div className="flex gap-2" style={{ justifyContent: 'flex-end' }}>
                <button className="btn btn-neu" onClick={handleClear}>Cancel</button>
                {permissions.execute && <button className="btn btn-primary" onClick={() => setConfirmOpen(true)}><i className="lni lni-checkmark"></i> Execute Intake Transfer</button>}
              </div>
            </div>
            <div>
              <div className="card">
                <div className="card-hdr"><div className="card-title"><i className="lni lni-dollar"></i> Fee Re-mapping Preview</div></div>
                {!target ? (
                  <div style={{ textAlign: 'center', padding: '28px 0', color: 'var(--g400)', fontSize: 13 }}><i className="lni lni-calendar" style={{ fontSize: 28, display: 'block', marginBottom: 8 }}></i>Select a target intake to preview fee re-mapping</div>
                ) : (
                  <>
                    <div className="delta">
                      <div className="delta-hdr"><i className="lni lni-dollar"></i> Intake Fee Comparison</div>
                      <div className="delta-row"><span className="delta-lbl">Current intake fee</span><span className="delta-val">$750 / semester</span></div>
                      <div className="delta-row"><span className="delta-lbl">Target intake fee</span><span className="delta-val changed">{target.fee} / semester</span></div>
                      <div className="delta-row"><span className="delta-lbl">Outstanding balance</span><span className="delta-val" style={{ color: 'var(--amber)' }}>$450 (carries over)</span></div>
                      <div className="delta-total"><span>Effective from</span><span style={{ color: 'var(--b700)' }}>Target Semester 1</span></div>
                    </div>
                    <div className="danger-box mt-3"><i className="lni lni-warning" style={{ color: 'var(--red)', fontSize: 15, flexShrink: 0, marginTop: 1 }}></i><div style={{ fontSize: 12 }}><strong>Ledger purge:</strong> All unbilled future tokens will be recalculated using the target intake fee template. Outstanding balance carries over.</div></div>
                  </>
                )}
              </div>
              <div className="card">
                <div className="card-hdr"><div className="card-title"><i className="lni lni-alarm-clock"></i> Intake History</div></div>
                <div className="timeline">
                  <div className="tl-item"><div className="tl-dot done"><i className="lni lni-checkmark"></i></div><div><div className="tl-label">Spring 2024 (20241)</div><div className="tl-meta">Initial intake at registration · Jan 2024</div></div></div>
                  <div className="tl-item"><div className="tl-dot cur"><i className="lni lni-calendar"></i></div><div><div className="tl-label">Current — Spring 2024</div><div className="tl-meta">No intake transfers on record</div></div></div>
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      {confirmOpen && student && target && (
        <div className="modal-overlay open">
          <div className="modal modal-md" onClick={e => e.stopPropagation()}>
            <div className="modal-hdr"><div className="modal-title"><i className="lni lni-warning" style={{ color: 'var(--red)' }}></i> Confirm Intake Transfer</div><button className="modal-close" onClick={() => setConfirmOpen(false)}>✕</button></div>
            <div>
              <div className="danger-box" style={{ marginBottom: 16 }}><i className="lni lni-warning" style={{ color: 'var(--red)', fontSize: 16, flexShrink: 0 }}></i><div><strong>Ledger purge will occur.</strong> All pending unbilled tokens will be recalculated against the target intake fee template. Outstanding balance carries over.</div></div>
              <div style={{ fontSize: 13, color: 'var(--g700)', display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ display: 'flex', gap: 12 }}><span style={{ fontWeight: 600, width: 140, color: 'var(--g500)' }}>Student</span><span>{student.studentName}</span></div>
                <div style={{ display: 'flex', gap: 12 }}><span style={{ fontWeight: 600, width: 140, color: 'var(--g500)' }}>From intake</span><span>Spring 2024 (20241)</span></div>
                <div style={{ display: 'flex', gap: 12 }}><span style={{ fontWeight: 600, width: 140, color: 'var(--g500)' }}>To intake</span><span style={{ color: 'var(--b700)', fontWeight: 700 }}>{target.label}</span></div>
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-neu" onClick={() => setConfirmOpen(false)}>Cancel</button>
              <button className="btn btn-danger" onClick={() => { showToast('Intake transfer executed', 'ok'); setConfirmOpen(false) }}><i className="lni lni-checkmark"></i> Confirm &amp; Execute</button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
