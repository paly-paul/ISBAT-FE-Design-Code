'use client'

import { useMemo, useState } from 'react'
import { EmptyState, TableErrorState } from '@/components/EmptyState'
import { FilterPanel } from '@/components/FilterPanel'
import { FailurePopupModal } from '@/components/modals/shared/FailurePopup'
import { SuccessPopupModal } from '@/components/modals/shared/SuccessPopup'
import { Pagination } from '@/components/Pagination'
import { ScrollTable } from '@/components/ScrollTable'
import { SearchSelect } from '@/components/SearchSelect'
import { TableLoadingState } from '@/components/TableLoadingState'
import { TableSearch } from '@/components/TableSearch'
import { useIntakesDropdown } from '@/hooks/academic/useIntakes'
import { useRegistrationTypes } from '@/hooks/admission/useRegistrarDesk'
import { useProgramGroupsDropdown } from '@/hooks/assessment/useGraduateTranscript'
import {
  usePrintProvisionalTranscript,
  useProvisionalTranscriptSearch,
  useProvisionalTranscriptStudents,
} from '@/hooks/assessment/useProvisionalTranscript'
import { usePagePermissions, useRawPagePermissions } from '@/hooks/users/usePagePermissions'
import {
  type ProvisionalTranscriptParams,
  type ProvisionalTranscriptSearchRow,
  type ProvisionalTranscriptStudentRow,
} from '@/lib/api/assessment/provisionalTranscript'
import { AuthError } from '@/lib/api/client'
import { extractApiErrorMessage } from '@/lib/errorMessages'
import { saveBlob } from '@/lib/xlsx'

// Legacy ISMIS provisional transcript data starts above intake code 20221,
// and only registration types 1–3 are selectable in the filter.
const MIN_PRINTABLE_INTAKE_CODE = 20221
const PAGE_SIZE = 10

interface LoadedContext extends ProvisionalTranscriptParams {
  intakeLabel: string
  programGroupLabel: string
  regTypeLabel: string
}

// Search errors: "Access denied" for a missing permission, otherwise errors[0].
function searchErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof AuthError) {
    if (err.code === 'forbidden') return 'Access denied'
    if (err.errors?.[0]) return err.errors[0]
  }
  return extractApiErrorMessage(err, fallback)
}

/**
 * RPT-060 — Provisional Transcript Print (/assessment/provisional-transcript).
 * Loads eligible students for an academic session, programme group, and registration type,
 * and prints one-by-one or all Provisional Pass Certificates. A search by name or
 * student number prints a single student without choosing the filters.
 */
export default function ProvisionalTranscriptPrintPage() {
  const permissions = usePagePermissions()
  const rawPermissions = useRawPagePermissions()
  const canAccess = Boolean(permissions.get)
  const canPrint = rawPermissions?.print === true

  const { data: intakes = [], isLoading: intakesLoading } = useIntakesDropdown()
  const { data: programGroups = [], isLoading: programsLoading } = useProgramGroupsDropdown()
  const { data: registrationTypes = [], isLoading: regTypesLoading } = useRegistrationTypes()

  const printableIntakes = useMemo(
    () => intakes.filter(i => i.intakeCode > MIN_PRINTABLE_INTAKE_CODE),
    [intakes],
  )
  const intakeOptions = useMemo(
    () => printableIntakes.map(i => ({
      value: i.intakeGuid,
      label: i.description ? `${i.description} (${i.intakeCode})` : String(i.intakeCode),
    })),
    [printableIntakes],
  )
  const defaultIntakeGuid = useMemo(
    () => printableIntakes.find(i => i.currentIntake)?.intakeGuid ?? '',
    [printableIntakes],
  )

  const printableRegTypes = useMemo(
    () => registrationTypes.filter(rt => Number.isInteger(rt.intType) && rt.intType >= 1 && rt.intType <= 3),
    [registrationTypes],
  )
  const regTypeOptions = useMemo(
    () => printableRegTypes.map(rt => ({
      value: String(rt.intType),
      label: rt.registrationType,
    })),
    [printableRegTypes],
  )

  // Support 1–3 plus stored 4 ("Existing Students") returned in the grid.
  const regTypeLabelMap = useMemo(() => {
    const map = new Map<number, string>([
      [1, 'Regular'],
      [2, 'Lateral Entry'],
      [3, 'Credit Exemption'],
      [4, 'Existing Students'],
    ])
    for (const rt of registrationTypes) {
      map.set(rt.intType, rt.registrationType)
    }
    return map
  }, [registrationTypes])

  const [intakeSelection, setIntakeSelection] = useState<string | null>(null)
  const academicIntakeGuid = intakeSelection === null ? defaultIntakeGuid : intakeSelection
  const [programGroupGuid, setProgramGroupGuid] = useState('')
  const [registrationType, setRegistrationType] = useState('')
  const [filtersOpen, setFiltersOpen] = useState(true)

  const [loadedContext, setLoadedContext] = useState<LoadedContext | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [page, setPage] = useState(1)
  const [printingGuid, setPrintingGuid] = useState<string | null>(null)
  const [printingAll, setPrintingAll] = useState(false)
  const [successPopup, setSuccessPopup] = useState<{ title: string; subtitle?: string } | null>(null)
  const [failurePopup, setFailurePopup] = useState<{ title: string; subtitle?: string } | null>(null)

  const parsedRegType = Number(registrationType)
  const areFiltersComplete = Boolean(academicIntakeGuid && programGroupGuid && Number.isInteger(parsedRegType) && parsedRegType >= 1 && parsedRegType <= 3)

  const queryParams: ProvisionalTranscriptParams | null = loadedContext
    ? {
        intakeGuid: loadedContext.intakeGuid,
        programGroupGuid: loadedContext.programGroupGuid,
        registrationType: loadedContext.registrationType,
      }
    : null

  const studentsQuery = useProvisionalTranscriptStudents(queryParams, canAccess && !!queryParams)
  const printMutation = usePrintProvisionalTranscript()

  // Search by name or number, separate from the filters and grid below.
  const [studentSearch, setStudentSearch] = useState('')
  const [submittedSearch, setSubmittedSearch] = useState<{ term: string; page: number } | null>(null)
  const searchResults = useProvisionalTranscriptSearch(
    submittedSearch && { searchTerm: submittedSearch.term, page: submittedSearch.page, pageSize: PAGE_SIZE },
    canAccess,
  )
  const foundStudents = searchResults.data?.items ?? []
  const foundCount = searchResults.data?.totalCount ?? 0
  const searchColSpan = canPrint ? 4 : 3

  function handleStudentSearch() {
    if (!canAccess) return
    const term = studentSearch.trim()
    if (submittedSearch?.term === term && submittedSearch.page === 1) void searchResults.refetch()
    else setSubmittedSearch({ term, page: 1 })
  }

  function clearGridIfStale(nextIntake: string, nextProgram: string, nextRegType: string) {
    if (!loadedContext) return
    if (
      loadedContext.intakeGuid !== nextIntake ||
      loadedContext.programGroupGuid !== nextProgram ||
      loadedContext.registrationType !== Number(nextRegType)
    ) {
      setLoadedContext(null)
      setSearchQuery('')
      setPage(1)
    }
  }

  function handleIntakeChange(val: string) {
    setIntakeSelection(val)
    clearGridIfStale(val, programGroupGuid, registrationType)
  }

  function handleProgramGroupChange(val: string) {
    setProgramGroupGuid(val)
    clearGridIfStale(academicIntakeGuid, val, registrationType)
  }

  function handleRegistrationTypeChange(val: string) {
    setRegistrationType(val)
    clearGridIfStale(academicIntakeGuid, programGroupGuid, val)
  }

  function handleLoadStudents() {
    if (!canAccess || !areFiltersComplete) return
    const intakeLabel = intakeOptions.find(o => o.value === academicIntakeGuid)?.label ?? ''
    const programGroupLabel = programGroups.find(pg => pg.value === programGroupGuid)?.label ?? ''
    const regTypeLabel = regTypeOptions.find(o => o.value === registrationType)?.label ?? ''

    const isSameSelection =
      loadedContext !== null &&
      loadedContext.intakeGuid === academicIntakeGuid &&
      loadedContext.programGroupGuid === programGroupGuid &&
      loadedContext.registrationType === parsedRegType

    setSearchQuery('')
    setPage(1)
    setFiltersOpen(false)
    if (isSameSelection) {
      void studentsQuery.refetch()
      return
    }
    setLoadedContext({
      intakeGuid: academicIntakeGuid,
      programGroupGuid,
      registrationType: parsedRegType,
      intakeLabel,
      programGroupLabel,
      regTypeLabel,
    })
  }

  // Cancel clears the grid and resets only Programme.
  function handleCancel() {
    setProgramGroupGuid('')
    setLoadedContext(null)
    setSearchQuery('')
    setPage(1)
  }

  function handlePrintOne(row: ProvisionalTranscriptStudentRow) {
    if (!loadedContext) return
    printStudent(row, {
      intakeGuid: loadedContext.intakeGuid,
      programGroupGuid: loadedContext.programGroupGuid,
      registrationType: loadedContext.registrationType,
    }, extractApiErrorMessage)
  }

  function handlePrintFound(row: ProvisionalTranscriptSearchRow) {
    printStudent(row, {
      intakeGuid: row.intakeGuid,
      programGroupGuid: row.programGroupGuid,
      // Not row.registrationType: that can be 4, which /print rejects.
      registrationType: row.printRegistrationType,
    }, searchErrorMessage)
  }

  function printStudent(
    row: Pick<ProvisionalTranscriptStudentRow, 'studentGuid' | 'studentNumber' | 'studentName'>,
    params: ProvisionalTranscriptParams,
    errorMessage: (err: unknown, fallback: string) => string,
  ) {
    if (!canPrint) return
    setPrintingGuid(row.studentGuid)
    printMutation.mutate(
      { ...params, studentGuids: [row.studentGuid] },
      {
        onSuccess: ({ blob, filename }) => {
          const safeCode = (row.studentNumber || row.studentGuid).replace(/[^a-zA-Z0-9_-]/g, '_')
          saveBlob(blob, filename ?? `provisional-certificate_${safeCode}.pdf`)
          setSuccessPopup({
            title: 'Provisional Certificate Downloaded',
            subtitle: `Downloaded certificate for ${row.studentName || row.studentNumber || 'student'}.`,
          })
        },
        onError: err => {
          setFailurePopup({
            title: 'Print Failed',
            subtitle: errorMessage(err, 'Could not print provisional certificate. Please try again.'),
          })
        },
        onSettled: () => setPrintingGuid(null),
      },
    )
  }

  function handlePrintAll() {
    if (!canPrint || !loadedContext || rows.length === 0) return
    setPrintingAll(true)
    printMutation.mutate(
      {
        intakeGuid: loadedContext.intakeGuid,
        programGroupGuid: loadedContext.programGroupGuid,
        registrationType: loadedContext.registrationType,
      },
      {
        onSuccess: ({ blob, filename }) => {
          saveBlob(blob, filename ?? 'provisional-certificates.pdf')
          setSuccessPopup({
            title: 'Provisional Certificates Downloaded',
            subtitle: `Downloaded PDF for ${rows.length} eligible student${rows.length === 1 ? '' : 's'}.`,
          })
        },
        onError: err => {
          setFailurePopup({
            title: 'Print All Failed',
            subtitle: extractApiErrorMessage(err, 'Could not print provisional certificates. Please try again.'),
          })
        },
        onSettled: () => setPrintingAll(false),
      },
    )
  }

  const rows = studentsQuery.data ?? []
  const filteredRows = useMemo(() => {
    const list = studentsQuery.data ?? []
    const q = searchQuery.trim().toLowerCase()
    if (!q) return list
    return list.filter(r =>
      (r.studentNumber ?? '').toLowerCase().includes(q) ||
      (r.studentName ?? '').toLowerCase().includes(q) ||
      (r.programCode ?? '').toLowerCase().includes(q),
    )
  }, [studentsQuery.data, searchQuery])

  const totalCount = filteredRows.length
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const pageRows = filteredRows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)
  const colSpan = canPrint ? 6 : 5

  const recap = loadedContext ? [
    { label: 'Academic Session', value: loadedContext.intakeLabel },
    { label: 'Programme', value: loadedContext.programGroupLabel },
    { label: 'Registration Type', value: loadedContext.regTypeLabel },
  ] : []

  return (
    <div className="page active" id="page-provisional-transcript-print">
      <div className="pg-hdr">
        <div>
          <h1 className="pg-title">Provisional Transcript Print</h1>
          <p className="pg-sub">Load eligible final-semester students and print Provisional Pass Certificates</p>
        </div>
      </div>

      <div className="card">
        <form className="flex items-center gap-2 flex-wrap" onSubmit={e => { e.preventDefault(); handleStudentSearch() }}>
          <label className="lbl" htmlFor="pt-student-search" style={{ marginBottom: 0 }}>Search</label>
          <input
            id="pt-student-search"
            className="ctrl"
            style={{ flex: '1 1 260px', maxWidth: 420 }}
            placeholder="Name or student number"
            maxLength={100}
            value={studentSearch}
            onChange={e => setStudentSearch(e.target.value)}
          />
          <button type="submit" className="btn btn-primary btn-sm" disabled={!canAccess || searchResults.isFetching} aria-busy={searchResults.isFetching}>
            <i className={`lni ${searchResults.isFetching ? 'lni-spinner-arrow spin' : 'lni-search-alt'}`} aria-hidden="true" />{' '}
            {searchResults.isFetching ? 'Searching…' : 'Search'}
          </button>
        </form>

        {submittedSearch && (
          <div style={{ marginTop: 14 }}>
            <ScrollTable className="rpt-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Number</th>
                    <th>Name</th>
                    <th>Programme</th>
                    {canPrint && <th style={{ width: 110, textAlign: 'center' }}>Action</th>}
                  </tr>
                </thead>
                <tbody>
                  {searchResults.isLoading ? (
                    <TableLoadingState colSpan={searchColSpan} />
                  ) : searchResults.isError ? (
                    <TableErrorState colSpan={searchColSpan} title={searchErrorMessage(searchResults.error, 'Could not search students.')} />
                  ) : foundCount === 0 ? (
                    <EmptyState colSpan={searchColSpan} title="No eligible student found" subtitle="" />
                  ) : (
                    foundStudents.map(r => (
                      <tr key={r.studentGuid}>
                        <td className="rpt-mono" style={{ whiteSpace: 'nowrap' }}>{r.studentNumber || '—'}</td>
                        <td style={{ fontWeight: 600 }}>{r.studentName || '—'}</td>
                        <td>{r.groupCode || '—'}</td>
                        {canPrint && (
                          <td style={{ textAlign: 'center' }}>
                            <button
                              type="button"
                              className="btn btn-neu btn-sm"
                              aria-label={`Print certificate for ${r.studentName || r.studentNumber || 'student'}`}
                              onClick={() => handlePrintFound(r)}
                              disabled={printingAll || !!printingGuid}
                            >
                              <i className={`lni ${printingGuid === r.studentGuid ? 'lni-spinner-arrow spin' : 'lni-printer'}`} aria-hidden="true" /> Print
                            </button>
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </ScrollTable>
            {!searchResults.isError && (
              <Pagination
                page={submittedSearch.page}
                totalPages={Math.max(1, Math.ceil(foundCount / PAGE_SIZE))}
                totalCount={foundCount}
                itemLabel="students"
                disabled={searchResults.isFetching}
                onPageChange={p => setSubmittedSearch(prev => prev && { ...prev, page: p })}
              />
            )}
          </div>
        )}
      </div>

      <FilterPanel
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        activeCount={recap.length}
        leading={loadedContext ? (
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-g500" style={{ fontSize: 'var(--fs-sm)', fontWeight: 600 }}>Showing</span>
            <div className="rpt-recap" style={{ flex: 1 }}>
              {recap.map(c => <span key={c.label} className="rpt-chip"><span className="rpt-chip-lbl">{c.label}</span>{c.value}</span>)}
            </div>
          </div>
        ) : (
          <span className="text-g400" style={{ fontSize: 'var(--fs-sm)' }}>Select Academic Session, Programme, and Registration Type in Filters, then Load Students</span>
        )}
        footer={(
          <>
            <span className="text-g400 mr-auto" style={{ fontSize: 'var(--fs-sm)' }}>
              All three filters are required.
            </span>
            <button type="button" className="btn btn-neu btn-sm" onClick={handleCancel}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={handleLoadStudents}
              disabled={!canAccess || !areFiltersComplete || studentsQuery.isFetching}
              aria-busy={studentsQuery.isFetching}
            >
              <i className={`lni ${studentsQuery.isFetching ? 'lni-spinner-arrow spin' : 'lni-users'}`} aria-hidden="true" />{' '}
              {studentsQuery.isFetching ? 'Loading…' : 'Load Students'}
            </button>
          </>
        )}
      >
        <div className="rpt-filter-grid">
          <div className="fg m-0 span2">
            <label className="lbl">Academic Session <span className="req">*</span></label>
            <SearchSelect
              placeholder="Select academic session…"
              options={intakeOptions}
              value={academicIntakeGuid}
              onChange={handleIntakeChange}
              isLoading={intakesLoading}
            />
          </div>
          <div className="fg m-0">
            <label className="lbl">Programme <span className="req">*</span></label>
            <SearchSelect
              placeholder="Select programme…"
              options={programGroups}
              value={programGroupGuid}
              onChange={handleProgramGroupChange}
              isLoading={programsLoading}
            />
          </div>
          <div className="fg m-0">
            <label className="lbl">Registration Type <span className="req">*</span></label>
            <SearchSelect
              placeholder="Select registration type…"
              options={regTypeOptions}
              value={registrationType}
              onChange={handleRegistrationTypeChange}
              isLoading={regTypesLoading}
            />
          </div>
        </div>
      </FilterPanel>

      <div className="card">
        {!loadedContext ? (
          <div className="rpt-empty">
            <i className="lni lni-printer" aria-hidden="true" />
            <div className="rpt-empty-title">Choose filters, then Load Students</div>
            <div style={{ fontSize: 13 }}>Eligible students for Provisional Pass Certificate printing will appear here.</div>
          </div>
        ) : (
          <>
            <div className="rpt-results-hdr">
              <div className="flex items-center gap-3 flex-wrap">
                <span className="rpt-count">
                  <strong>{totalCount.toLocaleString()}</strong> eligible {totalCount === 1 ? 'student' : 'students'}
                </span>
                <TableSearch
                  className="w-64"
                  placeholder="Search student no., name, programme…"
                  value={searchQuery}
                  onChange={v => { setSearchQuery(v); setPage(1) }}
                />
              </div>
              {canPrint && rows.length > 0 && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={handlePrintAll}
                  disabled={printingAll || !!printingGuid}
                  aria-busy={printingAll}
                >
                  <i className={`lni ${printingAll ? 'lni-spinner-arrow spin' : 'lni-printer'}`} aria-hidden="true" />{' '}
                  {printingAll ? 'Printing All…' : 'Print All'}
                </button>
              )}
            </div>

            <ScrollTable className="rpt-scroll">
              <table>
                <thead>
                  <tr>
                    <th style={{ width: 64 }}>#</th>
                    <th>Student Number</th>
                    <th>Student Name</th>
                    <th>Programme</th>
                    <th>Registration Type</th>
                    {canPrint && <th style={{ width: 88, textAlign: 'center' }}>Print</th>}
                  </tr>
                </thead>
                <tbody>
                  {studentsQuery.isLoading ? (
                    <TableLoadingState colSpan={colSpan} />
                  ) : studentsQuery.isError ? (
                    <TableErrorState
                      colSpan={colSpan}
                      title={extractApiErrorMessage(studentsQuery.error, 'Could not load eligible students.')}
                      onRetry={() => { void studentsQuery.refetch() }}
                    />
                  ) : pageRows.length === 0 ? (
                    <EmptyState
                      colSpan={colSpan}
                      title={searchQuery.trim() ? 'No matching students' : 'No eligible students found'}
                      subtitle={
                        searchQuery.trim()
                          ? 'Try clearing or changing your search text.'
                          : 'No students qualify for a Provisional Pass Certificate for the selected filters.'
                      }
                      hasFilters={!!searchQuery.trim()}
                      onClearFilters={searchQuery.trim() ? () => setSearchQuery('') : undefined}
                    />
                  ) : (
                    pageRows.map((r, i) => {
                      const regLabel = r.registrationType != null ? (regTypeLabelMap.get(r.registrationType) ?? String(r.registrationType)) : '—'
                      const isRowPrinting = printingGuid === r.studentGuid
                      return (
                        <tr key={r.studentGuid}>
                          <td className="text-g400">{(safePage - 1) * PAGE_SIZE + i + 1}</td>
                          <td className="rpt-mono" style={{ whiteSpace: 'nowrap' }}>{r.studentNumber || '—'}</td>
                          <td style={{ fontWeight: 600 }}>{r.studentName || '—'}</td>
                          <td>{r.programCode || '—'}</td>
                          <td>{regLabel}</td>
                          {canPrint && (
                            <td style={{ textAlign: 'center' }}>
                              <button
                                type="button"
                                className="btn btn-neu btn-sm"
                                title={`Print certificate for ${r.studentName || r.studentNumber || 'student'}`}
                                aria-label={`Print certificate for ${r.studentName || r.studentNumber || 'student'}`}
                                onClick={() => handlePrintOne(r)}
                                disabled={printingAll || !!printingGuid}
                              >
                                <i className={`lni ${isRowPrinting ? 'lni-spinner-arrow spin' : 'lni-printer'}`} aria-hidden="true" />
                              </button>
                            </td>
                          )}
                        </tr>
                      )
                    })
                  )}
                </tbody>
              </table>
            </ScrollTable>

            {totalCount > 0 && (
              <Pagination
                page={safePage}
                totalPages={totalPages}
                totalCount={totalCount}
                itemLabel="students"
                onPageChange={setPage}
              />
            )}
          </>
        )}
      </div>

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
    </div>
  )
}
