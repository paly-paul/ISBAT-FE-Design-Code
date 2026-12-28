'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useInfiniteQuery, useQueries, useQuery } from '@tanstack/react-query'
import { ScrollTable } from '@/components/ScrollTable'
import { MultiSelect } from '@/components/MultiSelect'
import DatePicker from '@/components/DatePicker'
import { ReportExportControls } from '@/components/finance/ReportExportControls'
import { FilterPanel } from '@/components/FilterPanel'
import { useIntakesDropdown } from '@/hooks/academic/useIntakes'
import { scrollToFirstError } from '@/lib/scrollToFirstError'
import { codeName } from '@/lib/codeName'
import { getCampusDropdown } from '@/lib/api/academic/campus'
import { getApprovedProgramsByCampus, getProgramDropdown } from '@/lib/api/academic/programMaster'
import { getSemestersForProgram } from '@/lib/api/academic/semester'
import { getBatchDropdown } from '@/lib/api/academic/batch'
import { getSponsorCategoriesDropdown } from '@/lib/api/student/sponsor'
import { getFinanceCurrencies } from '@/lib/api/finance/currency'
import { getReceiptBookDropdown } from '@/lib/api/finance/receiptBook'
import { getFinancePaymentTypes } from '@/lib/api/finance/transactionReport'
import {
  ADVANCE_UTILIZATION_MAX_LIST, ADVANCE_UTILIZATION_MAX_SEARCH, ADVANCE_UTILIZATION_MAX_SEMESTERS, USAGE_STATUS_OPTIONS,
  AdvanceDepositRow, AdvanceUtilizationFilters,
  exportAdvanceUtilizationReport, getAdvanceUtilizationPreview,
} from '@/lib/api/finance/advanceUtilizationReport'
import { REPORT_PAYMODE_LABEL, fmtReportAmount, fmtReportCount, fmtReportDate, reportChipValue, reportErrorMessage } from '@/lib/reportFormat'

// Advance Utilization Report (RPT-042) — erp-docs/pages/finance/
// advance-utilization-report-page.md. Works like the Transaction Report:
// filters → Process → rows loaded as the user scrolls → Export to Excel.
// Cancelled deposits come all at once in a separate table under the main one.
// View opens the deposit's statement (statement/page.tsx).

const ADVANCE_UTILIZATION_ROUTE = '/finance/reports/advance-utilization'

type ListKey = 'currencyGuids' | 'payTypes' | 'receiptBookGuids' | 'intakeGuids' | 'usageStatuses' | 'campusGuids' | 'programGuids' | 'semesterGuids' | 'batchGuids' | 'sponsorCategoryGuids'

interface FormState extends Record<ListKey, string[]> {
  fromDate: string
  toDate: string
  search: string
  showCancelled: boolean
}
const EMPTY_FORM: FormState = {
  fromDate: '', toDate: '', search: '',
  currencyGuids: [], payTypes: [], receiptBookGuids: [], intakeGuids: [], usageStatuses: [],
  campusGuids: [], programGuids: [], semesterGuids: [], batchGuids: [], sponsorCategoryGuids: [],
  showCancelled: true,
}

function toFilters(f: FormState): AdvanceUtilizationFilters {
  const search = f.search.trim()
  return {
    fromDate: f.fromDate || undefined,
    toDate: f.toDate || undefined,
    search: search || undefined,
    currencyGuids: f.currencyGuids,
    payTypes: f.payTypes.map(Number),
    receiptBookGuids: f.receiptBookGuids,
    intakeGuids: f.intakeGuids,
    usageStatuses: f.usageStatuses.map(Number),
    campusGuids: f.campusGuids,
    programGuids: f.programGuids,
    semesterGuids: f.semesterGuids,
    batchGuids: f.batchGuids,
    sponsorCategoryGuids: f.sponsorCategoryGuids,
    showCancelled: f.showCancelled,
  }
}

const USAGE_SELECT = USAGE_STATUS_OPTIONS.map(u => ({ value: String(u.value), label: u.label }))
const dash = (v: string | null | undefined) => (v?.trim() ? v : '—')
const payModeText = (m: AdvanceDepositRow['payMode']) => (m ? (REPORT_PAYMODE_LABEL[m.value] ?? m.name) : '—')

// Options from one call per parent value, merged and de-duplicated.
function mergeOptions<T>(results: { data?: T[] }[], key: (t: T) => string, label: (t: T) => string) {
  const seen = new Map<string, string>()
  for (const r of results) for (const t of r.data ?? []) if (!seen.has(key(t))) seen.set(key(t), label(t))
  return [...seen].map(([value, l]) => ({ value, label: l }))
}

export default function AdvanceUtilizationReportPage() {
  const router = useRouter()

  // ── Form ────────────────────────────────────────────────────────────────
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [errors, setErrors] = useState<Partial<Record<keyof FormState, string>>>({})
  const [filtersOpen, setFiltersOpen] = useState(true)
  function setField<K extends keyof FormState>(k: K, v: FormState[K]) {
    setForm(prev => ({ ...prev, [k]: v }))
    setErrors(prev => (prev[k] ? { ...prev, [k]: '' } : prev))
  }

  // ── Filter dropdowns ────────────────────────────────────────────────────
  const intakesQuery = useIntakesDropdown()
  const campusesQuery = useQuery({ queryKey: ['academic', 'campus', 'dropdown'], queryFn: getCampusDropdown })
  const currenciesQuery = useQuery({ queryKey: ['finance', 'currencies', 'dropdown'], queryFn: getFinanceCurrencies })
  const payTypesQuery = useQuery({ queryKey: ['finance', 'enums', 'payment-types'], queryFn: getFinancePaymentTypes })
  const booksQuery = useQuery({ queryKey: ['finance', 'receipt-books', 'dropdown', 'all', null], queryFn: () => getReceiptBookDropdown(true) })
  const sponsorsQuery = useQuery({ queryKey: ['students', 'sponsor-categories', 'dropdown', 'report'], queryFn: () => getSponsorCategoriesDropdown() })

  // Programme: the full list once; with campuses chosen, once per campus, merged.
  const allProgramsQuery = useQuery({ queryKey: ['academic', 'program-master', 'dropdown'], queryFn: () => getProgramDropdown(), enabled: !form.campusGuids.length })
  const campusProgramQueries = useQueries({
    queries: form.campusGuids.map(c => ({ queryKey: ['academic', 'program-master', 'dropdown-by-campus', c], queryFn: () => getApprovedProgramsByCampus(c) })),
  })
  // Semester: needs a programme; once per chosen programme, merged.
  const semesterQueries = useQueries({
    queries: form.programGuids.map(p => ({ queryKey: ['academic', 'semesters', 'dropdownforprogram', p], queryFn: () => getSemestersForProgram(p) })),
  })
  // Batch: once per chosen programme, merged.
  const batchQueries = useQueries({
    queries: form.programGuids.map(p => ({ queryKey: ['academic', 'batches', 'dropdown', p], queryFn: () => getBatchDropdown(p) })),
  })

  const programResults = form.campusGuids.length ? campusProgramQueries : [allProgramsQuery]
  const programsLoading = programResults.some(q => q.isFetching)
  const programDataKey = programResults.map(q => q.dataUpdatedAt).join(',')
  const semesterDataKey = semesterQueries.map(q => q.dataUpdatedAt).join(',')
  const batchDataKey = batchQueries.map(q => q.dataUpdatedAt).join(',')

  const intakeOptions = useMemo(() => (intakesQuery.data ?? []).map(i => ({ value: i.intakeGuid, label: `${i.intakeCode} — ${i.description}` })), [intakesQuery.data])
  const campusOptions = useMemo(() => (campusesQuery.data ?? []).map(c => ({ value: c.campusGuid, label: c.campusName })), [campusesQuery.data])
  const currencyOptions = useMemo(() => (currenciesQuery.data ?? []).map(c => ({ value: c.currencyGuid, label: c.currencyCode })), [currenciesQuery.data])
  const payTypeOptions = useMemo(() => (payTypesQuery.data ?? []).map(t => ({ value: String(t.value), label: REPORT_PAYMODE_LABEL[t.value] ?? t.name })), [payTypesQuery.data])
  const bookOptions = useMemo(() => (booksQuery.data ?? []).map(b => ({ value: b.receiptBookGuid, label: b.isActive ? b.bookCode : `${b.bookCode} (used)` })), [booksQuery.data])
  const sponsorOptions = useMemo(() => (sponsorsQuery.data ?? []).map(s => ({ value: s.sponsorCategoryGuid, label: s.category })), [sponsorsQuery.data])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const programOptions = useMemo(() => mergeOptions(programResults, p => p.programGuid, p => codeName(p.programCode, p.programName) || p.programName), [programDataKey, form.campusGuids.length])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const semesterOptions = useMemo(() => mergeOptions(semesterQueries, s => s.semesterGuid, s => s.semName), [semesterDataKey])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const batchOptions = useMemo(() => mergeOptions(batchQueries, b => b.batchGuid, b => b.batchCode), [batchDataKey])

  // Changing campuses clears programmes and what depends on them; changing
  // programmes clears semesters and batches.
  function pickCampuses(v: string[]) {
    setForm(prev => ({ ...prev, campusGuids: v, programGuids: [], semesterGuids: [], batchGuids: [] }))
    setErrors(prev => ({ ...prev, campusGuids: '', programGuids: '', semesterGuids: '', batchGuids: '' }))
  }
  function pickPrograms(v: string[]) {
    setForm(prev => ({ ...prev, programGuids: v, semesterGuids: [], batchGuids: [] }))
    setErrors(prev => ({ ...prev, programGuids: '', semesterGuids: '', batchGuids: '' }))
  }

  const datesInvalid = !!(form.fromDate && form.toDate && form.fromDate > form.toDate)

  // ── Process: the saved copy of the filters ──────────────────────────────
  const [saved, setSaved] = useState<AdvanceUtilizationFilters | null>(null)
  const [savedForm, setSavedForm] = useState<FormState | null>(null)
  const [runId, setRunId] = useState(0)

  const LIST_FIELDS: { key: ListKey; noun: string }[] = [
    { key: 'currencyGuids', noun: 'currencies' }, { key: 'payTypes', noun: 'payment methods' },
    { key: 'receiptBookGuids', noun: 'receipt books' }, { key: 'intakeGuids', noun: 'intakes' },
    { key: 'usageStatuses', noun: 'usage statuses' }, { key: 'campusGuids', noun: 'campuses' },
    { key: 'programGuids', noun: 'programmes' }, { key: 'batchGuids', noun: 'batches' },
    { key: 'sponsorCategoryGuids', noun: 'sponsors' },
  ]

  function validate(): boolean {
    const e: Partial<Record<keyof FormState, string>> = {}
    if (datesInvalid) e.toDate = '\'From Date\' should be less than or equal to \'To Date\'.'
    if (form.search.trim().length > ADVANCE_UTILIZATION_MAX_SEARCH) e.search = `Search can be at most ${ADVANCE_UTILIZATION_MAX_SEARCH} characters`
    if (form.semesterGuids.length > ADVANCE_UTILIZATION_MAX_SEMESTERS) e.semesterGuids = `Select at most ${ADVANCE_UTILIZATION_MAX_SEMESTERS} semesters (now ${form.semesterGuids.length})`
    for (const f of LIST_FIELDS) {
      if (form[f.key].length > ADVANCE_UTILIZATION_MAX_LIST) e[f.key] = `Select at most ${ADVANCE_UTILIZATION_MAX_LIST} ${f.noun} (now ${form[f.key].length})`
    }
    setErrors(e)
    if (Object.keys(e).length) { scrollToFirstError(e); return false }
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
    setSaved(null)
    setSavedForm(null)
  }

  // ── Preview: page 1, then infinite scroll ───────────────────────────────
  const preview = useInfiniteQuery({
    queryKey: ['finance', 'advance-utilization-report', runId, saved],
    queryFn: ({ pageParam }) => getAdvanceUtilizationPreview(saved as AdvanceUtilizationFilters, pageParam),
    initialPageParam: 1,
    getNextPageParam: (last, all) => {
      const loaded = all.reduce((n, p) => n + p.rows.items.length, 0)
      return loaded < last.rows.totalCount && last.rows.items.length > 0 ? all.length + 1 : undefined
    },
    enabled: !!saved,
    gcTime: 0,
  })

  const pages = preview.data?.pages ?? []
  const rows: AdvanceDepositRow[] = useMemo(() => pages.flatMap(p => p.rows.items), [pages])
  // Cancelled deposits come all at once (not paged) — page 1's copy.
  const cancelledRows = pages[0]?.cancelledRows?.items ?? []
  const totalCount = pages[0]?.rows.totalCount ?? 0
  const hasResult = pages.length > 0
  const isEmpty = hasResult && totalCount === 0 && cancelledRows.length === 0
  const firstPageFailed = preview.isError && !hasResult
  const nextPageFailed = preview.isFetchNextPageError
  const processing = preview.isFetching && !preview.isFetchingNextPage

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
  }, [preview.hasNextPage, preview.isFetching, preview.isFetchNextPageError, preview.fetchNextPage, rows.length])

  // Recap chips for the filters the CURRENT result was built from.
  const recap = useMemo(() => {
    if (!savedForm) return []
    const f = savedForm
    const chips: { label: string; value: string }[] = []
    if (f.fromDate || f.toDate) chips.push({ label: 'Dates', value: `${f.fromDate ? fmtReportDate(f.fromDate) : 'Start'} – ${f.toDate ? fmtReportDate(f.toDate) : 'Today'}` })
    if (f.search.trim()) chips.push({ label: 'Search', value: `“${f.search.trim()}”` })
    const add = (label: string, opts: { value: string; label: string }[], vals: string[], noun: string) => {
      if (vals.length) chips.push({ label, value: reportChipValue(opts, vals, noun) })
    }
    add('Currency', currencyOptions, f.currencyGuids, 'currencies')
    add('Payment method', payTypeOptions, f.payTypes, 'methods')
    add('Receipt book', bookOptions, f.receiptBookGuids, 'books')
    add('Intake', intakeOptions, f.intakeGuids, 'intakes')
    add('Usage', USAGE_SELECT, f.usageStatuses, 'statuses')
    add('Campus', campusOptions, f.campusGuids, 'campuses')
    add('Programme', programOptions, f.programGuids, 'programmes')
    add('Semester', semesterOptions, f.semesterGuids, 'semesters')
    add('Batch', batchOptions, f.batchGuids, 'batches')
    add('Sponsor', sponsorOptions, f.sponsorCategoryGuids, 'sponsors')
    chips.push({ label: 'Cancelled', value: f.showCancelled ? 'Shown' : 'Hidden' })
    return chips
  }, [savedForm, currencyOptions, payTypeOptions, bookOptions, intakeOptions, campusOptions, programOptions, semesterOptions, batchOptions, sponsorOptions])

  function openStatement(guid: string) {
    router.push(`${ADVANCE_UTILIZATION_ROUTE}/statement?paymentAdvanceGuid=${encodeURIComponent(guid)}`)
  }

  const errText = (k: keyof FormState) => errors[k] && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors[k]}</p>
  const COLS = 11

  function depositCells(r: AdvanceDepositRow) {
    return (
      <>
        <td className="rpt-mono">{r.depositCode}</td>
        <td className="rpt-mono">{dash(r.studentNumber)}</td>
        <td>{dash(r.studentName)}</td>
        <td className="num">{fmtReportAmount(r.amount)}</td>
        <td>{r.currencyCode}</td>
        <td className="rpt-mono">{dash(r.receiptBook)}</td>
        <td className="rpt-mono">{dash(r.receipt)}</td>
        <td>{fmtReportDate(r.payDate)}</td>
        <td>{payModeText(r.payMode)}</td>
        <td className="num">{fmtReportAmount(r.balance)} <span className="rpt-cur">{r.balanceCurrencyCode}</span></td>
      </>
    )
  }
  const viewCell = (r: AdvanceDepositRow) => (
    <td><button type="button" className="btn btn-neu btn-sm" onClick={() => openStatement(r.paymentAdvanceGuid)}>View</button></td>
  )
  const depositHeaders = (
    <>
      <th>Advance Payment Code</th><th>Student No</th><th>Student Name</th><th className="num">Amount</th><th>Currency</th>
      <th>Book Code</th><th>Receipt</th><th>Date</th><th>Paymode</th><th className="num">Balance</th>
    </>
  )

  // ── Render ──────────────────────────────────────────────────────────────
  return (
    <div className="page active">
      <div className="pg-hdr">
        <div>
          <div className="pg-title">Advance Utilization Report</div>
          <div className="pg-sub">Advance deposits and how each one was used up</div>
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
          <span className="text-g400" style={{ fontSize: 'var(--fs-sm)' }}>Set filters, then Process</span>
        )}
        footer={<>
          <span className="text-g400 mr-auto" style={{ fontSize: 'var(--fs-sm)' }}>Every filter is optional.</span>
          <button type="button" className="btn btn-neu btn-sm" onClick={handleReset}>Reset</button>
          <button type="button" className="btn btn-primary btn-sm" onClick={handleProcess} disabled={processing || datesInvalid} aria-busy={processing}>
            <i className={`lni ${processing ? 'lni-spinner-arrow spin' : 'lni-play'}`} aria-hidden="true" /> {processing ? 'Processing…' : 'Process'}
          </button>
        </>}
      >
        <div className="rpt-filter-grid" id="rpt-filters">
          <div className="fg m-0">
            <label className="lbl">From date</label>
            <DatePicker value={form.fromDate} onChange={v => setField('fromDate', v)} maxYmd={form.toDate || undefined} rangeMessage="From date can’t be after the to date" />
          </div>
          <div className="fg m-0">
            <label className="lbl">To date</label>
            <DatePicker value={form.toDate} onChange={v => setField('toDate', v)} minYmd={form.fromDate || undefined} rangeMessage="To date can’t be before the from date" hasError={!!errors.toDate || datesInvalid} />
            {errText('toDate')}
          </div>
          <div className="fg m-0 span2">
            <label className="lbl" htmlFor="rpt-search">Student search</label>
            <div className="inp-wrap">
              <i className="lni lni-search-alt inp-icon" aria-hidden="true" />
              <input
                id="rpt-search"
                className="ctrl"
                placeholder="Deposit code, receipt, student name or number…"
                maxLength={ADVANCE_UTILIZATION_MAX_SEARCH}
                value={form.search}
                onChange={e => setField('search', e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter' && !processing && !datesInvalid) handleProcess() }}
              />
            </div>
            {errText('search')}
          </div>
          <div className="fg m-0">
            <label className="lbl">Currency</label>
            <MultiSelect placeholder="All currencies" options={currencyOptions} value={form.currencyGuids} onChange={v => setField('currencyGuids', v)} isLoading={currenciesQuery.isLoading} />
            {errText('currencyGuids')}
          </div>
          <div className="fg m-0">
            <label className="lbl">Payment method</label>
            <MultiSelect placeholder="All payment methods" options={payTypeOptions} value={form.payTypes} onChange={v => setField('payTypes', v)} isLoading={payTypesQuery.isLoading} />
            {errText('payTypes')}
          </div>
          <div className="fg m-0">
            <label className="lbl">Receipt book</label>
            <MultiSelect placeholder="All receipt books" options={bookOptions} value={form.receiptBookGuids} onChange={v => setField('receiptBookGuids', v)} isLoading={booksQuery.isLoading} />
            {errText('receiptBookGuids')}
          </div>
          <div className="fg m-0">
            <label className="lbl">Intake</label>
            <MultiSelect placeholder="All intakes" options={intakeOptions} value={form.intakeGuids} onChange={v => setField('intakeGuids', v)} isLoading={intakesQuery.isLoading} />
            {errText('intakeGuids')}
          </div>
          <div className="fg m-0">
            <label className="lbl">Usage</label>
            <MultiSelect placeholder="All" options={USAGE_SELECT} value={form.usageStatuses} onChange={v => setField('usageStatuses', v)} />
            {errText('usageStatuses')}
          </div>
          <div className="fg m-0">
            <label className="lbl">Campus</label>
            <MultiSelect placeholder="All campuses" options={campusOptions} value={form.campusGuids} onChange={pickCampuses} isLoading={campusesQuery.isLoading} />
            {errText('campusGuids')}
          </div>
          <div className="fg m-0">
            <label className="lbl">Programme</label>
            <MultiSelect placeholder="All programmes" options={programOptions} value={form.programGuids} onChange={pickPrograms} isLoading={programsLoading} />
            {errText('programGuids')}
          </div>
          <div className="fg m-0">
            <label className="lbl">Semester <span className="text-g400" style={{ fontWeight: 400 }}>· up to {ADVANCE_UTILIZATION_MAX_SEMESTERS}</span></label>
            <MultiSelect placeholder={form.programGuids.length ? 'All semesters' : 'Choose a programme first'} options={semesterOptions} value={form.semesterGuids} onChange={v => setField('semesterGuids', v)} disabled={!form.programGuids.length} isLoading={semesterQueries.some(q => q.isFetching)} />
            {errText('semesterGuids')}
          </div>
          <div className="fg m-0">
            <label className="lbl">Batch</label>
            <MultiSelect placeholder={form.programGuids.length ? 'All batches' : 'Choose a programme first'} options={batchOptions} value={form.batchGuids} onChange={v => setField('batchGuids', v)} disabled={!form.programGuids.length} isLoading={batchQueries.some(q => q.isFetching)} />
            {errText('batchGuids')}
          </div>
          <div className="fg m-0">
            <label className="lbl">Sponsor</label>
            <MultiSelect placeholder="All sponsors" options={sponsorOptions} value={form.sponsorCategoryGuids} onChange={v => setField('sponsorCategoryGuids', v)} isLoading={sponsorsQuery.isLoading} />
            {errText('sponsorCategoryGuids')}
          </div>
          <div className="fg m-0 span2">
            <label className="flex items-center gap-2 cursor-pointer" style={{ fontSize: 'var(--fs-md)' }}>
              <input type="checkbox" checked={form.showCancelled} onChange={e => setField('showCancelled', e.target.checked)} />
              Show cancelled
            </label>
          </div>
        </div>
      </FilterPanel>

      {/* Results */}
      <div className="card">
        {!saved ? (
          <div className="rpt-empty">
            <i className="lni lni-bar-chart" aria-hidden="true" />
            <div className="rpt-empty-title">Set filters, then Process</div>
            <div style={{ fontSize: 13 }}>The advance deposits appear here.</div>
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
            <div className="rpt-empty-title">No advance deposits for these filters</div>
          </div>
        ) : (
          <>
            <div className="rpt-results-hdr">
              <div className="rpt-count">
                <strong>{fmtReportCount(totalCount)}</strong> deposits
                {saved.showCancelled && cancelledRows.length > 0 && <> · <strong>{fmtReportCount(cancelledRows.length)}</strong> cancelled</>}
              </div>
              <ReportExportControls
                resetKey={runId}
                mockFileName="Advance_Utilization_Report.xlsx"
                startExport={() => exportAdvanceUtilizationReport(saved)}
                hideWithoutPermission
              />
            </div>

            <ScrollTable className="rpt-scroll">
              <table>
                <thead><tr>{depositHeaders}<th>View</th></tr></thead>
                <tbody>
                  {rows.map(r => <tr key={r.paymentAdvanceGuid}>{depositCells(r)}{viewCell(r)}</tr>)}
                  <tr ref={sentinelRef} className="rpt-foot-row">
                    <td colSpan={COLS}>
                      {nextPageFailed ? (
                        <span className="inline-flex items-center gap-3">
                          <span style={{ color: 'var(--red)' }}>Couldn’t load more deposits.</span>
                          <button className="btn btn-neu btn-sm" onClick={() => preview.fetchNextPage()}><i className="lni lni-reload" aria-hidden="true" /> Retry</button>
                        </span>
                      ) : preview.hasNextPage ? (
                        <span className="inline-flex items-center gap-2"><i className="lni lni-spinner-arrow spin" aria-hidden="true" /> Loading more…</span>
                      ) : (
                        <span>End of report · {fmtReportCount(rows.length)} deposits</span>
                      )}
                    </td>
                  </tr>
                </tbody>
              </table>
            </ScrollTable>

            {saved.showCancelled && cancelledRows.length > 0 && (
              <div style={{ marginTop: 20 }}>
                <div className="rpt-count" style={{ marginBottom: 8 }}><strong>Cancelled deposits</strong></div>
                <ScrollTable className="rpt-scroll">
                  <table>
                    <thead><tr>{depositHeaders}<th>Cancelled by</th><th>Cancelled on</th><th>Reason</th><th>View</th></tr></thead>
                    <tbody>
                      {cancelledRows.map(r => (
                        <tr key={r.paymentAdvanceGuid}>
                          {depositCells(r)}
                          <td>{dash(r.cancelledByName)}</td>
                          <td>{r.cancelledDate ? fmtReportDate(r.cancelledDate) : '—'}</td>
                          <td>{dash(r.cancelReason)}</td>
                          {viewCell(r)}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </ScrollTable>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
