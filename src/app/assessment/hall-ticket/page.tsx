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
import { SuccessPopupModal } from '@/components/modals/shared/SuccessPopup'
import { FailurePopupModal } from '@/components/modals/shared/FailurePopup'
import { useIntakesDropdown } from '@/hooks/academic/useIntakes'
import { useProgramDropdown } from '@/hooks/academic/useProgramMaster'
import { useSemestersForProgram } from '@/hooks/academic/useSemesters'
import {
  BulkIssueResponseDto,
  HallTicketScope,
  HallTicketScopeStudentDto,
  HallTicketTerm,
  useBulkIssueHallTickets,
  useHallTicketScopeStudents,
  useIssueHallTicket,
} from '@/hooks/assessment/useHallTicket'
import { usePagePermissions, useRawPagePermissions } from '@/hooks/users/usePagePermissions'
import { getSemestersBySemCode } from '@/lib/api/academic/semester'
import {
  downloadBulkHallTicketPdf,
  downloadHallTicketPdf,
  downloadSelectedHallTicketsPdf,
} from '@/lib/api/assessment/hallTicketIssue'
import { downloadBlob } from '@/lib/downloadBlob'
import { extractApiErrorMessage } from '@/lib/errorMessages'
import { codeName } from '@/lib/codeName'
import {
  CriterionPill,
  formatIntakeLabel,
  getCriterionSummary,
  HALL_TICKET_TERM_OPTIONS,
  isStudentExamOver,
  matchesMissingFilter,
  MISSING_CRITERION_OPTIONS,
  resolveHallTicketPermissions,
  rowShowsGuildAndNche,
  studentInitials,
} from './_components/hallTicketShared'
import {
  SelectedHallTicketStudent,
  StudentClearanceModal,
} from './_components/StudentClearanceModal'
import { PageHelpButton } from '@/components/HelpPanel'

const PAGE_SIZE = 15

type KpiFilter = 'all' | 'Issued' | 'Eligible' | 'NotEligible'

function isSelectableForPrint(student: HallTicketScopeStudentDto): boolean {
  return student.status === 'Issued' && !isStudentExamOver(student)
}

function CriterionBadge({ pill }: { pill: CriterionPill }) {
  if (pill.state === 'Cleared') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11.5px] font-medium bg-green-50 text-green-700 border border-green-200 whitespace-nowrap">
        <i className="lni lni-checkmark text-[10px]" aria-hidden="true"></i>
        {pill.label}
      </span>
    )
  }
  if (pill.state === 'NotApplicable') {
    return (
      <span
        title={`${pill.label}: Not applicable`}
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11.5px] font-medium bg-slate-50 text-slate-500 border border-dashed border-slate-300 whitespace-nowrap"
      >
        <span aria-hidden="true">—</span>
        {pill.label}
      </span>
    )
  }
  return (
    <span
      title={pill.reasonText || `${pill.label} not cleared`}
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
  if (student.eligibility === 'Eligible' && !isStudentExamOver(student)) {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200 whitespace-nowrap">
        Eligible
      </span>
    )
  }
  return (
    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 whitespace-nowrap">
      Not eligible
    </span>
  )
}

function BulkIssueResultPanel({
  result,
  onDismiss,
}: {
  result: BulkIssueResponseDto
  onDismiss: () => void
}) {
  return (
    <div className="info-box mb-4 justify-between items-start gap-3">
      <div className="flex items-start gap-2.5">
        <i className="lni lni-checkmark-circle mt-0.5" style={{ color: 'var(--b700)', fontSize: 16, flexShrink: 0 }}></i>
        <div className="text-[12.5px] leading-relaxed">
          <div className="font-semibold text-slate-900 mb-0.5">
            Bulk issue completed ({result.totalConsidered} evaluated)
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-700">
            <span><strong style={{ color: 'var(--green)' }}>{result.issued}</strong> issued</span>
            <span><strong>{result.alreadyIssued}</strong> already issued</span>
            <span><strong style={{ color: 'var(--amber)' }}>{result.ineligible}</strong> ineligible</span>
            <span><strong style={{ color: 'var(--purple)' }}>{result.examOver ?? 0}</strong> exam over</span>
            <span><strong style={{ color: 'var(--red)' }}>{result.failed}</strong> failed</span>
          </div>
        </div>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        className="text-slate-400 hover:text-slate-700 text-sm leading-none p-1"
        aria-label="Dismiss result summary"
      >
        <i className="lni lni-close"></i>
      </button>
    </div>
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

  const [successPopup, setSuccessPopup] = useState<{ title: string; subtitle?: string } | null>(null)
  const [failurePopup, setFailurePopup] = useState<{ title: string; subtitle?: string } | null>(null)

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
  const isNonCurrentIntake = Boolean(selectedIntake && !selectedIntake.currentIntake)

  const [programGuid, setProgramGuid] = useState('')
  const [semesterGuid, setSemesterGuid] = useState('')
  const [termOverride, setTermOverride] = useState(() =>
    initialTermParam === '1' || initialTermParam === '2' ? initialTermParam : '',
  )
  const termParam = termOverride ? (Number(termOverride) as HallTicketTerm) : undefined

  const { data: semesters = [], isLoading: semestersLoading } = useSemestersForProgram(programGuid || null, true)

  // ---- Toolbar Filters, Selection & Pagination ----------------------------
  const [kpiFilter, setKpiFilter] = useState<KpiFilter>('all')
  const [notIssuedOnly, setNotIssuedOnly] = useState(() => urlSearchParams.get('status') === 'not-issued')
  const [missingFilter, setMissingFilter] = useState('')
  const [searchInput, setSearchInput] = useState(initialQueryParam)
  const [page, setPage] = useState(1)
  const [selectedGuids, setSelectedGuids] = useState<Set<string>>(() => new Set())

  // ---- Modals & Action State ----------------------------------------------
  const [selectedStudent, setSelectedStudent] = useState<SelectedHallTicketStudent | null>(null)
  const [issuingGuid, setIssuingGuid] = useState<string | null>(null)
  const [printingGuid, setPrintingGuid] = useState<string | null>(null)
  const [printingBatch, setPrintingBatch] = useState(false)
  const [printingSelected, setPrintingSelected] = useState(false)
  const [confirmIssueAllOpen, setConfirmIssueAllOpen] = useState(false)
  const [bulkResult, setBulkResult] = useState<BulkIssueResponseDto | null>(null)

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

  // ---- KPI & Filtered List Derivations ------------------------------------
  const anyRowShowsGuildNche = useMemo(
    () => scopeRows.some(rowShowsGuildAndNche),
    [scopeRows],
  )

  const kpiCounts = useMemo(() => {
    if (!scopeReady) return { all: 0, issued: 0, eligible: 0, notEligible: 0 }
    let issued = 0
    let eligible = 0
    let notEligible = 0
    for (const r of scopeRows) {
      if (r.status === 'Issued') issued += 1
      else if (r.eligibility === 'Eligible' && !isStudentExamOver(r)) eligible += 1
      else notEligible += 1
    }
    return { all: scopeRows.length, issued, eligible, notEligible }
  }, [scopeReady, scopeRows])

  const filteredScopeRows = useMemo(() => {
    if (!scopeReady) return []
    const needle = searchInput.trim().toLowerCase()
    return scopeRows.filter(r => {
      const examOver = isStudentExamOver(r)
      if (notIssuedOnly && r.status === 'Issued') return false
      if (kpiFilter === 'Issued' && r.status !== 'Issued') return false
      if (kpiFilter === 'Eligible' && !(r.status === 'NotIssued' && r.eligibility === 'Eligible' && !examOver)) return false
      if (kpiFilter === 'NotEligible' && !(r.status === 'NotIssued' && (r.eligibility !== 'Eligible' || examOver))) return false
      if (missingFilter && !matchesMissingFilter(r, missingFilter)) return false
      if (needle) {
        const reg = (r.studentRegNo ?? '').toLowerCase()
        const name = (r.studentName ?? '').toLowerCase()
        const batch = (r.batchCode ?? '').toLowerCase()
        if (!reg.includes(needle) && !name.includes(needle) && !batch.includes(needle)) return false
      }
      return true
    })
  }, [scopeReady, scopeRows, notIssuedOnly, kpiFilter, missingFilter, searchInput])

  // Intersect selection with currently printable rows so stale/exam-over rows are never posted.
  const printableGuidSet = useMemo(() => {
    const next = new Set<string>()
    for (const r of scopeRows) {
      if (isSelectableForPrint(r)) next.add(r.studentGuid)
    }
    return next
  }, [scopeRows])

  const validSelectedGuids = useMemo(() => {
    const list: string[] = []
    for (const guid of selectedGuids) {
      if (printableGuidSet.has(guid)) list.push(guid)
    }
    return list
  }, [selectedGuids, printableGuidSet])

  const validSelectedSet = useMemo(() => new Set(validSelectedGuids), [validSelectedGuids])

  const selectableFilteredGuids = useMemo(
    () => filteredScopeRows.filter(isSelectableForPrint).map(r => r.studentGuid),
    [filteredScopeRows],
  )
  const selectedInFilteredCount = useMemo(
    () => selectableFilteredGuids.filter(g => validSelectedSet.has(g)).length,
    [selectableFilteredGuids, validSelectedSet],
  )
  const allFilteredPrintableSelected =
    selectableFilteredGuids.length > 0 && selectedInFilteredCount === selectableFilteredGuids.length
  const someFilteredPrintableSelected =
    selectedInFilteredCount > 0 && selectedInFilteredCount < selectableFilteredGuids.length

  // ---- Mutations -----------------------------------------------------------
  const issue = useIssueHallTicket()
  const bulkIssue = useBulkIssueHallTickets()

  // ---- Options -------------------------------------------------------------
  const intakeOptions = useMemo(
    () => intakes.map(i => ({
      value: i.intakeGuid,
      label: i.currentIntake ? `${formatIntakeLabel(i)} · Current` : formatIntakeLabel(i),
    })),
    [intakes],
  )
  const programOptions = useMemo(
    () => programs.map(p => ({ value: p.programGuid, label: codeName(p.programCode, p.programName) })),
    [programs],
  )
  const semesterOptions = useMemo(
    () => semesters.map(s => ({ value: s.semesterGuid, label: s.semName })),
    [semesters],
  )
  const selectedProgramName = useMemo(
    () => programs.find(p => p.programGuid === programGuid)?.programName ?? '',
    [programs, programGuid],
  )
  const selectedSemesterName = useMemo(
    () => semesters.find(s => s.semesterGuid === semesterGuid)?.semName ?? '',
    [semesters, semesterGuid],
  )

  // ---- Handlers ------------------------------------------------------------
  function resetScopeContext() {
    setPage(1)
    setSelectedGuids(new Set())
    setBulkResult(null)
  }

  function handleIntakeChange(guid: string) {
    setIntakeOverrideGuid(guid)
    resetScopeContext()
  }

  function handleProgramChange(guid: string) {
    setProgramGuid(guid)
    setSemesterGuid('')
    resetScopeContext()
  }

  function handleSemesterChange(guid: string) {
    setSemesterGuid(guid)
    resetScopeContext()
  }

  function handleTermChange(val: string) {
    setTermOverride(val)
    resetScopeContext()
  }

  function toggleRowSelection(guid: string) {
    setSelectedGuids(prev => {
      const next = new Set(prev)
      if (next.has(guid)) next.delete(guid)
      else next.add(guid)
      return next
    })
  }

  function toggleSelectAllFiltered() {
    if (selectableFilteredGuids.length === 0) return
    setSelectedGuids(prev => {
      const next = new Set(prev)
      if (allFilteredPrintableSelected) {
        for (const guid of selectableFilteredGuids) next.delete(guid)
      } else {
        for (const guid of selectableFilteredGuids) next.add(guid)
      }
      return next
    })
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
          setSuccessPopup({
            title: alreadyIssued ? 'Hall Ticket Updated' : 'Hall Ticket Issued',
            subtitle: message
              ? `${message} (${who})`
              : alreadyIssued
                ? `${who} already had a ${termText} hall ticket — issue date updated.`
                : `Hall ticket issued to ${who}.`,
          })
          if (selectedStudent?.studentGuid === student.studentGuid) {
            setSelectedStudent(null)
          }
        },
        onError: (e: unknown) => {
          setFailurePopup({
            title: 'Issue Failed',
            subtitle: extractApiErrorMessage(e, 'Could not issue the hall ticket.'),
          })
        },
        onSettled: () => setIssuingGuid(null),
      },
    )
  }

  function handleConfirmIssueAll() {
    if (!htPerms.canIssue || !activeScope || bulkIssue.isPending) return
    setConfirmIssueAllOpen(false)
    bulkIssue.mutate(activeScope, {
      onSuccess: res => {
        setBulkResult(res)
        setPage(1)
        setSuccessPopup({
          title: 'Hall Tickets Issued',
          subtitle: `Issued ${res.issued} hall ticket${res.issued === 1 ? '' : 's'}.`,
        })
      },
      onError: (e: unknown) => {
        setFailurePopup({
          title: 'Bulk Issue Failed',
          subtitle: extractApiErrorMessage(e, 'Could not issue hall tickets.'),
        })
      },
    })
  }

  async function handlePrintOne(studentGuid: string, studentName: string | null) {
    if (!htPerms.canPrintOne || !effectiveIntakeGuid || printingGuid || printingBatch || printingSelected) return
    setPrintingGuid(studentGuid)
    try {
      const { blob, filename } = await downloadHallTicketPdf(studentGuid, effectiveIntakeGuid, termParam)
      downloadBlob(blob, filename)
      setSuccessPopup({
        title: 'Hall Ticket Downloaded',
        subtitle: `Hall ticket downloaded for ${studentName ?? 'the student'}.`,
      })
    } catch (e: unknown) {
      setFailurePopup({
        title: 'Download Failed',
        subtitle: extractApiErrorMessage(e, 'Could not generate the hall ticket.'),
      })
    } finally {
      setPrintingGuid(null)
    }
  }

  async function handlePrintSelected() {
    if (!htPerms.canPrintOne || !effectiveIntakeGuid || printingSelected || printingBatch || printingGuid) return
    if (validSelectedGuids.length === 0) {
      setFailurePopup({
        title: 'Selection Required',
        subtitle: 'Select at least one issued student.',
      })
      return
    }
    setPrintingSelected(true)
    try {
      const { blob, filename } = await downloadSelectedHallTicketsPdf({
        intakeGuid: effectiveIntakeGuid,
        term: termParam ?? null,
        programGuid: programGuid || null,
        semesterGuid: semesterGuid || null,
        studentGuids: validSelectedGuids,
      })
      downloadBlob(blob, filename)
      setSuccessPopup({
        title: 'Hall Tickets Downloaded',
        subtitle: `Downloaded hall ticket${validSelectedGuids.length === 1 ? '' : 's'} for ${validSelectedGuids.length} selected student${validSelectedGuids.length === 1 ? '' : 's'}.`,
      })
    } catch (e: unknown) {
      setFailurePopup({
        title: 'Download Failed',
        subtitle: extractApiErrorMessage(e, 'Could not generate hall tickets for selected students.'),
      })
    } finally {
      setPrintingSelected(false)
    }
  }

  async function handlePrintAll() {
    if (!htPerms.canPrintAll || !effectiveIntakeGuid || scopeIncomplete || printingBatch || printingSelected || printingGuid) return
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
      setSuccessPopup({
        title: 'Hall Tickets Downloaded',
        subtitle: `Downloaded ${termText}hall tickets${scopeReady ? ' for this class' : ` for ${intakeLabel}`}.`,
      })
    } catch (e: unknown) {
      setFailurePopup({
        title: 'Download Failed',
        subtitle: extractApiErrorMessage(e, 'Could not generate the hall tickets.'),
      })
    } finally {
      setPrintingBatch(false)
    }
  }

  // ---- Active Table Dataset & Pagination ----------------------------------
  const showCheckboxCol = htPerms.canPrintOne && scopeReady
  const colCount = showCheckboxCol ? 6 : 5

  const activeRowsCount = filteredScopeRows.length
  const totalPages = Math.max(1, Math.ceil(activeRowsCount / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const pagedScopeRows = filteredScopeRows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)

  const isTableLoading = scopeReady && scopeFetching && scopeRows.length === 0
  const hasActiveFilters = Boolean(kpiFilter !== 'all' || missingFilter || searchInput.trim())
  const anyBulkBusy = printingBatch || printingSelected || printingGuid !== null || bulkIssue.isPending

  const printAllLabel = scopeReady
    ? `Print all issued (${kpiCounts.issued})`
    : isPrintAllOnly && !wholeIntakePreviewLoading && !wholeIntakePreviewError
      ? `Print all issued (${wholeIntakeIssuedRows.length})`
      : 'Print all issued'

  const printAllDisabled =
    !htPerms.canPrintAll
    || !effectiveIntakeGuid
    || anyBulkBusy
    || scopeIncomplete
    || (scopeReady
      ? (scopeFetching || kpiCounts.issued === 0)
      : (!isPrintAllOnly || wholeIntakePreviewLoading || wholeIntakePreviewError || wholeIntakeIssuedRows.length === 0))

  const issueAllDisabled =
    !scopeReady
    || scopeFetching
    || kpiCounts.eligible === 0
    || anyBulkBusy
    || issuingGuid !== null

  return (
    <>
      <div className="page active">
        <div className="pg-hdr items-center">
          <div>
            <div className="pg-title">Hall Ticket</div>
            <div className="pg-sub">Check exam clearances, issue hall tickets, and print selected or all issued from a single list</div>
          </div>
          <PageHelpButton />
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
                    options={HALL_TICKET_TERM_OPTIONS}
                    value={termOverride}
                    onChange={handleTermChange}
                  />
                </div>
              </div>

              {isNonCurrentIntake && (
                <div className="warn-box mt-4 text-sm">
                  <i className="lni lni-warning mt-0.5"></i>
                  <span>
                    Selected intake is not marked as current. Hall tickets can only be viewed and issued for a current intake.
                  </span>
                </div>
              )}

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
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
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
                      setNotIssuedOnly(false)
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
                  {notIssuedOnly && (
                    <span className="badge badge-amber">
                      Not issued only
                      <button
                        type="button"
                        onClick={() => { setNotIssuedOnly(false); setPage(1) }}
                        className="ml-1.5 underline font-normal hover:text-amber-950"
                      >
                        Clear
                      </button>
                    </span>
                  )}
                  {validSelectedGuids.length > 0 && (
                    <span className="badge badge-blue">
                      {validSelectedGuids.length} selected
                      <button
                        type="button"
                        onClick={() => setSelectedGuids(new Set())}
                        className="ml-1.5 underline font-normal hover:text-blue-900"
                      >
                        Clear
                      </button>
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
                        if (v === 'EXAM_OVER') {
                          if (kpiFilter === 'Eligible') setKpiFilter('all')
                        } else if (v && (kpiFilter === 'Issued' || kpiFilter === 'Eligible')) {
                          setKpiFilter('NotEligible')
                        }
                        setPage(1)
                      }}
                    />
                  </div>

                  <TableSearch
                    className="w-full sm:w-52"
                    placeholder="Reg No., name or batch..."
                    value={searchInput}
                    disabled={!scopeReady}
                    onChange={v => {
                      setSearchInput(v)
                      setPage(1)
                    }}
                  />

                  {htPerms.canIssue && (
                    <button
                      type="button"
                      className="btn btn-primary shadow-xs"
                      onClick={() => setConfirmIssueAllOpen(true)}
                      disabled={issueAllDisabled}
                      title={!scopeReady ? 'Select Programme and Semester first' : 'Issue hall tickets to every eligible student in this class'}
                    >
                      <i className={`lni ${bulkIssue.isPending ? 'lni-spinner-solid animate-spin' : 'lni-ticket'}`}></i>{' '}
                      {bulkIssue.isPending
                        ? 'Issuing…'
                        : scopeReady
                          ? `Issue all eligible (${kpiCounts.eligible})`
                          : 'Issue all eligible'}
                    </button>
                  )}

                  {htPerms.canPrintOne && (
                    <button
                      type="button"
                      className="btn btn-neu shadow-xs"
                      onClick={handlePrintSelected}
                      disabled={!scopeReady || validSelectedGuids.length === 0 || anyBulkBusy}
                      title="Download a combined PDF for the selected issued students"
                    >
                      <i className={`lni ${printingSelected ? 'lni-spinner-solid animate-spin' : 'lni-printer'}`}></i>{' '}
                      {printingSelected ? 'Generating PDF…' : `Print selected (${validSelectedGuids.length})`}
                    </button>
                  )}

                  {htPerms.canPrintAll && (
                    <button
                      type="button"
                      className="btn btn-primary shadow-xs"
                      onClick={handlePrintAll}
                      disabled={printAllDisabled}
                      title={
                        scopeIncomplete
                          ? 'Select a Semester or clear Programme for whole intake'
                          : !scopeReady && !isPrintAllOnly
                            ? 'Select Programme and Semester first'
                            : 'Prints all issued hall tickets for the entire Programme + Semester scope (ignores search and table filters)'
                      }
                    >
                      <i className={`lni ${printingBatch ? 'lni-spinner-solid animate-spin' : 'lni-printer'}`}></i>{' '}
                      {printingBatch ? 'Generating PDF…' : printAllLabel}
                    </button>
                  )}
                </div>
              </div>

              {bulkResult && (
                <BulkIssueResultPanel result={bulkResult} onDismiss={() => setBulkResult(null)} />
              )}

              <ScrollTable className="no-sticky-col">
                <table>
                  <thead>
                    <tr>
                      {showCheckboxCol && (
                        <th style={{ width: 42, textAlign: 'center' }}>
                          <input
                            type="checkbox"
                            className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                            aria-label="Select all printable issued students"
                            title={`Select all printable issued students (${selectableFilteredGuids.length})`}
                            disabled={selectableFilteredGuids.length === 0}
                            checked={allFilteredPrintableSelected}
                            ref={el => {
                              if (el) el.indeterminate = someFilteredPrintableSelected
                            }}
                            onChange={toggleSelectAllFiltered}
                          />
                        </th>
                      )}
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
                  </thead>
                  <tbody>
                    {isTableLoading ? (
                      <TableLoadingState
                        colSpan={colCount}
                        title="Loading students…"
                        subtitle="Fetching students and exam clearance status."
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
                    ) : !scopeReady ? (
                      <EmptyState
                        colSpan={colCount}
                        title={scopeIncomplete ? 'Select a Semester' : 'Select Programme & Semester'}
                        subtitle={
                          scopeIncomplete
                            ? 'Choose a Semester above to load students and clearances for this programme.'
                            : 'Choose Academic Intake, Programme, and Semester above to view exam clearances and manage hall tickets.'
                        }
                      />
                    ) : activeRowsCount === 0 ? (
                      <EmptyState
                        colSpan={colCount}
                        hasFilters={hasActiveFilters}
                        subtitle={
                          !hasActiveFilters
                            ? 'No hall ticket candidates were found for this programme and semester.'
                            : undefined
                        }
                        onClearFilters={
                          hasActiveFilters
                            ? () => {
                              setKpiFilter('all')
                              setMissingFilter('')
                              setSearchInput('')
                              setPage(1)
                            }
                            : undefined
                        }
                      />
                    ) : (
                      pagedScopeRows.map(r => {
                        const summary = getCriterionSummary(r)
                        const isIssued = summary.isIssued
                        const isEligible = !isIssued && r.eligibility === 'Eligible' && !summary.isExamOver
                        const canSelectRow = isSelectableForPrint(r)
                        const isSelected = validSelectedSet.has(r.studentGuid)

                        return (
                          <tr
                            key={r.studentGuid}
                            onClick={() => { issue.reset(); setSelectedStudent(r) }}
                            className={`cursor-pointer transition-colors ${isSelected ? 'bg-blue-50/40 hover:bg-blue-50/70' : 'hover:bg-blue-50/50'}`}
                          >
                            {showCheckboxCol && (
                              <td style={{ textAlign: 'center' }} onClick={e => e.stopPropagation()}>
                                <input
                                  type="checkbox"
                                  className={`rounded border-slate-300 text-blue-600 focus:ring-blue-500 ${canSelectRow ? 'cursor-pointer' : 'opacity-35 cursor-not-allowed'}`}
                                  aria-label={`Select ${r.studentName ?? r.studentRegNo ?? 'student'}`}
                                  title={
                                    summary.isExamOver
                                      ? 'Exam is over — hall ticket cannot be printed'
                                      : !isIssued
                                        ? 'Issue a hall ticket first to select for printing'
                                        : 'Select for batch print'
                                  }
                                  disabled={!canSelectRow}
                                  checked={isSelected}
                                  onChange={() => toggleRowSelection(r.studentGuid)}
                                />
                              </td>
                            )}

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
                              <div className="flex flex-col gap-1">
                                <div className="flex items-center flex-wrap gap-1.5">
                                  {isIssued ? (
                                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                                      <i className="lni lni-checkmark-circle text-[12px]" aria-hidden="true"></i>
                                      Cleared at issue
                                    </span>
                                  ) : summary.pills.length > 0 ? (
                                    <>
                                      {summary.pills.map(pill => (
                                        <CriterionBadge key={pill.key} pill={pill} />
                                      ))}
                                      {!summary.isExamOver && summary.applicableCount > 0 && (
                                        <span className="text-xs font-mono text-slate-500 ml-1 tabular-nums">
                                          {summary.passedCount}/{summary.applicableCount}
                                        </span>
                                      )}
                                    </>
                                  ) : !summary.isExamOver && summary.blockerReasons.length === 0 ? (
                                    <span className="text-xs text-slate-400">—</span>
                                  ) : null}

                                  {summary.isExamOver && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11.5px] font-medium bg-red-50 text-red-700 border border-red-200 whitespace-nowrap">
                                      <i className="lni lni-timer text-[10px]" aria-hidden="true"></i>
                                      Exam over
                                    </span>
                                  )}
                                </div>

                                {summary.blockerReasons.length > 0 && (
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    {summary.blockerReasons.map((reason, idx) => {
                                      const isUnavailable = reason.code.endsWith('_UNAVAILABLE')
                                      return (
                                        <span
                                          key={`${reason.code}-${idx}`}
                                          className={`text-[11px] leading-tight ${isUnavailable
                                            ? 'font-medium text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded'
                                            : 'text-slate-600'
                                            }`}
                                          title={reason.code}
                                        >
                                          {reason.message}
                                        </span>
                                      )
                                    })}
                                  </div>
                                )}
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
                                      disabled={issuingGuid !== null || anyBulkBusy || summary.isExamOver}
                                    >
                                      <i className={`lni ${issuingGuid === r.studentGuid ? 'lni-spinner-solid animate-spin' : 'lni-ticket'}`}></i>{' '}
                                      {issuingGuid === r.studentGuid ? 'Issuing…' : 'Issue ticket'}
                                    </button>
                                  ) : (
                                    !htPerms.canPrintOne && (
                                      <span className="text-xs text-indigo-700 font-medium">Ready to issue</span>
                                    )
                                  )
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
                                      disabled={!isIssued || summary.isExamOver || anyBulkBusy}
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
        onClose={() => { setSelectedStudent(null); issue.reset() }}
        onIssue={handleIssueOne}
        onPrint={handlePrintOne}
        onOverrideTerm={t => handleTermChange(t)}
      />

      {confirmIssueAllOpen && htPerms.canIssue && scopeReady && (
        <div
          className="perm-delete-overlay"
          style={{ position: 'fixed', zIndex: 600 }}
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
            <div className="perm-delete-title">
              Issue {kpiCounts.eligible} hall ticket{kpiCounts.eligible === 1 ? '' : 's'}?
            </div>
            <div className="perm-delete-sub">
              Issue {termOverride ? `Term ${termOverride}` : 'current term'} hall tickets for{' '}
              <strong>{selectedProgramName || 'this programme'}</strong>
              {selectedSemesterName ? ` · ${selectedSemesterName}` : ''}. Students who already have a ticket or have not met all clearances will be skipped.
            </div>
            <div className="perm-delete-actions">
              <button
                type="button"
                className="btn btn-neu"
                onClick={() => setConfirmIssueAllOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleConfirmIssueAll}
              >
                <i className="lni lni-ticket"></i> Issue {kpiCounts.eligible} Ticket{kpiCounts.eligible === 1 ? '' : 's'}
              </button>
            </div>
          </div>
        </div>
      )}

      {successPopup && (
        <SuccessPopupModal
          title={successPopup.title}
          subtitle={successPopup.subtitle}
          onClose={() => setSuccessPopup(null)}
        />
      )}
      {failurePopup && (
        <FailurePopupModal
          title={failurePopup.title}
          subtitle={failurePopup.subtitle}
          onClose={() => setFailurePopup(null)}
        />
      )}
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
