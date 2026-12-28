'use client'

import { useMemo, useRef, useState } from 'react'
import DatePicker from '@/components/DatePicker'
import { FieldError } from '@/components/FieldError'
import { FilterPanel } from '@/components/FilterPanel'
import { ReportExportControls } from '@/components/finance/ReportExportControls'
import { ActionResult, ResultPopup } from '@/components/modals/shared/ResultPopup'
import { Pagination } from '@/components/Pagination'
import { ScrollTable } from '@/components/ScrollTable'
import { SearchSelect } from '@/components/SearchSelect'
import { useCourseUnitDropdown } from '@/hooks/academic/useCourseUnits'
import { useIntakesDropdown } from '@/hooks/academic/useIntakes'
import { useProgramDropdown } from '@/hooks/academic/useProgramMaster'
import {
  exportUeAbsenteeReport,
  getUeAbsenteePreview,
  type UeAbsenteeFilters,
  type UeAbsenteeRow,
} from '@/lib/api/assessment/ueAbsenteeReport'
import { fmtReportDate, reportErrorMessage } from '@/lib/reportFormat'

const MAX_RANGE_DAYS = 365

const EXAM_TYPE_OPTIONS = [
  { value: '', label: 'All Exam Types' },
  { value: '0', label: 'Theory' },
  { value: '1', label: 'Practical' },
]

interface Loaded {
  filters: UeAbsenteeFilters
  labels: {
    dateFrom: string
    dateTo: string
    intake: string | null
    program: string | null
    unit: string | null
    examType: string | null
  }
  items: UeAbsenteeRow[]
  totalCount: number
  page: number
  pageSize: number
}

type Phase = 'idle' | 'loading' | 'ready' | 'empty' | 'error'

function daysBetween(fromIso: string, toIso: string): number {
  const from = new Date(`${fromIso}T00:00:00Z`).getTime()
  const to = new Date(`${toIso}T00:00:00Z`).getTime()
  return Math.round((to - from) / 86_400_000)
}

export default function UeAbsenteeReportPage() {
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [intakeGuid, setIntakeGuid] = useState('')
  const [programGuid, setProgramGuid] = useState('')
  const [courseUnitGuid, setCourseUnitGuid] = useState('')
  const [ueType, setUeType] = useState('')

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

  const [filtersOpen, setFiltersOpen] = useState(true)
  const [phase, setPhase] = useState<Phase>('idle')
  const [report, setReport] = useState<Loaded | null>(null)
  const [errorMsg, setErrorMsg] = useState('')
  const [paging, setPaging] = useState(false)
  const [result, setResult] = useState<ActionResult | null>(null)
  const [dateResetKey, setDateResetKey] = useState(0)
  const [exportResetKey, setExportResetKey] = useState(0)
  const loadSeqRef = useRef(0)

  const loading = phase === 'loading'
  const rangeDays = dateFrom && dateTo ? daysBetween(dateFrom, dateTo) : 0
  const rangeTooLong = rangeDays > MAX_RANGE_DAYS
  const dateInvalid = rangeDays < 0 || rangeTooLong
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
    setUeType('')
    setDateResetKey(k => k + 1)
    resetReport()
  }

  async function loadReport() {
    if (!canLoad) return
    const seq = ++loadSeqRef.current
    const filters: UeAbsenteeFilters = {
      dateFrom,
      dateTo,
      intakeGuid: intakeGuid || null,
      programGuid: programGuid || null,
      courseUnitGuid: courseUnitGuid || null,
      ueType: ueType === '' ? null : Number(ueType),
    }
    const pageSize = report?.pageSize ?? 50
    const labels: Loaded['labels'] = {
      dateFrom: fmtReportDate(dateFrom),
      dateTo: fmtReportDate(dateTo),
      intake: intakeOptions.find(o => o.value === intakeGuid)?.label ?? null,
      program: programOptions.find(o => o.value === programGuid)?.label ?? null,
      unit: unitOptions.find(o => o.value === courseUnitGuid)?.label ?? null,
      examType: ueType === '0' ? 'Theory' : ueType === '1' ? 'Practical' : null,
    }
    setPaging(false)
    setPhase('loading')
    setFiltersOpen(false)
    try {
      const res = await getUeAbsenteePreview(filters, 1, pageSize)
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
      const msg = reportErrorMessage(e, 'Failed to load UE absentee report. Please try again.')
      setErrorMsg(msg === 'unknown' || msg === 'forbidden' ? 'Failed to load UE absentee report. Please try again.' : msg)
      setPhase('error')
    }
  }

  async function goTo(page: number, pageSize = report?.pageSize ?? 50) {
    if (!report) return
    const seq = ++loadSeqRef.current
    setPaging(true)
    try {
      const res = await getUeAbsenteePreview(report.filters, page, pageSize)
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

  const recap = report
    ? [
        { label: 'Date', value: `${report.labels.dateFrom} – ${report.labels.dateTo}` },
        ...(report.labels.intake ? [{ label: 'Intake', value: report.labels.intake }] : []),
        ...(report.labels.program ? [{ label: 'Programme', value: report.labels.program }] : []),
        ...(report.labels.unit ? [{ label: 'Course Unit', value: report.labels.unit }] : []),
        ...(report.labels.examType ? [{ label: 'Exam Type', value: report.labels.examType }] : []),
      ]
    : []

  return (
    <div className="page active" id="page-ue-absentee-report">
      <div className="pg-hdr">
        <div>
          <div className="pg-title">UE Absentee Report</div>
          <div className="pg-sub">Per-student list of absent students across University Exam sessions</div>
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
              Date From and Date To are required (max {MAX_RANGE_DAYS} days).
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
            {/* Reversed dates are refused, with a message, by the pickers themselves. */}
            <FieldError msg={rangeTooLong ? `The dates cover ${rangeDays.toLocaleString()} days. The most allowed is ${MAX_RANGE_DAYS}.` : null} />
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
            <label className="lbl">Exam Type</label>
            <SearchSelect
              options={EXAM_TYPE_OPTIONS}
              value={ueType}
              onChange={v => { setUeType(v); resetReport() }}
              disabled={loading}
            />
          </div>
        </div>
      </FilterPanel>

      {phase === 'idle' && (
        <div className="card flex flex-col items-center justify-center text-center py-10 gap-1">
          <div className="att-placeholder-title">Select a date range to view UE absentees.</div>
          <div className="att-placeholder-sub">Date From and Date To are required (up to 365 days).</div>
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
          <div className="att-placeholder-title">Could not load UE absentee report</div>
          <div className="att-placeholder-sub">{errorMsg}</div>
          <button type="button" className="btn btn-neu btn-sm mt-2" onClick={loadReport}>
            <i className="lni lni-reload" aria-hidden="true" /> Retry
          </button>
        </div>
      )}

      {phase === 'empty' && (
        <div className="card flex flex-col items-center justify-center text-center py-10 gap-1">
          <div className="att-placeholder-title">No absent students found for the selected filters.</div>
          <div className="att-placeholder-sub">Try widening the date range or clearing optional filters.</div>
        </div>
      )}

      {phase === 'ready' && report && (
        <div className="card">
          <div className="card-hdr flex-wrap gap-2">
            <div>
              <div className="card-title">Absent Students</div>
              <div className="text-g500" style={{ fontSize: 'var(--fs-xs)' }}>
                {report.totalCount.toLocaleString()} {report.totalCount === 1 ? 'record' : 'records'}
              </div>
            </div>
            <ReportExportControls
              startExport={() => exportUeAbsenteeReport(report.filters)}
              resetKey={exportResetKey}
              mockFileName="ue-absentee-report.xlsx"
              hideWithoutPermission
            />
          </div>

          <ScrollTable>
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Intake</th>
                  <th>Programme</th>
                  <th>Unit Code</th>
                  <th>Unit Name</th>
                  <th>Exam Type</th>
                  <th>Student No.</th>
                  <th>Student Name</th>
                  <th>Phone</th>
                  <th>Email</th>
                </tr>
              </thead>
              <tbody>
                {report.items.map((r, i) => (
                  <tr key={`${r.studentNumber ?? i}-${r.unitCode ?? i}-${r.examDate ?? i}-${i}`}>
                    <td className="whitespace-nowrap">{r.examDate ? fmtReportDate(r.examDate) : '—'}</td>
                    <td>{r.intakeName || '—'}</td>
                    <td>{r.programName || '—'}</td>
                    <td className="font-mono whitespace-nowrap">{r.unitCode || '—'}</td>
                    <td>{r.unitName || '—'}</td>
                    <td>{r.examType === 0 ? 'Theory' : r.examType === 1 ? 'Practical' : '—'}</td>
                    <td className="font-mono whitespace-nowrap">{r.studentNumber || '—'}</td>
                    <td>{r.studentName || '—'}</td>
                    <td className="whitespace-nowrap">{r.phone || '—'}</td>
                    <td>{r.email || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollTable>

          <Pagination
            page={report.page}
            totalPages={Math.max(1, Math.ceil(report.totalCount / report.pageSize))}
            totalCount={report.totalCount}
            itemLabel="records"
            disabled={paging}
            onPageChange={p => void goTo(p)}
          />
        </div>
      )}

      {result && <ResultPopup result={result} onClose={() => setResult(null)} />}
    </div>
  )
}
