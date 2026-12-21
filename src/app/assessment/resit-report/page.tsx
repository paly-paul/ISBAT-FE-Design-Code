'use client'

import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ScrollTable } from '@/components/ScrollTable'
import { SearchSelect } from '@/components/SearchSelect'
import { TableSearch } from '@/components/TableSearch'
import { Pagination } from '@/components/Pagination'
import { ReportExportControls } from '@/components/finance/ReportExportControls'
import { useCampusDropdown } from '@/hooks/config/useCampuses'
import { useProgramDropdown } from '@/hooks/academic/useProgramMaster'
import { getApprovedProgramsByCampus } from '@/lib/api/academic/programMaster'
import { useCourseUnitDropdown } from '@/hooks/academic/useCourseUnits'
import { useIntakesDropdown } from '@/hooks/academic/useIntakes'
import { AuthError } from '@/lib/api/client'
import { codeName } from '@/lib/codeName'
import { fmtReportCount, reportErrorMessage } from '@/lib/reportFormat'
import {
  exportResitReport,
  getResitReportPreview,
  RESIT_REPORT_PAGE_SIZE,
  ResitReportFilters,
  ResitReportRow,
} from '@/lib/api/assessment/resitReport'

interface FormState {
  intakeGuid: string
  programGuid: string
  campusGuid: string
  courseUnitGuid: string
  ueType: string
  cw: string
  ue: string
  feePaid: string
  examScheduled: string
  search: string
}

const EMPTY_FORM: FormState = {
  intakeGuid: '',
  programGuid: '',
  campusGuid: '',
  courseUnitGuid: '',
  ueType: '',
  cw: '',
  ue: '',
  feePaid: '',
  examScheduled: '',
  search: '',
}

const UE_TYPE_OPTIONS = [
  { value: '', label: 'All' },
  { value: '0', label: 'Theory' },
  { value: '1', label: 'Practical' },
]

const YES_NO_OPTIONS = [
  { value: '', label: 'All' },
  { value: 'true', label: 'Yes' },
  { value: 'false', label: 'No' },
]

const FEE_STATUS_OPTIONS = [
  { value: '', label: 'All' },
  { value: 'true', label: 'Paid' },
  { value: 'false', label: 'Unpaid' },
]

const EXAM_SCHEDULED_OPTIONS = [
  { value: '', label: 'All' },
  { value: 'true', label: 'Scheduled' },
  { value: 'false', label: 'Not scheduled' },
]

function formToFilters(form: FormState): ResitReportFilters {
  return {
    intakeGuid: form.intakeGuid || undefined,
    programGuid: form.programGuid || undefined,
    campusGuid: form.campusGuid || undefined,
    courseUnitGuid: form.courseUnitGuid || undefined,
    ueType: form.ueType !== '' ? Number(form.ueType) : undefined,
    cw: form.cw !== '' ? form.cw === 'true' : undefined,
    ue: form.ue !== '' ? form.ue === 'true' : undefined,
    feePaid: form.feePaid !== '' ? form.feePaid === 'true' : undefined,
    examScheduled: form.examScheduled !== '' ? form.examScheduled === 'true' : undefined,
    search: form.search.trim() || undefined,
  }
}

const dash = (v: string | null | undefined) => (v && v.trim() ? v : '—')

export default function ResitReportPage() {
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [saved, setSaved] = useState<ResitReportFilters | null>(null)
  const [page, setPage] = useState(1)
  const [runId, setRunId] = useState(0)
  const [filtersOpen, setFiltersOpen] = useState(true)

  const { data: intakes = [], isLoading: intakesLoading } = useIntakesDropdown()
  const { data: campuses = [], isLoading: campusesLoading } = useCampusDropdown()
  const { data: allPrograms = [], isLoading: allProgramsLoading } = useProgramDropdown(undefined, !form.campusGuid)
  const { data: campusPrograms = [], isLoading: campusProgramsLoading } = useQuery({
    queryKey: ['academic', 'program-master', 'dropdown-by-campus', form.campusGuid],
    queryFn: () => getApprovedProgramsByCampus(form.campusGuid),
    enabled: !!form.campusGuid,
  })
  const programs = form.campusGuid ? campusPrograms : allPrograms
  const programsLoading = form.campusGuid ? campusProgramsLoading : allProgramsLoading
  const { data: courseUnits = [], isLoading: unitsLoading } = useCourseUnitDropdown()

  const intakeOptions = useMemo(
    () => [
      { value: '', label: 'All' },
      ...intakes.map(i => ({
        value: i.intakeGuid,
        label: `${i.description || `Intake ${i.intakeCode}`} (${i.intakeCode})`,
      })),
    ],
    [intakes],
  )

  const campusOptions = useMemo(
    () => [
      { value: '', label: 'All' },
      ...campuses.map(c => ({ value: c.campusGuid, label: c.campusName })),
    ],
    [campuses],
  )

  const programOptions = useMemo(
    () => [
      { value: '', label: 'All' },
      ...programs.map(p => ({ value: p.programGuid, label: codeName(p.programCode, p.programName) })),
    ],
    [programs],
  )

  const courseUnitOptions = useMemo(
    () => [
      { value: '', label: 'All' },
      ...courseUnits.map(u => ({
        value: u.courseUnitGuid,
        label: codeName(u.courseUnitCode, u.courseUnitName),
      })),
    ],
    [courseUnits],
  )

  const previewQuery = useQuery({
    queryKey: ['resit-report-preview', saved, page, runId],
    queryFn: () => getResitReportPreview(saved!, page, RESIT_REPORT_PAGE_SIZE),
    enabled: saved !== null,
    // Keep current page + summary mounted while turning pages of the same run
    // so the summary bar and table do not flash; Process bumps runId to reset.
    placeholderData: (prev, prevQuery) => {
      const prevRunId = (prevQuery?.queryKey as unknown[] | undefined)?.[3]
      return prevRunId === runId ? prev : undefined
    },
  })

  const paging = previewQuery.isFetching && previewQuery.isPlaceholderData

  const firstPage = previewQuery.data
  const summary = firstPage?.summary
  const totalCount = firstPage?.items.totalCount ?? 0
  const totalPages = Math.max(1, Math.ceil(totalCount / RESIT_REPORT_PAGE_SIZE))
  const rows: ResitReportRow[] = firstPage?.items.items ?? []

  const isNoActiveResitError =
    previewQuery.isError &&
    previewQuery.error instanceof AuthError &&
    previewQuery.error.status === 400 &&
    previewQuery.error.code === 'bad_request' &&
    /no active resit|active resit period/i.test(previewQuery.error.message || '')

  function handleProcess() {
    setSaved(formToFilters(form))
    setPage(1)
    setRunId(r => r + 1)
    setFiltersOpen(false)
  }

  function handleReset() {
    setForm(EMPTY_FORM)
    setSaved(null)
    setPage(1)
  }

  const recap = useMemo(() => {
    if (!saved) return []
    const chips: { label: string; value: string }[] = []
    if (saved.intakeGuid) {
      chips.push({ label: 'Intake', value: intakeOptions.find(o => o.value === saved.intakeGuid)?.label ?? 'Selected' })
    }
    if (saved.programGuid) {
      chips.push({ label: 'Programme', value: programOptions.find(o => o.value === saved.programGuid)?.label ?? 'Selected' })
    }
    if (saved.campusGuid) {
      chips.push({ label: 'Campus', value: campusOptions.find(o => o.value === saved.campusGuid)?.label ?? 'Selected' })
    }
    if (saved.courseUnitGuid) {
      chips.push({ label: 'Course Unit', value: courseUnitOptions.find(o => o.value === saved.courseUnitGuid)?.label ?? 'Selected' })
    }
    if (saved.ueType === 0 || saved.ueType === 1) {
      chips.push({ label: 'UE Type', value: saved.ueType === 1 ? 'Practical' : 'Theory' })
    }
    if (typeof saved.cw === 'boolean') chips.push({ label: 'CW', value: saved.cw ? 'Yes' : 'No' })
    if (typeof saved.ue === 'boolean') chips.push({ label: 'UE', value: saved.ue ? 'Yes' : 'No' })
    if (typeof saved.feePaid === 'boolean') chips.push({ label: 'Fee Status', value: saved.feePaid ? 'Paid' : 'Unpaid' })
    if (typeof saved.examScheduled === 'boolean') chips.push({ label: 'Exam Scheduled', value: saved.examScheduled ? 'Scheduled' : 'Not scheduled' })
    if (saved.search?.trim()) chips.push({ label: 'Search', value: `"${saved.search.trim()}"` })
    if (chips.length === 0) chips.push({ label: 'Scope', value: 'All active resit applications' })
    return chips
  }, [saved, intakeOptions, programOptions, campusOptions, courseUnitOptions])

  return (
    <div className="page active" id="page-resit-report">
      <div className="pg-hdr">
        <div>
          <div className="pg-title">Resit Application Report</div>
          <div className="pg-sub">
            Active resit applications, fee status, and exam scheduling summary
          </div>
        </div>
      </div>

      <div className="card" id="rpt-filters">
        {filtersOpen ? (
          <>
          <div className="rpt-filter-grid">
            <div className="fg m-0">
              <label className="lbl">Academic Intake</label>
              <SearchSelect
                placeholder="All"
                options={intakeOptions}
                value={form.intakeGuid}
                onChange={v => setForm(f => ({ ...f, intakeGuid: v }))}
                isLoading={intakesLoading}
              />
            </div>

            <div className="fg m-0">
              <label className="lbl">Programme</label>
              <SearchSelect
                placeholder="All"
                options={programOptions}
                value={form.programGuid}
                onChange={v => setForm(f => ({ ...f, programGuid: v }))}
                isLoading={programsLoading}
              />
            </div>

            <div className="fg m-0">
              <label className="lbl">Campus</label>
              <SearchSelect
                placeholder="All"
                options={campusOptions}
                value={form.campusGuid}
                onChange={v => setForm(f => ({ ...f, campusGuid: v, programGuid: '' }))}
                isLoading={campusesLoading}
              />
            </div>

            <div className="fg m-0">
              <label className="lbl">Course Unit</label>
              <SearchSelect
                placeholder="All"
                options={courseUnitOptions}
                value={form.courseUnitGuid}
                onChange={v => setForm(f => ({ ...f, courseUnitGuid: v }))}
                isLoading={unitsLoading}
              />
            </div>

            <div className="fg m-0">
              <label className="lbl">UE Type</label>
              <SearchSelect
                placeholder="All"
                options={UE_TYPE_OPTIONS}
                value={form.ueType}
                onChange={v => setForm(f => ({ ...f, ueType: v }))}
              />
            </div>

            <div className="fg m-0">
              <label className="lbl">CW</label>
              <SearchSelect
                placeholder="All"
                options={YES_NO_OPTIONS}
                value={form.cw}
                onChange={v => setForm(f => ({ ...f, cw: v }))}
              />
            </div>

            <div className="fg m-0">
              <label className="lbl">UE</label>
              <SearchSelect
                placeholder="All"
                options={YES_NO_OPTIONS}
                value={form.ue}
                onChange={v => setForm(f => ({ ...f, ue: v }))}
              />
            </div>

            <div className="fg m-0">
              <label className="lbl">Fee Status</label>
              <SearchSelect
                placeholder="All"
                options={FEE_STATUS_OPTIONS}
                value={form.feePaid}
                onChange={v => setForm(f => ({ ...f, feePaid: v }))}
              />
            </div>

            <div className="fg m-0">
              <label className="lbl">Exam Scheduled</label>
              <SearchSelect
                placeholder="All"
                options={EXAM_SCHEDULED_OPTIONS}
                value={form.examScheduled}
                onChange={v => setForm(f => ({ ...f, examScheduled: v }))}
              />
            </div>

            <div className="fg m-0 !min-w-[300px]">
              <label className="lbl">Search</label>
              <TableSearch
                placeholder="Reg no, name, unit code…"
                ariaLabel="Search resit applications"
                value={form.search}
                onChange={v => setForm(f => ({ ...f, search: v }))}
                onClear={() => setForm(f => ({ ...f, search: '' }))}
              />
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-end justify-end gap-3">
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                className="btn btn-neu btn-sm"
                onClick={handleReset}
                disabled={previewQuery.isLoading}
              >
                Reset
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={handleProcess}
                disabled={previewQuery.isLoading || previewQuery.isFetching}
              >
                {previewQuery.isLoading ? (
                  <>
                    <i className="lni lni-spinner-arrow spin" aria-hidden="true" />
                    <span>Processing…</span>
                  </>
                ) : (
                  <>
                    <i className="lni lni-play" aria-hidden="true" />
                    <span>Process</span>
                  </>
                )}
              </button>
            </div>
          </div>
          </>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-g500 font-medium">Showing</span>
              {recap.map(c => (
                <span
                  key={c.label}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200/80 font-medium"
                >
                  <span className="text-blue-500">{c.label}</span>
                  <span>{c.value}</span>
                </span>
              ))}
            </div>
            <button
              type="button"
              className="btn btn-neu btn-sm shrink-0"
              onClick={() => setFiltersOpen(true)}
            >
              <i className="lni lni-pencil" aria-hidden="true" />
              <span>Change filters</span>
            </button>
          </div>
        )}
      </div>

      {/* Always-visible Summary Bar */}
      <div className="card !py-3 !px-5 flex flex-wrap items-center gap-3 text-xs">
        <span className="font-bold uppercase tracking-wider text-g500">Summary</span>
        {summary ? (
          <div className="flex flex-wrap items-center gap-2.5 tabular-nums text-g700">
            <strong className="text-g900">{fmtReportCount(summary.total)} total</strong>
            <span aria-hidden="true">·</span>
            <span className="text-emerald-700 font-semibold">{fmtReportCount(summary.feePaid)} paid</span>
            <span aria-hidden="true">·</span>
            <span className="text-red-700 font-semibold">{fmtReportCount(summary.feeUnpaid)} unpaid</span>
            <span aria-hidden="true">·</span>
            <span className="text-blue-700 font-semibold">{fmtReportCount(summary.examScheduled)} scheduled</span>
            <span aria-hidden="true">·</span>
            <span className="text-amber-700 font-semibold">
              {fmtReportCount(summary.examNotScheduled)} unscheduled
            </span>
          </div>
        ) : (
          <span className="text-g400">Click Process to load summary totals.</span>
        )}
      </div>

      {/* Results Card */}
      <div className="card">
        {saved === null ? (
          <div className="rpt-empty">
            <i className="lni lni-files" aria-hidden="true" />
            <div className="rpt-empty-title">Ready to build report</div>
            <div style={{ fontSize: 13 }}>
              Choose optional filters and click <strong>Process</strong> to view the Resit Application Report.
            </div>
          </div>
        ) : isNoActiveResitError ? (
          <div className="rpt-empty">
            <i className="lni lni-calendar" aria-hidden="true" />
            <div className="rpt-empty-title">No active resit period</div>
            <div style={{ fontSize: 13 }}>There is no active resit period for this intake.</div>
          </div>
        ) : previewQuery.isError && rows.length === 0 ? (
          <div className="rpt-empty">
            <i className="lni lni-warning" aria-hidden="true" style={{ color: 'var(--red)' }} />
            <div className="rpt-empty-title">Couldn&apos;t load the report</div>
            <div style={{ fontSize: 13, marginBottom: 14 }}>
              {reportErrorMessage(previewQuery.error, 'Something went wrong. Please try again.')}
            </div>
            <button
              type="button"
              className="btn btn-neu btn-sm"
              onClick={() => void previewQuery.refetch()}
            >
              <i className="lni lni-reload" aria-hidden="true" /> Try again
            </button>
          </div>
        ) : previewQuery.isLoading ? (
          <div className="rpt-empty" aria-live="polite">
            <i className="lni lni-spinner-arrow spin" aria-hidden="true" />
            <div className="rpt-empty-title">Building the report…</div>
            <div style={{ fontSize: 13 }}>This can take a few seconds for a whole intake.</div>
          </div>
        ) : rows.length === 0 ? (
          <div className="rpt-empty">
            <i className="lni lni-files" aria-hidden="true" />
            <div className="rpt-empty-title">No resit applications match these filters</div>
            <div style={{ fontSize: 13 }}>Try fewer filters or reset to view all applications.</div>
          </div>
        ) : (
          <>
            <div className="rpt-results-hdr">
              <div className="rpt-count flex items-center gap-2 flex-wrap">
                <span>
                  <strong>{fmtReportCount(totalCount)}</strong> {totalCount === 1 ? 'row' : 'rows'}
                </span>
                {(firstPage?.courseUnitCode || firstPage?.courseUnitName) && (
                  <span className="badge badge-blue">
                    {codeName(firstPage.courseUnitCode, firstPage.courseUnitName)}
                  </span>
                )}
              </div>
              <ReportExportControls
                resetKey={runId}
                mockFileName="Resit_Application_Report.xlsx"
                startExport={() => exportResitReport(saved)}
                hideWithoutPermission
              />
            </div>

            <div className={`tbl-refetch-wrap${paging ? ' is-refetching' : ''}`} aria-busy={paging}>
              <ScrollTable key={runId} className="rpt-scroll">
                <table className="iar-table">
                  <thead>
                    <tr>
                      <th>Student No</th>
                      <th>Student Name</th>
                      <th>Programme</th>
                      <th>Programme Code</th>
                      <th>Campus</th>
                      <th>Semester</th>
                      <th>Unit Code</th>
                      <th>Unit Name</th>
                      <th>Unit Type</th>
                      <th>UE Type</th>
                      <th>CW</th>
                      <th>UE</th>
                      <th>Fee Status</th>
                      <th>Exam Scheduled</th>
                      <th>Email</th>
                      <th>Phone</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(r => (
                      <tr key={r.resitApplicationGuid}>
                        <td className="rpt-mono">{dash(r.studentRegNo || r.studentNum)}</td>
                        <td className="iar-name">{dash(r.studentName)}</td>
                        <td className="iar-wrap">{dash(r.programName)}</td>
                        <td className="rpt-mono">{dash(r.programCode)}</td>
                        <td className="iar-nowrap">{dash(r.campusName)}</td>
                        <td className="iar-nowrap">{dash(r.semesterName)}</td>
                        <td className="rpt-mono">{dash(r.unitCode)}</td>
                        <td className="iar-wrap">{dash(r.unitName)}</td>
                        <td className="iar-nowrap">{dash(r.unitTypeName)}</td>
                        <td className="iar-nowrap">{r.ueType === 1 ? 'Practical' : 'Theory'}</td>
                        <td className="text-center">{r.cw ? '✓' : '✕'}</td>
                        <td className="text-center">{r.ue ? '✓' : '✕'}</td>
                        <td>
                          <span className={`badge ${r.feeStatus === 1 ? 'badge-green' : 'badge-red'}`}>
                            {r.feeStatus === 1 ? 'Paid' : 'Unpaid'}
                          </span>
                        </td>
                        <td className="text-center">{r.examScheduled ? '✓' : '✕'}</td>
                        <td className="iar-nowrap">{dash(r.email)}</td>
                        <td className="rpt-mono">{dash(r.phone)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ScrollTable>
            </div>
            <Pagination
              page={page}
              totalPages={totalPages}
              totalCount={totalCount}
              itemLabel="applications"
              disabled={paging}
              onPageChange={setPage}
            />
          </>
        )}
      </div>
    </div>
  )
}
