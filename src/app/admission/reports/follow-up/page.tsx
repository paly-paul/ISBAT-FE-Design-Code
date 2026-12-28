'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import DatePicker from '@/components/DatePicker'
import { FilterPanel } from '@/components/FilterPanel'
import { MultiSelect } from '@/components/MultiSelect'
import { ScrollTable } from '@/components/ScrollTable'
import { ReportExportControls } from '@/components/finance/ReportExportControls'
import { useIntakesDropdown } from '@/hooks/academic/useIntakes'
import { useProgramDropdown } from '@/hooks/academic/useProgramMaster'
import { getCampusDropdown } from '@/lib/api/academic/campus'
import { getEnquiryStatusDropdown, getFollowUpStatusDropdown } from '@/lib/api/admission/enquiryReport'
import { getFollowUpModesDropdown } from '@/lib/api/admission/followUpMode'
import {
  exportFollowUpReport,
  FOLLOW_UP_MAX_ADVISORS,
  FOLLOW_UP_MAX_CAMPUSES,
  FOLLOW_UP_MAX_INTAKES,
  FOLLOW_UP_MAX_LIST_FILTER,
  FOLLOW_UP_MAX_PROGRAMMES,
  getFollowUpReportPreview,
  type FollowUpDetailedRow,
  type FollowUpReportFilters,
  type FollowUpReportType,
  type FollowUpSummaryRow,
} from '@/lib/api/admission/followUpReport'
import { getInterestLevelsDropdown } from '@/lib/api/admission/interestLevel'
import { getEmployeeDropdown } from '@/lib/api/employee/employee'
import { codeName } from '@/lib/codeName'
import { fmtReportCount, fmtReportDate, reportErrorMessage } from '@/lib/reportFormat'
import { scrollToFirstError } from '@/lib/scrollToFirstError'

interface FormState {
  fromDate: string
  toDate: string
  type: FollowUpReportType
  campusGuids: string[]
  advisorGuids: string[]
  intakeGuids: string[]
  programGuids: string[]
  followUpStatusGuids: string[]
  followUpModeGuids: string[]
  interestLevelGuids: string[]
  enquiryStatusGuids: string[]
}

const EMPTY_FORM: FormState = {
  fromDate: '',
  toDate: '',
  type: 'Detailed',
  campusGuids: [],
  advisorGuids: [],
  intakeGuids: [],
  programGuids: [],
  followUpStatusGuids: [],
  followUpModeGuids: [],
  interestLevelGuids: [],
  enquiryStatusGuids: [],
}

function toFilters(f: FormState): FollowUpReportFilters {
  return {
    fromDate: f.fromDate,
    toDate: f.toDate,
    type: f.type,
    campusGuids: f.campusGuids.length ? f.campusGuids : undefined,
    advisorGuids: f.advisorGuids.length ? f.advisorGuids : undefined,
    intakeGuids: f.intakeGuids.length ? f.intakeGuids : undefined,
    programGuids: f.programGuids.length ? f.programGuids : undefined,
    followUpStatusGuids: f.followUpStatusGuids.length ? f.followUpStatusGuids : undefined,
    followUpModeGuids: f.followUpModeGuids.length ? f.followUpModeGuids : undefined,
    interestLevelGuids: f.interestLevelGuids.length ? f.interestLevelGuids : undefined,
    enquiryStatusGuids: f.enquiryStatusGuids.length ? f.enquiryStatusGuids : undefined,
  }
}

export default function FollowUpReportPage() {
  // ── Filter dropdowns (reusing shared dropdown endpoints) ─────────────────
  const campusesQuery = useQuery({ queryKey: ['academic', 'campus', 'dropdown'], queryFn: getCampusDropdown })
  const employeesQuery = useQuery({ queryKey: ['users', 'employees', 'dropdown'], queryFn: getEmployeeDropdown })
  const intakesQuery = useIntakesDropdown()
  const programsQuery = useProgramDropdown()
  const followUpStatusesQuery = useQuery({ queryKey: ['admissions', 'follow-up-statuses', 'dropdown'], queryFn: getFollowUpStatusDropdown })
  const followUpModesQuery = useQuery({ queryKey: ['admissions', 'followup-modes', 'dropdown'], queryFn: getFollowUpModesDropdown })
  const interestLevelsQuery = useQuery({ queryKey: ['admissions', 'interest-levels', 'dropdown'], queryFn: getInterestLevelsDropdown })
  const enquiryStatusesQuery = useQuery({ queryKey: ['admissions', 'enquiry-statuses', 'dropdown'], queryFn: getEnquiryStatusDropdown })

  const campusOptions = useMemo(() => (campusesQuery.data ?? []).map(c => ({ value: c.campusGuid, label: c.campusName })), [campusesQuery.data])
  const advisorOptions = useMemo(() => (employeesQuery.data ?? []).map(e => ({ value: e.employeeGuid, label: e.displayName })), [employeesQuery.data])
  const intakeOptions = useMemo(() => (intakesQuery.data ?? []).map(i => ({ value: i.intakeGuid, label: `${i.intakeCode} — ${i.description}${i.currentIntake ? ' (current)' : ''}` })), [intakesQuery.data])
  const programOptions = useMemo(() => (programsQuery.data ?? []).map(p => ({ value: p.programGuid, label: `${p.programName} (${p.programCode})` })), [programsQuery.data])
  const followUpStatusOptions = useMemo(() => (followUpStatusesQuery.data ?? []).map(s => ({ value: s.followUpStatusGuid, label: s.followUpStatusName })), [followUpStatusesQuery.data])
  const followUpModeOptions = useMemo(() => (followUpModesQuery.data ?? []).map(m => ({ value: m.followUpModeGuid, label: m.followUpModeName })), [followUpModesQuery.data])
  const interestLevelOptions = useMemo(() => (interestLevelsQuery.data ?? []).map(l => ({ value: l.interestLevelGuid, label: l.interestLevelName })), [interestLevelsQuery.data])
  const enquiryStatusOptions = useMemo(() => (enquiryStatusesQuery.data ?? []).map(s => ({ value: s.enquiryStatusGuid, label: s.enquiryStatusName })), [enquiryStatusesQuery.data])

  // ── Form state ────────────────────────────────────────────────────────────
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [errors, setErrors] = useState<Partial<Record<keyof FormState, string>>>({})
  const [filtersOpen, setFiltersOpen] = useState(true)
  const [resetKey, setResetKey] = useState(0)

  function setField<K extends keyof FormState>(k: K, v: FormState[K]) {
    setForm(prev => ({ ...prev, [k]: v }))
    setErrors(prev => (prev[k] ? { ...prev, [k]: '' } : prev))
  }

  const datesInvalid = !!(form.fromDate && form.toDate && form.fromDate > form.toDate)

  // ── Saved filters snapshot on Process ─────────────────────────────────────
  const [saved, setSaved] = useState<FollowUpReportFilters | null>(null)
  const [savedForm, setSavedForm] = useState<FormState | null>(null)
  const [runId, setRunId] = useState(0)

  function validate(): boolean {
    const e: Partial<Record<keyof FormState, string>> = {}
    if (!form.fromDate) e.fromDate = 'Select From Date.'
    if (!form.toDate) e.toDate = 'Select To Date.'
    else if (datesInvalid) e.toDate = 'To date can’t be before the from date'
    if (form.campusGuids.length > FOLLOW_UP_MAX_CAMPUSES) e.campusGuids = `Select at most ${FOLLOW_UP_MAX_CAMPUSES} campuses`
    if (form.advisorGuids.length > FOLLOW_UP_MAX_ADVISORS) e.advisorGuids = `Select at most ${FOLLOW_UP_MAX_ADVISORS} advisors`
    if (form.intakeGuids.length > FOLLOW_UP_MAX_INTAKES) e.intakeGuids = `Select at most ${FOLLOW_UP_MAX_INTAKES} intakes`
    if (form.programGuids.length > FOLLOW_UP_MAX_PROGRAMMES) e.programGuids = `Select at most ${FOLLOW_UP_MAX_PROGRAMMES} programmes`
    if (form.followUpStatusGuids.length > FOLLOW_UP_MAX_LIST_FILTER) e.followUpStatusGuids = `Select at most ${FOLLOW_UP_MAX_LIST_FILTER} statuses`
    if (form.followUpModeGuids.length > FOLLOW_UP_MAX_LIST_FILTER) e.followUpModeGuids = `Select at most ${FOLLOW_UP_MAX_LIST_FILTER} modes`
    if (form.interestLevelGuids.length > FOLLOW_UP_MAX_LIST_FILTER) e.interestLevelGuids = `Select at most ${FOLLOW_UP_MAX_LIST_FILTER} levels`
    if (form.enquiryStatusGuids.length > FOLLOW_UP_MAX_LIST_FILTER) e.enquiryStatusGuids = `Select at most ${FOLLOW_UP_MAX_LIST_FILTER} statuses`
    setErrors(e)
    if (Object.keys(e).length) {
      scrollToFirstError(e)
      return false
    }
    return true
  }

  function handleProcess() {
    if (!validate()) return
    setSaved(toFilters(form))
    setSavedForm(form)
    setRunId(r => r + 1)
    setFiltersOpen(false)
  }

  // Back to how the page opened: default filters and no report.
  function handleReset() {
    setForm(EMPTY_FORM)
    setErrors({})
    setResetKey(k => k + 1)
    setSaved(null)
    setSavedForm(null)
  }

  // ── Preview: Page 1 includes totals; pages 2+ pass includeTotals=false ────
  // Note: For Detailed, pages 2+ return detailed.totalCount = 0, so we must
  // read totalCount from page 1 (all[0]).
  const preview = useInfiniteQuery({
    queryKey: ['admissions', 'follow-up-report', runId, saved],
    queryFn: ({ pageParam }) => getFollowUpReportPreview(saved as FollowUpReportFilters, pageParam),
    initialPageParam: 1,
    getNextPageParam: (last, all) => {
      if (!saved) return undefined
      const activeTotal = saved.type === 'Detailed'
        ? (all[0]?.detailed?.totalCount ?? 0)
        : (all[0]?.summary?.totalCount ?? 0)
      const loaded = all.reduce(
        (sum, p) => sum + (saved.type === 'Detailed' ? (p.detailed?.items.length ?? 0) : (p.summary?.items.length ?? 0)),
        0,
      )
      const lastLen = saved.type === 'Detailed' ? (last.detailed?.items.length ?? 0) : (last.summary?.items.length ?? 0)
      return loaded < activeTotal && lastLen > 0 ? all.length + 1 : undefined
    },
    enabled: !!saved,
    gcTime: 0,
  })

  const pages = useMemo(() => preview.data?.pages ?? [], [preview.data?.pages])
  const activeType = saved?.type ?? 'Detailed'
  const detailedRows: FollowUpDetailedRow[] = useMemo(
    () => (activeType === 'Detailed' ? pages.flatMap(p => p.detailed?.items ?? []) : []),
    [pages, activeType],
  )
  const summaryRows: FollowUpSummaryRow[] = useMemo(
    () => (activeType === 'Summary' ? pages.flatMap(p => p.summary?.items ?? []) : []),
    [pages, activeType],
  )
  const totals = pages[0]?.totals ?? null
  const pageOneCount = activeType === 'Detailed'
    ? (pages[0]?.detailed?.totalCount ?? 0)
    : (pages[0]?.summary?.totalCount ?? 0)
  const loadedCount = activeType === 'Detailed' ? detailedRows.length : summaryRows.length
  const hasResult = pages.length > 0
  const isEmpty = hasResult && pageOneCount === 0 && loadedCount === 0
  const firstPageFailed = preview.isError && !hasResult
  const nextPageFailed = preview.isFetchNextPageError
  const processing = preview.isFetching && !preview.isFetchingNextPage

  // ── Infinite scroll observer ──────────────────────────────────────────────
  const sentinelRef = useRef<HTMLTableRowElement>(null)
  const { hasNextPage, isFetching, isFetchNextPageError, fetchNextPage } = preview
  useEffect(() => {
    const el = sentinelRef.current
    const root = el?.closest('.tbl-wrap')
    if (!el || !root) return
    const io = new IntersectionObserver(entries => {
      if (entries[0]?.isIntersecting && hasNextPage && !isFetching && !isFetchNextPageError) {
        void fetchNextPage()
      }
    }, { root, rootMargin: '240px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [hasNextPage, isFetching, isFetchNextPageError, fetchNextPage, loadedCount])

  // ── Recap chips for active processed filters ──────────────────────────────
  const recap = useMemo(() => {
    if (!savedForm) return []
    const f = savedForm
    const many = (opts: { value: string; label: string }[], vals: string[], noun: string) =>
      vals.length === 1 ? (opts.find(o => o.value === vals[0])?.label ?? '1 selected') : `${vals.length} ${noun}`
    const chips: { label: string; value: string }[] = [
      { label: 'Dates', value: `${fmtReportDate(f.fromDate)} – ${fmtReportDate(f.toDate)}` },
      { label: 'Type', value: f.type },
    ]
    if (f.campusGuids.length) chips.push({ label: 'Campus', value: many(campusOptions, f.campusGuids, 'campuses') })
    if (f.advisorGuids.length) chips.push({ label: 'Advisor', value: many(advisorOptions, f.advisorGuids, 'advisors') })
    if (f.intakeGuids.length) chips.push({ label: 'Intake', value: many(intakeOptions, f.intakeGuids, 'intakes') })
    if (f.programGuids.length) chips.push({ label: 'Programme', value: many(programOptions, f.programGuids, 'programmes') })
    if (f.followUpStatusGuids.length) chips.push({ label: 'Follow-up status', value: many(followUpStatusOptions, f.followUpStatusGuids, 'statuses') })
    if (f.followUpModeGuids.length) chips.push({ label: 'Mode', value: many(followUpModeOptions, f.followUpModeGuids, 'modes') })
    if (f.interestLevelGuids.length) chips.push({ label: 'Interest level', value: many(interestLevelOptions, f.interestLevelGuids, 'levels') })
    if (f.enquiryStatusGuids.length) chips.push({ label: 'Enquiry status', value: many(enquiryStatusOptions, f.enquiryStatusGuids, 'statuses') })
    return chips
  }, [
    savedForm,
    campusOptions,
    advisorOptions,
    intakeOptions,
    programOptions,
    followUpStatusOptions,
    followUpModeOptions,
    interestLevelOptions,
    enquiryStatusOptions,
  ])

  const DETAILED_COLS = 15
  const SUMMARY_COLS = 4

  return (
    <div className="page active" id="page-follow-up-report">
      <div className="pg-hdr">
        <div>
          <h1 className="pg-title">Follow Up Report</h1>
          <p className="pg-sub">Follow-ups logged by admission advisors in a date range · detailed log or summary per advisor and campus</p>
        </div>
      </div>

      <FilterPanel
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        activeCount={recap.length}
        leading={saved ? (
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-g500" style={{ fontSize: 'var(--fs-sm)', fontWeight: 600 }}>Showing</span>
            <div className="rpt-recap" style={{ flex: 1 }}>
              {recap.map(c => <span key={c.label} className="rpt-chip"><span className="rpt-chip-lbl">{c.label}</span>{c.value}</span>)}
            </div>
          </div>
        ) : (
          <span className="text-g400" style={{ fontSize: 'var(--fs-sm)' }}>Choose dates and report type in Filters, then Process</span>
        )}
        footer={(
          <>
            <span className="text-g400 mr-auto" style={{ fontSize: 'var(--fs-sm)' }}>
              From date, To date, and Type are required. List filters are optional.
            </span>
            <button type="button" className="btn btn-neu btn-sm" onClick={handleReset}>Reset</button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={handleProcess}
              disabled={processing || datesInvalid}
              aria-busy={processing}
            >
              <i className={`lni ${processing ? 'lni-spinner-arrow spin' : 'lni-play'}`} aria-hidden="true" /> {processing ? 'Processing…' : 'Process'}
            </button>
          </>
        )}
      >
        <div className="rpt-filter-grid" id="rpt-filters">
          <div className="fg m-0">
            <label className="lbl">From date <span className="req">*</span></label>
            <DatePicker
              value={form.fromDate}
              resetKey={resetKey}
              onChange={v => setField('fromDate', v)}
              maxYmd={form.toDate || undefined}
              rangeMessage="From date can’t be after the to date"
              hasError={!!errors.fromDate}
            />
            {errors.fromDate && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.fromDate}</p>}
          </div>
          <div className="fg m-0">
            <label className="lbl">To date <span className="req">*</span></label>
            <DatePicker
              value={form.toDate}
              resetKey={resetKey}
              onChange={v => setField('toDate', v)}
              minYmd={form.fromDate || undefined}
              rangeMessage="To date can’t be before the from date"
              hasError={!!errors.toDate || datesInvalid}
            />
            {(errors.toDate || datesInvalid) && (
              <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>
                {errors.toDate || 'To date can’t be before the from date'}
              </p>
            )}
          </div>
          <div className="fg m-0 span2">
            <label className="lbl">Type <span className="req">*</span></label>
            <div>
              <div className="iar-seg" role="radiogroup" aria-label="Report type">
                <button
                  type="button"
                  role="radio"
                  aria-checked={form.type === 'Detailed'}
                  className={form.type === 'Detailed' ? 'on' : undefined}
                  onClick={() => setField('type', 'Detailed')}
                >
                  Detailed
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={form.type === 'Summary'}
                  className={form.type === 'Summary' ? 'on' : undefined}
                  onClick={() => setField('type', 'Summary')}
                >
                  Summary
                </button>
              </div>
            </div>
          </div>

          <div className="fg m-0 span2">
            <label className="lbl">Campus</label>
            <MultiSelect placeholder="All campuses" options={campusOptions} value={form.campusGuids} onChange={v => setField('campusGuids', v)} isLoading={campusesQuery.isLoading} />
            {errors.campusGuids && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.campusGuids}</p>}
          </div>
          <div className="fg m-0 span2">
            <label className="lbl">Advisor</label>
            <MultiSelect placeholder="All advisors" options={advisorOptions} value={form.advisorGuids} onChange={v => setField('advisorGuids', v)} isLoading={employeesQuery.isLoading} />
            {errors.advisorGuids && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.advisorGuids}</p>}
          </div>

          <div className="fg m-0 span2">
            <label className="lbl">Intake</label>
            <MultiSelect placeholder="All intakes" options={intakeOptions} value={form.intakeGuids} onChange={v => setField('intakeGuids', v)} isLoading={intakesQuery.isLoading} />
            {errors.intakeGuids && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.intakeGuids}</p>}
          </div>
          <div className="fg m-0 span2">
            <label className="lbl">Programme</label>
            <MultiSelect placeholder="All programmes" options={programOptions} value={form.programGuids} onChange={v => setField('programGuids', v)} isLoading={programsQuery.isLoading} />
            {errors.programGuids && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.programGuids}</p>}
          </div>

          <div className="fg m-0">
            <label className="lbl">Follow-up status</label>
            <MultiSelect placeholder="All statuses" options={followUpStatusOptions} value={form.followUpStatusGuids} onChange={v => setField('followUpStatusGuids', v)} isLoading={followUpStatusesQuery.isLoading} />
            {errors.followUpStatusGuids && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.followUpStatusGuids}</p>}
          </div>
          <div className="fg m-0">
            <label className="lbl">Mode</label>
            <MultiSelect placeholder="All modes" options={followUpModeOptions} value={form.followUpModeGuids} onChange={v => setField('followUpModeGuids', v)} isLoading={followUpModesQuery.isLoading} />
            {errors.followUpModeGuids && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.followUpModeGuids}</p>}
          </div>
          <div className="fg m-0">
            <label className="lbl">Interest level</label>
            <MultiSelect placeholder="All levels" options={interestLevelOptions} value={form.interestLevelGuids} onChange={v => setField('interestLevelGuids', v)} isLoading={interestLevelsQuery.isLoading} />
            {errors.interestLevelGuids && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.interestLevelGuids}</p>}
          </div>
          <div className="fg m-0">
            <label className="lbl">Enquiry status (Current)</label>
            <MultiSelect placeholder="All enquiry statuses" options={enquiryStatusOptions} value={form.enquiryStatusGuids} onChange={v => setField('enquiryStatusGuids', v)} isLoading={enquiryStatusesQuery.isLoading} />
            {errors.enquiryStatusGuids && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.enquiryStatusGuids}</p>}
          </div>
        </div>
      </FilterPanel>

      <div className="card">
        {!saved ? (
          <div className="rpt-empty">
            <i className="lni lni-bar-chart" aria-hidden="true" />
            <div className="rpt-empty-title">Choose dates and type, then Process</div>
            <div style={{ fontSize: 13 }}>Follow-ups in the selected date range appear here.</div>
          </div>
        ) : firstPageFailed ? (
          <div className="rpt-empty">
            <i className="lni lni-warning" aria-hidden="true" style={{ color: 'var(--red)' }} />
            <div className="rpt-empty-title">Couldn’t load the report</div>
            <div style={{ fontSize: 13, marginBottom: 14 }}>{reportErrorMessage(preview.error, 'Something went wrong. Please try again.')}</div>
            <button type="button" className="btn btn-neu btn-sm" onClick={() => { void preview.refetch() }}>
              <i className="lni lni-reload" aria-hidden="true" /> Try again
            </button>
          </div>
        ) : !hasResult ? (
          <div className="rpt-empty">
            <i className="lni lni-spinner-arrow spin" aria-hidden="true" />
            <div className="rpt-empty-title">Building the report…</div>
          </div>
        ) : (
          <>
            <div className="rpt-results-hdr">
              <div className="rpt-count">
                <strong>{fmtReportCount(totals?.followUps ?? 0)}</strong> follow-ups · <strong>{fmtReportCount(totals?.students ?? 0)}</strong> students
              </div>
              {!isEmpty && (
                <ReportExportControls
                  resetKey={runId}
                  mockFileName="Follow_Up_Report.xlsx"
                  startExport={() => exportFollowUpReport(saved)}
                />
              )}
            </div>

            {isEmpty ? (
              <div className="rpt-empty">
                <i className="lni lni-search-alt" aria-hidden="true" />
                <div className="rpt-empty-title">No follow-ups for these filters</div>
                <div style={{ fontSize: 13 }}>Try widening the date range or clearing some filters.</div>
              </div>
            ) : activeType === 'Detailed' ? (
              <ScrollTable className="rpt-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Follow-up Date</th>
                      <th>Advisor</th>
                      <th>Enquiry Code</th>
                      <th>Student Name</th>
                      <th>Campus</th>
                      <th>Programme</th>
                      <th>Country Code</th>
                      <th>Mobile</th>
                      <th>Email</th>
                      <th>Mode</th>
                      <th>Follow-up Status</th>
                      <th>Interest Level</th>
                      <th>Next Follow-up</th>
                      <th>Remarks</th>
                      <th>Enquiry Status (Current)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detailedRows.map(r => (
                      <tr key={r.followUpGuid}>
                        <td style={{ whiteSpace: 'nowrap' }}>{fmtReportDate(r.followUpDate)}</td>
                        <td style={{ whiteSpace: 'nowrap' }}>{r.advisorName}</td>
                        <td className="rpt-mono" style={{ whiteSpace: 'nowrap' }}>{r.enquiryCode}</td>
                        <td>{r.studentName}</td>
                        <td>{r.campusName ?? '—'}</td>
                        <td>{codeName(r.programCode, r.programName) || '—'}</td>
                        <td className="rpt-mono">{r.mobileCountryCode ?? ''}</td>
                        <td className="rpt-mono" style={{ whiteSpace: 'nowrap' }}>{r.mobile ?? '—'}</td>
                        <td>{r.email ?? '—'}</td>
                        <td>{r.followUpModeName ?? '—'}</td>
                        <td>{r.followUpStatusName ?? '—'}</td>
                        <td>{r.interestLevelName ?? '—'}</td>
                        <td style={{ whiteSpace: 'nowrap' }}>{r.nextFollowDate ? fmtReportDate(r.nextFollowDate) : '—'}</td>
                        <td>{r.remarks ?? '—'}</td>
                        <td>{r.enquiryStatusName ?? '—'}</td>
                      </tr>
                    ))}
                    <tr ref={sentinelRef} className="rpt-foot-row">
                      <td colSpan={DETAILED_COLS}>
                        {nextPageFailed ? (
                          <span className="inline-flex items-center gap-3">
                            <span style={{ color: 'var(--red)' }}>Couldn’t load more follow-ups.</span>
                            <button type="button" className="btn btn-neu btn-sm" onClick={() => { void preview.fetchNextPage() }}>
                              <i className="lni lni-reload" aria-hidden="true" /> Retry
                            </button>
                          </span>
                        ) : preview.hasNextPage ? (
                          <span className="inline-flex items-center gap-2"><i className="lni lni-spinner-arrow spin" aria-hidden="true" /> Loading more…</span>
                        ) : (
                          <span>End of report · {fmtReportCount(detailedRows.length)} follow-ups</span>
                        )}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </ScrollTable>
            ) : (
              <ScrollTable className="rpt-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Advisor</th>
                      <th>Campus</th>
                      <th style={{ textAlign: 'right' }}>Follow-ups</th>
                      <th style={{ textAlign: 'right' }}>Students</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summaryRows.map((r, idx) => (
                      <tr key={`${r.advisorGuid}-${r.campusGuid ?? idx}`}>
                        <td style={{ fontWeight: 600 }}>{r.advisorName}</td>
                        <td>{r.campusName ?? '—'}</td>
                        <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{fmtReportCount(r.followUps)}</td>
                        <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{fmtReportCount(r.students)}</td>
                      </tr>
                    ))}
                    {totals && !preview.hasNextPage && (
                      <tr style={{ fontWeight: 700, background: 'var(--g50)' }}>
                        <td colSpan={2}>Total</td>
                        <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{fmtReportCount(totals.followUps)}</td>
                        <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{fmtReportCount(totals.students)}</td>
                      </tr>
                    )}
                    <tr ref={sentinelRef} className="rpt-foot-row">
                      <td colSpan={SUMMARY_COLS}>
                        {nextPageFailed ? (
                          <span className="inline-flex items-center gap-3">
                            <span style={{ color: 'var(--red)' }}>Couldn’t load more rows.</span>
                            <button type="button" className="btn btn-neu btn-sm" onClick={() => { void preview.fetchNextPage() }}>
                              <i className="lni lni-reload" aria-hidden="true" /> Retry
                            </button>
                          </span>
                        ) : preview.hasNextPage ? (
                          <span className="inline-flex items-center gap-2"><i className="lni lni-spinner-arrow spin" aria-hidden="true" /> Loading more…</span>
                        ) : (
                          <span>End of report · {fmtReportCount(summaryRows.length)} rows</span>
                        )}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </ScrollTable>
            )}
          </>
        )}
      </div>
    </div>
  )
}
