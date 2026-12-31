'use client'
import { useRef, useState } from 'react'
import { useQueries, useQuery } from '@tanstack/react-query'
import { SearchSelect } from '@/components/SearchSelect'
import { FilterPanel } from '@/components/FilterPanel'
import { ScrollTable } from '@/components/ScrollTable'
import { Pagination } from '@/components/Pagination'
import { Toast } from '@/components/Toast'
import { codeName } from '@/lib/codeName'
import { ResultPopup, ActionResult } from '@/components/modals/shared/ResultPopup'
import { useActionGuard } from '@/hooks/users/useActionGuard'
import {
  STUDENT_ATTENDANCE_TARGET, downloadStudentPctPdf, getReportCourseUnits, getReportIntakes, getReportLecturers,
  getReportStudent, getReportTerms, getStudentPctPreview, type StudentPctFilters, type StudentPctRow, type StudentPctSummary,
} from '@/lib/api/attendance/attendanceReports'
import { AttendancePct, ReportSkeleton, TargetMeter, isBelowTarget, reportErrorMessage, shortGuid } from '@/components/attendance/reportShared'

// Student Attendance % (attendance-report-pages-design.md, Page 2;
// erp-docs/pages/assessment/student-attendance-pct-report-page.md): every
// student's attendance in each course unit of an intake and term (one row per
// student per course unit), optionally narrowed to one
// lecturer and/or course unit. Intake unlocks Term, Term unlocks Lecturer and
// Load Report; Course Unit needs a lecturer (the course-units API is per
// lecturer). The preview returns each row's reg. no., name and batch; a row
// without a name falls back to the student lookup. Changing any filter clears a
// loaded report, and Download PDF always uses the loaded filters.

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'
const PAGE_SIZES = [15, 30, 50].map(n => ({ value: String(n), label: String(n) }))
const REPORT_KEY = ['attendance', 'reports'] as const

interface Loaded {
  filters: StudentPctFilters
  labels: { intake: string; term: string; lecturer: string | null; unit: string | null; absenteesOnly: boolean }
  summary: StudentPctSummary | null
  items: StudentPctRow[]
  totalCount: number
  page: number
  pageSize: number
}

type Phase = 'idle' | 'loading' | 'ready' | 'empty' | 'error'

export default function Page() {
  const [toast, setToast] = useState<{ msg: string; type: string } | null>(null)
  function showToast(msg: string, type = '') { setToast({ msg, type }); setTimeout(() => setToast(null), 3500) }
  const [result, setResult] = useState<ActionResult | null>(null)
  const guard = useActionGuard(showToast)

  // ── Filter form ──
  const [intakeGuid, setIntakeGuid] = useState('')
  const [term, setTerm] = useState('')
  const [lecturerGuid, setLecturerGuid] = useState('')
  const [unitGuid, setUnitGuid] = useState('')
  const [absenteesOnly, setAbsenteesOnly] = useState(false)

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
  const unitsQ = useQuery({
    queryKey: [...REPORT_KEY, 'units', intakeGuid, term, lecturerGuid],
    queryFn: () => getReportCourseUnits(intakeGuid, +term, lecturerGuid),
    enabled: scopeReady && !!lecturerGuid,
    staleTime: Infinity,
  })

  const intakeLabel = intakesQ.data?.find(o => o.value === intakeGuid)?.label ?? ''
  const lecturerLabel = lecturersQ.data?.find(o => o.value === lecturerGuid)?.label ?? null
  const unitLabel = unitsQ.data?.find(o => o.value === unitGuid)?.label ?? null

  // ── Report ──
  const [filtersOpen, setFiltersOpen] = useState(true)
  const [phase, setPhase] = useState<Phase>('idle')
  const [report, setReport] = useState<Loaded | null>(null)
  const [errorMsg, setErrorMsg] = useState('')
  const [paging, setPaging] = useState(false)
  const [pdfBusy, setPdfBusy] = useState(false)
  const loadSeqRef = useRef(0)

  const loading = phase === 'loading'
  const canLoad = scopeReady && !loading
  const canDownload = phase === 'ready' && !!report && report.totalCount > 0 && !pdfBusy
  const dropdownError = [intakesQ, termsQ, lecturersQ, unitsQ].find(q => q.isError)?.error

  // Rows the preview returned without a name: one cached student lookup
  // each, resolved per page. Normally none — the API sends the name.
  const unresolved = [...new Set((report?.items ?? []).filter(r => r.fullName == null).map(r => r.studentGuid))]
  const lookups = useQueries({
    queries: unresolved.map(guid => ({
      queryKey: ['attendance', 'reports', 'student', guid],
      queryFn: () => getReportStudent(guid),
      staleTime: Infinity,
    })),
  })
  const studentInfo = new Map(unresolved.map((guid, i) => [guid, lookups[i]]))

  function resetReport() {
    loadSeqRef.current += 1
    setReport(null)
    setPhase('idle')
  }

  function onIntakeChange(v: string) {
    setIntakeGuid(v)
    setTerm('')
    setLecturerGuid('')
    setUnitGuid('')
    resetReport()
  }

  function onTermChange(v: string) {
    setTerm(v)
    setLecturerGuid('')
    setUnitGuid('')
    resetReport()
  }

  function onLecturerChange(v: string) {
    setLecturerGuid(v)
    setUnitGuid('')
    resetReport()
  }

  function onUnitChange(v: string) {
    setUnitGuid(v)
    resetReport()
  }

  function onAbsenteesOnlyChange(checked: boolean) {
    setAbsenteesOnly(checked)
    resetReport()
  }

  async function loadReport() {
    if (!canLoad) return
    const seq = ++loadSeqRef.current
    const filters: StudentPctFilters = {
      intakeGuid,
      term: +term,
      lecturerEmployeeGuid: lecturerGuid || null,
      courseUnitGuid: unitGuid || null,
      absenteesOnly: absenteesOnly ? true : undefined,
    }
    const pageSize = report?.pageSize ?? 15
    setPhase('loading')
    setFiltersOpen(false)
    try {
      const res = await getStudentPctPreview(filters, 1, pageSize, true)
      if (seq !== loadSeqRef.current) return
      if (res.totalCount === 0) {
        setReport(null)
        setPhase('empty')
        return
      }
      setReport({
        filters,
        labels: { intake: intakeLabel, term: `Term ${term}`, lecturer: lecturerLabel, unit: unitLabel, absenteesOnly },
        summary: res.summary, items: res.items, totalCount: res.totalCount, page: 1, pageSize,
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
    const seq = loadSeqRef.current
    setPaging(true)
    try {
      const res = await getStudentPctPreview(report.filters, page, pageSize, false)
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

  function downloadPdf() {
    if (!report) return
    guard('get', async () => {
      setPdfBusy(true)
      try {
        const { mock } = await downloadStudentPctPdf(report.filters)
        if (mock) showToast('Preview mode: student-attendance-percentage.pdf downloads here with the real API.')
      } catch (e) {
        setResult({ ok: false, title: "Couldn't Generate PDF", msg: reportErrorMessage(e, 'PDF generation failed. Please try again.', 'No attendance records found for the selected filters.') })
      } finally {
        setPdfBusy(false)
      }
    }, 'this report')
  }

  const totalPages = report ? Math.max(1, Math.ceil(report.totalCount / report.pageSize)) : 1
  const termPlaceholder = !intakeGuid ? 'Select an intake first' : termsQ.isLoading ? 'Loading terms…' : 'Select term…'

  // Toolbar chips: the filters the report on screen was loaded with.
  const recap: { label: string; value: string }[] = report ? [
    { label: 'Intake', value: report.labels.intake },
    { label: 'Term', value: report.labels.term },
    ...(report.labels.lecturer ? [{ label: 'Lecturer', value: report.labels.lecturer }] : []),
    ...(report.labels.unit ? [{ label: 'Course unit', value: report.labels.unit }] : []),
    ...(report.labels.absenteesOnly ? [{ label: 'Filter', value: 'Absentees only' }] : []),
  ] : []

  return (
    <>
      <div className="page active" id="page-attendance-student-pct">
        <div className="pg-hdr">
          <div>
            <div className="pg-title">Student Attendance %</div>
            <div className="pg-sub">Each student&apos;s attendance in each course unit of an intake and term, against the {STUDENT_ATTENDANCE_TARGET}% target</div>
          </div>
          <button type="button" className="btn btn-neu abd-pdf-btn" onClick={downloadPdf} disabled={!canDownload} aria-busy={pdfBusy}>
            {pdfBusy
              ? <><i className="lni lni-spinner-arrow abd-spin" aria-hidden="true"></i> Generating PDF…</>
              : <><i className="lni lni-download" aria-hidden="true"></i> Download PDF</>}
          </button>
        </div>

        {/* ── Filters — toolbar + floating panel, as on Results & Moderation ── */}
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
            <button type="button" className="btn btn-primary btn-sm" onClick={loadReport} disabled={!canLoad} aria-busy={phase === 'loading'}>
              {phase === 'loading'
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
                placeholder={termPlaceholder}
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
            <div className="fg m-0 span2">
              <label className="lbl" htmlFor="student-pct-absentees-only">Absentees Only</label>
              <label
                htmlFor="student-pct-absentees-only"
                className="flex items-center gap-2.5 cursor-pointer select-none"
                style={{ minHeight: 38 }}
              >
                <input
                  id="student-pct-absentees-only"
                  type="checkbox"
                  checked={absenteesOnly}
                  onChange={e => onAbsenteesOnlyChange(e.target.checked)}
                  disabled={loading}
                />
                <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--g700)' }}>
                  Only show students never marked Present or Late (Absentee Report)
                </span>
              </label>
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
            <div className="att-placeholder-title">{scopeReady ? 'Select Load Report to see the students' : 'Choose an intake and term to begin'}</div>
            <div className="att-placeholder-sub">
              {scopeReady
                ? 'Every student in the term is listed once per course unit, with their sessions, presence and attendance %. Narrow it to a lecturer or course unit first if you like.'
                : 'The report lists every student taught in that term with their attendance. Pick an intake, then its term, then select Load Report.'}
            </div>
          </div>
        )}

        {phase === 'loading' && <ReportSkeleton showSummary={MOCK_AUTH} />}

        {phase === 'empty' && (
          <div className="card att-placeholder abd-placeholder">
            <span className="att-placeholder-icon att-placeholder-icon--amber"><i className="lni lni-search-alt" aria-hidden="true"></i></span>
            <div className="att-placeholder-title">No records found for the selected filters.</div>
            <div className="att-placeholder-sub">
              {absenteesOnly
                ? 'No absent-only students match these filters. Students whose batch had no conducted sessions are not listed.'
                : lecturerGuid || unitGuid
                  ? 'No students match this lecturer and course unit in the term. Remove a filter to widen the report.'
                  : 'No attendance has been recorded for this intake and term yet.'}
            </div>
          </div>
        )}

        {report && phase === 'ready' && (
          <div className="abd-results tab-panel-in">
            {report.summary && <StudentSummary summary={report.summary} />}

            <div className="card abd-panel">
              <div className="abd-context">
                <div className="abd-context-main">
                  <div className="abd-context-title">
                    <h2>{report.labels.intake}</h2>
                    <span className="abd-term-pill">{report.labels.term}</span>
                  </div>
                  <dl className="abd-context-meta">
                    <div><dt><i className="lni lni-user" aria-hidden="true"></i> Lecturer</dt><dd>{report.labels.lecturer ?? 'All lecturers'}</dd></div>
                    <div><dt><i className="lni lni-book" aria-hidden="true"></i> Course Unit</dt><dd>{report.labels.unit ?? 'All course units'}</dd></div>
                    {report.labels.absenteesOnly && (
                      <div><dt><i className="lni lni-filter" aria-hidden="true"></i> Mode</dt><dd>Absentees only</dd></div>
                    )}
                  </dl>
                </div>
                <span className="abd-count" aria-live="polite"><strong className="tabular-nums">{report.totalCount}</strong> {report.totalCount === 1 ? 'record' : 'records'}</span>
              </div>

              {/* The app's standard report table (as in Finance's reports). */}
              <div className={`tbl-refetch-wrap${paging ? ' is-refetching' : ''}`} aria-busy={paging}>
                <ScrollTable className="rpt-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Student No</th>
                        <th>Full Name</th>
                        <th>Batch</th>
                        <th>Course Unit</th>
                        <th className="num">Total Sessions</th>
                        <th className="num">Present</th>
                        <th className="num">Absent</th>
                        <th className="num">Attendance %</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.items.map((r, i) => {
                        // Names inline (API or mock), or from the student lookup:
                        // a placeholder while it loads, the short GUID if it fails.
                        const q = studentInfo.get(r.studentGuid)
                        const s = r.fullName != null
                          ? { studentNumber: r.studentNumber ?? '—', fullName: r.fullName, batchCode: r.batchCode ?? '—' }
                          : q?.data
                        const pending = !s && !!q?.isPending
                        return (
                          <tr key={`${r.studentGuid}-${r.courseUnitCode ?? ''}-${i}`}>
                            <td className="text-g400">{(report.page - 1) * report.pageSize + i + 1}</td>
                            <td className="rpt-mono">
                              {pending ? <span className="fd-skel" style={{ width: 90 }} /> : s ? s.studentNumber : <span title={r.studentGuid}>{shortGuid(r.studentGuid)}</span>}
                            </td>
                            <td style={{ fontWeight: 600 }}>
                              {pending ? <span className="fd-skel" style={{ width: 140 }} /> : s ? s.fullName : <span className="text-g400" title="Student details couldn’t be loaded">Unknown student</span>}
                            </td>
                            <td>{pending ? <span className="fd-skel" style={{ width: 70 }} /> : s ? s.batchCode : '—'}</td>
                            <td>{codeName(r.courseUnitCode, r.courseUnitName) || '—'}</td>
                            <td className="num">{r.totalSessions}</td>
                            <td className="num">{r.presentCount}</td>
                            <td className="num">{r.absentCount}</td>
                            <td className="num"><AttendancePct pct={r.attendancePct} target={STUDENT_ATTENDANCE_TARGET} /></td>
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
                <Pagination page={report.page} totalPages={totalPages} totalCount={report.totalCount} itemLabel="records" disabled={paging || loading} onPageChange={p => goTo(p)} />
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

// Same KPI panel as Attendance by Date (the Finance dashboard's fd-kpi).
function StudentSummary({ summary: s }: { summary: StudentPctSummary }) {
  const pct = s.averageAttendancePct
  const low = pct != null && isBelowTarget(pct, STUDENT_ATTENDANCE_TARGET)
  const share = (n: number) => s.studentCount ? Math.round((n / s.studentCount) * 100) : 0

  return (
    <div className="card fd-kpis abd-kpis" aria-live="polite">
      <div className="fd-kpi">
        <span className="fd-kpi-top">
          <span className="fd-kpi-ic" aria-hidden="true"><i className="lni lni-users"></i></span>
          <span className="fd-kpi-lbl">Students</span>
        </span>
        <span className="fd-kpi-num">{s.studentCount}</span>
        <span className="fd-kpi-foot">In the selected intake and term</span>
      </div>
      <div className={`fd-kpi${pct == null ? '' : low ? ' fd-kpi-red' : ' fd-kpi-green'}`}>
        <span className="fd-kpi-top">
          <span className="fd-kpi-ic" aria-hidden="true"><i className="lni lni-bar-chart"></i></span>
          <span className="fd-kpi-lbl">Average Attendance</span>
        </span>
        <span className="fd-kpi-num">{pct == null ? '—' : `${pct.toFixed(1)}%`}</span>
        {pct == null
          ? <span className="fd-kpi-foot">No sessions recorded yet</span>
          : <TargetMeter pct={pct} target={STUDENT_ATTENDANCE_TARGET} label="Average attendance" />}
      </div>
      <div className={`fd-kpi${s.belowTargetCount > 0 ? ' fd-kpi-red' : ''}`}>
        <span className="fd-kpi-top">
          <span className="fd-kpi-ic" aria-hidden="true"><i className="lni lni-warning"></i></span>
          <span className="fd-kpi-lbl">Below {STUDENT_ATTENDANCE_TARGET}%</span>
        </span>
        <span className="fd-kpi-num">{s.belowTargetCount}</span>
        <span className="fd-kpi-foot">{s.belowTargetCount > 0 ? `${share(s.belowTargetCount)}% of students need follow-up` : 'Everyone is on target'}</span>
      </div>
      <div className="fd-kpi fd-kpi-green">
        <span className="fd-kpi-top">
          <span className="fd-kpi-ic" aria-hidden="true"><i className="lni lni-checkmark-circle"></i></span>
          <span className="fd-kpi-lbl">On Target</span>
        </span>
        <span className="fd-kpi-num">{s.atOrAboveTargetCount}</span>
        <span className="fd-kpi-foot">{share(s.atOrAboveTargetCount)}% at or above {STUDENT_ATTENDANCE_TARGET}%</span>
      </div>
    </div>
  )
}
