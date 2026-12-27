'use client'

import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AuthError } from '@/lib/api/client'
import { EmptyState, TableErrorState } from '@/components/EmptyState'
import { FilterPanel } from '@/components/FilterPanel'
import { ReportExportControls } from '@/components/finance/ReportExportControls'
import { PageHelpButton } from '@/components/HelpPanel'
import { Pagination } from '@/components/Pagination'
import { ScrollTable } from '@/components/ScrollTable'
import { SearchSelect } from '@/components/SearchSelect'
import { TableLoadingState } from '@/components/TableLoadingState'
import { useIntakesDropdown } from '@/hooks/academic/useIntakes'
import { useProgramDropdown } from '@/hooks/academic/useProgramMaster'
import { getProgramCourseUnitsDropdown } from '@/lib/api/academic/programCourseUnits'
import { getSemestersForProgram } from '@/lib/api/academic/semester'
import {
  EXAM_RESULT_PAGE_SIZE,
  exportExamResultReport,
  getExamResultPreview,
  type ExamResultFilters,
  type ExamResultRow,
} from '@/lib/api/assessment/examResultReport'
import { codeName } from '@/lib/codeName'
import { fmtReportCount, reportErrorMessage } from '@/lib/reportFormat'

function fmtMark(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return '—'
  return v.toLocaleString('en-US', { maximumFractionDigits: 2 })
}

function ResultBadge({ result }: { result: string | null | undefined }) {
  if (!result) return <span>—</span>
  const cls = result === 'Pass' ? 'badge-green' : result === 'Fail' ? 'badge-red' : 'badge-amber'
  return <span className={`badge ${cls}`}>{result}</span>
}

function friendlyError(err: unknown, fallback: string): string {
  if (err instanceof AuthError && (err.code === 'forbidden' || err.status === 403)) {
    return 'Access denied'
  }
  const msg = reportErrorMessage(err, fallback)
  return msg === 'unknown' ? fallback : msg
}

/**
 * RPT-029 — Exam Result Report (/assessment/reports/exam-result).
 * Lists exam results per student per course unit for an intake.
 */
export default function ExamResultReportPage() {
  const intakesQuery = useIntakesDropdown()
  const programsQuery = useProgramDropdown()

  const intakeOptions = useMemo(
    () =>
      (intakesQuery.data ?? [])
        .filter(i => i.intakeCode > 20221)
        .map(i => ({
          value: i.intakeGuid,
          label: `${i.description || `Intake ${i.intakeCode}`} (${i.intakeCode})`,
        })),
    [intakesQuery.data],
  )

  const programOptions = useMemo(
    () => [
      { value: '', label: 'All' },
      ...(programsQuery.data ?? []).map(p => ({
        value: p.programGuid,
        label: codeName(p.programCode, p.programName),
      })),
    ],
    [programsQuery.data],
  )

  const defaultIntake = useMemo(
    () => (intakesQuery.data ?? []).find(i => i.intakeCode > 20221 && i.currentIntake)?.intakeGuid ?? '',
    [intakesQuery.data],
  )
  const [selectedIntake, setSelectedIntake] = useState<string | null>(null)
  const intakeGuid = selectedIntake ?? defaultIntake
  const [programGuid, setProgramGuid] = useState('')
  const [semesterGuid, setSemesterGuid] = useState('')
  const [courseUnitGuid, setCourseUnitGuid] = useState('')
  const [filtersOpen, setFiltersOpen] = useState(true)

  const semestersQuery = useQuery({
    queryKey: ['academic', 'semesters', 'dropdownforprogram', programGuid],
    queryFn: () => getSemestersForProgram(programGuid),
    enabled: !!programGuid,
    staleTime: Infinity,
    gcTime: Infinity,
  })

  const programUnitsQuery = useQuery({
    queryKey: ['academic', 'program-course-units', 'dropdown', programGuid],
    queryFn: () => getProgramCourseUnitsDropdown(programGuid),
    enabled: !!programGuid,
    staleTime: Infinity,
    gcTime: Infinity,
  })

  const semesterOptions = useMemo(
    () => (semestersQuery.data ?? []).map(s => ({ value: s.semesterGuid, label: s.semName })),
    [semestersQuery.data],
  )

  const courseUnitOptions = useMemo(() => {
    const seen = new Map<string, string>()
    for (const u of programUnitsQuery.data ?? []) {
      if (semesterGuid && u.semesterGuid !== semesterGuid) continue
      if (!seen.has(u.courseUnitGuid)) {
        seen.set(u.courseUnitGuid, codeName(u.courseUnitCode, u.courseUnitName))
      }
    }
    return Array.from(seen.entries()).map(([value, label]) => ({ value, label }))
  }, [programUnitsQuery.data, semesterGuid])

  const [saved, setSaved] = useState<ExamResultFilters | null>(null)
  const [savedLabels, setSavedLabels] = useState<{
    intake: string
    program: string | null
    semester: string | null
    unit: string | null
  } | null>(null)
  const [page, setPage] = useState(1)
  const [runId, setRunId] = useState(0)

  function handleProgramChange(next: string) {
    setProgramGuid(next)
    setSemesterGuid('')
    setCourseUnitGuid('')
  }

  function handleSemesterChange(next: string) {
    setSemesterGuid(next)
    setCourseUnitGuid('')
  }

  function handleProcess() {
    if (!intakeGuid) return
    setSaved({
      intakeGuid,
      programGuid: programGuid || undefined,
      semesterGuid: semesterGuid || undefined,
      courseUnitGuid: courseUnitGuid || undefined,
    })
    setSavedLabels({
      intake: intakeOptions.find(o => o.value === intakeGuid)?.label ?? 'Selected intake',
      program: programGuid ? (programOptions.find(o => o.value === programGuid)?.label ?? 'Selected') : null,
      semester: semesterGuid ? (semesterOptions.find(o => o.value === semesterGuid)?.label ?? 'Selected') : null,
      unit: courseUnitGuid ? (courseUnitOptions.find(o => o.value === courseUnitGuid)?.label ?? 'Selected') : null,
    })
    setPage(1)
    setRunId(r => r + 1)
    setFiltersOpen(false)
  }

  function handleReset() {
    setSelectedIntake('')
    setProgramGuid('')
    setSemesterGuid('')
    setCourseUnitGuid('')
    setSaved(null)
    setSavedLabels(null)
    setPage(1)
  }

  const preview = useQuery({
    queryKey: ['assessment', 'exam-result-report', runId, saved, page],
    queryFn: () => getExamResultPreview(saved as ExamResultFilters, page, EXAM_RESULT_PAGE_SIZE),
    enabled: !!saved,
    placeholderData: (prev, prevQuery) => {
      const prevRunId = (prevQuery?.queryKey as unknown[] | undefined)?.[2]
      return prevRunId === runId ? prev : undefined
    },
  })

  const items: ExamResultRow[] = preview.data?.items ?? []
  const totalCount = preview.data?.totalCount ?? 0
  const totalPages = Math.max(1, Math.ceil(totalCount / EXAM_RESULT_PAGE_SIZE))
  const isInitialLoading = preview.isLoading
  const isPaging = preview.isFetching && !preview.isLoading
  const isForbidden = preview.error instanceof AuthError && (preview.error.code === 'forbidden' || preview.error.status === 403)
  const hasRows = totalCount > 0 && items.length > 0

  const recap = savedLabels
    ? [
        { label: 'Intake', value: savedLabels.intake },
        ...(savedLabels.program ? [{ label: 'Programme', value: savedLabels.program }] : []),
        ...(savedLabels.semester ? [{ label: 'Semester', value: savedLabels.semester }] : []),
        ...(savedLabels.unit ? [{ label: 'Course Unit', value: savedLabels.unit }] : []),
      ]
    : []

  return (
    <div className="page active" id="page-exam-result-report">
      <div className="pg-hdr">
        <div>
          <h1 className="pg-title">Exam Result Report</h1>
          <p className="pg-sub">Final exam results per student and course unit with IA, UE, totals, and Pass/Fail status</p>
        </div>
        <PageHelpButton />
      </div>

      <FilterPanel
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        activeCount={recap.length}
        leading={
          savedLabels ? (
            <div className="flex items-center gap-3 flex-wrap">
              <span className="text-g500" style={{ fontSize: 'var(--fs-sm)', fontWeight: 600 }}>Showing</span>
              <div className="rpt-recap" style={{ flex: 1 }}>
                {recap.map(c => (
                  <span key={c.label} className="rpt-chip">
                    <span className="rpt-chip-lbl">{c.label}</span>{c.value}
                  </span>
                ))}
              </div>
            </div>
          ) : (
            <span className="text-g400" style={{ fontSize: 'var(--fs-sm)' }}>Select Intake in Filters, then Process</span>
          )
        }
        footer={
          <>
            <span className="text-g400 mr-auto" style={{ fontSize: 'var(--fs-sm)' }}>
              Intake is required. Only intakes above 20221 are listed.
            </span>
            <button type="button" className="btn btn-neu btn-sm" onClick={handleReset}>Reset</button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={handleProcess}
              disabled={!intakeGuid || preview.isFetching}
              aria-busy={preview.isFetching}
            >
              <i className={`lni ${preview.isFetching ? 'lni-spinner-arrow spin' : 'lni-play'}`} aria-hidden="true" />{' '}
              {preview.isFetching ? 'Processing…' : 'Process'}
            </button>
          </>
        }
      >
        <div className="rpt-filter-grid">
          <div className="fg m-0">
            <label className="lbl">Intake <span className="req">*</span></label>
            <SearchSelect
              placeholder="Select intake"
              options={intakeOptions}
              value={intakeGuid}
              onChange={setSelectedIntake}
              isLoading={intakesQuery.isLoading}
              disabled={preview.isFetching}
            />
          </div>
          <div className="fg m-0">
            <label className="lbl">Programme</label>
            <SearchSelect
              placeholder="All"
              options={programOptions}
              value={programGuid}
              onChange={handleProgramChange}
              isLoading={programsQuery.isLoading}
              disabled={preview.isFetching}
            />
          </div>
          <div className="fg m-0">
            <label className="lbl">Semester</label>
            <SearchSelect
              placeholder={programGuid ? 'All' : 'Select programme first'}
              options={semesterOptions}
              value={semesterGuid}
              onChange={handleSemesterChange}
              isLoading={semestersQuery.isLoading}
              disabled={!programGuid || preview.isFetching}
            />
          </div>
          <div className="fg m-0">
            <label className="lbl">Course Unit</label>
            <SearchSelect
              placeholder={programGuid ? 'All' : 'Select programme first'}
              options={courseUnitOptions}
              value={courseUnitGuid}
              onChange={setCourseUnitGuid}
              isLoading={programUnitsQuery.isLoading}
              disabled={!programGuid || preview.isFetching}
            />
          </div>
        </div>
      </FilterPanel>

      <div className="card">
        {!saved ? (
          <div className="rpt-empty">
            <i className="lni lni-bar-chart" aria-hidden="true" />
            <div className="rpt-empty-title">Select Intake, then Process</div>
            <div style={{ fontSize: 13 }}>Exam results for the selected intake will appear here.</div>
          </div>
        ) : (
          <>
            <div className="rpt-results-hdr">
              <div className="rpt-count">
                <strong>{fmtReportCount(totalCount)}</strong> {totalCount === 1 ? 'row' : 'rows'}
              </div>
              {hasRows && (
                <ReportExportControls
                  hideWithoutPermission
                  resetKey={runId}
                  mockFileName="Exam_Result_Report.xlsx"
                  startExport={() => exportExamResultReport(saved)}
                />
              )}
            </div>

            <div className={`tbl-refetch-wrap${isPaging ? ' is-refetching' : ''}`} aria-busy={isPaging}>
              <ScrollTable className="rpt-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Sl No</th>
                      <th>Student Number</th>
                      <th>Student Name</th>
                      <th>Programme</th>
                      <th>Semester</th>
                      <th>Course Unit Code</th>
                      <th>Course Unit Name</th>
                      <th>Student Category</th>
                      <th className="num">IA</th>
                      <th className="num">IA MAX</th>
                      <th className="num">UE</th>
                      <th className="num">UE MAX</th>
                      <th className="num">Total Marks</th>
                      <th>Pass/Fail</th>
                    </tr>
                  </thead>
                  <tbody>
                    {isInitialLoading ? (
                      <TableLoadingState colSpan={14} />
                    ) : preview.isError ? (
                      <TableErrorState
                        colSpan={14}
                        title={friendlyError(preview.error, 'Could not load the Exam Result Report.')}
                        onRetry={isForbidden ? undefined : () => { void preview.refetch() }}
                      />
                    ) : totalCount === 0 || items.length === 0 ? (
                      <EmptyState
                        colSpan={14}
                        title="No results found"
                        subtitle="No exam results match the selected filters."
                        hasFilters
                        onClearFilters={handleReset}
                      />
                    ) : (
                      items.map((r, i) => (
                        <tr key={`${r.studentGuid}-${r.unitCode ?? i}-${i}`}>
                          <td className="text-g400">{(page - 1) * EXAM_RESULT_PAGE_SIZE + i + 1}</td>
                          <td className="rpt-mono whitespace-nowrap">{r.studentNumber || '—'}</td>
                          <td style={{ fontWeight: 600 }}>{r.studentName || '—'}</td>
                          <td>{r.programGroupCode || '—'}</td>
                          <td>{r.semesterCode ?? '—'}</td>
                          <td className="rpt-mono">{r.unitCode || '—'}</td>
                          <td>{r.unitName || '—'}</td>
                          <td>{r.studentCategory || '—'}</td>
                          <td className="num">{fmtMark(r.iaTotal)}</td>
                          <td className="num">{fmtMark(r.iaMax)}</td>
                          <td className="num">{r.ue != null && r.ue !== '' ? r.ue : '—'}</td>
                          <td className="num">{fmtMark(r.ueMax)}</td>
                          <td className="num" style={{ fontWeight: 600 }}>{fmtMark(r.total)}</td>
                          <td><ResultBadge result={r.result} /></td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </ScrollTable>
            </div>

            {totalCount > 0 && (
              <Pagination
                page={Math.min(page, totalPages)}
                totalPages={totalPages}
                totalCount={totalCount}
                itemLabel="rows"
                disabled={isPaging}
                onPageChange={setPage}
              />
            )}
          </>
        )}
      </div>
    </div>
  )
}
