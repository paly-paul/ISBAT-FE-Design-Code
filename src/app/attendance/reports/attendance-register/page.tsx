'use client'

import { useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AttendancePct, ReportSkeleton, reportErrorMessage } from '@/components/attendance/reportShared'
import { FilterPanel } from '@/components/FilterPanel'
import { ActionResult, ResultPopup } from '@/components/modals/shared/ResultPopup'
import { Pagination } from '@/components/Pagination'
import { ScrollTable } from '@/components/ScrollTable'
import { SearchSelect } from '@/components/SearchSelect'
import { Toast } from '@/components/Toast'
import { useActionGuard } from '@/hooks/users/useActionGuard'
import {
  STUDENT_ATTENDANCE_TARGET, downloadAttendanceRegisterExcel, exportAttendanceRegister, getAttendanceRegisterPreview,
  getReportCourseUnits, getReportIntakes, getReportLecturers, getReportTerms,
  type AttendanceRegisterFilters, type AttendanceRegisterRow,
} from '@/lib/api/attendance/attendanceReports'
import { AuthError } from '@/lib/api/client'
import { REPORT_STATUS } from '@/lib/api/finance/discountReport'
import { upsertReportJob } from '@/lib/reportDownloads'

const PAGE_SIZES = [15, 30, 50].map(n => ({ value: String(n), label: String(n) }))
const DEFAULT_PAGE_SIZE = 50
const REPORT_KEY = ['attendance', 'reports'] as const
const NOT_FOUND = 'No attendance records found for the selected filters.'

interface Loaded {
  filters: AttendanceRegisterFilters
  labels: { intake: string; term: string; lecturer: string | null; unit: string | null }
  dates: string[]
  items: AttendanceRegisterRow[]
  totalCount: number
  page: number
  pageSize: number
}

type Phase = 'idle' | 'loading' | 'ready' | 'empty' | 'error'

// "2026-09-15" → "15/09", as in the Excel file.
function dayMonth(ymd: string) {
  const [, m, d] = ymd.slice(0, 10).split('-')
  return `${d}/${m}`
}

// RPT-012 — Attendance Register (erp-docs/pages/assessment/
// attendance-register-report-page.md): one row per student, one column per
// session date. Each student's `slots` line up with `dates` by index.
export default function AttendanceRegisterReportPage() {
  const [toast, setToast] = useState<{ msg: string; type: string } | null>(null)
  function showToast(msg: string, type = '') { setToast({ msg, type }); setTimeout(() => setToast(null), 3500) }
  const [result, setResult] = useState<ActionResult | null>(null)
  const guard = useActionGuard(showToast)
  const queryClient = useQueryClient()

  // ── Filters ──
  const [intakeGuid, setIntakeGuid] = useState('')
  const [term, setTerm] = useState('')
  const [lecturerGuid, setLecturerGuid] = useState('')
  const [unitGuid, setUnitGuid] = useState('')

  const scopeReady = !!intakeGuid && !!term
  const intakesQ = useQuery({ queryKey: [...REPORT_KEY, 'intakes'], queryFn: getReportIntakes, staleTime: Infinity })
  const termsQ = useQuery({ queryKey: [...REPORT_KEY, 'terms', intakeGuid], queryFn: () => getReportTerms(intakeGuid), enabled: !!intakeGuid, staleTime: Infinity })
  const lecturersQ = useQuery({
    queryKey: [...REPORT_KEY, 'lecturers', intakeGuid, term],
    queryFn: () => getReportLecturers(intakeGuid, +term),
    enabled: scopeReady,
    staleTime: Infinity,
  })
  const unitsQ = useQuery({
    queryKey: [...REPORT_KEY, 'course-units', intakeGuid, term, lecturerGuid],
    queryFn: () => getReportCourseUnits(intakeGuid, +term, lecturerGuid),
    enabled: scopeReady && !!lecturerGuid,
    staleTime: Infinity,
  })

  // ── Report ──
  const [filtersOpen, setFiltersOpen] = useState(true)
  const [phase, setPhase] = useState<Phase>('idle')
  const [report, setReport] = useState<Loaded | null>(null)
  const [errorMsg, setErrorMsg] = useState('')
  const [paging, setPaging] = useState(false)
  const [excelBusy, setExcelBusy] = useState(false)
  const [exportBusy, setExportBusy] = useState(false)
  const loadSeqRef = useRef(0)

  const loading = phase === 'loading'
  const canLoad = scopeReady && !loading
  const dropdownError = [intakesQ, termsQ, lecturersQ, unitsQ].find(q => q.isError)?.error

  function resetReport() {
    loadSeqRef.current += 1
    setPaging(false)
    setReport(null)
    setPhase('idle')
  }

  // Each level clears the ones below it.
  function onIntakeChange(v: string) {
    setIntakeGuid(v)
    onTermChange('')
  }

  function onTermChange(v: string) {
    setTerm(v)
    onLecturerChange('')
  }

  function onLecturerChange(v: string) {
    setLecturerGuid(v)
    onUnitChange('')
  }

  function onUnitChange(v: string) {
    setUnitGuid(v)
    resetReport()
  }

  async function loadReport() {
    if (!canLoad) return
    const filters: AttendanceRegisterFilters = { intakeGuid, term: +term, lecturerEmployeeGuid: lecturerGuid || null, courseUnitGuid: unitGuid || null }
    const labels: Loaded['labels'] = {
      intake: intakesQ.data?.find(o => o.value === intakeGuid)?.label ?? '',
      term: `Term ${term}`,
      lecturer: lecturersQ.data?.find(o => o.value === lecturerGuid)?.label ?? null,
      unit: unitsQ.data?.find(o => o.value === unitGuid)?.label ?? null,
    }
    const seq = ++loadSeqRef.current
    const pageSize = report?.pageSize ?? DEFAULT_PAGE_SIZE
    setPaging(false)
    setPhase('loading')
    setFiltersOpen(false)
    try {
      const res = await getAttendanceRegisterPreview(filters, 1, pageSize)
      if (seq !== loadSeqRef.current) return
      if (res.totalCount === 0) {
        setReport(null)
        setPhase('empty')
        return
      }
      setReport({ filters, labels, dates: res.dates, items: res.items, totalCount: res.totalCount, page: 1, pageSize })
      setPhase('ready')
    } catch (e) {
      if (seq !== loadSeqRef.current) return
      setReport(null)
      setErrorMsg(reportErrorMessage(e, 'Failed to load report. Please try again.'))
      setPhase('error')
    }
  }

  async function goTo(page: number, pageSize = report?.pageSize ?? DEFAULT_PAGE_SIZE) {
    if (!report) return
    const seq = ++loadSeqRef.current
    setPaging(true)
    try {
      const res = await getAttendanceRegisterPreview(report.filters, page, pageSize)
      if (seq !== loadSeqRef.current) return
      setReport({ ...report, items: res.items, totalCount: res.totalCount, page, pageSize })
    } catch {
      if (seq !== loadSeqRef.current) return
      setResult({ ok: false, title: "Couldn't Load Page", msg: 'Failed to load that page. Please try again.' })
    } finally {
      if (seq === loadSeqRef.current) setPaging(false)
    }
  }

  function handleDownloadExcel() {
    if (!report) return
    guard('get', async () => {
      setExcelBusy(true)
      try {
        const { mock } = await downloadAttendanceRegisterExcel(report.filters)
        if (mock) showToast('Preview mode: attendance-register.xlsx downloads here with the real API.')
      } catch (e) {
        if (e instanceof AuthError && e.status === 404) showToast(NOT_FOUND, 'error')
        else setResult({ ok: false, title: "Couldn't Download Excel", msg: reportErrorMessage(e, 'Excel generation failed. Please try again.') })
      } finally {
        setExcelBusy(false)
      }
    }, 'this report')
  }

  function handleExport() {
    if (!report) return
    guard('export', async () => {
      setExportBusy(true)
      try {
        const job = await exportAttendanceRegister(report.filters)
        upsertReportJob(queryClient, {
          reportJobGuid: job.jobId,
          reportType: 'attendance.attendance-register',
          reportName: 'Attendance Register Report',
          status: { value: REPORT_STATUS.Queued, name: 'Queued' },
          isExpired: false,
          fileName: null,
          fileSizeBytes: null,
          rowCount: null,
          errorMessage: null,
          requestedAt: new Date().toISOString(),
          completedAt: null,
          expiresAt: null,
        })
        showToast('Export queued. You will be notified when the file is ready.', 'success')
      } catch (e) {
        setResult({ ok: false, title: "Couldn't Start Export", msg: reportErrorMessage(e, 'Failed to start the export. Please try again.') })
      } finally {
        setExportBusy(false)
      }
    }, 'this report')
  }

  const totalPages = report ? Math.max(1, Math.ceil(report.totalCount / report.pageSize)) : 1

  const recap: { label: string; value: string }[] = report ? [
    { label: 'Intake', value: report.labels.intake },
    { label: 'Term', value: report.labels.term },
    ...(report.labels.lecturer ? [{ label: 'Lecturer', value: report.labels.lecturer }] : []),
    ...(report.labels.unit ? [{ label: 'Course unit', value: report.labels.unit }] : []),
  ] : []

  return (
    <>
      <div className="page active" id="page-attendance-register">
        <div className="pg-hdr">
          <div>
            <div className="pg-title">Attendance Register</div>
            <div className="pg-sub">Each student&apos;s attendance on every session date of an intake and term</div>
          </div>
        </div>

        <FilterPanel
          open={filtersOpen}
          onOpenChange={setFiltersOpen}
          activeCount={recap.length}
          leading={report ? (
            <div className="flex items-center gap-3 flex-wrap">
              <span className="text-g500" style={{ fontSize: 'var(--fs-sm)', fontWeight: 600 }}>Showing</span>
              <div className="rpt-recap" style={{ flex: 1 }}>
                {recap.map(c => <span key={c.label} className="rpt-chip"><span className="rpt-chip-lbl">{c.label}</span>{c.value}</span>)}
              </div>
            </div>
          ) : (
            <span className="text-g400" style={{ fontSize: 'var(--fs-sm)' }}>Choose an intake and term in Filters, then Load Report</span>
          )}
          footer={<>
            <span className="text-g400 mr-auto" style={{ fontSize: 'var(--fs-sm)' }}>Intake and term are required. Lecturer and course unit are optional.</span>
            <button type="button" className="btn btn-primary btn-sm" onClick={loadReport} disabled={!canLoad} aria-busy={loading}>
              {loading
                ? <><i className="lni lni-spinner-arrow abd-spin" aria-hidden="true"></i> Loading…</>
                : <><i className="lni lni-bar-chart" aria-hidden="true"></i> Load Report</>}
            </button>
          </>}
        >
          <div className="rpt-filter-grid">
            <div className="fg m-0">
              <label className="lbl">Intake <span className="req">*</span></label>
              <SearchSelect placeholder="Select intake…" options={intakesQ.data ?? []} value={intakeGuid} onChange={onIntakeChange} disabled={loading} isLoading={intakesQ.isLoading} />
            </div>
            <div className="fg m-0">
              <label className="lbl">Term <span className="req">*</span></label>
              <SearchSelect
                placeholder={intakeGuid ? 'Select term…' : 'Select an intake first'}
                options={termsQ.data ?? []}
                value={term}
                onChange={onTermChange}
                disabled={loading || !intakeGuid || termsQ.isLoading}
                isLoading={termsQ.isLoading}
              />
            </div>
            <div className="fg m-0">
              <label className="lbl">Lecturer</label>
              <SearchSelect
                placeholder={scopeReady ? 'All lecturers' : 'Select a term first'}
                options={lecturersQ.data ?? []}
                value={lecturerGuid}
                onChange={onLecturerChange}
                disabled={loading || !scopeReady}
                isLoading={lecturersQ.isLoading}
              />
            </div>
            <div className="fg m-0">
              <label className="lbl">Course Unit</label>
              <SearchSelect
                placeholder={!scopeReady ? 'Select a term first' : !lecturerGuid ? 'Select a lecturer first' : 'All course units'}
                options={unitsQ.data ?? []}
                value={unitGuid}
                onChange={onUnitChange}
                disabled={loading || !scopeReady || !lecturerGuid}
                isLoading={unitsQ.isLoading}
              />
            </div>
          </div>
          {dropdownError && (
            <p className="abd-field-err" role="alert" style={{ marginTop: 8 }}>
              <i className="lni lni-warning" aria-hidden="true"></i> {reportErrorMessage(dropdownError, 'Could not load filter options. Please refresh and try again.')}
            </p>
          )}
        </FilterPanel>

        {phase === 'error' && (
          <div className="abd-alert" role="alert">
            <i className="lni lni-warning" aria-hidden="true"></i>
            <div>
              <strong>{errorMsg}</strong>
              <span>Open Filters and select Load Report to try again.</span>
            </div>
          </div>
        )}

        {phase === 'idle' && (
          <div className="card att-placeholder abd-placeholder">
            <span className="att-placeholder-icon"><i className="lni lni-calendar" aria-hidden="true"></i></span>
            <div className="att-placeholder-title">{canLoad ? 'Select Load Report to see the register' : 'Choose an intake and term to begin'}</div>
            <div className="att-placeholder-sub">One row per student and one column per session date. Leave lecturer and course unit empty to cover every subject.</div>
          </div>
        )}

        {loading && <ReportSkeleton showSummary={false} />}

        {phase === 'empty' && (
          <div className="card att-placeholder abd-placeholder">
            <span className="att-placeholder-icon att-placeholder-icon--amber"><i className="lni lni-search-alt" aria-hidden="true"></i></span>
            <div className="att-placeholder-title">{NOT_FOUND}</div>
            <div className="att-placeholder-sub">No attendance has been recorded for this selection yet. Try another term, or clear the lecturer and course unit.</div>
          </div>
        )}

        {report && phase === 'ready' && (
          <div className="abd-results tab-panel-in">
            <div className="card abd-panel">
              <div className="abd-context">
                <div className="abd-context-main">
                  <div className="abd-context-title">
                    <h2>{report.labels.intake}</h2>
                    <span className="abd-term-pill">{report.labels.term}</span>
                  </div>
                  <dl className="abd-context-meta">
                    <div><dt><i className="lni lni-user" aria-hidden="true"></i> Lecturer</dt><dd>{report.labels.lecturer ?? 'All lecturers'}</dd></div>
                    <div><dt><i className="lni lni-book" aria-hidden="true"></i> Course unit</dt><dd>{report.labels.unit ?? 'All course units'}</dd></div>
                    <div><dt>Key</dt><dd>P present, A absent, - no record</dd></div>
                  </dl>
                </div>
                <div className="flex items-center gap-3 flex-wrap">
                  <span className="abd-count" aria-live="polite"><strong className="tabular-nums">{report.totalCount}</strong> {report.totalCount === 1 ? 'student' : 'students'}</span>
                  <button type="button" className="btn btn-neu btn-sm" onClick={handleDownloadExcel} disabled={excelBusy} aria-busy={excelBusy}>
                    {excelBusy
                      ? <><i className="lni lni-spinner-arrow abd-spin" aria-hidden="true"></i> Downloading…</>
                      : <><i className="lni lni-download" aria-hidden="true"></i> Download Excel</>}
                  </button>
                  <button type="button" className="btn btn-outline btn-sm" onClick={handleExport} disabled={exportBusy} aria-busy={exportBusy}>
                    {exportBusy
                      ? <><i className="lni lni-spinner-arrow abd-spin" aria-hidden="true"></i> Exporting…</>
                      : <><i className="lni lni-cloud-upload" aria-hidden="true"></i> Export</>}
                  </button>
                </div>
              </div>

              <div className={`tbl-refetch-wrap${paging ? ' is-refetching' : ''}`} aria-busy={paging}>
                <ScrollTable className="rpt-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Reg No</th>
                        <th>Full Name</th>
                        {report.dates.map((d, i) => <th key={`${d}-${i}`} className="text-center" title={d}>{dayMonth(d)}</th>)}
                        <th className="num">Present</th>
                        <th className="num">Total</th>
                        <th className="num">%</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.items.map(r => (
                        <tr key={r.studentGuid}>
                          <td className="rpt-mono" style={{ whiteSpace: 'nowrap' }}>{r.studentRegNo || '—'}</td>
                          <td style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{r.studentName || '—'}</td>
                          {report.dates.map((d, i) => <SlotCell key={`${d}-${i}`} present={r.slots[i] ?? null} />)}
                          <td className="num">{r.presentCount}</td>
                          <td className="num">{r.totalCount}</td>
                          <td className="num"><AttendancePct pct={r.attendancePct} target={STUDENT_ATTENDANCE_TARGET} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </ScrollTable>
              </div>

              <div className="as-footer">
                <label className="as-page-size">
                  Show
                  <SearchSelect style={{ width: 80 }} options={PAGE_SIZES} value={String(report.pageSize)} onChange={v => goTo(1, +v)} disabled={paging} />
                  per page
                </label>
                <Pagination page={report.page} totalPages={totalPages} totalCount={report.totalCount} itemLabel="students" disabled={paging} onPageChange={p => goTo(p)} />
              </div>
            </div>
          </div>
        )}
      </div>
      <Toast toast={toast} />
      <ResultPopup result={result} onClose={() => setResult(null)} />
    </>
  )
}

function SlotCell({ present }: { present: boolean | null }) {
  if (present === null) return <td className="text-center text-g500" title="No record">-</td>
  return (
    <td className="text-center" title={present ? 'Present' : 'Absent'}>
      <span className={`abd-pct ${present ? 'is-ok' : 'is-low'}`}>{present ? 'P' : 'A'}</span>
    </td>
  )
}
