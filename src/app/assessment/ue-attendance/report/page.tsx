'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import DatePicker from '@/components/DatePicker'
import { FilterPanel } from '@/components/FilterPanel'
import { ReportExportControls } from '@/components/finance/ReportExportControls'
import { ActionResult, ResultPopup } from '@/components/modals/shared/ResultPopup'
import { Pagination } from '@/components/Pagination'
import { ScrollTable } from '@/components/ScrollTable'
import { SearchSelect } from '@/components/SearchSelect'
import { Toast } from '@/components/Toast'
import { useCourseUnitDropdown } from '@/hooks/academic/useCourseUnits'
import { useIntakesDropdown } from '@/hooks/academic/useIntakes'
import { useProgramDropdown } from '@/hooks/academic/useProgramMaster'
import { useActionGuard } from '@/hooks/users/useActionGuard'
import { usePagePermissions } from '@/hooks/users/usePagePermissions'
import {
  downloadUeExamAttendanceExcel,
  exportUeExamAttendanceReport,
  getUeExamAttendancePreview,
  type UeExamAttendanceFilters,
  type UeExamAttendanceRow,
} from '@/lib/api/assessment/ueExamAttendanceReport'
import { AuthError } from '@/lib/api/client'
import { fmtReportCount, fmtReportDate, reportErrorMessage } from '@/lib/reportFormat'

const PRESENCE_OPTIONS = [
  { value: '', label: 'All Exams' },
  { value: 'true', label: 'Present Only' },
  { value: 'false', label: 'With Absences' },
]

interface Loaded {
  filters: UeExamAttendanceFilters
  labels: {
    dateFrom: string
    dateTo: string
    intake: string | null
    program: string | null
    unit: string | null
    presence: string | null
  }
  items: UeExamAttendanceRow[]
  totalCount: number
  page: number
  pageSize: number
}

type Phase = 'idle' | 'loading' | 'ready' | 'empty' | 'error'

function fmtTime(t: string | null | undefined): string {
  if (!t) return '—'
  return t.length >= 5 ? t.slice(0, 5) : t
}

export default function UeExamAttendanceReportPage() {
  const [toast, setToast] = useState<{ msg: string; type: string } | null>(null)
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  function showToast(msg: string, type = '') {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    setToast({ msg, type })
    toastTimerRef.current = setTimeout(() => { setToast(null); toastTimerRef.current = null }, 3500)
  }
  useEffect(() => () => { if (toastTimerRef.current) clearTimeout(toastTimerRef.current) }, [])
  const guard = useActionGuard(showToast)
  const permissions = usePagePermissions()

  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [intakeGuid, setIntakeGuid] = useState('')
  const [programGuid, setProgramGuid] = useState('')
  const [courseUnitGuid, setCourseUnitGuid] = useState('')
  const [isPresent, setIsPresent] = useState('')

  const intakesQ = useIntakesDropdown()
  const programsQ = useProgramDropdown()
  const unitsQ = useCourseUnitDropdown()

  const intakeOptions = useMemo(
    () => (intakesQ.data ?? []).map(i => ({ value: i.intakeGuid, label: i.description ? `${i.description} (${i.intakeCode})` : String(i.intakeCode) })),
    [intakesQ.data],
  )
  const programOptions = useMemo(
    () => (programsQ.data ?? []).map(p => ({ value: p.programGuid, label: `${p.programCode} · ${p.programName}` })),
    [programsQ.data],
  )
  const unitOptions = useMemo(
    () => (unitsQ.data ?? []).map(u => ({ value: u.courseUnitGuid, label: `${u.courseUnitCode ?? ''} · ${u.courseUnitName ?? ''}`.replace(/^ · | · $/g, '') })),
    [unitsQ.data],
  )

  const intakeMap = useMemo(() => new Map(intakeOptions.map(o => [o.value, o.label])), [intakeOptions])
  const programMap = useMemo(() => new Map(programOptions.map(o => [o.value, o.label])), [programOptions])
  const unitMap = useMemo(() => new Map(unitOptions.map(o => [o.value, o.label])), [unitOptions])

  const [filtersOpen, setFiltersOpen] = useState(true)
  const [phase, setPhase] = useState<Phase>('idle')
  const [report, setReport] = useState<Loaded | null>(null)
  const [errorMsg, setErrorMsg] = useState('')
  const [paging, setPaging] = useState(false)
  const [excelBusy, setExcelBusy] = useState(false)
  const [result, setResult] = useState<ActionResult | null>(null)
  const [dateResetKey, setDateResetKey] = useState(0)
  const [exportResetKey, setExportResetKey] = useState(0)
  const loadSeqRef = useRef(0)

  const loading = phase === 'loading'
  const dateInvalid = !!dateFrom && !!dateTo && dateTo < dateFrom
  const canLoad = !!dateFrom && !!dateTo && !dateInvalid && !loading

  function resetReport() {
    loadSeqRef.current += 1
    setPaging(false)
    setReport(null)
    setPhase('idle')
    setExportResetKey(k => k + 1)
  }

  function handleReset() {
    setDateFrom('')
    setDateTo('')
    setIntakeGuid('')
    setProgramGuid('')
    setCourseUnitGuid('')
    setIsPresent('')
    setDateResetKey(k => k + 1)
    resetReport()
  }

  async function loadReport() {
    if (!canLoad) return
    const seq = ++loadSeqRef.current
    const filters: UeExamAttendanceFilters = {
      dateFrom,
      dateTo,
      intakeGuid: intakeGuid || null,
      programGuid: programGuid || null,
      courseUnitGuid: courseUnitGuid || null,
      isPresent: isPresent === '' ? null : isPresent === 'true',
    }
    const pageSize = report?.pageSize ?? 50
    const labels: Loaded['labels'] = {
      dateFrom: fmtReportDate(dateFrom),
      dateTo: fmtReportDate(dateTo),
      intake: intakeMap.get(intakeGuid) ?? null,
      program: programMap.get(programGuid) ?? null,
      unit: unitMap.get(courseUnitGuid) ?? null,
      presence: isPresent === 'true' ? 'Present Only' : isPresent === 'false' ? 'With Absences' : null,
    }
    setPaging(false)
    setPhase('loading')
    setFiltersOpen(false)
    try {
      const res = await getUeExamAttendancePreview(filters, 1, pageSize)
      if (seq !== loadSeqRef.current) return
      if (res.totalCount === 0 || res.items.length === 0) {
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
      const msg = reportErrorMessage(e, 'Failed to load UE exam attendance report. Please try again.')
      setErrorMsg(msg === 'unknown' || msg === 'forbidden' ? 'Failed to load UE exam attendance report. Please try again.' : msg)
      setPhase('error')
    }
  }

  async function goTo(page: number, pageSize = report?.pageSize ?? 50) {
    if (!report) return
    const seq = ++loadSeqRef.current
    setPaging(true)
    try {
      const res = await getUeExamAttendancePreview(report.filters, page, pageSize)
      if (seq !== loadSeqRef.current) return
      setReport(prev => (prev ? { ...prev, items: res.items, totalCount: res.totalCount, page, pageSize } : prev))
    } catch (e) {
      if (seq === loadSeqRef.current) {
        setResult({ ok: false, title: "Couldn't Load Page", msg: reportErrorMessage(e, 'Failed to load that page. Please try again.') })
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
        const { mock } = await downloadUeExamAttendanceExcel(report.filters)
        if (mock) showToast('Preview mode: ue-exam-attendance.xlsx downloads here with the real API.')
      } catch (e) {
        if (e instanceof AuthError && e.code === 'not_found') {
          showToast('No exams found for the selected filters.', 'error')
        } else {
          setResult({
            ok: false,
            title: "Couldn't Download Excel",
            msg: reportErrorMessage(e, 'Excel generation failed. Please try again.'),
          })
        }
      } finally {
        setExcelBusy(false)
      }
    }, 'this report')
  }

  const recap = report
    ? [
        { label: 'Date', value: `${report.labels.dateFrom} – ${report.labels.dateTo}` },
        ...(report.labels.intake ? [{ label: 'Intake', value: report.labels.intake }] : []),
        ...(report.labels.program ? [{ label: 'Programme', value: report.labels.program }] : []),
        ...(report.labels.unit ? [{ label: 'Course Unit', value: report.labels.unit }] : []),
        ...(report.labels.presence ? [{ label: 'Presence', value: report.labels.presence }] : []),
      ]
    : []

  return (
    <div className="page active" id="page-ue-exam-attendance-report">
      <div className="pg-hdr">
        <div>
          <div className="pg-title">UE Exam Attendance Report</div>
          <div className="pg-sub">Summary of enrolled, present, and absent counts across scheduled University Exams</div>
        </div>
      </div>

      <FilterPanel
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        activeCount={recap.length}
        leading={
          recap.length > 0 ? (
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
            <span className="text-g400" style={{ fontSize: 'var(--fs-sm)' }}>
              Choose Date From and Date To in Filters, then Load Report
            </span>
          )
        }
        footer={
          <div className="flex items-center justify-between gap-2 w-full flex-wrap">
            <span className="text-g500" style={{ fontSize: 'var(--fs-xs)' }}>
              {dateInvalid ? 'Date To must be on or after Date From.' : 'Date From and Date To are required.'}
            </span>
            <div className="flex items-center gap-2">
              <button type="button" className="btn btn-neu btn-sm" onClick={handleReset} disabled={loading}>
                Reset
              </button>
              <button type="button" className="btn btn-primary btn-sm" onClick={loadReport} disabled={!canLoad}>
                <i className={`lni ${loading ? 'lni-spinner-arrow spin' : 'lni-search-alt'}`} aria-hidden="true" />{' '}
                {loading ? 'Loading…' : 'Load Report'}
              </button>
            </div>
          </div>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div className="fg m-0">
            <label className="lbl">Date From <span className="text-red-500">*</span></label>
            <DatePicker
              value={dateFrom}
              maxYmd={dateTo || undefined}
              rangeMessage="From date must be on or before Date To."
              resetKey={dateResetKey}
              onChange={v => { setDateFrom(v); resetReport() }}
              placeholder="Select start date"
              disabled={loading}
            />
          </div>
          <div className="fg m-0">
            <label className="lbl">Date To <span className="text-red-500">*</span></label>
            <DatePicker
              value={dateTo}
              minYmd={dateFrom || undefined}
              rangeMessage="Date To must be on or after Date From."
              resetKey={dateResetKey}
              onChange={v => { setDateTo(v); resetReport() }}
              placeholder="Select end date"
              disabled={loading}
            />
          </div>
          <div className="fg m-0">
            <label className="lbl">Intake</label>
            <SearchSelect
              options={intakeOptions}
              value={intakeGuid}
              onChange={v => { setIntakeGuid(v); resetReport() }}
              placeholder="All intakes"
              isLoading={intakesQ.isLoading}
              disabled={loading}
            />
          </div>
          <div className="fg m-0">
            <label className="lbl">Programme</label>
            <SearchSelect
              options={programOptions}
              value={programGuid}
              onChange={v => { setProgramGuid(v); resetReport() }}
              placeholder="All programmes"
              isLoading={programsQ.isLoading}
              disabled={loading}
            />
          </div>
          <div className="fg m-0">
            <label className="lbl">Course Unit</label>
            <SearchSelect
              options={unitOptions}
              value={courseUnitGuid}
              onChange={v => { setCourseUnitGuid(v); resetReport() }}
              placeholder="All course units"
              isLoading={unitsQ.isLoading}
              disabled={loading}
            />
          </div>
          <div className="fg m-0">
            <label className="lbl">Presence Status</label>
            <SearchSelect
              options={PRESENCE_OPTIONS}
              value={isPresent}
              onChange={v => { setIsPresent(v); resetReport() }}
              disabled={loading}
            />
          </div>
        </div>
      </FilterPanel>

      {phase === 'idle' && (
        <div className="card flex flex-col items-center justify-center text-center py-10 gap-1">
          <div className="att-placeholder-title">Select a date range to view UE exam attendance.</div>
          <div className="att-placeholder-sub">Date From and Date To are required.</div>
        </div>
      )}

      {phase === 'loading' && (
        <div className="card abd-panel" aria-hidden="true">
          <span className="abd-skel abd-skel--title" />
          <span className="abd-skel abd-skel--row" />
          <span className="abd-skel abd-skel--row" />
          <span className="abd-skel abd-skel--row" />
        </div>
      )}

      {phase === 'error' && (
        <div className="card flex flex-col items-center justify-center text-center py-10 gap-2" role="alert">
          <div className="att-placeholder-title">Could not load UE exam attendance report</div>
          <div className="att-placeholder-sub">{errorMsg}</div>
          <button type="button" className="btn btn-neu btn-sm mt-2" onClick={loadReport}>
            <i className="lni lni-reload" aria-hidden="true" /> Retry
          </button>
        </div>
      )}

      {phase === 'empty' && (
        <div className="card flex flex-col items-center justify-center text-center py-10 gap-1">
          <div className="att-placeholder-title">No exams found for the selected filters.</div>
          <div className="att-placeholder-sub">Try widening the date range or clearing optional filters.</div>
        </div>
      )}

      {phase === 'ready' && report && (
        <div className="card">
          <div className="card-hdr flex-wrap gap-2">
            <div>
              <div className="card-title">Scheduled Exams</div>
              <div className="text-g500" style={{ fontSize: 'var(--fs-xs)' }}>
                {report.totalCount.toLocaleString()} {report.totalCount === 1 ? 'exam' : 'exams'}
              </div>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                className="btn btn-neu btn-sm"
                onClick={handleDownloadExcel}
                disabled={excelBusy}
              >
                <i className={`lni ${excelBusy ? 'lni-spinner-arrow spin' : 'lni-download'}`} aria-hidden="true" />{' '}
                {excelBusy ? 'Downloading…' : 'Download Excel'}
              </button>
              <ReportExportControls
                startExport={() => exportUeExamAttendanceReport(report.filters)}
                resetKey={exportResetKey}
                mockFileName="ue-exam-attendance.xlsx"
                hideWithoutPermission
                canExportOverride={Boolean(permissions.get)}
              />
            </div>
          </div>

          <ScrollTable>
            <table>
              <thead>
                <tr>
                  <th>Exam Date</th>
                  <th>Intake</th>
                  <th>Programme</th>
                  <th>Course Unit</th>
                  <th>Exam Type</th>
                  <th>Time</th>
                  <th className="text-right">Enrolled</th>
                  <th className="text-right">Present</th>
                  <th className="text-right">Absent</th>
                </tr>
              </thead>
              <tbody>
                {report.items.map((r, i) => (
                  <tr key={`${r.universityExamGuid}-${i}`}>
                    <td className="whitespace-nowrap">{r.examDate ? fmtReportDate(r.examDate) : '—'}</td>
                    <td>{(r.intakeGuid && intakeMap.get(r.intakeGuid)) || '—'}</td>
                    <td>{(r.programGuid && programMap.get(r.programGuid)) || '—'}</td>
                    <td>{(r.courseUnitGuid && unitMap.get(r.courseUnitGuid)) || '—'}</td>
                    <td>{r.examType === 0 ? 'Theory' : r.examType === 1 ? 'Practical' : '—'}</td>
                    <td className="whitespace-nowrap font-mono">
                      {r.startTime || r.endTime ? `${fmtTime(r.startTime)} – ${fmtTime(r.endTime)}` : '—'}
                    </td>
                    <td className="text-right tabular-nums">{fmtReportCount(r.totalEnrolled)}</td>
                    <td className="text-right tabular-nums">{fmtReportCount(r.presentCount)}</td>
                    <td className="text-right tabular-nums">{fmtReportCount(r.absentCount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollTable>

          <Pagination
            page={report.page}
            totalPages={Math.max(1, Math.ceil(report.totalCount / report.pageSize))}
            totalCount={report.totalCount}
            itemLabel="exams"
            disabled={paging}
            onPageChange={p => void goTo(p)}
          />
        </div>
      )}

      <Toast toast={toast} />
      {result && <ResultPopup result={result} onClose={() => setResult(null)} />}
    </div>
  )
}
