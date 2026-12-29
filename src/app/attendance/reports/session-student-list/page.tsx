'use client'

import { useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { fmtDate, fmtTime } from '@/components/attendance/attShared'
import { ReportSkeleton, reportErrorMessage } from '@/components/attendance/reportShared'
import DatePicker from '@/components/DatePicker'
import { FilterPanel } from '@/components/FilterPanel'
import { ActionResult, ResultPopup } from '@/components/modals/shared/ResultPopup'
import { Pagination } from '@/components/Pagination'
import { ScrollTable } from '@/components/ScrollTable'
import { SearchSelect } from '@/components/SearchSelect'
import { Toast } from '@/components/Toast'
import { useActionGuard } from '@/hooks/users/useActionGuard'
import {
  downloadSessionStudentListExcel, exportSessionStudentList, getReportIntakes, getReportLecturers, getReportTerms,
  getReportTimetables, getSessionStudentListPreview,
  type ReportTimetable, type SessionStudentListFilters, type SessionStudentListRow,
} from '@/lib/api/attendance/attendanceReports'
import { AuthError } from '@/lib/api/client'
import { REPORT_STATUS } from '@/lib/api/finance/discountReport'
import { upsertReportJob } from '@/lib/reportDownloads'

const PAGE_SIZES = [15, 30, 50].map(n => ({ value: String(n), label: String(n) }))
const DEFAULT_PAGE_SIZE = 50
const REPORT_KEY = ['attendance', 'reports'] as const
const NOT_FOUND = 'No session found for the selected timetable and date.'

interface Loaded {
  filters: SessionStudentListFilters
  timetable: ReportTimetable
  items: SessionStudentListRow[]
  totalCount: number
  page: number
  pageSize: number
}

type Phase = 'idle' | 'loading' | 'ready' | 'empty' | 'error'

// RPT-014 — Session Student List (erp-docs/pages/assessment/
// session-student-list-report-page.md): the students of one timetable session
// on one date. No endpoint lists every timetable, so Intake → Term → Lecturer
// narrow it first, as on Attendance by Date.
export default function SessionStudentListReportPage() {
  const [toast, setToast] = useState<{ msg: string; type: string } | null>(null)
  function showToast(msg: string, type = '') { setToast({ msg, type }); setTimeout(() => setToast(null), 3500) }
  const [result, setResult] = useState<ActionResult | null>(null)
  const guard = useActionGuard(showToast)
  const queryClient = useQueryClient()

  // ── Filters ──
  const [intakeGuid, setIntakeGuid] = useState('')
  const [term, setTerm] = useState('')
  const [lecturerGuid, setLecturerGuid] = useState('')
  const [timetableGuid, setTimetableGuid] = useState('')
  const [date, setDate] = useState('')

  const scopeReady = !!intakeGuid && !!term
  const intakesQ = useQuery({ queryKey: [...REPORT_KEY, 'intakes'], queryFn: getReportIntakes, staleTime: Infinity })
  const termsQ = useQuery({ queryKey: [...REPORT_KEY, 'terms', intakeGuid], queryFn: () => getReportTerms(intakeGuid), enabled: !!intakeGuid, staleTime: Infinity })
  const lecturersQ = useQuery({
    queryKey: [...REPORT_KEY, 'lecturers', intakeGuid, term],
    queryFn: () => getReportLecturers(intakeGuid, +term),
    enabled: scopeReady,
    staleTime: Infinity,
  })
  const timetablesQ = useQuery({
    queryKey: [...REPORT_KEY, 'timetables', intakeGuid, term, lecturerGuid],
    queryFn: () => getReportTimetables(intakeGuid, +term, lecturerGuid),
    enabled: scopeReady && !!lecturerGuid,
    staleTime: Infinity,
  })
  const timetableOptions = useMemo(() => (timetablesQ.data ?? []).map(t => ({
    value: t.timetableGuid,
    label: `${t.courseUnitCode} ${t.courseUnitName} · ${t.batchCode} · ${t.dayName.slice(0, 3)} ${fmtTime(t.startTime)}–${fmtTime(t.endTime)}`,
  })), [timetablesQ.data])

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
  const canLoad = !!timetableGuid && !!date && !loading
  const dropdownError = [intakesQ, termsQ, lecturersQ, timetablesQ].find(q => q.isError)?.error

  function resetReport() {
    loadSeqRef.current += 1
    setPaging(false)
    setReport(null)
    setPhase('idle')
  }

  // Each level clears the ones below it. The date stays.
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
    onTimetableChange('')
  }

  function onTimetableChange(v: string) {
    setTimetableGuid(v)
    resetReport()
  }

  function onDateChange(v: string) {
    if (v === date) return
    setDate(v)
    resetReport()
  }

  async function loadReport() {
    if (!canLoad) return
    const timetable = timetablesQ.data?.find(t => t.timetableGuid === timetableGuid)
    if (!timetable) return
    const filters: SessionStudentListFilters = { timetableGuid, date }
    const seq = ++loadSeqRef.current
    const pageSize = report?.pageSize ?? DEFAULT_PAGE_SIZE
    setPaging(false)
    setPhase('loading')
    setFiltersOpen(false)
    try {
      const res = await getSessionStudentListPreview(filters, 1, pageSize)
      if (seq !== loadSeqRef.current) return
      if (res.totalCount === 0) {
        setReport(null)
        setPhase('empty')
        return
      }
      setReport({ filters, timetable, items: res.items, totalCount: res.totalCount, page: 1, pageSize })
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
      const res = await getSessionStudentListPreview(report.filters, page, pageSize)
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
        const { mock } = await downloadSessionStudentListExcel(report.filters)
        if (mock) showToast('Preview mode: session-student-list.xlsx downloads here with the real API.')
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
        const job = await exportSessionStudentList(report.filters)
        upsertReportJob(queryClient, {
          reportJobGuid: job.jobId,
          reportType: 'attendance.session-student-list',
          reportName: 'Session Student List Report',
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
    { label: 'Timetable', value: `${report.timetable.courseUnitCode} · ${report.timetable.batchCode} · ${report.timetable.dayName.slice(0, 3)} ${fmtTime(report.timetable.startTime)}–${fmtTime(report.timetable.endTime)}` },
    { label: 'Date', value: fmtDate(report.filters.date) },
  ] : []

  return (
    <>
      <div className="page active" id="page-session-student-list">
        <div className="pg-hdr">
          <div>
            <div className="pg-title">Session Student List</div>
            <div className="pg-sub">Every student of one timetable session on a chosen date, with their attendance</div>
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
            <span className="text-g400" style={{ fontSize: 'var(--fs-sm)' }}>Choose a timetable and date in Filters, then Load Report</span>
          )}
          footer={<>
            <span className="text-g400 mr-auto" style={{ fontSize: 'var(--fs-sm)' }}>All filters are required.</span>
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
            <div className="fg m-0 span2">
              <label className="lbl">Lecturer <span className="req">*</span></label>
              <SearchSelect
                placeholder={scopeReady ? (lecturersQ.data?.length === 0 ? 'No lecturers timetabled this term' : 'Select lecturer…') : 'Select a term first'}
                options={lecturersQ.data ?? []}
                value={lecturerGuid}
                onChange={onLecturerChange}
                disabled={loading || !scopeReady}
                isLoading={lecturersQ.isLoading}
              />
            </div>
            <div className="fg m-0 span2">
              <label className="lbl">Timetable <span className="req">*</span></label>
              <SearchSelect
                placeholder={!lecturerGuid ? 'Select a lecturer first' : timetablesQ.data?.length === 0 ? 'No timetabled slots for this lecturer' : 'Select timetable…'}
                options={timetableOptions}
                value={timetableGuid}
                onChange={onTimetableChange}
                disabled={loading || !lecturerGuid}
                isLoading={timetablesQ.isLoading}
              />
            </div>
            <div className="fg m-0">
              <label className="lbl">Date <span className="req">*</span></label>
              <DatePicker value={date} onChange={onDateChange} disabled={loading} />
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
            <span className="att-placeholder-icon"><i className="lni lni-users" aria-hidden="true"></i></span>
            <div className="att-placeholder-title">{canLoad ? 'Select Load Report to see the students' : 'Choose a timetable and date to begin'}</div>
            <div className="att-placeholder-sub">In Filters, pick the intake, term and lecturer, then the timetable and the date of the session.</div>
          </div>
        )}

        {loading && <ReportSkeleton showSummary={false} />}

        {phase === 'empty' && (
          <div className="card att-placeholder abd-placeholder">
            <span className="att-placeholder-icon att-placeholder-icon--amber"><i className="lni lni-search-alt" aria-hidden="true"></i></span>
            <div className="att-placeholder-title">{NOT_FOUND}</div>
            <div className="att-placeholder-sub">Check that the date falls on the timetable&apos;s day, or choose another date.</div>
          </div>
        )}

        {report && phase === 'ready' && (
          <div className="abd-results tab-panel-in">
            <div className="card abd-panel">
              <div className="abd-context">
                <div className="abd-context-main">
                  <div className="abd-context-title">
                    <span className="as-code">{report.timetable.courseUnitCode}</span>
                    <h2>{report.timetable.courseUnitName}</h2>
                  </div>
                  <dl className="abd-context-meta">
                    <div><dt><i className="lni lni-calendar" aria-hidden="true"></i> Date</dt><dd>{fmtDate(report.filters.date)}</dd></div>
                    <div><dt><i className="lni lni-alarm-clock" aria-hidden="true"></i> Slot</dt><dd>{report.timetable.dayName} · {fmtTime(report.timetable.startTime)}–{fmtTime(report.timetable.endTime)}</dd></div>
                    <div><dt><i className="lni lni-users" aria-hidden="true"></i> Batch</dt><dd>{report.timetable.batchCode}</dd></div>
                    <div><dt><i className="lni lni-user" aria-hidden="true"></i> Lecturer</dt><dd>{report.timetable.lecturerName}</dd></div>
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
                        <th>#</th>
                        <th>Reg No</th>
                        <th>Full Name</th>
                        <th>Reg Status</th>
                        <th>Category</th>
                        <th>Attendance</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.items.map((r, i) => (
                        <tr key={r.studentGuid}>
                          <td className="text-g400">{(report.page - 1) * report.pageSize + i + 1}</td>
                          <td className="rpt-mono">{r.studentRegNo || '—'}</td>
                          <td style={{ fontWeight: 600 }}>{r.studentName || '—'}</td>
                          <td>{r.regStatusName || '—'}</td>
                          <td>{r.category}</td>
                          <td>
                            {r.isPresent === null
                              ? <span title="No record">-</span>
                              : <span className={`badge ${r.isPresent ? 'badge-green' : 'badge-red'}`}>{r.isPresent ? 'Present' : 'Absent'}</span>}
                          </td>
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
