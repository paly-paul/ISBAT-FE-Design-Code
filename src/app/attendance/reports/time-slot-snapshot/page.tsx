'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { reportErrorMessage } from '@/components/attendance/reportShared'
import { AuthError } from '@/lib/api/client'
import DatePicker from '@/components/DatePicker'
import { FilterPanel } from '@/components/FilterPanel'
import { ActionResult, ResultPopup } from '@/components/modals/shared/ResultPopup'
import { Pagination } from '@/components/Pagination'
import { ScrollTable } from '@/components/ScrollTable'
import { SearchSelect } from '@/components/SearchSelect'
import TimePicker from '@/components/TimePicker'
import { Toast } from '@/components/Toast'
import { useActionGuard } from '@/hooks/users/useActionGuard'
import { getBatchDropdown } from '@/lib/api/academic/batch'
import { getCourseUnitDropdown } from '@/lib/api/academic/courseUnit'
import { getRoomDropdown } from '@/lib/api/academic/timetable'
import {
  downloadTimeSlotSnapshotExcel,
  exportTimeSlotSnapshotReport,
  getTimeSlotSnapshotPreview,
  type TimeSlotSnapshotFilters,
  type TimeSlotSnapshotRow,
} from '@/lib/api/attendance/attendanceReports'
import { getEmployeeDropdown } from '@/lib/api/employee/employee'
import { REPORT_STATUS } from '@/lib/api/finance/discountReport'
import { fmtReportDate } from '@/lib/reportFormat'
import { upsertReportJob } from '@/lib/reportDownloads'

const TERM_OPTIONS = [
  { value: '', label: 'All terms' },
  { value: '1', label: 'Term 1' },
  { value: '2', label: 'Term 2' },
]
const PAGE_SIZES = [15, 30, 50].map(n => ({ value: String(n), label: String(n) }))

interface Loaded {
  filters: TimeSlotSnapshotFilters
  labels: { date: string; startTime: string; term: string | null }
  items: TimeSlotSnapshotRow[]
  totalCount: number
  page: number
  pageSize: number
}

type Phase = 'idle' | 'loading' | 'ready' | 'empty' | 'error'

function fmtTime(t: string | null | undefined): string {
  if (!t) return '—'
  return t.length >= 5 ? t.slice(0, 5) : t
}

/**
 * RPT-017 — Time-Slot Snapshot Report (/attendance/reports/time-slot-snapshot).
 * Shows all timetable sessions running at a specific date and start time across rooms.
 */
export default function TimeSlotSnapshotReportPage() {
  const [toast, setToast] = useState<{ msg: string; type: string } | null>(null)
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  function showToast(msg: string, type = '') {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    setToast({ msg, type })
    toastTimerRef.current = setTimeout(() => { setToast(null); toastTimerRef.current = null }, 3500)
  }
  useEffect(() => () => { if (toastTimerRef.current) clearTimeout(toastTimerRef.current) }, [])
  const [result, setResult] = useState<ActionResult | null>(null)
  const guard = useActionGuard(showToast)
  const queryClient = useQueryClient()

  // ── Filters ───────────────────────────────────────────────────────────────
  const [date, setDate] = useState('')
  const [startTime, setStartTime] = useState('')
  const [timePending, setTimePending] = useState(false)
  const [term, setTerm] = useState('')

  // ── Report state ──────────────────────────────────────────────────────────
  const [filtersOpen, setFiltersOpen] = useState(true)
  const [phase, setPhase] = useState<Phase>('idle')
  const [report, setReport] = useState<Loaded | null>(null)
  const [loadedLabels, setLoadedLabels] = useState<Loaded['labels'] | null>(null)
  const [errorMsg, setErrorMsg] = useState('')
  const [paging, setPaging] = useState(false)
  const [excelBusy, setExcelBusy] = useState(false)
  const [exportBusy, setExportBusy] = useState(false)
  const loadSeqRef = useRef(0)

  const loading = phase === 'loading'
  const canLoad = !!date && !!startTime && !timePending && !loading
  const canDownload = phase === 'ready' && !!report && report.totalCount > 0 && !excelBusy
  const canExport = phase === 'ready' && !!report && report.totalCount > 0 && !exportBusy

  // The live backend returns GUIDs (roomGuid, courseUnitGuid, batchGuid,
  // lecturerEmployeeGuid) without display names; resolve them once on demand
  // from cached dropdowns when rows are ready.
  const hasUnresolvedNames = phase === 'ready' && !!report?.items.some(
    r => (!r.roomCode && r.roomGuid) || (!r.courseUnitCode && r.courseUnitGuid) || (!r.lecturerName && r.lecturerEmployeeGuid) || (!r.batchName && r.batchGuid),
  )
  const roomsQ = useQuery({ queryKey: ['academic', 'rooms', 'dropdown'], queryFn: getRoomDropdown, enabled: hasUnresolvedNames, staleTime: Infinity })
  const unitsQ = useQuery({ queryKey: ['academic', 'courseunits', 'dropdown'], queryFn: () => getCourseUnitDropdown(), enabled: hasUnresolvedNames, staleTime: Infinity })
  const employeesQ = useQuery({ queryKey: ['users', 'employees', 'dropdown'], queryFn: getEmployeeDropdown, enabled: hasUnresolvedNames, staleTime: Infinity })
  const batchesQ = useQuery({ queryKey: ['academic', 'batches', 'dropdown', 'all'], queryFn: () => getBatchDropdown(), enabled: hasUnresolvedNames, staleTime: Infinity })

  const roomMap = useMemo(() => new Map((roomsQ.data ?? []).map(r => [r.roomGuid, r.roomCode])), [roomsQ.data])
  const unitMap = useMemo(() => new Map((unitsQ.data ?? []).map(u => [u.courseUnitGuid, u])), [unitsQ.data])
  const employeeMap = useMemo(() => new Map((employeesQ.data ?? []).map(e => [e.employeeGuid, e.displayName])), [employeesQ.data])
  const batchMap = useMemo(() => new Map((batchesQ.data ?? []).map(b => [b.batchGuid, b.batchCode])), [batchesQ.data])

  function resetReport() {
    loadSeqRef.current += 1
    setReport(null)
    setLoadedLabels(null)
    setPhase('idle')
  }

  function onDateChange(v: string) {
    setDate(v)
    resetReport()
  }

  function onStartTimeChange(v: string) {
    setStartTime(v)
    resetReport()
  }

  function onTermChange(v: string) {
    setTerm(v)
    resetReport()
  }

  async function loadReport() {
    if (!canLoad) return
    const seq = ++loadSeqRef.current
    const filters: TimeSlotSnapshotFilters = {
      date,
      startTime,
      term: term ? +term : null,
    }
    const pageSize = report?.pageSize ?? 50
    const labels: Loaded['labels'] = {
      date: fmtReportDate(date),
      startTime: fmtTime(startTime),
      term: term ? `Term ${term}` : null,
    }
    setLoadedLabels(labels)
    setPhase('loading')
    setFiltersOpen(false)
    try {
      const res = await getTimeSlotSnapshotPreview(filters, 1, pageSize)
      if (seq !== loadSeqRef.current) return
      if (res.totalCount === 0) {
        setReport(null)
        setPhase('empty')
        return
      }
      setReport({
        filters,
        labels,
        items: res.items,
        totalCount: res.totalCount,
        page: 1,
        pageSize,
      })
      setPhase('ready')
    } catch (e) {
      if (seq !== loadSeqRef.current) return
      setReport(null)
      setErrorMsg(reportErrorMessage(e, 'Failed to load report. Please try again.'))
      setPhase('error')
    }
  }

  async function goTo(page: number, pageSize = report?.pageSize ?? 50) {
    if (!report) return
    const seq = loadSeqRef.current
    setPaging(true)
    try {
      const res = await getTimeSlotSnapshotPreview(report.filters, page, pageSize)
      if (seq !== loadSeqRef.current) return
      setReport({ ...report, items: res.items, totalCount: res.totalCount, page, pageSize })
    } catch {
      if (seq === loadSeqRef.current) {
        setResult({ ok: false, title: "Couldn't Load Page", msg: 'Failed to load that page. Please try again.' })
      }
    } finally {
      if (seq === loadSeqRef.current) setPaging(false)
    }
  }

  function handleDownloadExcel() {
    if (!report) return
    guard('get', async () => {
      setExcelBusy(true)
      try {
        const { mock } = await downloadTimeSlotSnapshotExcel(report.filters)
        if (mock) showToast('Preview mode: time-slot-snapshot.xlsx downloads here with the real API.')
      } catch (e) {
        if (e instanceof AuthError && (e.status === 404 || e.code === 'not_found')) {
          showToast('No sessions found for the selected date and time slot.', 'error')
        } else {
          setResult({
            ok: false,
            title: "Couldn't Download Excel",
            msg: reportErrorMessage(e, 'Excel generation failed. Please try again.', 'No sessions found for the selected date and time slot.'),
          })
        }
      } finally {
        setExcelBusy(false)
      }
    }, 'this report')
  }

  function handleBackgroundExport() {
    if (!report) return
    guard('export', async () => {
      setExportBusy(true)
      try {
        const job = await exportTimeSlotSnapshotReport(report.filters)
        upsertReportJob(queryClient, {
          reportJobGuid: job.jobId,
          reportType: 'attendance.time-slot-snapshot-report',
          reportName: 'Time-Slot Snapshot Report',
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
        setResult({
          ok: false,
          title: "Couldn't Start Export",
          msg: reportErrorMessage(e, 'Failed to enqueue background export. Please try again.'),
        })
      } finally {
        setExportBusy(false)
      }
    }, 'this report')
  }

  const totalPages = report ? Math.max(1, Math.ceil(report.totalCount / report.pageSize)) : 1

  const recap: { label: string; value: string }[] = loadedLabels ? [
    { label: 'Date', value: loadedLabels.date },
    { label: 'Start Time', value: loadedLabels.startTime },
    ...(loadedLabels.term ? [{ label: 'Term', value: loadedLabels.term }] : []),
  ] : []

  return (
    <>
      <div className="page active" id="page-attendance-time-slot-snapshot">
        <div className="pg-hdr">
          <div>
            <div className="pg-title">Time-Slot Snapshot Report</div>
            <div className="pg-sub">Timetable sessions running across rooms at a specific date and start time</div>
          </div>
        </div>

        <FilterPanel
          open={filtersOpen}
          onOpenChange={setFiltersOpen}
          activeCount={recap.length}
          leading={loadedLabels ? (
            <div className="flex items-center gap-3 flex-wrap">
              <span className="text-g500" style={{ fontSize: 'var(--fs-sm)', fontWeight: 600 }}>Showing</span>
              <div className="rpt-recap" style={{ flex: 1 }}>
                {recap.map(c => <span key={c.label} className="rpt-chip"><span className="rpt-chip-lbl">{c.label}</span>{c.value}</span>)}
              </div>
            </div>
          ) : (
            <span className="text-g400" style={{ fontSize: 'var(--fs-sm)' }}>Choose date and start time in Filters, then Load Report</span>
          )}
          footer={(
            <>
              <span className="text-g400 mr-auto" style={{ fontSize: 'var(--fs-sm)' }}>
                Date and Start Time are required. Term is optional.
              </span>
              <button type="button" className="btn btn-primary btn-sm" onClick={loadReport} disabled={!canLoad} aria-busy={loading}>
                {loading
                  ? <><i className="lni lni-spinner-arrow abd-spin" aria-hidden="true"></i> Loading…</>
                  : <><i className="lni lni-bar-chart" aria-hidden="true"></i> Load Report</>}
              </button>
            </>
          )}
        >
          <div className="rpt-filter-grid">
            <div className="fg m-0">
              <label className="lbl">Date <span className="req">*</span></label>
              <DatePicker value={date} onChange={onDateChange} />
            </div>
            <div className="fg m-0">
              <label className="lbl">Start Time <span className="req">*</span></label>
              <TimePicker value={startTime} onChange={onStartTimeChange} onPendingInputChange={setTimePending} disabled={loading} />
            </div>
            <div className="fg m-0 span2">
              <label className="lbl">Term</label>
              <SearchSelect
                placeholder="All terms"
                options={TERM_OPTIONS}
                value={term}
                onChange={onTermChange}
                disabled={loading}
              />
            </div>
          </div>
        </FilterPanel>

        {phase === 'error' && (
          <div className="abd-alert" role="alert">
            <i className="lni lni-warning" aria-hidden="true"></i>
            <div style={{ flex: 1 }}>
              <strong>{errorMsg}</strong>
              <span>Try again or adjust your filters.</span>
            </div>
            <button type="button" className="btn btn-neu btn-sm" onClick={loadReport}>
              <i className="lni lni-reload" aria-hidden="true" /> Retry
            </button>
          </div>
        )}

        {phase === 'idle' && (
          <div className="card att-placeholder abd-placeholder">
            <span className="att-placeholder-icon"><i className="lni lni-calendar" aria-hidden="true"></i></span>
            <div className="att-placeholder-title">{canLoad ? 'Select Load Report to view sessions' : 'Choose a date and start time to begin'}</div>
            <div className="att-placeholder-sub">
              Lists every timetable session whose slot starts at the selected time, with room, lecturer, batch, and attendance counts.
            </div>
          </div>
        )}

        {phase === 'empty' && (
          <div className="card att-placeholder abd-placeholder">
            <span className="att-placeholder-icon att-placeholder-icon--amber"><i className="lni lni-search-alt" aria-hidden="true"></i></span>
            <div className="att-placeholder-title">No sessions found for the selected date and time slot.</div>
            <div className="att-placeholder-sub">
              {term
                ? 'Try clearing the Term filter or picking a different date or start time.'
                : 'No timetable sessions are scheduled to start at this exact time on the selected date.'}
            </div>
          </div>
        )}

        {report && phase === 'ready' && (
          <div className="abd-results tab-panel-in">
            <div className="card abd-panel">
              <div className="abd-context">
                <div className="abd-context-main">
                  <div className="abd-context-title">
                    <h2>{report.labels.date}</h2>
                    <span className="abd-term-pill">{report.labels.startTime}</span>
                    {report.labels.term && <span className="abd-term-pill">{report.labels.term}</span>}
                  </div>
                </div>
                <div className="flex items-center gap-3 flex-wrap">
                  <span className="abd-count" aria-live="polite"><strong className="tabular-nums">{report.totalCount}</strong> {report.totalCount === 1 ? 'session' : 'sessions'}</span>
                  <button type="button" className="btn btn-neu btn-sm" onClick={handleDownloadExcel} disabled={!canDownload} aria-busy={excelBusy}>
                    {excelBusy
                      ? <><i className="lni lni-spinner-arrow abd-spin" aria-hidden="true"></i> Downloading…</>
                      : <><i className="lni lni-download" aria-hidden="true"></i> Download Excel</>}
                  </button>
                  <button type="button" className="btn btn-outline btn-sm" onClick={handleBackgroundExport} disabled={!canExport} aria-busy={exportBusy}>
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
                        <th>Room</th>
                        <th>Unit Code</th>
                        <th>Unit Name</th>
                        <th>Lecturer</th>
                        <th>Batch</th>
                        <th>Term</th>
                        <th>Start</th>
                        <th>End</th>
                        <th className="num">Total</th>
                        <th className="num">Present</th>
                        <th className="num">Absent</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.items.map((r, i) => {
                        const unit = r.courseUnitGuid ? unitMap.get(r.courseUnitGuid) : undefined
                        const roomCode = r.roomCode || (r.roomGuid ? roomMap.get(r.roomGuid) : undefined)
                        const unitCode = r.courseUnitCode || unit?.courseUnitCode?.trim()
                        const unitName = r.courseUnitName || unit?.courseUnitName?.trim()
                        const lecturerName = r.lecturerName || (r.lecturerEmployeeGuid ? employeeMap.get(r.lecturerEmployeeGuid) : undefined)
                        const batchName = r.batchName || (r.batchGuid ? batchMap.get(r.batchGuid) : undefined)
                        return (
                          <tr key={`${r.timetableGuid}-${i}`}>
                            <td className="text-g400">{(report.page - 1) * report.pageSize + i + 1}</td>
                            <td className="rpt-mono">{roomCode || '-'}</td>
                            <td className="rpt-mono">{unitCode || '—'}</td>
                            <td style={{ fontWeight: 600 }}>{unitName || '—'}</td>
                            <td>{lecturerName || '—'}</td>
                            <td>{batchName || '—'}</td>
                            <td>Term {r.term}</td>
                            <td className="rpt-mono">{r.startTime ? fmtTime(r.startTime) : report.labels.startTime}</td>
                            <td className="rpt-mono">{fmtTime(r.endTime)}</td>
                            <td className="num">{r.totalStudents}</td>
                            <td className="num">{r.presentCount}</td>
                            <td className="num">{r.absentCount}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </ScrollTable>
              </div>

              <div className="as-footer">
                <label className="as-page-size">
                  Show
                  <SearchSelect style={{ width: 80 }} options={PAGE_SIZES} value={String(report.pageSize)} onChange={v => goTo(1, +v)} disabled={paging || loading} />
                  per page
                </label>
                <Pagination page={report.page} totalPages={totalPages} totalCount={report.totalCount} itemLabel="sessions" disabled={paging || loading} onPageChange={p => goTo(p)} />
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
