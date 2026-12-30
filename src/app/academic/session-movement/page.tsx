'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ScrollTable } from '@/components/ScrollTable'
import { FilterTh } from '@/components/FilterTh'
import { TableLoadingState } from '@/components/TableLoadingState'
import { EmptyState } from '@/components/EmptyState'
import { Pagination } from '@/components/Pagination'
import { ConfirmMovementModal, MovementTarget } from '@/components/modals/academic/ConfirmMovementModal'
import { BulkSessionMovementModal } from '@/components/modals/academic/BulkSessionMovementModal'
import { Toast } from '@/components/Toast'
import { SuccessPopupModal } from '@/components/modals/shared/SuccessPopup'
import { FailurePopup } from '@/components/modals/shared/FailurePopup'
import { SearchSelect } from '@/components/SearchSelect'
import { AdmissionIntakeReminderModal } from '@/components/modals/academic/AdmissionIntakeReminderModal'
import { FieldError } from '@/components/FieldError'
import { optionsLoadError, readableError } from '@/lib/loadError'
import { usePagination } from '@/hooks/usePagination'
import { useCurrentAcademicIntake, useCurrentAdmissionIntake, useIntakesDropdown } from '@/hooks/academic/useIntakes'
import { useCampusDropdown } from '@/hooks/config/useCampuses'
import { compareIntakeLabels } from '@/lib/intakeOrder'
import {
  useAllSessions,
  useExecuteSessionMove,
  useMoveAllSessions,
  useBulkMovementStatus,
  getMovementStatus,
  MovementResult,
  SessionListItemDto,
  BulkMovementStatusDto,
} from '@/hooks/academic/useSessionManagement'
import { usePagePermissions } from '@/hooks/users/usePagePermissions'
import { PageHelpButton } from '@/components/HelpPanel'

// Redesigned per the legacy ISMS "Session Management" screen (2026-09-05),
// then wired to the real session-management/*.md endpoints (repo root,
// 2026-09-05): a session/campus filter bar above a paged Admission Intake /
// Programme / Semester grid, one row per session due for movement, each
// paired with a Session Movement status/action in its trailing column.
//
// `intakeGuid` (the Academic Session picked above) is the required scope for
// the list endpoint — Term stays an inert "-Select-" placeholder per the
// list doc's own note ("Reserved filter param — not yet active").
//
// Row states:
//   - sessionMoved: true            → "Session Movement Completed" (terminal)
//   - sessionMoved: false           → "Move Session" button
// Clicking "Move Session" first calls the movement-status pre-flight check
// (get-session-movement-status.md) — a row that LOOKS actionable from the
// list alone can still turn out to be a final semester, have no linked
// students, or belong to an intake whose results aren't published. Only
// `MovementAllowed` opens the confirm dialog; every other result is cached
// locally per sessionGuid so the row settles into that terminal pill instead
// of re-checking on every click.
const RESULT_LABELS: Record<Exclude<MovementResult, 'MovementAllowed'>, string> = {
  AlreadyMoved: 'Session Movement Completed',
  NotPossible: 'Not Possible',
  FinalSemester: 'Final Semester',
  NoStudents: 'No Students',
  ResultsNotPublished: 'Results Not Published',
  Unknown: 'Cannot Be Moved',
}

const PAGE_SIZE = 10

// The API can send a blank programName/programCode (and some names carry a
// leading tab), so trim and drop the empty half rather than render "()".
function programmeLabel(row: SessionListItemDto) {
  const name = row.programName?.trim() ?? ''
  const code = row.programCode?.trim() ?? ''
  if (name && code) return `${name} (${code})`
  return name || code || '—'
}

function toTarget(row: SessionListItemDto): MovementTarget {
  return { intake: row.intakeText, programme: programmeLabel(row), semester: row.semesterCode }
}

type SessionFilterKey = 'intake' | 'programme' | 'batch' | 'semester'
type SessionFilters = Record<SessionFilterKey, string[]>
const EMPTY_FILTERS: SessionFilters = { intake: [], programme: [], batch: [], semester: [] }

function rowIntake(row: SessionListItemDto): string {
  return row.intakeText?.trim() ?? ''
}

function rowBatches(row: SessionListItemDto): string[] {
  return (row.batchCodes ?? []).map(c => c?.trim() ?? '').filter(Boolean)
}

function rowSemester(row: SessionListItemDto): string {
  return row.semesterCode?.trim() ?? ''
}

function matchesSessionFilters(
  row: SessionListItemDto,
  filters: SessionFilters,
  exclude?: SessionFilterKey,
): boolean {
  if (exclude !== 'intake' && filters.intake.length > 0 && !filters.intake.includes(rowIntake(row))) {
    return false
  }
  if (exclude !== 'programme' && filters.programme.length > 0 && !filters.programme.includes(programmeLabel(row))) {
    return false
  }
  if (exclude !== 'batch' && filters.batch.length > 0) {
    const batches = rowBatches(row)
    if (!batches.some(b => filters.batch.includes(b))) return false
  }
  if (exclude !== 'semester' && filters.semester.length > 0 && !filters.semester.includes(rowSemester(row))) {
    return false
  }
  return true
}

export default function SessionMovementPage() {
  const permissions = usePagePermissions()
  const router = useRouter()
  const [toast, setToast] = useState<{ msg: string; type: string } | null>(null)
  function showToast(msg: string, type = '') { setToast({ msg, type }); setTimeout(() => setToast(null), 3500) }

  const [intakeGuid, setIntakeGuid] = useState('')
  const [campusGuid, setCampusGuid] = useState('')
  const [filters, setFilters] = useState<SessionFilters>(EMPTY_FILTERS)
  const [openFilter, setOpenFilter] = useState<SessionFilterKey | null>(null)
  const closeFilter = useCallback(() => setOpenFilter(null), [])
  const { data: intakeDropdownItems = [], isLoading: isIntakesLoading, isError: intakesFailed, error: intakesError } = useIntakesDropdown()
  const { data: campuses = [], isLoading: isCampusesLoading, isError: campusesFailed, error: campusesError } = useCampusDropdown()
  const { data: currentIntake } = useCurrentAcademicIntake()
  const { data: currentAdmissionIntake } = useCurrentAdmissionIntake()
  // Reminder shown once on entering the page: advance the admission intake
  // before moving sessions.
  const [reminderOpen, setReminderOpen] = useState(true)
  const intakes = useMemo(() => {
    const items = [...intakeDropdownItems]
    if (currentIntake && !items.some(i => i.intakeGuid === currentIntake.intakeGuid)) {
      items.unshift({
        intakeGuid: currentIntake.intakeGuid,
        intakeCode: currentIntake.intakeCode,
        description: currentIntake.description,
        currentIntake: true,
        currentAdmissionIntake: false,
      })
    }
    return items
  }, [currentIntake, intakeDropdownItems])

  // Default to whichever intake is flagged current, once intakes load — same
  // "don't make the user hunt for today's session" convenience Intake
  // Master's own hero cards use (useCurrentAcademicIntake), just resolved
  // inline here since this page only needs the guid, not the full record.
  useEffect(() => {
    if (intakeGuid) return
    if (currentIntake) {
      setIntakeGuid(currentIntake.intakeGuid)
    } else if (intakes.length > 0) {
      setIntakeGuid(intakes[0].intakeGuid)
    }
  }, [currentIntake, intakeGuid, intakes])

  const { data: allRows = [], isLoading, isFetching, isPlaceholderData, isError, error } = useAllSessions(
    intakeGuid,
    campusGuid || null,
    !!intakeGuid,
  )
  const showTableLoading = isLoading || (isFetching && isPlaceholderData)

  const columnOpts = useMemo(() => {
    const uniq = (vals: string[], cmp?: (a: string, b: string) => number) =>
      [...new Set(vals.filter(Boolean))].sort(cmp)

    const matchingExcept = (key: SessionFilterKey) =>
      allRows.filter(r => matchesSessionFilters(r, filters, key))

    const sortSem = (a: string, b: string) => {
      const na = Number(a)
      const nb = Number(b)
      if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return na - nb
      return a.localeCompare(b)
    }

    return {
      intake: uniq(
        [...matchingExcept('intake').map(rowIntake), ...filters.intake],
        (a, b) => compareIntakeLabels(a, b),
      ),
      programme: uniq(
        [...matchingExcept('programme').map(programmeLabel), ...filters.programme],
        (a, b) => a.localeCompare(b),
      ),
      batch: uniq(
        [...matchingExcept('batch').flatMap(rowBatches), ...filters.batch],
        (a, b) => a.localeCompare(b),
      ),
      semester: uniq(
        [...matchingExcept('semester').map(rowSemester), ...filters.semester],
        sortSem,
      ),
    }
  }, [allRows, filters])

  const filteredRows = useMemo(
    () => allRows.filter(r => matchesSessionFilters(r, filters)),
    [allRows, filters],
  )
  const hasFilters = Object.values(filters).some(v => v.length > 0)
  const { page, setPage, totalPages, totalCount, pageItems: rows } = usePagination(filteredRows, PAGE_SIZE)

  function handleIntakeChange(nextGuid: string) {
    setIntakeGuid(nextGuid)
    setFilters(EMPTY_FILTERS)
    setOpenFilter(null)
    setPage(1)
    setBlockedResults({})
  }

  function handleCampusChange(nextGuid: string) {
    setCampusGuid(nextGuid)
    setFilters(EMPTY_FILTERS)
    setOpenFilter(null)
    setPage(1)
    setBlockedResults({})
  }

  function resetAllFilters() {
    setFilters(EMPTY_FILTERS)
    setOpenFilter(null)
    setPage(1)
  }

  function fth(key: SessionFilterKey, label: string, opts: string[]) {
    return (
      <FilterTh
        label={label}
        opts={opts}
        isOpen={openFilter === key}
        activeFilter={filters[key]}
        onToggle={e => {
          e.stopPropagation()
          setOpenFilter(prev => (prev === key ? null : key))
        }}
        onSelect={vals => {
          setFilters(prev => ({ ...prev, [key]: vals }))
          setOpenFilter(null)
          setPage(1)
        }}
        onClear={() => {
          setFilters(prev => ({ ...prev, [key]: [] }))
          setOpenFilter(null)
          setPage(1)
        }}
        onClose={closeFilter}
      />
    )
  }

  const selectedIntakeLabel = intakes.find(i => i.intakeGuid === intakeGuid)
    ? `${intakes.find(i => i.intakeGuid === intakeGuid)!.description} (${intakes.find(i => i.intakeGuid === intakeGuid)!.intakeCode})`
    : ''

  // Per-row pre-flight results that turned out NOT to be MovementAllowed —
  // cached so a "Final Semester"/"No Students"/etc. row settles into that
  // pill instead of re-hitting movement-status on every render or click.
  // Cleared whenever the Academic Session or Campus scope changes so a
  // stale guid→result mapping doesn't linger across reloads.
  const [blockedResults, setBlockedResults] = useState<Record<string, Exclude<MovementResult, 'MovementAllowed'>>>({})
  const [checkingGuid, setCheckingGuid] = useState<string | null>(null)

  const [confirmTarget, setConfirmTarget] = useState<MovementTarget | null>(null)
  const [confirmSessionGuid, setConfirmSessionGuid] = useState<string | null>(null)
  const executeMove = useExecuteSessionMove()
  // Outcome of a movement action, shown as SuccessPopup / FailurePopup like
  // the rest of the academic module's submits.
  const [outcome, setOutcome] = useState<{ ok: boolean; title: string; subtitle: string } | null>(null)

  async function handleMoveClick(row: SessionListItemDto) {
    // One check at a time: a second row's answer arriving later would swap the
    // programme in a confirm pop-up that's already open.
    if (checkingGuid) return
    setCheckingGuid(row.sessionGuid)
    try {
      const status = await getMovementStatus(row.sessionGuid)
      if (status.result === 'MovementAllowed') {
        setConfirmSessionGuid(row.sessionGuid)
        setConfirmTarget(toTarget(row))
      } else {
        // Captured into a local first — TS's control-flow narrowing of a
        // property access (status.result) doesn't persist once read inside
        // the nested setBlockedResults closure below, only a plain
        // variable's does.
        const result = status.result
        setBlockedResults(prev => ({ ...prev, [row.sessionGuid]: result }))
        showToast(status.description, result === 'AlreadyMoved' ? 'success' : 'warn')
      }
    } catch (err) {
      setOutcome({ ok: false, title: "Couldn't Check Movement Status", subtitle: (err instanceof Error && err.message) || 'Could not check movement status. Please try again.' })
    } finally {
      setCheckingGuid(null)
    }
  }

  function closeConfirm() {
    setConfirmSessionGuid(null)
    setConfirmTarget(null)
  }

  function executeSingleMove() {
    if (!confirmSessionGuid) return
    const row = allRows.find(r => r.sessionGuid === confirmSessionGuid)
    executeMove.mutate(confirmSessionGuid, {
      onSuccess: () => {
        closeConfirm()
        setOutcome({ ok: true, title: 'Session Moved!', subtitle: row ? `${row.programName?.trim() || programmeLabel(row)}, Semester ${row.semesterCode} has been moved to the next semester.` : 'Session movement completed.' })
      },
      // Confirm modal stays open underneath, so Try Again goes straight back to it.
      onError: (err: Error) => setOutcome({ ok: false, title: "Couldn't Move Session", subtitle: err.message || 'Failed to execute session movement.' }),
    })
  }

  // Bulk Session Movement — intake-scoped (move-all takes no per-row target
  // list; the server decides eligibility itself), confirm → running →
  // results, all in one modal (BulkSessionMovementModal).
  const [bulkPhase, setBulkPhase] = useState<'confirm' | 'result' | null>(null)
  const [bulkMovementGuid, setBulkMovementGuid] = useState<string | null>(null)
  const moveAll = useMoveAllSessions()
  const { data: bulkStatus, isLoading: isBulkStatusLoading, isError: isBulkStatusError, error: bulkStatusError } = useBulkMovementStatus(bulkMovementGuid, bulkPhase === 'result')
  // A failed status check stops the polling but leaves the last result (often
  // still InProgress) cached — so an error must end the "running" state, or the
  // spinner never stops and the modal can't be closed.
  const isBulkRunning = moveAll.isPending || (bulkPhase === 'result' && !isBulkStatusError && (isBulkStatusLoading || bulkStatus?.status === 'InProgress'))

  // The run was started but its result couldn't be loaded: close the bulk modal
  // and say so once, instead of showing empty Moved/Skipped/Failed counts.
  useEffect(() => {
    if (bulkPhase !== 'result' || !isBulkStatusError) return
    setBulkPhase(null)
    setBulkMovementGuid(null)
    setOutcome({
      ok: false,
      title: "Couldn't Load Bulk Movement Result",
      subtitle: `The bulk movement was started, but its result couldn't be loaded${bulkStatusError?.message ? ` (${bulkStatusError.message})` : ''}. Check the sessions list before running it again.`,
    })
  }, [bulkPhase, isBulkStatusError, bulkStatusError])

  function openBulkConfirm() {
    if (!intakeGuid) { showToast('Select an Academic Session first.', 'warn'); return }
    setBulkMovementGuid(null)
    setBulkPhase('confirm')
  }

  function executeBulkMove() {
    moveAll.mutate(intakeGuid, {
      onSuccess: res => {
        setBulkMovementGuid(res.bulkMovementGuid)
        setBulkPhase('result')
      },
      onError: (err: Error) => {
        setBulkPhase(null)
        setOutcome({ ok: false, title: "Couldn't Start Bulk Movement", subtitle: err.message || 'Failed to start bulk session movement.' })
      },
    })
  }

  function closeBulk() {
    setBulkPhase(null)
    setBulkMovementGuid(null)
  }

  return (
    <>
      <div className="page active">
        <div className="pg-hdr">
          <div>
            <div className="pg-title">Session Movement</div>
            <div className="pg-sub">Move eligible students to the next semester, one session at a time or in bulk for the whole intake</div>
          </div>
          <PageHelpButton />
        </div>

        <div className="card mb-[18px]">
          <div className="card-hdr">
            <div className="card-title"><span className="ctitle-icon"><i className="lni lni-calendar"></i></span> Session Management</div>
          </div>
          <div className="g2">
            <div className="fg">
              <div className="lbl">Academic Session <span className="req">*</span></div>
              <SearchSelect
                options={intakes.map(i => ({ value: i.intakeGuid, label: `${i.description} (${i.intakeCode})` }))}
                value={intakeGuid}
                isLoading={isIntakesLoading}
                onChange={handleIntakeChange}
              />
              <FieldError msg={optionsLoadError('academic sessions', intakesFailed, intakesError)} />
            </div>
            <div className="fg">
              <div className="lbl">Campus</div>
              <SearchSelect
                placeholder="All Campuses"
                options={campuses.map(c => ({ value: c.campusGuid, label: c.campusName }))}
                value={campusGuid}
                isLoading={isCampusesLoading}
                onChange={handleCampusChange}
              />
              <FieldError msg={optionsLoadError('campuses', campusesFailed, campusesError)} />
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card-hdr">
            <div className="card-title"><span className="ctitle-icon"><i className="lni lni-reload"></i></span> Session Movement</div>
            {/* Bulk action — intake-scoped, no per-row selection: the server
                decides which sessions are eligible when the run executes. */}
            {permissions.execute && (
              <button className="btn btn-primary btn-sm" disabled={!intakeGuid} onClick={openBulkConfirm}>
                <i className="lni lni-reload"></i> Bulk Session Movement
              </button>
            )}
          </div>

          {!intakeGuid ? (
            <div className="text-g400 text-center" style={{ padding: 16, fontSize: 12.5 }}>Select an Academic Session to load sessions.</div>
          ) : (
            <>
              <ScrollTable filters={filters} onResetFilters={resetAllFilters}>
                <table>
                  <thead>
                    <tr>
                      {fth('intake', 'Admission Intake', columnOpts.intake)}
                      {fth('programme', 'Programme', columnOpts.programme)}
                      {fth('batch', 'Batch', columnOpts.batch)}
                      {fth('semester', 'Semester', columnOpts.semester)}
                      <th style={{ textAlign: 'left' }}>Remarks</th>
                      <th>Session Movement</th>
                    </tr>
                  </thead>
                  <tbody>
                    {showTableLoading
                      ? <TableLoadingState colSpan={999} title="Loading sessions…" subtitle="Fetching the latest sessions, just a moment." />
                      : isError
                        ? <EmptyState colSpan={999} title="Couldn't load sessions" subtitle={readableError(error) ?? 'Something went wrong fetching this list. Please try again.'} />
                        : filteredRows.length === 0
                          ? (
                            <EmptyState
                              colSpan={999}
                              title={hasFilters ? undefined : 'No sessions found'}
                              subtitle={hasFilters ? undefined : 'No sessions match this intake/campus.'}
                              hasFilters={hasFilters}
                              onClearFilters={resetAllFilters}
                            />
                          )
                          : null}
                    {!showTableLoading && !isError && rows.map(r => {
                      const blocked = blockedResults[r.sessionGuid]
                      const isChecking = checkingGuid === r.sessionGuid
                      const ineligible = r.movementEligibility?.isEligible === false
                      const reason = r.movementEligibility?.reason?.trim() || ''
                      return (
                        <tr key={r.sessionGuid}>
                          <td className="font-bold" style={{ textAlign: 'left' }}>{r.intakeText}</td>
                          <td>
                            {r.programName?.trim() || (r.programCode?.trim() ? null : <span className="text-g400">—</span>)}
                            {r.programCode?.trim() && <> <span className="text-g400">({r.programCode.trim()})</span></>}
                          </td>
                          <td className="font-mono">
                            {r.batchCodes?.filter(c => c?.trim()).map(c => c.trim()).join(', ') || <span className="text-g400">—</span>}
                          </td>
                          <td className="font-bold">{r.semesterCode}</td>
                          <td style={{ textAlign: 'left' }} className={ineligible ? 'text-clr-amber' : 'text-g400'}>
                            {reason || '—'}
                          </td>
                          <td>
                            {r.sessionMoved || blocked === 'AlreadyMoved' ? (
                              <span className="badge badge-blue" style={{ width: '100%', justifyContent: 'center', padding: '8px 10px', display: 'flex' }}>
                                <i className="lni lni-checkmark"></i>&nbsp;Session Movement Completed
                              </span>
                            ) : blocked ? (
                              <span
                                className={`badge ${blocked === 'ResultsNotPublished' ? 'badge-amber' : 'badge-grey'}`}
                                style={{ width: '100%', justifyContent: 'center', padding: '8px 10px', display: 'flex' }}
                              >
                                {RESULT_LABELS[blocked]}
                              </span>
                            ) : permissions.execute && (
                              <button
                                className="btn btn-primary btn-sm"
                                style={{ width: '100%', justifyContent: 'center', borderRadius: 999 }}
                                disabled={checkingGuid !== null || ineligible}
                                title={ineligible ? reason || 'Not eligible for session movement' : undefined}
                                onClick={() => handleMoveClick(r)}
                              >
                                <i className="lni lni-reload"></i> {isChecking ? 'Checking…' : 'Move Session'}
                              </button>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </ScrollTable>
              <Pagination page={page} totalPages={totalPages} totalCount={totalCount} itemLabel="sessions" onPageChange={setPage} />
            </>
          )}
        </div>
      </div>

      <ConfirmMovementModal
        isOpen={!!confirmTarget}
        onClose={closeConfirm}
        showToast={showToast}
        target={confirmTarget}
        onConfirm={executeSingleMove}
        isSubmitting={executeMove.isPending}
      />
      <BulkSessionMovementModal
        isOpen={bulkPhase !== null}
        onClose={closeBulk}
        showToast={showToast}
        intakeLabel={selectedIntakeLabel}
        phase={bulkPhase ?? 'confirm'}
        isRunning={isBulkRunning}
        result={(bulkStatus as BulkMovementStatusDto) ?? null}
        onConfirm={executeBulkMove}
      />
      <AdmissionIntakeReminderModal
        isOpen={reminderOpen}
        onClose={() => setReminderOpen(false)}
        showToast={showToast}
        nav={id => router.push('/academic/' + id)}
        academicIntake={currentIntake}
        admissionIntake={currentAdmissionIntake}
        sameIntake={!!currentIntake && !!currentAdmissionIntake && currentIntake.intakeGuid === currentAdmissionIntake.intakeGuid}
      />
      {outcome?.ok && (
        <SuccessPopupModal title={outcome.title} subtitle={outcome.subtitle} onClose={() => setOutcome(null)} />
      )}
      {outcome && !outcome.ok && (
        <div className="modal-overlay open" style={{ zIndex: 680 }}>
          <div className="modal" style={{ maxWidth: 420 }} role="dialog" aria-modal="true">
            <FailurePopup title={outcome.title} subtitle={outcome.subtitle} onClose={() => setOutcome(null)} />
          </div>
        </div>
      )}
      <Toast toast={toast} />
    </>
  )
}
