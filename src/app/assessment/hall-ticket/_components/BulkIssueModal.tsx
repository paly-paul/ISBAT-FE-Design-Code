'use client'

import { useMemo, useState } from 'react'
import { Pagination } from '@/components/Pagination'
import { ScrollTable } from '@/components/ScrollTable'
import { SearchSelect } from '@/components/SearchSelect'
import { TableLoadingState } from '@/components/TableLoadingState'
import { useProgramDropdown } from '@/hooks/academic/useProgramMaster'
import { useSemestersForProgram } from '@/hooks/academic/useSemesters'
import {
  BulkIssueResponseDto,
  HallTicketEligibilityState,
  HallTicketIssueStatus,
  HallTicketScope,
  HallTicketTerm,
  useBulkIssueHallTickets,
  useHallTicketScopeStudents,
} from '@/hooks/assessment/useHallTicket'
import { extractApiErrorMessage } from '@/lib/errorMessages'
import { getReasonIcon, HALL_TICKET_TERM_OPTIONS } from './hallTicketShared'

const PAGE_SIZE = 10

const STATUS_OPTIONS = [
  { value: 'NotIssued', label: 'Not issued' },
  { value: 'Issued', label: 'Issued' },
  { value: '', label: 'All students' },
]

const ELIGIBILITY_OPTIONS = [
  { value: '', label: 'All clearances' },
  { value: 'Eligible', label: 'Eligible only (Ready to issue)' },
  { value: 'NotEligible', label: 'Ineligible only (Has blockers)' },
  { value: 'Unknown', label: 'Could not verify (Errors)' },
]

interface BulkIssueModalProps {
  canIssue: boolean
  intakeGuid: string
  intakeLabel: string
  initialTermOverride?: string
  onClose: () => void
  showToast: (msg: string, type?: string) => void
}

export function BulkIssueModal({
  canIssue,
  intakeGuid,
  intakeLabel,
  initialTermOverride,
  onClose,
  showToast,
}: BulkIssueModalProps) {
  const [termOverride, setTermOverride] = useState<string>(initialTermOverride || '')
  const [programGuid, setProgramGuid] = useState('')
  const [semesterGuid, setSemesterGuid] = useState('')
  const [status, setStatus] = useState<HallTicketIssueStatus | ''>('NotIssued')
  const [eligibilityFilter, setEligibilityFilter] = useState<HallTicketEligibilityState | ''>('')
  const [includeEligibility, setIncludeEligibility] = useState(true)
  const [summary, setSummary] = useState<BulkIssueResponseDto | null>(null)
  const [page, setPage] = useState(1)
  const [showConfirmModal, setShowConfirmModal] = useState(false)

  const { data: programs = [] } = useProgramDropdown(undefined, true)
  const { data: semesters = [] } = useSemestersForProgram(programGuid || null, true)

  // The API needs program and semester together — a program alone isn't a scope.
  const scopeIncomplete = !!programGuid && !semesterGuid
  const modalTermParam = termOverride ? (Number(termOverride) as HallTicketTerm) : undefined
  const scope: HallTicketScope = {
    intakeGuid,
    term: modalTermParam,
    programGuid: programGuid || null,
    semesterGuid: semesterGuid || null,
  }

  const { data: rows = [], isFetching, isError, error: scopeErr } = useHallTicketScopeStudents(
    scope,
    status || null,
    {
      enabled: !scopeIncomplete,
      includeEligibility: includeEligibility && status !== 'Issued',
      eligibility: eligibilityFilter || undefined,
    },
  )

  const bulk = useBulkIssueHallTickets()
  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))

  const eligibleCount = useMemo(() => rows.filter(r => r.eligibility === 'Eligible').length, [rows])
  const ineligibleCount = useMemo(() => rows.filter(r => r.eligibility === 'NotEligible').length, [rows])
  const unknownCount = useMemo(() => rows.filter(r => r.eligibility === 'Unknown').length, [rows])
  const issuedCount = useMemo(() => rows.filter(r => r.status === 'Issued').length, [rows])

  const scopeLabel = programGuid
    ? `${programs.find(p => p.programGuid === programGuid)?.programName ?? 'programme'}${semesterGuid ? ` · ${semesters.find(s => s.semesterGuid === semesterGuid)?.semName ?? ''}` : ''}`
    : `the whole of ${intakeLabel || 'this intake'}`

  function handleBulkIssue() {
    if (!canIssue || scopeIncomplete || !intakeGuid) return
    setShowConfirmModal(true)
  }

  function confirmBulkIssue() {
    if (!canIssue) return
    setShowConfirmModal(false)
    setSummary(null)
    bulk.mutate(scope, {
      onSuccess: res => {
        setSummary(res)
        setPage(1)
      },
      onError: (e: unknown) => {
        showToast(extractApiErrorMessage(e, 'Bulk issue failed.'), 'error')
      },
    })
  }

  return (
    <div className="modal-overlay open" onClick={onClose}>
      <div className="modal modal-xl" style={{ display: 'flex', flexDirection: 'column', maxHeight: '88vh' }} onClick={e => e.stopPropagation()}>
        <div className="modal-hdr">
          <div className="modal-title">
            <i className="lni lni-ticket"></i> Bulk Issue &amp; Status {termOverride ? `— Term ${termOverride}` : '(Auto Term)'}
          </div>
          <button type="button" className="modal-close" onClick={onClose} aria-label="Close">✕</button>
        </div>

        <div style={{ overflowY: 'auto', flex: '1 1 auto', minHeight: 0 }}>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 mb-2">
            <div className="fg mb-0">
              <label className="lbl">Programme</label>
              <SearchSelect
                placeholder="All programmes"
                options={[{ value: '', label: 'All programmes (whole intake)' }, ...programs.map(p => ({ value: p.programGuid, label: p.programName }))]}
                value={programGuid}
                onChange={v => { setProgramGuid(v); setSemesterGuid(''); setPage(1) }}
              />
            </div>
            <div className="fg mb-0">
              <label className="lbl">Semester {programGuid && <span className="req">*</span>}</label>
              <SearchSelect
                placeholder={programGuid ? '— Select Semester —' : 'Pick a programme first'}
                options={semesters.map(s => ({ value: s.semesterGuid, label: s.semName }))}
                value={semesterGuid}
                onChange={v => { setSemesterGuid(v); setPage(1) }}
                disabled={!programGuid}
              />
            </div>
            <div className="fg mb-0">
              <label className="lbl">Status</label>
              <SearchSelect
                options={STATUS_OPTIONS}
                value={status}
                onChange={v => {
                  setStatus(v as HallTicketIssueStatus | '')
                  setPage(1)
                  if (v === 'Issued') setEligibilityFilter('')
                }}
              />
            </div>
            <div className="fg mb-0">
              <label className="lbl">Clearance Filter</label>
              <SearchSelect
                options={ELIGIBILITY_OPTIONS}
                value={eligibilityFilter}
                onChange={v => {
                  setEligibilityFilter(v as HallTicketEligibilityState | '')
                  setPage(1)
                  if (v && status === 'Issued') setStatus('NotIssued')
                }}
                disabled={status === 'Issued'}
                placeholder={status === 'Issued' ? 'N/A for Issued' : 'All clearances'}
              />
            </div>
            <div className="fg mb-0">
              <label className="lbl">Term Override <span className="text-slate-400 font-normal text-xs">(Optional)</span></label>
              <SearchSelect
                options={HALL_TICKET_TERM_OPTIONS}
                value={termOverride}
                onChange={v => { setTermOverride(v); setPage(1) }}
                placeholder="Auto"
              />
            </div>
          </div>

          <div className="flex items-center justify-between mb-3 px-0.5">
            <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeEligibility}
                onChange={e => {
                  setIncludeEligibility(e.target.checked)
                  if (!e.target.checked) setEligibilityFilter('')
                  setPage(1)
                }}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span className="font-medium text-slate-700">Check clearance eligibility &amp; reasons (Batch Check)</span>
            </label>
            {isFetching && (
              <span className="text-xs text-blue-600 font-medium flex items-center gap-1.5">
                <i className="lni lni-reload animate-spin text-xs" /> Evaluating batch data…
              </span>
            )}
          </div>

          {summary && (
            <div className="info-box mb-3">
              <i className="lni lni-information" style={{ color: 'var(--b700)', fontSize: 15, flexShrink: 0 }}></i>
              <div style={{ fontSize: 12.5 }}>
                <strong>{summary.totalConsidered}</strong> considered — <strong style={{ color: 'var(--green)' }}>{summary.issued}</strong> issued,{' '}
                <strong>{summary.alreadyIssued}</strong> already issued, <strong style={{ color: 'var(--amber)' }}>{summary.ineligible}</strong> ineligible,{' '}
                <strong style={{ color: 'var(--purple)' }}>{summary.examOver ?? 0}</strong> exam over,{' '}
                <strong style={{ color: 'var(--red)' }}>{summary.failed}</strong> failed.
                {summary.alreadyIssued > 0 && ' Students who already had a ticket were skipped (their issue date is unchanged).'}
                {summary.ineligible > 0 && ' Ineligible means a clearance came back not cleared — select the student on the main page to see which one.'}
                {(summary.examOver ?? 0) > 0 && ' Exam over means the term’s exams are already over, so no new ticket can be issued.'}
                {summary.failed > 0 && ' Failed means the check couldn’t be completed — for example a fee status could not be loaded from Finance — not that the student is ineligible.'}
              </div>
            </div>
          )}

          {scopeIncomplete ? (
            <div className="text-g400 text-center" style={{ padding: 24, fontSize: 12.5 }}>Pick a semester to scope to this programme.</div>
          ) : (
            <>
              {rows.length > 0 && includeEligibility && status !== 'Issued' && (
                <div className="flex flex-wrap items-center gap-2 mb-3 px-1 text-xs">
                  <span className="text-slate-500 font-medium">Clearance Overview:</span>
                  <span className="badge badge-green font-semibold flex items-center gap-1">
                    <i className="lni lni-checkmark-circle" /> {eligibleCount} Ready to issue
                  </span>
                  <span className="badge badge-red font-semibold flex items-center gap-1">
                    <i className="lni lni-cross-circle" /> {ineligibleCount} Ineligible
                  </span>
                  {unknownCount > 0 && (
                    <span className="badge badge-neu text-slate-700 border border-slate-300 font-semibold flex items-center gap-1">
                      <i className="lni lni-warning" /> {unknownCount} Could not verify
                    </span>
                  )}
                  {issuedCount > 0 && (
                    <span className="badge badge-cyan font-semibold flex items-center gap-1">
                      <i className="lni lni-ticket" /> {issuedCount} Issued
                    </span>
                  )}
                </div>
              )}

              <ScrollTable className="no-sticky-col">
                <table>
                  <thead>
                    <tr>
                      <th style={{ width: 110 }}>Reg No.</th>
                      <th style={{ minWidth: 160 }}>Name</th>
                      <th style={{ width: 95 }}>Status</th>
                      <th style={{ minWidth: 200 }}>Clearance / Reasons</th>
                      <th style={{ minWidth: 150 }}>Programme</th>
                      <th style={{ width: 60, textAlign: 'center' }}>Sem</th>
                      <th style={{ width: 100 }}>Batch</th>
                    </tr>
                  </thead>
                  <tbody>
                    {isFetching && rows.length === 0 ? (
                      <TableLoadingState colSpan={7} />
                    ) : isError ? (
                      <tr><td colSpan={7} className="text-clr-red text-center" style={{ padding: 24 }}><i className="lni lni-warning"></i> {(scopeErr as Error)?.message || "Couldn't load students. Please try again."}</td></tr>
                    ) : rows.length === 0 ? (
                      <tr><td colSpan={7} className="text-g400 text-center" style={{ padding: 24 }}>No students {status === 'Issued' ? 'with an issued ticket' : status === 'NotIssued' ? 'left without a ticket' : ''} in this scope.</td></tr>
                    ) : rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map(r => (
                      <tr key={r.studentGuid}>
                        <td className="font-mono text-xs">{r.studentRegNo ?? '—'}</td>
                        <td className="font-semibold text-slate-900 text-[13px]">{r.studentName ?? '—'}</td>
                        <td>
                          <span className={`badge ${r.status === 'Issued' ? 'badge-green' : 'badge-amber'}`}>
                            {r.status === 'Issued' ? 'Issued' : 'Not issued'}
                          </span>
                        </td>
                        <td>
                          {r.status === 'Issued' ? (
                            <span className="text-slate-400 text-xs">Ticket issued</span>
                          ) : r.eligibility === 'Eligible' ? (
                            <span className="badge badge-green font-semibold inline-flex items-center gap-1 text-[11px] py-0.5">
                              <i className="lni lni-checkmark-circle" /> Ready to issue
                            </span>
                          ) : r.eligibility === 'NotEligible' ? (
                            <div className="flex flex-col gap-1 py-0.5">
                              <span className="badge badge-red font-semibold inline-flex items-center gap-1 text-[11px] py-0.5 w-fit">
                                <i className="lni lni-cross-circle" /> Ineligible
                              </span>
                              {r.reasons && r.reasons.length > 0 && (
                                <div className="flex flex-wrap gap-1 mt-0.5 max-w-[300px]">
                                  {r.reasons.map((rs, i) => (
                                    <span
                                      key={rs.code || i}
                                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10.5px] font-medium bg-red-50 text-red-700 border border-red-200"
                                      title={rs.code}
                                    >
                                      <i className={getReasonIcon(rs.code)} />
                                      <span>{rs.message}</span>
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          ) : r.eligibility === 'Unknown' ? (
                            <div className="flex flex-col gap-1 py-0.5">
                              <span className="badge badge-neu text-slate-700 font-semibold inline-flex items-center gap-1 text-[11px] py-0.5 w-fit border border-slate-300">
                                <i className="lni lni-warning" /> Could not verify
                              </span>
                              {r.reasons && r.reasons.length > 0 && (
                                <div className="flex flex-wrap gap-1 mt-0.5 max-w-[300px]">
                                  {r.reasons.map((rs, i) => (
                                    <span
                                      key={rs.code || i}
                                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10.5px] font-medium bg-amber-50 text-amber-800 border border-amber-200"
                                      title={rs.code}
                                    >
                                      <i className={getReasonIcon(rs.code)} />
                                      <span>{rs.message}</span>
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-400 text-xs">—</span>
                          )}
                        </td>
                        <td>{r.programName || '—'}</td>
                        <td className="text-center font-mono text-xs">{r.semCode || '—'}</td>
                        <td className="font-mono text-xs">{r.batchCode || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ScrollTable>
              {rows.length > PAGE_SIZE && <Pagination page={page} totalPages={totalPages} totalCount={rows.length} itemLabel="students" onPageChange={setPage} />}
            </>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-neu" onClick={onClose} disabled={bulk.isPending}>Close</button>
          {canIssue && (
            <button type="button" className="btn btn-primary" onClick={handleBulkIssue} disabled={bulk.isPending || scopeIncomplete || !intakeGuid}>
              <i className="lni lni-ticket"></i> {bulk.isPending ? 'Issuing…' : 'Bulk Issue'}
            </button>
          )}
        </div>
      </div>

      {showConfirmModal && canIssue && (
        <div
          className="perm-delete-overlay"
          style={{ position: 'fixed', zIndex: 600 }}
          onClick={() => setShowConfirmModal(false)}
        >
          <div className="perm-delete-card tab-panel-in" onClick={e => e.stopPropagation()}>
            <div
              className="perm-delete-icon"
              style={{
                background: 'var(--b50)',
                border: '1.5px solid var(--b200)',
                color: 'var(--b700)',
              }}
            >
              <i className="lni lni-ticket" />
            </div>
            <div className="perm-delete-title">Confirm Bulk Issuance</div>
            <div className="perm-delete-sub">
              Issue {modalTermParam ? `Term ${modalTermParam}` : 'current term'} hall tickets to every eligible student in {scopeLabel}? Students who already have one are skipped. This may take a while.
            </div>
            <div className="perm-delete-actions">
              <button
                type="button"
                className="btn btn-neu"
                onClick={() => setShowConfirmModal(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={confirmBulkIssue}
              >
                <i className="lni lni-ticket"></i> Issue Hall Tickets
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
