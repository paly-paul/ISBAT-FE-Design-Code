'use client'

import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { FilterPanel } from '@/components/FilterPanel'
import { ReportExportControls } from '@/components/finance/ReportExportControls'
import { PageHelpButton } from '@/components/HelpPanel'
import { ScrollTable } from '@/components/ScrollTable'
import { SearchSelect } from '@/components/SearchSelect'
import { AuthError } from '@/lib/api/client'
import {
  PH_IA_MARKS_CATEGORIES,
  exportPhIaMarksReport,
  getPhIaMarksCourseUnits,
  getPhIaMarksPreview,
  getPhIaMarksPrograms,
  type PhIaMarksFilters,
  type PhIaMarksRow,
} from '@/lib/api/assessment/phIaMarksReport'
import { codeName } from '@/lib/codeName'
import { fmtReportCount, reportErrorMessage } from '@/lib/reportFormat'

const CATEGORY_OPTIONS = PH_IA_MARKS_CATEGORIES.map(c => ({
  value: String(c.value),
  label: c.label,
}))

function fmtCell(value: string | null | undefined): string {
  const trimmed = value?.trim()
  return trimmed ? trimmed : '—'
}

// Marks are shown as saved — do not round.
function fmtRawMark(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '—'
  return value.toLocaleString('en-US', { maximumFractionDigits: 10 })
}

function isForbiddenError(err: unknown): boolean {
  return err instanceof AuthError && (err.code === 'forbidden' || err.status === 403)
}

function friendlyError(err: unknown, fallback: string): string {
  if (isForbiddenError(err)) {
    return err instanceof AuthError && err.message && !/^HTTP \d+$/.test(err.message) && err.message !== 'forbidden'
      ? err.message
      : 'Access denied'
  }
  const msg = reportErrorMessage(err, fallback)
  return msg === 'unknown' ? fallback : msg
}

/**
 * RPT-071 — PH IA Marks Report (/assessment/reports/ph-ia-marks).
 * Current intake marks of one course unit and assessment for the programme head of that programme.
 */
export default function PhIaMarksReportPage() {
  const programsQuery = useQuery({
    queryKey: ['assessment', 'ph-ia-marks-report', 'programs'],
    queryFn: getPhIaMarksPrograms,
    retry: false,
    staleTime: 5 * 60_000,
  })

  const programPairs = useMemo(() => programsQuery.data?.items ?? [], [programsQuery.data?.items])
  const notProgrammeHead = programsQuery.isSuccess && programPairs.length === 0
  const programsError = programsQuery.isError

  const [programGuid, setProgramGuid] = useState('')
  const [semesterGuid, setSemesterGuid] = useState('')
  const [courseUnitGuid, setCourseUnitGuid] = useState('')
  const [category, setCategory] = useState('')
  const [filtersOpen, setFiltersOpen] = useState(true)

  const [saved, setSaved] = useState<PhIaMarksFilters | null>(null)
  const [savedChips, setSavedChips] = useState<{ label: string; value: string }[]>([])
  const [runId, setRunId] = useState(0)

  const programOptions = useMemo(() => {
    const seen = new Map<string, string>()
    for (const p of programPairs) {
      if (!seen.has(p.programGuid)) {
        seen.set(p.programGuid, codeName(p.programCode, p.programName) || p.programGuid)
      }
    }
    return Array.from(seen.entries()).map(([value, label]) => ({ value, label }))
  }, [programPairs])

  const semesterOptions = useMemo(() => {
    if (!programGuid) return []
    const seen = new Map<string, string>()
    for (const p of programPairs) {
      if (p.programGuid === programGuid && !seen.has(p.semesterGuid)) {
        seen.set(p.semesterGuid, p.semesterName || `Semester ${p.semesterCode}`)
      }
    }
    return Array.from(seen.entries()).map(([value, label]) => ({ value, label }))
  }, [programPairs, programGuid])

  const courseUnitsQuery = useQuery({
    queryKey: ['assessment', 'ph-ia-marks-report', 'course-units', programGuid, semesterGuid],
    queryFn: () => getPhIaMarksCourseUnits(programGuid, semesterGuid),
    enabled: !!programGuid && !!semesterGuid,
    retry: false,
    staleTime: 5 * 60_000,
  })

  const courseUnitOptions = useMemo(
    () =>
      (courseUnitsQuery.data ?? []).map(u => ({
        value: u.courseUnitGuid,
        label: codeName(u.unitCode, u.unitName) || u.courseUnitGuid,
      })),
    [courseUnitsQuery.data],
  )

  const preview = useQuery({
    queryKey: ['assessment', 'ph-ia-marks-report', 'preview', runId, saved],
    queryFn: () => getPhIaMarksPreview(saved as PhIaMarksFilters),
    enabled: !!saved,
    retry: false,
    gcTime: 0,
  })

  const rows: PhIaMarksRow[] = preview.data?.items ?? []
  const totalCount = preview.data?.totalCount ?? 0
  const hasData = preview.data !== undefined
  const isEmpty = hasData && totalCount === 0
  const processing = preview.isFetching
  const formDisabled = notProgrammeHead || programsError || processing
  const canProcess =
    !!programGuid &&
    !!semesterGuid &&
    !!courseUnitGuid &&
    !!category &&
    !notProgrammeHead &&
    !programsError &&
    !processing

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
    if (!canProcess) return
    const nextFilters: PhIaMarksFilters = {
      programGuid,
      semesterGuid,
      courseUnitGuid,
      category: Number(category),
    }
    const progLabel = programOptions.find(o => o.value === programGuid)?.label ?? 'Selected'
    const semLabel = semesterOptions.find(o => o.value === semesterGuid)?.label ?? 'Selected'
    const unitLabel = courseUnitOptions.find(o => o.value === courseUnitGuid)?.label ?? 'Selected'
    const catLabel = CATEGORY_OPTIONS.find(o => o.value === category)?.label ?? 'Selected'

    setSaved(nextFilters)
    setSavedChips([
      { label: 'Programme', value: progLabel },
      { label: 'Semester', value: semLabel },
      { label: 'Course Unit', value: unitLabel },
      { label: 'Assessment', value: catLabel },
    ])
    setRunId(r => r + 1)
    setFiltersOpen(false)
  }

  function handleReset() {
    setProgramGuid('')
    setSemesterGuid('')
    setCourseUnitGuid('')
    setCategory('')
    setSaved(null)
    setSavedChips([])
  }

  const previewForbidden = isForbiddenError(preview.error)

  return (
    <div className="page active" id="page-ph-ia-marks-report">
      <div className="pg-hdr">
        <div>
          <h1 className="pg-title">PH IA Marks Report</h1>
          <p className="pg-sub">
            Internal assessment marks per student for a course unit in the current intake (Programme Head view)
          </p>
        </div>
        <PageHelpButton />
      </div>

      <FilterPanel
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        activeCount={saved ? savedChips.length : 0}
        leading={
          notProgrammeHead ? (
            <span className="text-g500" style={{ fontSize: 'var(--fs-sm)', fontWeight: 500 }}>
              You are not the programme head of any batch in the current intake
            </span>
          ) : saved ? (
            <div className="flex items-center gap-3 flex-wrap">
              <span className="text-g500" style={{ fontSize: 'var(--fs-sm)', fontWeight: 600 }}>Showing</span>
              <div className="rpt-recap" style={{ flex: 1 }}>
                {savedChips.map(c => (
                  <span key={c.label} className="rpt-chip">
                    <span className="rpt-chip-lbl">{c.label}</span>{c.value}
                  </span>
                ))}
              </div>
            </div>
          ) : (
            <span className="text-g400" style={{ fontSize: 'var(--fs-sm)' }}>
              Select Programme, Semester, Course Unit, and Assessment in Filters, then Process
            </span>
          )
        }
        footer={
          <>
            <span className="text-g400 mr-auto" style={{ fontSize: 'var(--fs-sm)' }}>
              Current intake only. All four fields are required.
            </span>
            <button
              type="button"
              className="btn btn-neu btn-sm"
              onClick={handleReset}
              disabled={notProgrammeHead || programsError || processing}
            >
              Reset
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={handleProcess}
              disabled={!canProcess}
              aria-busy={processing}
            >
              <i className={`lni ${processing ? 'lni-spinner-arrow spin' : 'lni-play'}`} aria-hidden="true" />{' '}
              {processing ? 'Processing…' : 'Process'}
            </button>
          </>
        }
      >
        {notProgrammeHead && (
          <div
            role="status"
            className="mb-3 p-3 rounded-lg border border-amber-200 bg-amber-50 text-amber-900 text-sm"
          >
            You are not the programme head of any batch in the current intake
          </div>
        )}
        {programsError && (
          <div
            role="alert"
            className="mb-3 p-3 rounded-lg border border-red-200 bg-red-50 text-red-800 text-sm flex items-center justify-between gap-3"
          >
            <span>{friendlyError(programsQuery.error, 'Your programmes could not be loaded.')}</span>
            {!isForbiddenError(programsQuery.error) && (
              <button
                type="button"
                className="btn btn-neu btn-sm shrink-0"
                onClick={() => {
                  void programsQuery.refetch()
                }}
              >
                <i className="lni lni-reload" aria-hidden="true" /> Retry
              </button>
            )}
          </div>
        )}

        <div className="rpt-filter-grid">
          <div className="fg m-0">
            <label className="lbl">Programme <span className="req">*</span></label>
            <SearchSelect
              placeholder={notProgrammeHead ? 'No programmes available' : 'Select programme…'}
              options={programOptions}
              value={programGuid}
              onChange={handleProgramChange}
              isLoading={programsQuery.isLoading}
              disabled={formDisabled}
            />
          </div>

          <div className="fg m-0">
            <label className="lbl">Semester <span className="req">*</span></label>
            <SearchSelect
              placeholder={programGuid ? 'Select semester…' : 'Select programme first'}
              options={semesterOptions}
              value={semesterGuid}
              onChange={handleSemesterChange}
              disabled={formDisabled || !programGuid}
            />
          </div>

          <div className="fg m-0">
            <label className="lbl">Course Unit <span className="req">*</span></label>
            <SearchSelect
              placeholder={
                programGuid && semesterGuid ? 'Select course unit…' : 'Select programme and semester first'
              }
              emptyText="No course units with internal assessment for this semester"
              options={courseUnitOptions}
              value={courseUnitGuid}
              onChange={setCourseUnitGuid}
              isLoading={courseUnitsQuery.isLoading}
              disabled={formDisabled || !programGuid || !semesterGuid}
            />
            {courseUnitsQuery.isError && (
              <p className="field-err" role="alert" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>
                {friendlyError(courseUnitsQuery.error, 'The course units could not be loaded.')}
              </p>
            )}
          </div>

          <div className="fg m-0">
            <label className="lbl">Assessment <span className="req">*</span></label>
            <SearchSelect
              placeholder="Select assessment…"
              options={CATEGORY_OPTIONS}
              value={category}
              onChange={setCategory}
              disabled={formDisabled}
            />
          </div>
        </div>
      </FilterPanel>

      <div className="card">
        {notProgrammeHead ? (
          <div className="rpt-empty">
            <i className="lni lni-lock-alt" aria-hidden="true" />
            <div className="rpt-empty-title">
              You are not the programme head of any batch in the current intake
            </div>
          </div>
        ) : programsError ? (
          <div className="rpt-empty" role="alert">
            <i className="lni lni-warning" aria-hidden="true" style={{ color: 'var(--red)' }} />
            <div className="rpt-empty-title">Couldn’t load your programmes</div>
            <div style={{ fontSize: 13, marginBottom: isForbiddenError(programsQuery.error) ? 0 : 14 }}>
              {friendlyError(programsQuery.error, 'Your programmes could not be loaded.')}
            </div>
            {!isForbiddenError(programsQuery.error) && (
              <button
                type="button"
                className="btn btn-neu btn-sm"
                onClick={() => {
                  void programsQuery.refetch()
                }}
              >
                <i className="lni lni-reload" aria-hidden="true" /> Retry
              </button>
            )}
          </div>
        ) : !saved ? (
          <div className="rpt-empty">
            <i className="lni lni-bar-chart" aria-hidden="true" />
            <div className="rpt-empty-title">Select Programme, Semester, Course Unit, and Assessment, then Process</div>
            <div style={{ fontSize: 13 }}>
              Saved internal assessment marks for the selected course unit will appear here.
            </div>
          </div>
        ) : preview.isError ? (
          <div className="rpt-empty" role="alert">
            <i className="lni lni-warning" aria-hidden="true" style={{ color: 'var(--red)' }} />
            <div className="rpt-empty-title">Couldn’t load the report</div>
            <div style={{ fontSize: 13, marginBottom: previewForbidden ? 0 : 14 }}>
              {friendlyError(preview.error, 'Could not load PH IA Marks Report. Please try again.')}
            </div>
            {!previewForbidden && (
              <button
                type="button"
                className="btn btn-neu btn-sm"
                disabled={processing}
                onClick={() => {
                  void preview.refetch()
                }}
              >
                <i className={`lni ${processing ? 'lni-spinner-arrow spin' : 'lni-reload'}`} aria-hidden="true" /> Retry
              </button>
            )}
          </div>
        ) : !hasData ? (
          <div className="rpt-empty">
            <i className="lni lni-spinner-arrow spin" aria-hidden="true" />
            <div className="rpt-empty-title">Building the report…</div>
          </div>
        ) : isEmpty ? (
          <div className="rpt-empty">
            <i className="lni lni-search-alt" aria-hidden="true" />
            <div className="rpt-empty-title">No marks are saved for this assessment</div>
            <div style={{ fontSize: 13 }}>
              Try choosing a different course unit or assessment type.
            </div>
          </div>
        ) : (
          <>
            <div className="rpt-results-hdr">
              <div className="rpt-count">
                <strong>{fmtReportCount(totalCount)}</strong> {totalCount === 1 ? 'row' : 'rows'}
              </div>
              <ReportExportControls
                hideWithoutPermission
                resetKey={runId}
                mockFileName="PH_IA_Marks_Report.xlsx"
                startExport={async () => {
                  try {
                    return await exportPhIaMarksReport(saved)
                  } catch (err) {
                    if (err instanceof Error && err.message === 'unknown') {
                      throw new Error('Could not start the export. Please try again.')
                    }
                    throw err
                  }
                }}
              />
            </div>

            <ScrollTable key={runId} className="rpt-scroll no-sticky-col">
              <table>
                <thead>
                  <tr>
                    <th className="num" style={{ width: 72 }}>Sl No</th>
                    <th>Student No</th>
                    <th>Student Name</th>
                    <th className="num">Mark</th>
                    <th className="num">Max Mark</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={`${r.studentGuid}-${i}`}>
                      <td className="num text-g400 tabular-nums">{i + 1}</td>
                      <td className="rpt-mono" style={{ whiteSpace: 'nowrap' }}>{fmtCell(r.studentNumber)}</td>
                      <td style={{ fontWeight: 600 }}>{fmtCell(r.studentName)}</td>
                      <td className="num tabular-nums">{fmtRawMark(r.mark)}</td>
                      <td className="num tabular-nums">{fmtRawMark(r.maxMark)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollTable>
          </>
        )}
      </div>
    </div>
  )
}
