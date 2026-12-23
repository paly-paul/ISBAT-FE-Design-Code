'use client'

import { useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { reportErrorMessage } from '@/components/attendance/reportShared'
import { FilterPanel } from '@/components/FilterPanel'
import { ActionResult, ResultPopup } from '@/components/modals/shared/ResultPopup'
import { Pagination } from '@/components/Pagination'
import { ScrollTable } from '@/components/ScrollTable'
import { SearchSelect } from '@/components/SearchSelect'
import { Toast } from '@/components/Toast'
import { useActionGuard } from '@/hooks/users/useActionGuard'
import {
  downloadClassSignInTimeExcel,
  exportClassSignInTimeReport,
  getClassSignInTimePreview,
  getReportIntakes,
  getReportLecturers,
  getReportTerms,
  type ClassSignInTimeFilters,
  type ClassSignInTimeRow,
} from '@/lib/api/attendance/attendanceReports'
import { REPORT_STATUS } from '@/lib/api/finance/discountReport'
import { upsertReportJob } from '@/lib/reportDownloads'
import { fmtReportDate } from '@/lib/reportFormat'

const PAGE_SIZES = [15, 30, 50].map(n => ({ value: String(n), label: String(n) }))
const REPORT_KEY = ['attendance', 'reports', 'class-signin-time'] as const

interface Loaded {
  filters: ClassSignInTimeFilters
  labels: { intake: string; term: string; lecturer: string | null }
  items: ClassSignInTimeRow[]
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
 * RPT-015 — Class Sign-In Time Report (/attendance/reports/class-signin-time).
 * Lists every completed class session for an intake and term, with room,
 * scheduled time slot, head count, and present count.
 */
export default function ClassSignInTimeReportPage() {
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
  const [lecturerGuid, setLecturerGuid] = useState('')

  const intakesQ = useQuery({ queryKey: [...REPORT_KEY, 'intakes'], queryFn: getReportIntakes, staleTime: Infinity })
  const termsQ = useQuery({
    queryKey: [...REPORT_KEY, 'terms', intakeGuid],
    queryFn: () => getReportTerms(intakeGuid),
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
  const canLoad = scopeReady && !loading
  const canDownload = phase === 'ready' && !!report && report.totalCount > 0 && !excelBusy
  const canExport = phase === 'ready' && !!report && report.totalCount > 0 && !exportBusy
  const dropdownError = [intakesQ, termsQ, lecturersQ].find(q => q.isError)?.error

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
    setLecturerGuid('')
    resetReport()
  }

  function onTermChange(v: string) {
    setTerm(v)
    setLecturerGuid('')
    resetReport()
  }

  function onLecturerChange(v: string) {
    setLecturerGuid(v)
    resetReport()
  }

  async function loadReport() {
    if (!canLoad) return
    const seq = ++loadSeqRef.current
    const filters: ClassSignInTimeFilters = {
      intakeGuid,
      term: +term,
      lecturerEmployeeGuid: lecturerGuid || null,
    }
    const pageSize = report?.pageSize ?? 15
    const labels: Loaded['labels'] = { intake: intakeLabel, term: `Term ${term}`, lecturer: lecturerLabel }
    setLoadedLabels(labels)
    setPaging(false)
    setPhase('loading')
    setFiltersOpen(false)
    try {
      const res = await getClassSignInTimePreview(filters, 1, pageSize)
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
      const res = await getClassSignInTimePreview(report.filters, page, pageSize)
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
        const { mock } = await downloadClassSignInTimeExcel(report.filters)
        if (mock) showToast('Preview mode: class-signin-time.xlsx downloads here with the real API.')
      } catch (e) {
        setResult({
          ok: false,
          title: "Couldn't Download Excel",
          msg: reportErrorMessage(e, 'Excel generation failed. Please try again.', 'No completed sessions found for the selected filters.'),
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
        const job = await exportClassSignInTimeReport(report.filters)
        upsertReportJob(queryClient, {
          reportJobGuid: job.jobId,
          reportType: job.reportType,
          reportName: 'Class Sign-In Time Report',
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

  const recap: { label: string; value: string }[] = loadedLabels ? [
    { label: 'Intake', value: loadedLabels.intake },
    { label: 'Term', value: loadedLabels.term },
    ...(loadedLabels.lecturer ? [{ label: 'Lecturer', value: loadedLabels.lecturer }] : []),
  ] : []

  return (
    <>
      <div className="page active" id="page-attendance-class-signin-time">
        <div className="pg-hdr">
          <div>
            <div className="pg-title">Class Sign-In Time Report</div>
            <div className="pg-sub">Completed class sessions with room, scheduled time slot, head count, and present count</div>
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
            <span className="text-g400" style={{ fontSize: 'var(--fs-sm)' }}>Choose intake and term in Filters, then Load Report</span>
          )}
          footer={(
            <>
              <span className="text-g400 mr-auto" style={{ fontSize: 'var(--fs-sm)' }}>
                Intake and term are required. Lecturer is optional.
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
            <div className="fg m-0 span2">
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
            <span className="att-placeholder-icon"><i className="lni lni-timer" aria-hidden="true"></i></span>
            <div className="att-placeholder-title">{canLoad ? 'Select Load Report to view completed sessions' : 'Choose intake and term to begin'}</div>
            <div className="att-placeholder-sub">
              Completed sessions are ordered newest first with course unit, room, scheduled slot times, head count, and present count.
            </div>
          </div>
        )}

        {phase === 'empty' && (
          <div className="card att-placeholder abd-placeholder">
            <span className="att-placeholder-icon att-placeholder-icon--amber"><i className="lni lni-search-alt" aria-hidden="true"></i></span>
            <div className="att-placeholder-title">No completed sessions found for the selected filters.</div>
            <div className="att-placeholder-sub">
              {lecturerGuid
                ? 'No completed sessions match this lecturer in the selected intake and term. Clear the lecturer filter to see all lecturers.'
                : 'No completed attendance sessions have been recorded for this intake and term yet.'}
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
                  </div>
                  <dl className="abd-context-meta">
                    <div><dt><i className="lni lni-user" aria-hidden="true"></i> Lecturer</dt><dd>{report.labels.lecturer ?? 'All lecturers'}</dd></div>
                  </dl>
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
                        <th>Unit Code</th>
                        <th>Unit Name</th>
                        <th>Room</th>
                        <th>Date</th>
                        <th>Start Time</th>
                        <th>End Time</th>
                        <th className="num">Head Count</th>
                        <th className="num">Present</th>
                        <th className="num">Absent</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.items.map((r, i) => {
                        const absent = Math.max(0, r.headCount - r.presentCount)
                        return (
                          <tr key={`${r.courseUnitGuid}-${r.sessionDate}-${r.startTime}-${i}`}>
                            <td className="text-g400">{(report.page - 1) * report.pageSize + i + 1}</td>
                            <td className="rpt-mono">{r.courseUnitCode || '—'}</td>
                            <td style={{ fontWeight: 600 }}>{r.courseUnitName || '—'}</td>
                            <td className="rpt-mono">{r.roomCode || '—'}</td>
                            <td style={{ whiteSpace: 'nowrap' }}>{fmtReportDate(r.sessionDate)}</td>
                            <td className="rpt-mono">{fmtTime(r.startTime)}</td>
                            <td className="rpt-mono">{fmtTime(r.endTime)}</td>
                            <td className="num">{r.headCount}</td>
                            <td className="num">{r.presentCount}</td>
                            <td className="num">{absent}</td>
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
