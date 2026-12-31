'use client'

import { useCallback, useMemo, useState } from 'react'
import Link from 'next/link'
import { usePagePermissions } from '@/hooks/users/usePagePermissions'
import {
  PrintSearchInputBar,
  PrintSearchResultsCard,
  useStudentPrintSearch,
} from './_components/PrintSearchSection'
import { useIntakesDropdown } from '@/hooks/academic/useIntakes'
import { useRegistrationTypes } from '@/hooks/admission/useRegistrarDesk'
import {
  useDownloadGraduateTranscriptPrintAllPdf,
  useDownloadGraduateTranscriptPrintPdf,
  useGraduateTranscriptPrintList,
  useProgramGroupsDropdown,
} from '@/hooks/assessment/useGraduateTranscript'
import { GraduateTranscriptPrintParams, GraduateTranscriptPrintRow } from '@/lib/api/assessment/graduateTranscript'
import { SearchSelect } from '@/components/SearchSelect'
import { ScrollTable } from '@/components/ScrollTable'
import { TableSearch } from '@/components/TableSearch'
import { Pagination } from '@/components/Pagination'
import { TableLoadingState } from '@/components/TableLoadingState'
import { EmptyState } from '@/components/EmptyState'
import { SuccessPopupModal } from '@/components/modals/shared/SuccessPopup'
import { FailurePopupModal } from '@/components/modals/shared/FailurePopup'
import { extractApiErrorMessage } from '@/lib/errorMessages'
import { saveBlob } from '@/lib/xlsx'

// Legacy ISMIS transcript data starts above intake code 20221, and only registration
// types 1–3 (INTTYPE < 4: excluding Existing Students = 4) are printable here.
const MIN_PRINTABLE_INTAKE_CODE = 20221
const PAGE_SIZE = 10

interface LoadedPrintContext extends GraduateTranscriptPrintParams {
  programGroupLabel: string
}

export default function GraduateTranscriptPrintPage() {
  // Resolve permissions against /assessment/graduate-transcript (the menu entry carrying
  // assessment.graduatetranscript.get) so non-menu sub-routes never get FULL_ACCESS.
  const permissions = usePagePermissions('/assessment/graduate-transcript')
  const canAccess = Boolean(permissions.get)
  const [activeView, setActiveView] = useState<'cohort' | 'search'>('cohort')

  const activateSearch = useCallback(() => setActiveView('search'), [])
  const clearSearchToCohort = useCallback(() => setActiveView('cohort'), [])
  const searchCtrl = useStudentPrintSearch({
    onActivateSearch: activateSearch,
    onClearedSearch: clearSearchToCohort,
  })

  const { data: intakes = [], isLoading: intakesLoading } = useIntakesDropdown()
  const { data: programGroups = [], isLoading: programsLoading } = useProgramGroupsDropdown()
  const { data: registrationTypes = [], isLoading: regTypesLoading } = useRegistrationTypes()

  // Legacy cut-off: only intakes above code 20221 have printable transcript data.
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

  const programGroupMap = useMemo(() => {
    const map = new Map<string, string>()
    for (const pg of programGroups) {
      map.set(pg.value, pg.label)
    }
    return map
  }, [programGroups])

  // Show only ids 1 to 3 (INTTYPE < 4) — exclude "Existing Students" (4).
  const printableRegTypes = useMemo(
    () => registrationTypes.filter(rt => Number.isInteger(rt.intType) && rt.intType >= 1 && rt.intType < 4),
    [registrationTypes],
  )
  const regTypeOptions = useMemo(
    () => printableRegTypes.map(rt => ({
      value: String(rt.intType),
      label: rt.registrationType,
    })),
    [printableRegTypes],
  )
  const regTypeLabelMap = useMemo(() => {
    const map = new Map<number, string>()
    for (const rt of printableRegTypes) {
      map.set(rt.intType, rt.registrationType)
    }
    return map
  }, [printableRegTypes])

  // `null` before user interacts so currentIntake (> 20221) pre-selects automatically without effects.
  const [intakeSelection, setIntakeSelection] = useState<string | null>(null)
  const academicIntakeGuid = intakeSelection === null ? defaultIntakeGuid : intakeSelection
  const [programGroupGuid, setProgramGroupGuid] = useState('')
  const [registrationType, setRegistrationType] = useState('')

  const [loadedContext, setLoadedContext] = useState<LoadedPrintContext | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [page, setPage] = useState(1)
  const [downloadingGuid, setDownloadingGuid] = useState<string | null>(null)
  const [successPopup, setSuccessPopup] = useState<{ title: string; subtitle?: string } | null>(null)
  const [failurePopup, setFailurePopup] = useState<{ title: string; subtitle?: string } | null>(null)

  const printQueryParams: GraduateTranscriptPrintParams | null = loadedContext
    ? {
        academicIntakeGuid: loadedContext.academicIntakeGuid,
        programGroupGuid: loadedContext.programGroupGuid,
        registrationType: loadedContext.registrationType,
      }
    : null

  const printListQuery = useGraduateTranscriptPrintList(printQueryParams, canAccess && loadedContext !== null)
  const singlePrintMut = useDownloadGraduateTranscriptPrintPdf()
  const printAllMut = useDownloadGraduateTranscriptPrintAllPdf()

  const rows: GraduateTranscriptPrintRow[] = useMemo(
    () => (loadedContext ? (printListQuery.data ?? []) : []),
    [loadedContext, printListQuery.data],
  )

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return rows
    return rows.filter(r =>
      (r.studentNumber ?? '').toLowerCase().includes(q) ||
      (r.studentName ?? '').toLowerCase().includes(q),
    )
  }, [rows, searchQuery])

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const pagedRows = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE
    return filteredRows.slice(start, start + PAGE_SIZE)
  }, [filteredRows, safePage])

  const parsedRegType = registrationType ? Number(registrationType) : 0
  const areFiltersComplete = Boolean(
    academicIntakeGuid &&
    programGroupGuid &&
    Number.isInteger(parsedRegType) &&
    parsedRegType >= 1 &&
    parsedRegType <= 3,
  )

  const isPrintAllDisabled =
    !canAccess ||
    activeView !== 'cohort' ||
    !loadedContext ||
    printListQuery.isLoading ||
    printListQuery.isFetching ||
    printListQuery.isError ||
    rows.length === 0 ||
    printAllMut.isPending

  function clearGridIfStale(nextIntake: string, nextProgramGroup: string, nextRegType: string) {
    if (!loadedContext) return
    if (
      loadedContext.academicIntakeGuid !== nextIntake ||
      loadedContext.programGroupGuid !== nextProgramGroup ||
      String(loadedContext.registrationType) !== nextRegType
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
    searchCtrl.clearSearch()
    setActiveView('cohort')
    const nextParams: GraduateTranscriptPrintParams = {
      academicIntakeGuid,
      programGroupGuid,
      registrationType: parsedRegType,
    }
    const programGroupLabel = programGroupMap.get(programGroupGuid) ?? ''
    const isSameSelection =
      loadedContext !== null &&
      loadedContext.academicIntakeGuid === nextParams.academicIntakeGuid &&
      loadedContext.programGroupGuid === nextParams.programGroupGuid &&
      loadedContext.registrationType === nextParams.registrationType

    setSearchQuery('')
    setPage(1)
    if (isSameSelection) {
      void printListQuery.refetch()
      return
    }
    setLoadedContext({ ...nextParams, programGroupLabel })
  }

  // Cancel clears the grid and resets only Programme; Academic Session and Registration Type stay as they were.
  function handleCancel() {
    searchCtrl.clearSearch()
    setActiveView('cohort')
    setProgramGroupGuid('')
    setLoadedContext(null)
    setSearchQuery('')
    setPage(1)
  }

  function handlePrintSingle(row: GraduateTranscriptPrintRow) {
    if (!canAccess || !row.transcriptGuid) return
    setDownloadingGuid(row.transcriptGuid)
    singlePrintMut.mutate(row.transcriptGuid, {
      onSuccess: ({ blob, filename }) => {
        const fallback = `graduate-transcript-full_${row.transcriptGuid.replace(/-/g, '')}.pdf`
        saveBlob(blob, filename ?? fallback)
        const targetLabel = row.studentName || row.studentNumber || 'student'
        setSuccessPopup({
          title: 'Graduate Transcript Downloaded',
          subtitle: `Downloaded full graduate transcript for ${targetLabel}.`,
        })
      },
      onError: err => {
        setFailurePopup({
          title: 'Print Failed',
          subtitle: extractApiErrorMessage(err, 'Could not print graduate transcript. Please try again.'),
        })
      },
      onSettled: () => setDownloadingGuid(null),
    })
  }

  function handlePrintAll() {
    if (!canAccess || !loadedContext || rows.length === 0) return
    printAllMut.mutate(
      {
        academicIntakeGuid: loadedContext.academicIntakeGuid,
        programGroupGuid: loadedContext.programGroupGuid,
        registrationType: loadedContext.registrationType,
      },
      {
        onSuccess: ({ blob, filename }) => {
          const fallback = `graduate-transcripts_${loadedContext.registrationType}.pdf`
          saveBlob(blob, filename ?? fallback)
          setSuccessPopup({
            title: 'Graduate Transcripts Downloaded',
            subtitle: `Downloaded merged PDF for ${rows.length} student${rows.length === 1 ? '' : 's'}.`,
          })
        },
        onError: err => {
          setFailurePopup({
            title: 'Print All Failed',
            subtitle: extractApiErrorMessage(err, 'Could not print graduate transcripts. Please try again.'),
          })
        },
      },
    )
  }

  return (
    <div className="page active">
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

      <div className="pg-hdr">
        <div>
          <h1 className="pg-title">Graduate Transcript Print</h1>
          <p className="pg-sub">
            Search a student to print certificate or full transcript, or load a cohort to batch print.
          </p>
        </div>
        <div className="pg-actions">
          {canAccess && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={handlePrintAll}
              disabled={isPrintAllDisabled}
            >
              {printAllMut.isPending ? <i className="lni lni-spinner-solid animate-spin"></i> : <i className="lni lni-printer"></i>}
              <span>Print All</span>
            </button>
          )}
        </div>
      </div>

      {!canAccess ? (
        <div className="card p-8 text-center">
          <p className="text-sm font-medium text-slate-700">
            Access denied — you do not have permission to view or print graduate transcripts.
          </p>
        </div>
      ) : (
        <>
          <div className="info-box mb-4 text-sm">
            <i className="lni lni-information mt-0.5"></i>
            <span>
              Search any graduating student below, or select cohort filters (only academic sessions above {MIN_PRINTABLE_INTAKE_CODE} and printable registration types). Missing transcripts can be created on{' '}
              <Link href="/assessment/graduate-transcript" className="underline font-semibold">
                Graduate Transcript
              </Link>
              .
            </span>
          </div>

          <div className="card mb-5">
            <div className="p-4 border-b border-slate-100">
              <PrintSearchInputBar controller={searchCtrl} />
            </div>

            <div className="p-4 grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="fg mb-0">
                <label className="lbl">
                  Academic Session <span className="text-red-500">*</span>
                </label>
                <SearchSelect
                  placeholder={intakesLoading ? 'Loading…' : 'Select Academic Session'}
                  value={academicIntakeGuid}
                  onChange={handleIntakeChange}
                  disabled={intakesLoading}
                  options={intakeOptions}
                />
              </div>
              <div className="fg mb-0">
                <label className="lbl">
                  Programme <span className="text-red-500">*</span>
                </label>
                <SearchSelect
                  placeholder={programsLoading ? 'Loading…' : 'Select Programme'}
                  value={programGroupGuid}
                  onChange={handleProgramGroupChange}
                  disabled={programsLoading}
                  options={programGroups}
                />
              </div>
              <div className="fg mb-0">
                <label className="lbl">
                  Registration Type <span className="text-red-500">*</span>
                </label>
                <SearchSelect
                  placeholder={regTypesLoading ? 'Loading…' : 'Select Registration Type'}
                  value={registrationType}
                  onChange={handleRegistrationTypeChange}
                  disabled={regTypesLoading}
                  options={regTypeOptions}
                />
              </div>
            </div>

            <div className="px-4 pb-4 pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-slate-500">
                {areFiltersComplete
                  ? 'Click Load Students to view graduating students ready to print.'
                  : 'Select Academic Session, Programme, and Registration Type to load cohort students.'}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="btn btn-neu"
                  onClick={handleCancel}
                  disabled={printAllMut.isPending}
                >
                  <i className="lni lni-close"></i>
                  <span>Cancel</span>
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleLoadStudents}
                  disabled={!areFiltersComplete || printListQuery.isFetching}
                >
                  {printListQuery.isFetching && loadedContext !== null ? (
                    <i className="lni lni-spinner-solid animate-spin"></i>
                  ) : (
                    <i className="lni lni-users"></i>
                  )}
                  <span>Load Students</span>
                </button>
              </div>
            </div>
          </div>

          {activeView === 'search' && searchCtrl.submittedTerm ? (
            <PrintSearchResultsCard controller={searchCtrl} />
          ) : (
            <div className="card">
            <div className="card-hdr flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 flex-wrap">
                <div className="card-title">
                  <span className="ctitle-icon">
                    <i className="lni lni-printer"></i>
                  </span>
                  <span>Loaded Students</span>
                </div>
                {loadedContext && !printListQuery.isError && (
                  <span className="badge badge-grey text-xs tabular-nums">
                    {filteredRows.length.toLocaleString()}
                  </span>
                )}
              </div>
              <div className="w-72">
                <TableSearch
                  value={searchQuery}
                  onChange={val => {
                    setSearchQuery(val)
                    setPage(1)
                  }}
                  placeholder="Search student number or name..."
                  ariaLabel="Search loaded students"
                  disabled={!loadedContext || rows.length === 0}
                  onClear={() => {
                    setSearchQuery('')
                    setPage(1)
                  }}
                />
              </div>
            </div>

            <ScrollTable>
              <table className="table w-full">
                <thead>
                  <tr>
                    <th className="w-16">#</th>
                    <th>Student No</th>
                    <th>Student Name</th>
                    <th>Programme</th>
                    <th>Registration Type</th>
                    <th className="w-32">Action</th>
                  </tr>
                </thead>
                <tbody style={{ opacity: loadedContext && printListQuery.isFetching && !printListQuery.isLoading ? 0.6 : 1 }}>
                  {!loadedContext ? (
                    <EmptyState
                      colSpan={6}
                      title="No students loaded"
                      subtitle="Choose Academic Session, Programme, and Registration Type above, then click Load Students."
                    />
                  ) : printListQuery.isLoading ? (
                    <TableLoadingState colSpan={6} title="Loading graduate transcripts…" />
                  ) : printListQuery.isError ? (
                    <tr>
                      <td colSpan={6} className="text-center py-8 px-4">
                        <div className="inline-flex flex-col items-center gap-2 max-w-lg mx-auto">
                          <div className="text-sm font-medium text-red-600 flex items-center gap-1.5">
                            <i className="lni lni-warning"></i>
                            <span>{extractApiErrorMessage(printListQuery.error, 'Could not load graduate transcripts.')}</span>
                          </div>
                          <button
                            type="button"
                            className="btn btn-neu btn-sm"
                            onClick={() => void printListQuery.refetch()}
                          >
                            <i className="lni lni-reload"></i> Retry
                          </button>
                        </div>
                      </td>
                    </tr>
                  ) : rows.length === 0 ? (
                    <EmptyState
                      colSpan={6}
                      title="No graduate transcripts found"
                      subtitle="No generated graduate transcripts exist for the selected Academic Session, Programme, and Registration Type."
                    />
                  ) : filteredRows.length === 0 ? (
                    <EmptyState
                      colSpan={6}
                      title="No students match your search"
                      hasFilters
                      onClearFilters={() => {
                        setSearchQuery('')
                        setPage(1)
                      }}
                    />
                  ) : (
                    pagedRows.map((row, index) => {
                      const regLabel = row.registrationType != null
                        ? (regTypeLabelMap.get(row.registrationType) ?? String(row.registrationType))
                        : '—'
                      const isRowDownloading = downloadingGuid === row.transcriptGuid
                      return (
                        <tr key={row.transcriptGuid}>
                          <td className="text-slate-500 tabular-nums">{(safePage - 1) * PAGE_SIZE + index + 1}</td>
                          <td className="font-mono text-slate-700">{row.studentNumber ?? '—'}</td>
                          <td className="font-medium text-slate-800">{row.studentName ?? '—'}</td>
                          <td className="text-sm text-slate-600">{loadedContext.programGroupLabel || '—'}</td>
                          <td>
                            <span className="badge badge-blue text-xs">{regLabel}</span>
                          </td>
                          <td>
                            <button
                              type="button"
                              className="btn btn-neu btn-sm w-full"
                              onClick={() => handlePrintSingle(row)}
                              disabled={singlePrintMut.isPending}
                              aria-label={`Print graduate transcript for ${row.studentName || row.studentNumber || 'student'}`}
                            >
                              {isRowDownloading ? (
                                <i className="lni lni-spinner-solid animate-spin"></i>
                              ) : (
                                <i className="lni lni-printer"></i>
                              )}
                              <span>Print</span>
                            </button>
                          </td>
                        </tr>
                      )
                    })
                  )}
                </tbody>
              </table>
            </ScrollTable>

            {loadedContext && !printListQuery.isError && filteredRows.length > 0 && (
              <Pagination
                page={safePage}
                totalPages={totalPages}
                totalCount={filteredRows.length}
                itemLabel="students"
                onPageChange={setPage}
              />
            )}
            </div>
          )}
        </>
      )}
    </div>
  )
}
