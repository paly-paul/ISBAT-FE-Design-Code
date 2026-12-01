'use client'

import { Suspense, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { EmptyState } from '@/components/EmptyState'
import { Pagination } from '@/components/Pagination'
import { ScrollTable } from '@/components/ScrollTable'
import { SearchSelect } from '@/components/SearchSelect'
import { StudentAvatar } from '@/components/StudentAvatar'
import { TableLoadingState } from '@/components/TableLoadingState'
import { TableSearch } from '@/components/TableSearch'
import { Toast } from '@/components/Toast'
import { useIntakesDropdown } from '@/hooks/academic/useIntakes'
import { useProgramDropdown } from '@/hooks/academic/useProgramMaster'
import { useSemestersForProgram } from '@/hooks/academic/useSemesters'
import {
  HallTicketScope,
  HallTicketScopeStudentDto,
  HallTicketTerm,
  useHallTicketScopeStudents,
  useHallTicketSearch,
  useIssueHallTicket,
} from '@/hooks/assessment/useHallTicket'
import { usePagePermissions, useRawPagePermissions } from '@/hooks/users/usePagePermissions'
import { getSemestersBySemCode } from '@/lib/api/academic/semester'
import { downloadBulkHallTicketPdf, downloadHallTicketPdf } from '@/lib/api/assessment/hallTicketIssue'
import { downloadBlob } from '@/lib/downloadBlob'
import { extractApiErrorMessage } from '@/lib/errorMessages'
import {
  CriterionPill,
  formatIntakeLabel,
  getCriterionSummary,
  HALL_TICKET_TERM_OPTIONS,
  matchesMissingFilter,
  MISSING_CRITERION_OPTIONS,
  resolveHallTicketPermissions,
  rowIncludesGuildAndNche,
  scopeHasGuildOrNche,
  studentInitials,
} from './_components/hallTicketShared'
import {
  SelectedHallTicketStudent,
  StudentClearanceModal,
} from './_components/StudentClearanceModal'
import { BulkIssueModal } from './_components/BulkIssueModal'

const PAGE_SIZE = 15

type KpiFilter = 'all' | 'Issued' | 'Eligible' | 'NotEligible'

function CriterionBadge({ pill }: { pill: CriterionPill }) {
  if (pill.state === 'ok') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11.5px] font-medium bg-green-50 text-green-700 border border-green-200 whitespace-nowrap">
        <i className="lni lni-checkmark text-[10px]" aria-hidden="true"></i>
        {pill.label}
      </span>
    )
  }
  if (pill.state === 'unknown') {
    return (
      <span
        title={pill.message || 'Could not verify'}
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11.5px] font-medium bg-amber-50 text-amber-800 border border-amber-200 whitespace-nowrap"
      >
        <i className="lni lni-question-circle text-[10px]" aria-hidden="true"></i>
        {pill.label}
      </span>
    )
  }
  return (
    <span
      title={pill.message || `${pill.label} not cleared`}
      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11.5px] font-medium bg-red-50 text-red-700 border border-red-200 whitespace-nowrap"
    >
      <i className="lni lni-close text-[10px]" aria-hidden="true"></i>
      {pill.label}
    </span>
  )
}

function StatusPill({ student }: { student: HallTicketScopeStudentDto }) {
  if (student.status === 'Issued') {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold bg-green-50 text-green-700 border border-green-200 whitespace-nowrap">
        Issued
      </span>
    )
  }
  if (student.eligibility === 'Eligible') {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200 whitespace-nowrap">
        Eligible
      </span>
    )
  }
  if (student.eligibility === 'Unknown') {
    return (
      <span
        title={student.reasons?.map(r => r.message).join(' · ') || 'Could not verify clearances'}
        className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold bg-slate-100 text-slate-700 border border-slate-300 whitespace-nowrap"
      >
        Could not verify
      </span>
    )
  }
  return (
    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 whitespace-nowrap">
      Not eligible
    </span>
  )
}

function HallTicketPageContent() {
  const urlSearchParams = useSearchParams()
  const initialTermParam = urlSearchParams.get('term')
  const initialQueryParam = urlSearchParams.get('q') ?? ''
  const initialSemCode = urlSearchParams.get('semCode')?.trim() ?? ''
  const initialProgramParam = urlSearchParams.get('program')?.trim().toLowerCase() ?? ''

  const permissions = usePagePermissions(undefined, { fallbackToFullAccess: false })
  const rawPermissions = useRawPagePermissions(undefined, { fallbackToFullAccess: false })
  const htPerms = useMemo(
    () => resolveHallTicketPermissions(permissions, rawPermissions),
    [permissions, rawPermissions],
  )
  const hasAnyAccess = htPerms.canViewIssue || htPerms.canViewPrintOne || htPerms.canViewPrintAll
  const isPrintAllOnly = !htPerms.canIssue && !htPerms.canPrintOne && htPerms.canPrintAll

  const [toast, setToast] = useState<{ msg: string; type: string } | null>(null)
  function showToast(msg: string, type = '') {
    setToast({ msg, type })
    setTimeout(() => setToast(null), 5000)
  }

  // ---- Top Scope Filters ---------------------------------------------------
  const { data: intakes = [], isLoading: intakesLoading } = useIntakesDropdown()
  const { data: programs = [], isLoading: programsLoading } = useProgramDropdown()
  const currentIntake = useMemo(() => intakes.find(i => i.currentIntake), [intakes])

  const [intakeOverrideGuid, setIntakeOverrideGuid] = useState('')
  const effectiveIntakeGuid = intakeOverrideGuid || currentIntake?.intakeGuid || intakes[0]?.intakeGuid || ''
  const selectedIntake = useMemo(
    () => intakes.find(i => i.intakeGuid === effectiveIntakeGuid),
    [intakes, effectiveIntakeGuid],
  )
  const intakeLabel = formatIntakeLabel(selectedIntake)

  const [programGuid, setProgramGuid] = useState('')
  const [semesterGuid, setSemesterGuid] = useState('')
  const [termOverride, setTermOverride] = useState(() =>
    initialTermParam === '1' || initialTermParam === '2' ? initialTermParam : '',
  )
  const [detectedAutoTerm, setDetectedAutoTerm] = useState<HallTicketTerm | null>(null)
  const termParam = termOverride ? (Number(termOverride) as HallTicketTerm) : undefined

  const { data: semesters = [], isLoading: semestersLoading } = useSemestersForProgram(programGuid || null, true)

  // ---- Toolbar Filters & Pagination ---------------------------------------
  const [kpiFilter, setKpiFilter] = useState<KpiFilter>('all')
  const [missingFilter, setMissingFilter] = useState('')
  const [searchInput, setSearchInput] = useState(initialQueryParam)
  const [debouncedSearch, setDebouncedSearch] = useState(() => initialQueryParam.trim())
  const [page, setPage] = useState(1)

  // ---- Modals & Action State ----------------------------------------------
  const [selectedStudent, setSelectedStudent] = useState<SelectedHallTicketStudent | null>(null)
  const [issuingGuid, setIssuingGuid] = useState<string | null>(null)
  const [printingGuid, setPrintingGuid] = useState<string | null>(null)
  const [printingBatch, setPrintingBatch] = useState(false)
  const [bulkModalOpen, setBulkModalOpen] = useState(false)

  // Deep-link support (?semCode=&program=).
  useEffect(() => {
    if (!initialSemCode || !initialProgramParam) return

    let cancelled = false
    getSemestersBySemCode(initialSemCode)
      .then(rows => {
        const match = rows.find(r => r.programName?.trim().toLowerCase() === initialProgramParam)
        if (match && !cancelled) {
          setProgramGuid(match.programGuid)
          setSemesterGuid(match.semesterGuid)
        }
      })
      .catch(() => {
        /* manual selection remains available if lookup fails */
      })
    return () => { cancelled = true }
  }, [initialSemCode, initialProgramParam])

  // Debounce cross-intake quick search when Programme + Semester are not scoped yet.
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchInput.trim()), 350)
    return () => clearTimeout(t)
  }, [searchInput])

  // ---- Scope Query (Unified GET /bulk?includeEligibility=true) -------------
  const scopeReady = Boolean(effectiveIntakeGuid && programGuid && semesterGuid)
  const scopeIncomplete = Boolean(programGuid && !semesterGuid)
  const activeScope: HallTicketScope | null = scopeReady
    ? { intakeGuid: effectiveIntakeGuid, term: termParam, programGuid, semesterGuid }
    : null

  const {
    data: scopeRows = [],
    isFetching: scopeFetching,
    isError: scopeError,
    error: scopeErr,
  } = useHallTicketScopeStudents(
    activeScope,
    null,
    { enabled: htPerms.canView && scopeReady, includeEligibility: true },
  )

  // Lightweight issued-only count strictly for Print-All-only roles before picking Programme/Semester.
  const {
    data: wholeIntakeIssuedRows = [],
    isFetching: wholeIntakePreviewLoading,
    isError: wholeIntakePreviewError,
  } = useHallTicketScopeStudents(
    effectiveIntakeGuid ? { intakeGuid: effectiveIntakeGuid, term: termParam } : null,
    'Issued',
    isPrintAllOnly && !scopeReady && Boolean(effectiveIntakeGuid),
  )

  // Intake-wide search fallback when user types in Search before selecting Programme + Semester.
  const quickSearchActive = htPerms.canView && !scopeReady && debouncedSearch.length > 0
  const {
    data: quickSearchRows = [],
    isFetching: quickSearching,
    isError: quickSearchError,
    error: quickSearchErr,
  } = useHallTicketSearch(
    quickSearchActive ? debouncedSearch : '',
    quickSearchActive ? effectiveIntakeGuid : null,
  )

  // ---- KPI & Filtered List Derivations ------------------------------------
  const hasGuildOrNcheInScope = useMemo(() => scopeHasGuildOrNche(scopeRows), [scopeRows])
  const anyRowShowsGuildNche = useMemo(
    () => scopeRows.some(r => rowIncludesGuildAndNche(r, termParam, detectedAutoTerm, hasGuildOrNcheInScope)),
    [scopeRows, termParam, detectedAutoTerm, hasGuildOrNcheInScope],
  )

  const kpiCounts = useMemo(() => {
    if (!scopeReady) return { all: 0, issued: 0, eligible: 0, notEligible: 0 }
    let issued = 0
    let eligible = 0
    let notEligible = 0
    for (const r of scopeRows) {
      if (r.status === 'Issued') issued += 1
      else if (r.eligibility === 'Eligible') eligible += 1
      else notEligible += 1
    }
    return { all: scopeRows.length, issued, eligible, notEligible }
  }, [scopeReady, scopeRows])

  const filteredScopeRows = useMemo(() => {
    if (!scopeReady) return []
    const needle = searchInput.trim().toLowerCase()
    return scopeRows.filter(r => {
      if (kpiFilter === 'Issued' && r.status !== 'Issued') return false
      if (kpiFilter === 'Eligible' && !(r.status === 'NotIssued' && r.eligibility === 'Eligible')) return false
      if (kpiFilter === 'NotEligible' && !(r.status === 'NotIssued' && r.eligibility !== 'Eligible')) return false
      if (missingFilter && !matchesMissingFilter(r, missingFilter)) return false
      if (needle) {
        const reg = (r.studentRegNo ?? '').toLowerCase()
        const name = (r.studentName ?? '').toLowerCase()
        const batch = (r.batchCode ?? '').toLowerCase()
        if (!reg.includes(needle) && !name.includes(needle) && !batch.includes(needle)) return false
      }
      return true
    })
  }, [scopeReady, scopeRows, kpiFilter, missingFilter, searchInput])

  // ---- Mutations -----------------------------------------------------------
  const issue = useIssueHallTicket()

  // ---- Options -------------------------------------------------------------
  const intakeOptions = useMemo(
    () => intakes.map(i => ({ value: i.intakeGuid, label: formatIntakeLabel(i) })),
    [intakes],
  )
  const programOptions = useMemo(
    () => programs.map(p => ({ value: p.programGuid, label: p.programName })),
    [programs],
  )
  const semesterOptions = useMemo(
    () => semesters.map(s => ({ value: s.semesterGuid, label: s.semName })),
    [semesters],
  )
  const termOptions = useMemo(() => {
    const autoLabel = detectedAutoTerm ? `Auto · Term ${detectedAutoTerm}` : 'Auto'
    return HALL_TICKET_TERM_OPTIONS.map(o => (o.value === '' ? { ...o, label: autoLabel } : o))
  }, [detectedAutoTerm])

  // ---- Handlers ------------------------------------------------------------
  function handleIntakeChange(guid: string) {
    setIntakeOverrideGuid(guid)
    setDetectedAutoTerm(null)
    setPage(1)
  }

  function handleProgramChange(guid: string) {
    setProgramGuid(guid)
    setSemesterGuid('')
    setPage(1)
  }

  function handleSemesterChange(guid: string) {
    setSemesterGuid(guid)
    setPage(1)
  }

  function handleTermChange(val: string) {
    setTermOverride(val)
    setPage(1)
  }

  function handleIssueOne(student: { studentGuid: string; studentName: string | null }, termLabel?: string) {
    if (!htPerms.canIssue || !effectiveIntakeGuid || issuingGuid) return
    setIssuingGuid(student.studentGuid)
    issue.reset()
    issue.mutate(
      { studentGuid: student.studentGuid, intakeGuid: effectiveIntakeGuid, term: termParam ?? null },
      {
        onSuccess: ({ alreadyIssued, message }) => {
          const who = student.studentName ?? 'the student'
          const termText = termLabel || (termOverride ? `Term ${termOverride}` : 'current term')
          showToast(
            message
              ? `${message} (${who})`
              : alreadyIssued
                ? `${who} already had a ${termText} hall ticket — issue date updated.`
                : `Hall ticket issued to ${who}.`,
            'ok',
          )
          if (selectedStudent?.studentGuid === student.studentGuid) {
            setSelectedStudent(null)
          }
        },
        onError: (e: unknown) => {
          showToast(extractApiErrorMessage(e, 'Could not issue the hall ticket.'), 'error')
        },
        onSettled: () => setIssuingGuid(null),
      },
    )
  }

  async function handlePrintOne(studentGuid: string, studentName: string | null) {
    if (!htPerms.canPrintOne || !effectiveIntakeGuid || printingGuid || printingBatch) return
    setPrintingGuid(studentGuid)
    try {
      const { blob, filename } = await downloadHallTicketPdf(studentGuid, effectiveIntakeGuid, termParam)
      downloadBlob(blob, filename)
      showToast(`Hall ticket downloaded for ${studentName ?? 'the student'}.`, 'ok')
    } catch (e: unknown) {
      showToast(extractApiErrorMessage(e, 'Could not generate the hall ticket.'), 'error')
    } finally {
      setPrintingGuid(null)
    }
  }

  async function handlePrintAll() {
    if (!htPerms.canPrintAll || !effectiveIntakeGuid || scopeIncomplete || printingBatch || printingGuid) return
    setPrintingBatch(true)
    try {
      const { blob, filename } = await downloadBulkHallTicketPdf({
        intakeGuid: effectiveIntakeGuid,
        term: termParam,
        programGuid: scopeReady ? programGuid : undefined,
        semesterGuid: scopeReady ? semesterGuid : undefined,
      })
      downloadBlob(blob, filename)
      const termText = termOverride ? `Term ${termOverride} ` : ''
      showToast(`Downloaded ${termText}hall tickets${scopeReady ? ' for this class' : ` for ${intakeLabel}`}.`, 'ok')
    } catch (e: unknown) {
      showToast(extractApiErrorMessage(e, 'Could not generate the hall tickets.'), 'error')
    } finally {
      setPrintingBatch(false)
    }
  }

  // ---- Active Table Dataset & Pagination ----------------------------------
  const showingQuickSearch = !scopeReady && debouncedSearch.length > 0
  const activeRowsCount = showingQuickSearch ? quickSearchRows.length : filteredScopeRows.length
  const totalPages = Math.max(1, Math.ceil(activeRowsCount / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const pagedScopeRows = filteredScopeRows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)
  const pagedQuickRows = quickSearchRows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)

  const colCount = 5
  const isTableLoading =
    (scopeReady && scopeFetching && scopeRows.length === 0)
    || (showingQuickSearch && quickSearching && quickSearchRows.length === 0)

  const hasActiveFilters = Boolean(kpiFilter !== 'all' || missingFilter || searchInput.trim())

  const printAllLabel = scopeReady
    ? `Print all (${kpiCounts.issued})`
    : isPrintAllOnly && !wholeIntakePreviewLoading && !wholeIntakePreviewError
      ? `Print all (${wholeIntakeIssuedRows.length})`
      : 'Print all'

  const printAllDisabled =
    !htPerms.canPrintAll
    || !effectiveIntakeGuid
    || printingBatch
    || printingGuid !== null
    || scopeIncomplete
    || (scopeReady ? (scopeFetching || kpiCounts.issued === 0) : (isPrintAllOnly && !wholeIntakePreviewError && wholeIntakeIssuedRows.length === 0))

  return (
    <>
      <div className="page active">
        <div className="pg-hdr items-center">
          <div>
            <div className="pg-title">Hall Ticket</div>
            <div className="pg-sub">Check exam clearances, issue hall tickets, and print one or all from a single list</div>
          </div>
          {htPerms.canIssue && (
            <button
              type="button"
              className="btn btn-primary shadow-xs"
              onClick={() => setBulkModalOpen(true)}
              disabled={!effectiveIntakeGuid}
            >
              <i className="lni lni-ticket"></i> Bulk Issue &amp; Status
            </button>
          )}
        </div>

        {!hasAnyAccess ? (
          <div className="card p-8 text-center">
            <div className="w-11 h-11 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3 text-lg">
              <i className="lni lni-lock" aria-hidden="true"></i>
            </div>
            <div className="text-sm font-medium text-slate-600">You do not have permission to view hall tickets.</div>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Top 4-column Scope Filter Card */}
            <div className="card mb-0">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="fg mb-0">
                  <label className="lbl">Academic Intake <span className="req">*</span></label>
                  <SearchSelect
                    placeholder="— Select Intake —"
                    options={intakeOptions}
                    value={effectiveIntakeGuid}
                    onChange={handleIntakeChange}
                    isLoading={intakesLoading}
                  />
                  {!intakesLoading && !currentIntake && (
                    <p className="text-clr-red mt-1" style={{ fontSize: 11.5 }}>
                      No current intake set in Intake Master.
                    </p>
                  )}
                </div>

                <div className="fg mb-0">
                  <label className="lbl">Programme <span className="req">*</span></label>
                  <SearchSelect
                    placeholder="— Select Programme —"
                    options={programOptions}
                    value={programGuid}
                    onChange={handleProgramChange}
                    isLoading={programsLoading}
                  />
                </div>

                <div className="fg mb-0">
                  <label className="lbl">Semester <span className="req">*</span></label>
                  <SearchSelect
                    placeholder={programGuid ? '— Select Semester —' : 'Pick a programme first'}
                    options={semesterOptions}
                    value={semesterGuid}
                    onChange={handleSemesterChange}
                    isLoading={semestersLoading}
                    disabled={!programGuid}
                  />
                </div>

                <div className="fg mb-0">
                  <label className="lbl">Term Override <span className="text-slate-400 font-normal text-xs">(Optional)</span></label>
                  <SearchSelect
                    placeholder="Auto"
                    options={termOptions}
                    value={termOverride}
                    onChange={handleTermChange}
                  />
                </div>
              </div>

              {!htPerms.canIssue && (
                <div className="warn-box mt-4 text-sm">
                  <i className="lni lni-lock mt-0.5"></i>
                  <span>
                    {htPerms.canPrintOne || htPerms.canPrintAll
                      ? 'Issuing hall tickets is disabled for your role — only printing / viewing permitted actions are shown.'
                      : 'You have view-only access — issuing and printing hall tickets require additional permission.'}
                  </span>
                </div>
              )}
            </div>

            {/* 4 Clickable Summary KPI Filter Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {(
                [
                  { id: 'all', label: 'All students', dotClass: 'bg-blue-600', count: kpiCounts.all },
                  { id: 'Issued', label: 'Issued', dotClass: 'bg-emerald-600', count: kpiCounts.issued },
                  { id: 'Eligible', label: 'Eligible · not issued', dotClass: 'bg-indigo-600', count: kpiCounts.eligible },
                  { id: 'NotEligible', label: 'Not eligible', dotClass: 'bg-amber-500', count: kpiCounts.notEligible },
                ] as const
              ).map(card => {
                const active = kpiFilter === card.id
                return (
                  <button
                    key={card.id}
                    type="button"
                    disabled={!scopeReady}
                    onClick={() => {
                      setKpiFilter(card.id)
                      if (card.id === 'Issued' || card.id === 'Eligible') setMissingFilter('')
                      setPage(1)
                    }}
                    className={`text-left bg-white rounded-xl px-5 py-4 transition-all ${active
                      ? 'border-2 border-blue-600 shadow-xs'
                      : 'border border-slate-200 hover:border-slate-300'
                      } ${!scopeReady ? 'opacity-75 cursor-default' : 'cursor-pointer'}`}
                  >
                    <div className="flex items-center gap-2 text-xs font-medium text-slate-500 mb-1.5">
                      <span className={`w-2 h-2 rounded-full ${card.dotClass} shrink-0`} aria-hidden="true"></span>
                      <span>{card.label}</span>
                    </div>
                    <div className="text-2xl font-bold text-slate-900 tabular-nums leading-tight">
                      {scopeReady && !scopeFetching ? card.count.toLocaleString() : '—'}
                    </div>
                  </button>
                )
              })}
            </div>

            {/* Unified Student's List Card */}
            <div className="card mb-0">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-4 border-b border-slate-100">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h2 className="text-[15px] font-bold text-slate-900 m-0">Student&apos;s List</h2>
                  {scopeReady && !scopeError && scopeRows.length > 0 && (
                    <span className="badge badge-green">
                      {kpiCounts.issued} issued of {kpiCounts.all}
                    </span>
                  )}
                  {showingQuickSearch && !quickSearching && quickSearchRows.length > 0 && (
                    <span className="badge badge-blue">
                      {quickSearchRows.length} match{quickSearchRows.length === 1 ? '' : 'es'}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium text-slate-500 whitespace-nowrap">Missing</span>
                    <SearchSelect
                      className="w-40 sm:w-44"
                      placeholder="Any criterion"
                      options={MISSING_CRITERION_OPTIONS}
                      value={missingFilter}
                      disabled={!scopeReady}
                      onChange={v => {
                        setMissingFilter(v)
                        if (v && (kpiFilter === 'Issued' || kpiFilter === 'Eligible')) {
                          setKpiFilter('NotEligible')
                        }
                        setPage(1)
                      }}
                    />
                  </div>

                  <TableSearch
                    className="w-full sm:w-56"
                    placeholder="Reg No. or name..."
                    value={searchInput}
                    disabled={!effectiveIntakeGuid}
                    onChange={v => {
                      setSearchInput(v)
                      setPage(1)
                    }}
                  />

                  {htPerms.canPrintAll && (
                    <button
                      type="button"
                      className="btn btn-primary shadow-xs"
                      onClick={handlePrintAll}
                      disabled={printAllDisabled}
                      title={scopeIncomplete ? 'Select a Semester or clear Programme for whole intake' : undefined}
                    >
                      <i className={`lni ${printingBatch ? 'lni-spinner-solid animate-spin' : 'lni-printer'}`}></i>{' '}
                      {printingBatch ? 'Generating PDF…' : printAllLabel}
                    </button>
                  )}
                </div>
              </div>

              <ScrollTable className="no-sticky-col">
                <table>
                  <thead>
                    {showingQuickSearch ? (
                      <tr>
                        <th>Student</th>
                        <th>Programme</th>
                        <th>Sem</th>
                        <th>Batch</th>
                        <th style={{ width: 150, textAlign: 'right' }}>Action</th>
                      </tr>
                    ) : (
                      <tr>
                        <th style={{ minWidth: 230 }}>Student</th>
                        <th style={{ minWidth: 115 }}>Batch</th>
                        <th style={{ minWidth: anyRowShowsGuildNche ? 440 : 310 }}>
                          {anyRowShowsGuildNche
                            ? 'Clearance · Fee · Coursework · Class Test · Guild · NCHE'
                            : 'Clearance · Fee · Coursework · Class Test'}
                        </th>
                        <th style={{ minWidth: 120 }}>Status</th>
                        <th style={{ minWidth: htPerms.canPrintOne && htPerms.canIssue ? 195 : 135, textAlign: 'right' }}>Action</th>
                      </tr>
                    )}
                  </thead>
                  <tbody>
                    {isTableLoading ? (
                      <TableLoadingState
                        colSpan={colCount}
                        title={showingQuickSearch ? 'Searching students…' : 'Loading students…'}
                        subtitle={showingQuickSearch ? 'Looking up matching students in this intake.' : 'Fetching students and exam clearance status.'}
                      />
                    ) : scopeReady && scopeError ? (
                      <tr>
                        <td colSpan={colCount} className="text-center" style={{ padding: 28 }}>
                          <div className="inline-flex flex-col items-center gap-2 text-clr-red text-sm">
                            <div className="flex items-center gap-2 font-medium">
                              <i className="lni lni-warning"></i>
                              {(scopeErr as Error)?.message || "Couldn't load students. Please try again."}
                            </div>
                            {scopeErr instanceof Error && /Could not determine the hall ticket term/i.test(scopeErr.message) && (
                              <div className="flex items-center gap-2 mt-1">
                                <span className="text-xs text-slate-600">Pick a term override:</span>
                                <button type="button" className="btn btn-sm btn-primary" onClick={() => handleTermChange('1')}>Term 1</button>
                                <button type="button" className="btn btn-sm btn-primary" onClick={() => handleTermChange('2')}>Term 2</button>
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    ) : showingQuickSearch && quickSearchError ? (
                      <tr>
                        <td colSpan={colCount} className="text-clr-red text-center" style={{ padding: 28 }}>
                          <i className="lni lni-warning"></i> {(quickSearchErr as Error)?.message || "Couldn't search students. Please try again."}
                        </td>
                      </tr>
                    ) : !scopeReady && !showingQuickSearch ? (
                      <EmptyState
                        colSpan={colCount}
                        title={scopeIncomplete ? 'Select a Semester' : 'Select Programme & Semester'}
                        subtitle={
                          scopeIncomplete
                            ? 'Choose a Semester above to load students and clearances for this programme.'
                            : 'Choose Academic Intake, Programme, and Semester above — or search by Reg No. or name.'
                        }
                      />
                    ) : activeRowsCount === 0 ? (
                      <EmptyState
                        colSpan={colCount}
                        hasFilters={hasActiveFilters}
                        title={showingQuickSearch ? `No students match "${debouncedSearch}"` : undefined}
                        subtitle={
                          showingQuickSearch
                            ? 'No registered student of this intake matches your search.'
                            : !hasActiveFilters
                              ? 'No eligible or issued hall ticket candidates were found for this scope.'
                              : undefined
                        }
                        onClearFilters={
                          hasActiveFilters
                            ? () => {
                              setKpiFilter('all')
                              setMissingFilter('')
                              setSearchInput('')
                              setDebouncedSearch('')
                              setPage(1)
                            }
                            : undefined
                        }
                      />
                    ) : showingQuickSearch ? (
                      pagedQuickRows.map(s => (
                        <tr
                          key={s.studentGuid}
                          onClick={() => setSelectedStudent(s)}
                          className="cursor-pointer hover:bg-blue-50/50 transition-colors"
                        >
                          <td>
                            <div className="flex items-center gap-3 text-left">
                              <StudentAvatar
                                photoUrl={null}
                                initials={studentInitials(s.studentName)}
                                className="w-8 h-8 rounded-full bg-blue-50 border border-blue-100 text-blue-700 text-xs font-bold flex items-center justify-center shrink-0"
                              />
                              <div className="min-w-0">
                                <div className="font-semibold text-slate-900 truncate">{s.studentName ?? '—'}</div>
                                <div className="text-xs font-mono text-blue-600">{s.studentRegNo ?? '—'}</div>
                              </div>
                            </div>
                          </td>
                          <td className="text-slate-700">{s.programName || '—'}</td>
                          <td>
                            {s.semCode ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-xs font-semibold">
                                {s.semCode}
                              </span>
                            ) : '—'}
                          </td>
                          <td className="font-mono text-xs text-slate-600">{s.batchCode || '—'}</td>
                          <td style={{ textAlign: 'right' }}>
                            <span className="text-xs font-medium text-blue-600">Inspect clearances →</span>
                          </td>
                        </tr>
                      ))
                    ) : (
                      pagedScopeRows.map(r => {
                        const includeGuildNche = rowIncludesGuildAndNche(r, termParam, detectedAutoTerm, hasGuildOrNcheInScope)
                        const summary = getCriterionSummary(r, includeGuildNche)
                        const isIssued = r.status === 'Issued'
                        const isEligible = r.status === 'NotIssued' && r.eligibility === 'Eligible'
                        return (
                          <tr
                            key={r.studentGuid}
                            onClick={() => setSelectedStudent(r)}
                            className="cursor-pointer transition-colors hover:bg-blue-50/50"
                          >
                            <td>
                              <div className="flex items-center gap-3 text-left">
                                <StudentAvatar
                                  photoUrl={null}
                                  initials={studentInitials(r.studentName)}
                                  className="w-8 h-8 rounded-full bg-blue-50 border border-blue-100 text-blue-700 text-xs font-bold flex items-center justify-center shrink-0"
                                />
                                <div className="min-w-0">
                                  <div className="font-semibold text-slate-900 truncate">{r.studentName ?? '—'}</div>
                                  <div className="text-xs font-mono text-blue-600">{r.studentRegNo ?? '—'}</div>
                                </div>
                              </div>
                            </td>

                            <td className="font-mono text-xs text-slate-700 whitespace-nowrap">{r.batchCode || '—'}</td>

                            <td>
                              <div className="flex items-center flex-wrap gap-1.5">
                                {summary.pills.map(pill => (
                                  <CriterionBadge key={pill.key} pill={pill} />
                                ))}
                                {summary.isExamOver && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11.5px] font-medium bg-red-50 text-red-700 border border-red-200 whitespace-nowrap">
                                    <i className="lni lni-timer text-[10px]" aria-hidden="true"></i>
                                    Exam over
                                  </span>
                                )}
                                {summary.extraReasons.map((extra, idx) => (
                                  <span
                                    key={extra.code || idx}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11.5px] font-medium bg-amber-50 text-amber-800 border border-amber-200 whitespace-nowrap"
                                  >
                                    {extra.message}
                                  </span>
                                ))}
                                <span className="text-xs font-mono text-slate-500 ml-1 tabular-nums">
                                  {summary.passedCount}/{summary.totalCount}
                                </span>
                              </div>
                            </td>

                            <td>
                              <StatusPill student={r} />
                            </td>

                            <td style={{ textAlign: 'right' }} onClick={e => e.stopPropagation()}>
                              <div className="inline-flex items-center justify-end gap-2 whitespace-nowrap">
                                {isIssued ? (
                                  !htPerms.canPrintOne && (
                                    <span className="text-xs text-slate-500">Ticket issued</span>
                                  )
                                ) : isEligible ? (
                                  htPerms.canIssue ? (
                                    <button
                                      type="button"
                                      className="btn btn-primary btn-sm"
                                      onClick={() => handleIssueOne(r)}
                                      disabled={issuingGuid !== null || summary.isExamOver}
                                    >
                                      <i className={`lni ${issuingGuid === r.studentGuid ? 'lni-spinner-solid animate-spin' : 'lni-ticket'}`}></i>{' '}
                                      {issuingGuid === r.studentGuid ? 'Issuing…' : 'Issue ticket'}
                                    </button>
                                  ) : (
                                    !htPerms.canPrintOne && (
                                      <span className="text-xs text-indigo-700 font-medium">Ready to issue</span>
                                    )
                                  )
                                ) : r.eligibility === 'Unknown' ? (
                                  <button
                                    type="button"
                                    className="text-xs font-medium text-amber-700 hover:underline"
                                    onClick={() => setSelectedStudent(r)}
                                  >
                                    Inspect error
                                  </button>
                                ) : !htPerms.canPrintOne ? (
                                  <span className="text-xs text-slate-400">—</span>
                                ) : null}

                                {htPerms.canPrintOne && (
                                  <span
                                    className="inline-block"
                                    title={
                                      summary.isExamOver
                                        ? 'Exam is over — hall ticket cannot be printed'
                                        : !isIssued
                                          ? 'No hall ticket issued yet — issue it first'
                                          : undefined
                                    }
                                  >
                                    <button
                                      type="button"
                                      className="btn btn-neu btn-sm"
                                      onClick={() => handlePrintOne(r.studentGuid, r.studentName)}
                                      disabled={!isIssued || printingGuid !== null || printingBatch || summary.isExamOver}
                                    >
                                      <i className={`lni ${printingGuid === r.studentGuid ? 'lni-spinner-solid animate-spin' : 'lni-printer'}`}></i>{' '}
                                      {printingGuid === r.studentGuid ? 'Printing…' : 'Print'}
                                    </button>
                                  </span>
                                )}
                              </div>
                            </td>
                          </tr>
                        )
                      })
                    )}
                  </tbody>
                </table>
              </ScrollTable>

              {activeRowsCount > PAGE_SIZE && (
                <Pagination
                  page={safePage}
                  totalPages={totalPages}
                  totalCount={activeRowsCount}
                  itemLabel="students"
                  onPageChange={setPage}
                />
              )}
            </div>
          </div>
        )}
      </div>

      <StudentClearanceModal
        student={selectedStudent}
        intakeGuid={effectiveIntakeGuid}
        termOverride={termOverride}
        canView={htPerms.canView}
        canIssue={htPerms.canIssue}
        canPrintOne={htPerms.canPrintOne}
        issuing={issuingGuid !== null && issuingGuid === selectedStudent?.studentGuid}
        printing={printingGuid !== null && printingGuid === selectedStudent?.studentGuid}
        issueErrorMessage={issue.isError ? extractApiErrorMessage(issue.error, 'Could not issue the hall ticket.') : null}
        onClose={() => setSelectedStudent(null)}
        onIssue={handleIssueOne}
        onPrint={handlePrintOne}
        onOverrideTerm={t => handleTermChange(t)}
        onDetectedAutoTerm={t => setDetectedAutoTerm(t)}
      />

      {bulkModalOpen && htPerms.canIssue && (
        <BulkIssueModal
          canIssue={htPerms.canIssue}
          intakeGuid={effectiveIntakeGuid}
          intakeLabel={intakeLabel}
          initialTermOverride={termOverride}
          onClose={() => setBulkModalOpen(false)}
          showToast={showToast}
        />
      )}

      <Toast toast={toast} />
    </>
  )
}

export default function HallTicketPage() {
  return (
    <Suspense fallback={<div className="page active"><div className="card p-8 text-center text-sm text-slate-500">Loading Hall Ticket…</div></div>}>
      <HallTicketPageContent />
    </Suspense>
  )
}
