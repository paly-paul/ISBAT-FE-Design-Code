'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { ScrollTable } from '@/components/ScrollTable'
import { MultiSelect } from '@/components/MultiSelect'
import DatePicker from '@/components/DatePicker'
import { ReportExportControls } from '@/components/finance/ReportExportControls'
import { FilterPanel } from '@/components/FilterPanel'
import { useIntakesDropdown } from '@/hooks/academic/useIntakes'
import { scrollToFirstError } from '@/lib/scrollToFirstError'
import { getEmployeeDropdown } from '@/lib/api/employee/employee'
import { getCampusDropdown } from '@/lib/api/academic/campus'
import { getProgramDropdown } from '@/lib/api/academic/programMaster'
import { getFollowUpModesDropdown } from '@/lib/api/admission/followUpMode'
import { getInterestLevelsDropdown } from '@/lib/api/admission/interestLevel'
import { getEnquiryStatusDropdown, getFollowUpStatusDropdown } from '@/lib/api/admission/enquiryReport'
import {
  FOLLOW_UP_REPORT_MAX, FollowUpDetailedRow, FollowUpReportFilters, FollowUpReportType, FollowUpSummaryRow,
  exportFollowUpReport, getFollowUpReportPreview,
} from '@/lib/api/admission/followUpReport'
import { fmtReportCount, fmtReportDate, reportErrorMessage } from '@/lib/reportFormat'
import { codeName } from '@/lib/codeName'

// Follow Up Report — erp-docs/pages/admission/follow-up-report-page.md.
// Process → page 1 (totals + 15 rows) → infinite scroll (includeTotals=false,
// keeping page 1's totals and count) → Export to Excel in the background,
// delivered through the shared Downloads list.

type MultiKey = keyof typeof FOLLOW_UP_REPORT_MAX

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
  fromDate: '', toDate: '', type: 'Detailed',
  campusGuids: [], advisorGuids: [], intakeGuids: [], programGuids: [],
  followUpStatusGuids: [], followUpModeGuids: [], interestLevelGuids: [], enquiryStatusGuids: [],
}

const dash = (v: string | null | undefined) => (v?.trim() ? v : '—')

export default function FollowUpReportPage() {
  // ── Filter dropdowns (step 1) ───────────────────────────────────────────
  const campusesQuery = useQuery({ queryKey: ['academic', 'campus', 'dropdown'], queryFn: getCampusDropdown })
  const employeesQuery = useQuery({ queryKey: ['users', 'employees', 'dropdown'], queryFn: getEmployeeDropdown })
  const intakesQuery = useIntakesDropdown()
  const programsQuery = useQuery({ queryKey: ['academic', 'program-master', 'dropdown'], queryFn: () => getProgramDropdown() })
  const followUpStatusesQuery = useQuery({ queryKey: ['admissions', 'follow-up-statuses', 'dropdown'], queryFn: getFollowUpStatusDropdown })
  const modesQuery = useQuery({ queryKey: ['admissions', 'followup-modes', 'dropdown'], queryFn: getFollowUpModesDropdown })
  const interestLevelsQuery = useQuery({ queryKey: ['admissions', 'interest-levels', 'dropdown'], queryFn: getInterestLevelsDropdown })
  const enquiryStatusesQuery = useQuery({ queryKey: ['admissions', 'enquiry-statuses', 'dropdown'], queryFn: getEnquiryStatusDropdown })

  const options: Record<MultiKey, { value: string; label: string }[]> = {
    campusGuids: useMemo(() => (campusesQuery.data ?? []).map(c => ({ value: c.campusGuid, label: c.campusName })), [campusesQuery.data]),
    advisorGuids: useMemo(() => (employeesQuery.data ?? []).map(e => ({ value: e.employeeGuid, label: e.displayName })), [employeesQuery.data]),
    intakeGuids: useMemo(() => (intakesQuery.data ?? []).map(i => ({ value: i.intakeGuid, label: `${i.intakeCode} — ${i.description}` })), [intakesQuery.data]),
    programGuids: useMemo(() => (programsQuery.data ?? []).map(p => ({ value: p.programGuid, label: codeName(p.programCode, p.programName) || p.programName })), [programsQuery.data]),
    followUpStatusGuids: useMemo(() => (followUpStatusesQuery.data ?? []).map(s => ({ value: s.followUpStatusGuid, label: s.followUpStatusName })), [followUpStatusesQuery.data]),
    followUpModeGuids: useMemo(() => (modesQuery.data ?? []).map(m => ({ value: m.followUpModeGuid, label: m.followUpModeName })), [modesQuery.data]),
    interestLevelGuids: useMemo(() => (interestLevelsQuery.data ?? []).map(l => ({ value: l.interestLevelGuid, label: l.interestLevelName })), [interestLevelsQuery.data]),
    enquiryStatusGuids: useMemo(() => (enquiryStatusesQuery.data ?? []).map(s => ({ value: s.enquiryStatusGuid, label: s.enquiryStatusName })), [enquiryStatusesQuery.data]),
  }

  const MULTI_FIELDS: { key: MultiKey; label: string; placeholder: string; noun: string; loading: boolean }[] = [
    { key: 'campusGuids', label: 'Campus', placeholder: 'All campuses', noun: 'campuses', loading: campusesQuery.isLoading },
    { key: 'advisorGuids', label: 'Advisor', placeholder: 'All advisors', noun: 'advisors', loading: employeesQuery.isLoading },
    { key: 'intakeGuids', label: 'Intake', placeholder: 'All', noun: 'intakes', loading: intakesQuery.isLoading },
    { key: 'programGuids', label: 'Programme', placeholder: 'All', noun: 'programmes', loading: programsQuery.isLoading },
    { key: 'followUpStatusGuids', label: 'Follow-up status', placeholder: 'All', noun: 'statuses', loading: followUpStatusesQuery.isLoading },
    { key: 'followUpModeGuids', label: 'Mode', placeholder: 'All', noun: 'modes', loading: modesQuery.isLoading },
    { key: 'interestLevelGuids', label: 'Interest level', placeholder: 'All', noun: 'levels', loading: interestLevelsQuery.isLoading },
    { key: 'enquiryStatusGuids', label: 'Enquiry status', placeholder: 'All', noun: 'statuses', loading: enquiryStatusesQuery.isLoading },
  ]

  // ── Form ────────────────────────────────────────────────────────────────
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [errors, setErrors] = useState<Partial<Record<keyof FormState, string>>>({})
  const [filtersOpen, setFiltersOpen] = useState(true)
  function setField<K extends keyof FormState>(k: K, v: FormState[K]) {
    setForm(prev => ({ ...prev, [k]: v }))
    setErrors(prev => (prev[k] ? { ...prev, [k]: '' } : prev))
  }

  const datesInvalid = !!(form.fromDate && form.toDate && form.fromDate > form.toDate)

  // ── Process: the saved copy of the filters ──────────────────────────────
  const [saved, setSaved] = useState<FollowUpReportFilters | null>(null)
  const [runId, setRunId] = useState(0)

  function validate(): boolean {
    const e: Partial<Record<keyof FormState, string>> = {}
    if (!form.fromDate) e.fromDate = 'Select From Date.'
    if (!form.toDate) e.toDate = 'Select To Date.'
    else if (datesInvalid) e.toDate = '\'From Date\' should be less than or equal to \'To Date\'.'
    for (const f of MULTI_FIELDS) {
      const max = FOLLOW_UP_REPORT_MAX[f.key]
      if (form[f.key].length > max) e[f.key] = `Select at most ${max} ${f.noun} (now ${form[f.key].length})`
    }
    setErrors(e)
    if (Object.keys(e).length) { scrollToFirstError(e); return false }
    return true
  }

  function handleProcess() {
    if (!validate()) return
    setSaved({ ...form })
    setRunId(r => r + 1)
    setFiltersOpen(false)
  }

  function handleReset() {
    setForm(EMPTY_FORM)
    setErrors({})
  }

  // ── Preview: page 1 with totals, then infinite scroll ───────────────────
  const preview = useInfiniteQuery({
    queryKey: ['admissions', 'follow-up-report', runId, saved],
    queryFn: ({ pageParam }) => getFollowUpReportPreview(saved as FollowUpReportFilters, pageParam),
    initialPageParam: 1,
    getNextPageParam: (last, all) => {
      const first = all[0]
      const total = (first.detailed ?? first.summary)?.totalCount ?? 0
      const lastItems = (last.detailed ?? last.summary)?.items.length ?? 0
      const loaded = all.reduce((n, p) => n + ((p.detailed ?? p.summary)?.items.length ?? 0), 0)
      return loaded < total && lastItems > 0 ? all.length + 1 : undefined
    },
    enabled: !!saved,
    gcTime: 0,
  })

  const pages = preview.data?.pages ?? []
  const isSummary = saved?.type === 'Summary'
  const detailedRows: FollowUpDetailedRow[] = useMemo(() => pages.flatMap(p => p.detailed?.items ?? []), [pages])
  const summaryRows: FollowUpSummaryRow[] = useMemo(() => pages.flatMap(p => p.summary?.items ?? []), [pages])
  const rowCount = isSummary ? summaryRows.length : detailedRows.length
  const totals = pages[0]?.totals ?? null
  const totalCount = (pages[0]?.detailed ?? pages[0]?.summary)?.totalCount ?? 0
  const hasResult = pages.length > 0
  const isEmpty = hasResult && totalCount === 0
  const firstPageFailed = preview.isError && !hasResult
  const nextPageFailed = preview.isFetchNextPageError
  const processing = preview.isFetching && !preview.isFetchingNextPage

  // Next page as the sentinel nears the bottom — never while a request is
  // running, never automatically after a failure (that waits for Retry).
  const sentinelRef = useRef<HTMLTableRowElement>(null)
  useEffect(() => {
    const el = sentinelRef.current
    const root = el?.closest('.tbl-wrap')
    if (!el || !root) return
    const io = new IntersectionObserver(entries => {
      if (entries[0]?.isIntersecting && preview.hasNextPage && !preview.isFetching && !preview.isFetchNextPageError) {
        preview.fetchNextPage()
      }
    }, { root, rootMargin: '240px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [preview.hasNextPage, preview.isFetching, preview.isFetchNextPageError, preview.fetchNextPage, rowCount])

  // Recap chips for the filters the CURRENT result was built from.
  const recap = (() => {
    if (!saved) return []
    const chips: { label: string; value: string }[] = [
      { label: 'Dates', value: `${fmtReportDate(saved.fromDate)} – ${fmtReportDate(saved.toDate)}` },
      { label: 'Type', value: saved.type },
    ]
    for (const f of MULTI_FIELDS) {
      const vals = saved[f.key]
      if (!vals.length) continue
      chips.push({ label: f.label, value: vals.length === 1 ? (options[f.key].find(o => o.value === vals[0])?.label ?? '1 selected') : `${vals.length} ${f.noun}` })
    }
    return chips
  })()

  const COLS = isSummary ? 4 : 15
  const errText = (k: keyof FormState) => errors[k] && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors[k]}</p>

  // ── Render ──────────────────────────────────────────────────────────────
  return (
    <div className="page active">
      <div className="pg-hdr">
        <div>
          <div className="pg-title">Follow Up Report</div>
          <div className="pg-sub">Follow-ups advisors logged between two dates · one row per follow-up, or counted per advisor and campus</div>
        </div>
      </div>

      <FilterPanel
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        activeCount={recap.length}
        leading={recap.length > 0 ? (
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-g500" style={{ fontSize: 'var(--fs-sm)', fontWeight: 600 }}>Showing</span>
            <div className="rpt-recap" style={{ flex: 1 }}>
              {recap.map(c => <span key={c.label} className="rpt-chip"><span className="rpt-chip-lbl">{c.label}</span>{c.value}</span>)}
            </div>
          </div>
        ) : (
          <span className="text-g400" style={{ fontSize: 'var(--fs-sm)' }}>Choose the dates in Filters, then Process</span>
        )}
        footer={<>
          <span className="text-g400 mr-auto" style={{ fontSize: 'var(--fs-sm)' }}>From date, To date and Type are required. Every other filter is optional.</span>
          <button type="button" className="btn btn-neu btn-sm" onClick={handleReset}>Reset</button>
          <button type="button" className="btn btn-primary btn-sm" onClick={handleProcess} disabled={processing || datesInvalid} aria-busy={processing}>
            <i className={`lni ${processing ? 'lni-spinner-arrow spin' : 'lni-play'}`} aria-hidden="true" /> {processing ? 'Processing…' : 'Process'}
          </button>
        </>}
      >
        <div className="rpt-filter-grid" id="rpt-filters">
          <div className="fg m-0">
            <label className="lbl">From date <span className="req">*</span></label>
            <DatePicker value={form.fromDate} onChange={v => setField('fromDate', v)} maxYmd={form.toDate || undefined} rangeMessage="From date can’t be after the to date" hasError={!!errors.fromDate} />
            {errText('fromDate')}
          </div>
          <div className="fg m-0">
            <label className="lbl">To date <span className="req">*</span></label>
            <DatePicker value={form.toDate} onChange={v => setField('toDate', v)} minYmd={form.fromDate || undefined} rangeMessage="To date can’t be before the from date" hasError={!!errors.toDate || datesInvalid} />
            {errText('toDate')}
          </div>
          {MULTI_FIELDS.map(f => (
            <div key={f.key} className="fg m-0 span2">
              <label className="lbl">{f.label}</label>
              <MultiSelect placeholder={f.placeholder} options={options[f.key]} value={form[f.key]} onChange={v => setField(f.key, v)} isLoading={f.loading} />
              {errText(f.key)}
            </div>
          ))}
          <div className="fg m-0 span2">
            <label className="lbl">Type <span className="req">*</span></label>
            <div className="tgl-group" role="radiogroup" aria-label="Type">
              {(['Detailed', 'Summary'] as const).map(t => (
                <button key={t} type="button" role="radio" aria-checked={form.type === t} className={`tgl-btn${form.type === t ? ' tgl-active' : ''}`} onClick={() => setField('type', t)}>{t}</button>
              ))}
            </div>
          </div>
        </div>
      </FilterPanel>

      {/* Results */}
      <div className="card">
        {!saved ? (
          <div className="rpt-empty">
            <i className="lni lni-bar-chart" aria-hidden="true" />
            <div className="rpt-empty-title">Choose the dates, then Process</div>
            <div style={{ fontSize: 13 }}>The follow-ups appear here.</div>
          </div>
        ) : firstPageFailed ? (
          <div className="rpt-empty">
            <i className="lni lni-warning" aria-hidden="true" style={{ color: 'var(--red)' }} />
            <div className="rpt-empty-title">Couldn’t load the report</div>
            <div style={{ fontSize: 13, marginBottom: 14 }}>{reportErrorMessage(preview.error, 'Something went wrong. Please try again.')}</div>
            <button className="btn btn-neu btn-sm" onClick={() => preview.refetch()}><i className="lni lni-reload" aria-hidden="true" /> Try again</button>
          </div>
        ) : !hasResult ? (
          <div className="rpt-empty">
            <i className="lni lni-spinner-arrow spin" aria-hidden="true" />
            <div className="rpt-empty-title">Building the report…</div>
          </div>
        ) : isEmpty ? (
          <div className="rpt-empty">
            <i className="lni lni-search-alt" aria-hidden="true" />
            <div className="rpt-empty-title">No follow-ups for these filters</div>
          </div>
        ) : (
          <>
            <div className="rpt-results-hdr">
              <div className="rpt-count">
                <strong>{fmtReportCount(totals?.followUps ?? 0)}</strong> follow-ups · <strong>{fmtReportCount(totals?.students ?? 0)}</strong> students
              </div>
              <ReportExportControls
                resetKey={runId}
                mockFileName="Follow_Up_Report.xlsx"
                startExport={() => exportFollowUpReport(saved)}
              />
            </div>

            <ScrollTable className="rpt-scroll">
              <table>
                <thead>
                  {isSummary ? (
                    <tr><th>Advisor</th><th>Campus</th><th className="num">Follow-ups</th><th className="num">Students</th></tr>
                  ) : (
                    <tr>
                      <th>Follow-up Date</th><th>Advisor</th><th>Enquiry Code</th><th>Student Name</th><th>Campus</th>
                      <th>Programme</th><th>Country Code</th><th>Mobile</th><th>Email</th><th>Mode</th>
                      <th>Follow-up Status</th><th>Interest Level</th><th>Next Follow-up</th><th>Remarks</th><th>Enquiry Status (Current)</th>
                    </tr>
                  )}
                </thead>
                <tbody>
                  {isSummary ? summaryRows.map(r => (
                    <tr key={`${r.advisorGuid}|${r.campusGuid}`}>
                      <td>{r.advisorName}</td>
                      <td>{dash(r.campusName)}</td>
                      <td className="num">{fmtReportCount(r.followUps)}</td>
                      <td className="num">{fmtReportCount(r.students)}</td>
                    </tr>
                  )) : detailedRows.map(r => (
                    <tr key={r.followUpGuid}>
                      <td>{fmtReportDate(r.followUpDate)}</td>
                      <td>{r.advisorName}</td>
                      <td className="rpt-mono">{r.enquiryCode}</td>
                      <td>{r.studentName}</td>
                      <td>{dash(r.campusName)}</td>
                      <td>{codeName(r.programCode, r.programName) || '—'}</td>
                      <td className="rpt-mono">{r.mobileCountryCode ?? ''}</td>
                      <td className="rpt-mono">{dash(r.mobile)}</td>
                      <td>{dash(r.email)}</td>
                      <td>{dash(r.followUpModeName)}</td>
                      <td>{dash(r.followUpStatusName)}</td>
                      <td>{dash(r.interestLevelName)}</td>
                      <td>{r.nextFollowDate ? fmtReportDate(r.nextFollowDate) : '—'}</td>
                      <td>{dash(r.remarks)}</td>
                      <td>{dash(r.enquiryStatusName)}</td>
                    </tr>
                  ))}
                  {/* Summary Total row from totals (Students counts each enquiry once, so it isn't the column sum). */}
                  {isSummary && totals && !preview.hasNextPage && (
                    <tr style={{ fontWeight: 700 }}>
                      <td>Total</td><td />
                      <td className="num">{fmtReportCount(totals.followUps)}</td>
                      <td className="num">{fmtReportCount(totals.students)}</td>
                    </tr>
                  )}
                  <tr ref={sentinelRef} className="rpt-foot-row">
                    <td colSpan={COLS}>
                      {nextPageFailed ? (
                        <span className="inline-flex items-center gap-3">
                          <span style={{ color: 'var(--red)' }}>Couldn’t load more rows.</span>
                          <button className="btn btn-neu btn-sm" onClick={() => preview.fetchNextPage()}><i className="lni lni-reload" aria-hidden="true" /> Retry</button>
                        </span>
                      ) : preview.hasNextPage ? (
                        <span className="inline-flex items-center gap-2"><i className="lni lni-spinner-arrow spin" aria-hidden="true" /> Loading more…</span>
                      ) : (
                        <span>End of report · {fmtReportCount(rowCount)} {isSummary ? 'rows' : 'follow-ups'}</span>
                      )}
                    </td>
                  </tr>
                </tbody>
              </table>
            </ScrollTable>
          </>
        )}
      </div>
    </div>
  )
}
