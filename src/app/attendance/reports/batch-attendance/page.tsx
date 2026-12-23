'use client'

import { useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AttendancePct, reportErrorMessage } from '@/components/attendance/reportShared'
import { FilterPanel } from '@/components/FilterPanel'
import { ActionResult, ResultPopup } from '@/components/modals/shared/ResultPopup'
import { Pagination } from '@/components/Pagination'
import { ScrollTable } from '@/components/ScrollTable'
import { SearchSelect } from '@/components/SearchSelect'
import { Toast } from '@/components/Toast'
import { useActionGuard } from '@/hooks/users/useActionGuard'
import {
  downloadBatchAttendanceExcel,
  exportBatchAttendanceReport,
  getBatchAttendancePreview,
  getReportBatches,
  getReportIntakes,
  getReportLecturers,
  getReportTerms,
  STUDENT_ATTENDANCE_TARGET,
  type BatchAttendanceFilters,
  type BatchAttendanceRow,
} from '@/lib/api/attendance/attendanceReports'
import { REPORT_STATUS } from '@/lib/api/finance/discountReport'
import { upsertReportJob } from '@/lib/reportDownloads'

const PAGE_SIZES = [15, 30, 50].map(n => ({ value: String(n), label: String(n) }))
const REPORT_KEY = ['attendance', 'reports', 'batch-attendance'] as const

interface Loaded {
  filters: BatchAttendanceFilters
  labels: { intake: string; term: string; batch: string; lecturer: string | null }
  items: BatchAttendanceRow[]
  totalCount: number
  page: number
  pageSize: number
}

type Phase = 'idle' | 'loading' | 'ready' | 'empty' | 'error'

/**
 * RPT-013 — Batch Attendance Report (/attendance/reports/batch-attendance).
 * Shows each lecturer's planned vs taken attendance and average student attendance %
 * for a batch within an intake and term.
 */
export default function BatchAttendanceReportPage() {
  const [toast, setToast] = useState<{ msg: string; type: string } | null>(null)
  function showToast(msg: string, type = '') {
    setToast({ msg, type })
    setTimeout(() => setToast(null), 3500)
  }
  const [result, setResult] = useState<ActionResult | null>(null)
  const guard = useActionGuard(showToast)
  const queryClient = useQueryClient()

  // ── Filters ───────────────────────────────────────────────────────────────
  const [intakeGuid, setIntakeGuid] = useState('')
  const [term, setTerm] = useState('')
  const [batchGuid, setBatchGuid] = useState('')
  const [lecturerGuid, setLecturerGuid] = useState('')

  const intakesQ = useQuery({ queryKey: [...REPORT_KEY, 'intakes'], queryFn: getReportIntakes, staleTime: Infinity })
  const termsQ = useQuery({
    queryKey: [...REPORT_KEY, 'terms', intakeGuid],
    queryFn: () => getReportTerms(intakeGuid),
    enabled: !!intakeGuid,
    staleTime: Infinity,
  })
  const batchesQ = useQuery({
    queryKey: [...REPORT_KEY, 'batches', intakeGuid],
    queryFn: () => getReportBatches(intakeGuid),
    enabled: !!intakeGuid,
    staleTime: Infinity,
  })
  const scopeReady = !!intakeGuid && !!term
  const lecturersQ = useQuery({
    queryKey: [...REPORT_KEY, 'lecturers', intakeGuid, term],
    queryFn: () => getReportLecturers(intakeGuid, +term),
    enabled: scopeReady,
    staleTime: Infinity,
  })

  const intakeLabel = intakesQ.data?.find(o => o.value === intakeGuid)?.label ?? ''
  const batchLabel = batchesQ.data?.find(o => o.value === batchGuid)?.label ?? ''
  const lecturerLabel = lecturersQ.data?.find(o => o.value === lecturerGuid)?.label ?? null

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
  const canLoad = !!intakeGuid && !!term && !!batchGuid && !loading
  const canDownload = phase === 'ready' && !!report && report.totalCount > 0 && !excelBusy
  const canExport = phase === 'ready' && !!report && report.totalCount > 0 && !exportBusy
  const dropdownError = [intakesQ, termsQ, batchesQ, lecturersQ].find(q => q.isError)?.error

  function resetReport() {
    loadSeqRef.current += 1
    setPaging(false)
    setReport(null)
    setLoadedLabels(null)
    setPhase('idle')
  }

  function onIntakeChange(v: string) {
    setIntakeGuid(v)
    setTerm('')
    setBatchGuid('')
    setLecturerGuid('')
    resetReport()
  }

  function onTermChange(v: string) {
    setTerm(v)
    setLecturerGuid('')
    resetReport()
  }

  function onBatchChange(v: string) {
    setBatchGuid(v)
    resetReport()
  }

  function onLecturerChange(v: string) {
    setLecturerGuid(v)
    resetReport()
  }

  async function loadReport() {
    if (!canLoad) return
    const seq = ++loadSeqRef.current
    const filters: BatchAttendanceFilters = {
      intakeGuid,
      term: +term,
      batchGuid,
      lecturerEmployeeGuid: lecturerGuid || null,
    }
    const pageSize = report?.pageSize ?? 15
    const labels: Loaded['labels'] = { intake: intakeLabel, term: `Term ${term}`, batch: batchLabel, lecturer: lecturerLabel }
    setLoadedLabels(labels)
    setPaging(false)
    setPhase('loading')
    setFiltersOpen(false)
    try {
      const res = await getBatchAttendancePreview(filters, 1, pageSize)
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

  async function goTo(page: number, pageSize = report?.pageSize ?? 15) {
    if (!report) return
    const seq = ++loadSeqRef.current
    setPaging(true)
    try {
      const res = await getBatchAttendancePreview(report.filters, page, pageSize)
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
    guard('export', async () => {
      setExcelBusy(true)
      try {
        const { mock } = await downloadBatchAttendanceExcel(report.filters)
        if (mock) showToast('Preview mode: batch-attendance-report.xlsx downloads here with the real API.')
      } catch (e) {
        setResult({
          ok: false,
          title: "Couldn't Download Excel",
          msg: reportErrorMessage(e, 'Excel generation failed. Please try again.', 'No attendance records found for the selected filters.'),
        })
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
        const job = await exportBatchAttendanceReport(report.filters)
        upsertReportJob(queryClient, {
          reportJobGuid: job.jobId,
          reportType: job.reportType,
          reportName: 'Batch Attendance Report',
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
        showToast(`Export queued (Job: ${job.jobId}).`, 'success')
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
  const termPlaceholder = !intakeGuid ? 'Select an intake first' : termsQ.isLoading ? 'Loading terms…' : 'Select term…'
  const batchPlaceholder = !intakeGuid ? 'Select an intake first' : batchesQ.isLoading ? 'Loading batches…' : 'Select batch…'

  const recap: { label: string; value: string }[] = loadedLabels ? [
    { label: 'Intake', value: loadedLabels.intake },
    { label: 'Term', value: loadedLabels.term },
    { label: 'Batch', value: loadedLabels.batch },
    ...(loadedLabels.lecturer ? [{ label: 'Lecturer', value: loadedLabels.lecturer }] : []),
  ] : []

  return (
    <>
      <div className="page active" id="page-attendance-batch-report">
        <div className="pg-hdr">
          <div>
            <div className="pg-title">Batch Attendance Report</div>
            <div className="pg-sub">Planned vs taken attendance and average student attendance % per course unit for a batch</div>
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
            <span className="text-g400" style={{ fontSize: 'var(--fs-sm)' }}>Choose intake, term, and batch in Filters, then Load Report</span>
          )}
          footer={(
            <>
              <span className="text-g400 mr-auto" style={{ fontSize: 'var(--fs-sm)' }}>
                Intake, term, and batch are required. Lecturer is optional.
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
              <label className="lbl">Intake <span className="req">*</span></label>
              <SearchSelect placeholder="Select intake…" options={intakesQ.data ?? []} value={intakeGuid} onChange={onIntakeChange} disabled={loading} isLoading={intakesQ.isLoading} />
            </div>
            <div className="fg m-0">
              <label className="lbl">Term <span className="req">*</span></label>
              <SearchSelect
                placeholder={termPlaceholder}
                options={termsQ.data ?? []}
                value={term}
                onChange={onTermChange}
                disabled={loading || !intakeGuid || termsQ.isLoading}
                isLoading={termsQ.isLoading}
              />
            </div>
            <div className="fg m-0">
              <label className="lbl">Batch <span className="req">*</span></label>
              <SearchSelect
                placeholder={batchPlaceholder}
                options={batchesQ.data ?? []}
                value={batchGuid}
                onChange={onBatchChange}
                disabled={loading || !intakeGuid || batchesQ.isLoading}
                isLoading={batchesQ.isLoading}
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
            <div className="att-placeholder-title">{canLoad ? 'Select Load Report to see batch attendance' : 'Choose intake, term, and batch to begin'}</div>
            <div className="att-placeholder-sub">
              Each row shows one lecturer–course unit combination for the selected batch with planned, taken, and average attendance %.
            </div>
          </div>
        )}

        {phase === 'empty' && (
          <div className="card att-placeholder abd-placeholder">
            <span className="att-placeholder-icon att-placeholder-icon--amber"><i className="lni lni-search-alt" aria-hidden="true"></i></span>
            <div className="att-placeholder-title">No attendance records found for the selected filters.</div>
            <div className="att-placeholder-sub">
              {lecturerGuid
                ? 'No sessions match this lecturer for the selected batch. Clear the lecturer filter to see all lecturers.'
                : 'No attendance sessions have been recorded for this batch in the selected intake and term.'}
            </div>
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
                    <span className="abd-term-pill">{report.labels.batch}</span>
                  </div>
                  <dl className="abd-context-meta">
                    <div><dt><i className="lni lni-user" aria-hidden="true"></i> Lecturer</dt><dd>{report.labels.lecturer ?? 'All lecturers'}</dd></div>
                  </dl>
                </div>
                <div className="flex items-center gap-3 flex-wrap">
                  <span className="abd-count" aria-live="polite"><strong className="tabular-nums">{report.totalCount}</strong> {report.totalCount === 1 ? 'unit' : 'units'}</span>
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
                        <th>Lecturer</th>
                        <th>Unit Code</th>
                        <th>Unit Name</th>
                        <th className="num">Planned</th>
                        <th className="num">Taken</th>
                        <th className="num">Avg Attendance %</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.items.map((r, i) => (
                        <tr key={`${r.lecturerEmployeeGuid}-${r.courseUnitGuid}-${i}`}>
                          <td className="text-g400">{(report.page - 1) * report.pageSize + i + 1}</td>
                          <td style={{ fontWeight: 600 }}>{r.lecturerName || '—'}</td>
                          <td className="rpt-mono">{r.courseUnitCode || '—'}</td>
                          <td>{r.courseUnitName || '—'}</td>
                          <td className="num">{r.plannedAttendance}</td>
                          <td className="num">{r.attendanceTaken}</td>
                          <td className="num"><AttendancePct pct={r.averageAttendancePct} target={STUDENT_ATTENDANCE_TARGET} /></td>
                        </tr>
                      ))}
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
                <Pagination page={report.page} totalPages={totalPages} totalCount={report.totalCount} itemLabel="units" disabled={paging || loading} onPageChange={p => goTo(p)} />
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
