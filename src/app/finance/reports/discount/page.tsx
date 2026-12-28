'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { ScrollTable } from '@/components/ScrollTable'
import { SearchSelect } from '@/components/SearchSelect'
import { MultiSelect } from '@/components/MultiSelect'
import DatePicker from '@/components/DatePicker'
import { useIntakesDropdown } from '@/hooks/academic/useIntakes'
import { useProgramDropdown } from '@/hooks/academic/useProgramMaster'
import { scrollToFirstError } from '@/lib/scrollToFirstError'
import { codeName } from '@/lib/codeName'
import { ReportExportControls } from '@/components/finance/ReportExportControls'
import { FilterPanel } from '@/components/FilterPanel'
import { useReportColumnFilters } from '@/components/finance/useReportColumnFilters'
import { useFinanceEnum } from '@/hooks/finance/useFinanceEnum'
import {
  DiscountReportFilters, DiscountReportRow,
  DISCOUNT_REPORT_MAX_PROGRAMMES, DISCOUNT_REPORT_MAX_SEARCH,
  exportDiscountReport, getDiscountDropdown, getDiscountReportPreview,
} from '@/lib/api/finance/discountReport'

// Discount Report — erp-docs/pages/finance/discount-report-page.md.
// Process → page 1 (summary + 15 rows) → infinite scroll (includeSummary=false)
// → Export to Excel runs in the background; its progress arrives live as
// `reportStatus` on the app's one SignalR connection and lands in Downloads.

interface FormState {
  fromDate: string
  toDate: string
  intakeGuid: string
  discountGuid: string
  programGuids: string[]
  status: string             // '' | '1' | '2' | '3'; sent as a number
  search: string
}
const EMPTY_FORM: FormState = { fromDate: '', toDate: '', intakeGuid: '', discountGuid: '', programGuids: [], status: '', search: '' }

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

// payDate is a calendar date (time always 00:00:00): format the string
// itself, never via Date, so no time-zone shift can move it a day. Some rows
// come back with payDate null, which used to throw here and crash the page.
function fmtPayDate(value: string | null | undefined): string {
  if (!value) return '—'
  const [y, m, d] = value.slice(0, 10).split('-')
  return y && m && d ? `${d}/${MONTHS[+m - 1]}/${y}` : value
}
function fmtYmd(ymd: string): string { return fmtPayDate(ymd) }

function fmtAmount(n: number | null | undefined): string {
  if (n == null) return '—'
  return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}
function fmtCount(n: number): string { return n.toLocaleString('en-US') }

const SOURCE_LABEL: Record<number, string> = { 1: 'Direct payment', 2: 'Advance adjustment' }
const STATUS_LABEL: Record<number, string> = { 1: 'Applied', 2: 'Not applied', 3: 'Cancelled' }
const STATUS_BADGE: Record<number, string> = { 1: 'badge-green', 2: 'badge-amber', 3: 'badge-red' }
const CALC_TYPE_LABEL: Record<number, string> = { 1: 'Amount', 2: 'Percentage' }
const PAYMODE_LABEL: Record<number, string> = { 1: 'Cash', 2: 'Cheque', 3: 'Bank', 4: 'Demand draft', 5: 'Online' }

function isAssignedRow(r: DiscountReportRow): boolean {
  if (r.status) return r.status.value !== 1
  return r.payDate == null && r.assignedDate != null
}

function formatAssigned(r: DiscountReportRow): string {
  if (!isAssignedRow(r) || r.assignedAmtPer == null || !r.assignedCalcType) return ''
  const typeLabel = CALC_TYPE_LABEL[r.assignedCalcType.value] ?? r.assignedCalcType.name
  const val = Number(r.assignedAmtPer).toLocaleString('en-US', { maximumFractionDigits: 2 })
  return `${typeLabel} ${val}`
}

// Turn the form into the filters the API takes: trimmed, empties dropped.
function toFilters(f: FormState): DiscountReportFilters {
  const search = f.search.trim()
  return {
    fromDate: f.fromDate || undefined,
    toDate: f.toDate || undefined,
    intakeGuid: f.intakeGuid || undefined,
    discountGuid: f.discountGuid || undefined,
    programGuids: f.programGuids.length ? f.programGuids : undefined,
    status: f.status ? Number(f.status) : undefined,
    search: search || undefined,
  }
}

function errorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback
}

export default function DiscountReportPage() {
  // ── Filters ─────────────────────────────────────────────────────────────
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [errors, setErrors] = useState<Partial<Record<keyof FormState, string>>>({})
  const [filtersOpen, setFiltersOpen] = useState(true)
  const [resetKey, setResetKey] = useState(0)
  function setField<K extends keyof FormState>(k: K, v: FormState[K]) {
    setForm(prev => ({ ...prev, [k]: v }))
    setErrors(prev => (prev[k] ? { ...prev, [k]: '' } : prev))
  }

  // Step 1: all three dropdowns load in parallel on page open.
  const intakesQuery = useIntakesDropdown()
  const programsQuery = useProgramDropdown()
  const discountsQuery = useQuery({ queryKey: ['finance', 'discounts', 'dropdown'], queryFn: getDiscountDropdown })
  const statusesQuery = useFinanceEnum('discount-report-statuses')

  const intakeOptions = useMemo(() => (intakesQuery.data ?? []).map(i => ({ value: i.intakeGuid, label: `${i.intakeCode} — ${i.description}` })), [intakesQuery.data])
  const programOptions = useMemo(() => (programsQuery.data ?? []).map(p => ({ value: p.programGuid, label: `${p.programName} (${p.programCode})` })), [programsQuery.data])
  const discountOptions = useMemo(() => (discountsQuery.data ?? []).map(d => ({ value: d.discountGuid, label: `${d.discountName} (${d.discountCode})` })), [discountsQuery.data])

  const statusOptions = useMemo(() => (statusesQuery.data ?? []).map(s => ({ value: String(s.value), label: STATUS_LABEL[s.value] ?? s.name })), [statusesQuery.data])

  // ── Process: the saved copy of the filters ──────────────────────────────
  // Every later page and the export reuse THIS, not the live form, so editing
  // a filter without pressing Process again can't stitch two reports together.
  const [saved, setSaved] = useState<DiscountReportFilters | null>(null)
  // Bumped on every Process so pressing it again with identical filters still
  // fetches a fresh, consistent result (rows can shift during a long scroll).
  const [runId, setRunId] = useState(0)

  // Column filters on the result table: re-run the saved report with them.
  const columns = useReportColumnFilters('discount-report-sources', f => {
    setSaved(prev => (prev ? { ...prev, ...f } : prev))
    setRunId(r => r + 1)
  })

  function validate(): boolean {
    const e: Partial<Record<keyof FormState, string>> = {}
    if (form.fromDate && form.toDate && form.fromDate > form.toDate) e.toDate = 'To date can’t be before the from date'
    if (form.programGuids.length > DISCOUNT_REPORT_MAX_PROGRAMMES) e.programGuids = `Select at most ${DISCOUNT_REPORT_MAX_PROGRAMMES} programmes (now ${form.programGuids.length})`
    if (form.search.trim().length > DISCOUNT_REPORT_MAX_SEARCH) e.search = `Search can be at most ${DISCOUNT_REPORT_MAX_SEARCH} characters`
    setErrors(e)
    if (Object.keys(e).length) { scrollToFirstError(e); return false }
    return true
  }

  function handleProcess() {
    if (!validate()) return
    setSaved({ ...toFilters(form), ...columns.filters })
    setRunId(r => r + 1)
    setFiltersOpen(false)
  }

  // Back to how the page opened: default filters and no report.
  function handleReset() {
    setForm(EMPTY_FORM)
    setErrors({})
    setResetKey(k => k + 1)
    columns.reset()
    setSaved(null)
  }

  // ── Preview: page 1 with summary, then infinite scroll ──────────────────
  const preview = useInfiniteQuery({
    queryKey: ['finance', 'discount-report', runId, saved],
    queryFn: ({ pageParam }) => getDiscountReportPreview(saved as DiscountReportFilters, pageParam),
    initialPageParam: 1,
    getNextPageParam: (last, all) => {
      const loaded = all.reduce((n, p) => n + p.rows.items.length, 0)
      return loaded < last.rows.totalCount && last.rows.items.length > 0 ? all.length + 1 : undefined
    },
    enabled: !!saved,
    gcTime: 0,
  })

  const pages = preview.data?.pages ?? []
  const rows: DiscountReportRow[] = useMemo(() => pages.flatMap(p => p.rows.items), [pages])
  // Summary is rendered from the page-1 response only and kept while scrolling.
  const summary = pages[0]?.summary ?? null
  const totalCount = pages[0]?.rows.totalCount ?? 0
  const hasResult = pages.length > 0
  const isEmpty = hasResult && totalCount === 0
  const firstPageFailed = preview.isError && !hasResult
  const nextPageFailed = preview.isFetchNextPageError

  // Load the next page as the sentinel row nears the bottom of the scroll box.
  // Never while a request is in flight, and never automatically after a
  // failed page (that waits for the user's Retry).
  const sentinelRef = useRef<HTMLTableRowElement>(null)
  useEffect(() => {
    const el = sentinelRef.current
    // The ScrollTable box the rows scroll in (a new Process remounts it at the top).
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
    if (!saved) return []
    const chips: { label: string; value: string }[] = []
    if (saved.fromDate || saved.toDate) {
      chips.push({ label: 'Dates', value: `${saved.fromDate ? fmtYmd(saved.fromDate) : 'Start'} – ${saved.toDate ? fmtYmd(saved.toDate) : 'Today'}` })
    }
    if (saved.intakeGuid) chips.push({ label: 'Intake', value: intakeOptions.find(o => o.value === saved.intakeGuid)?.label ?? 'Selected' })
    if (saved.discountGuid) chips.push({ label: 'Discount', value: discountOptions.find(o => o.value === saved.discountGuid)?.label ?? 'Selected' })
    if (saved.programGuids?.length) {
      chips.push({ label: 'Programmes', value: saved.programGuids.length === 1 ? (programOptions.find(o => o.value === saved.programGuids![0])?.label ?? '1 selected') : `${saved.programGuids.length} selected` })
    }
    if (saved.status) chips.push({ label: 'Status', value: statusOptions.find(o => o.value === String(saved.status))?.label ?? 'Selected' })
    if (saved.search) chips.push({ label: 'Student', value: `“${saved.search}”` })
    return chips
  }, [saved, intakeOptions, discountOptions, programOptions, statusOptions])

  // Export: the shared ReportExportControls (same as the Transaction /
  // Outstanding reports) — permission check, progress and error toasts.

  // ── Render ──────────────────────────────────────────────────────────────
  return (
    <div className="page active">
      <div className="pg-hdr">
        <div>
          <div className="pg-title">Discount Report</div>
          <div className="pg-sub">Every fee discount applied on a payment · who got it, on which receipt and semester, and the total given per currency</div>
        </div>
      </div>

      {/* Filters — toolbar + floating panel, as on Results & Moderation */}
      <FilterPanel
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        activeCount={recap.length}
        leading={saved ? (
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-g500" style={{ fontSize: 'var(--fs-sm)', fontWeight: 600 }}>Showing</span>
            <div className="rpt-recap" style={{ flex: 1 }}>
              {recap.length === 0 && !columns.isActive
                ? <span className="rpt-chip">All discounts, all dates</span>
                : [...recap, ...columns.chips].map(c => <span key={c.label} className="rpt-chip"><span className="rpt-chip-lbl">{c.label}</span>{c.value}</span>)}
            </div>
          </div>
        ) : (
          <span className="text-g400" style={{ fontSize: 'var(--fs-sm)' }}>Set filters, then Process</span>
        )}
        footer={<>
              <span className="text-g400 mr-auto" style={{ fontSize: 'var(--fs-sm)' }}>Every filter is optional. Leave them all empty to report on everything.</span>
              <button type="button" className="btn btn-neu btn-sm" onClick={handleReset}>Reset</button>
              <button type="button" className="btn btn-primary btn-sm" onClick={handleProcess} disabled={preview.isFetching && !preview.isFetchingNextPage}>
                <i className="lni lni-play" aria-hidden="true" /> {preview.isFetching && !preview.isFetchingNextPage ? 'Processing…' : 'Process'}
              </button>
        </>}
      >
            <div className="rpt-filter-grid" id="rpt-filters">
              <div className="fg m-0">
                <label className="lbl">From date</label>
                <DatePicker value={form.fromDate} resetKey={resetKey} onChange={v => setField('fromDate', v)} maxYmd={form.toDate || undefined} rangeMessage="From date can’t be after the to date" />
              </div>
              <div className="fg m-0">
                <label className="lbl">To date</label>
                <DatePicker value={form.toDate} resetKey={resetKey} onChange={v => setField('toDate', v)} minYmd={form.fromDate || undefined} rangeMessage="To date can’t be before the from date" hasError={!!errors.toDate} />
                {errors.toDate && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.toDate}</p>}
              </div>
              <div className="fg m-0">
                <label className="lbl">Intake</label>
                <SearchSelect placeholder="All intakes" options={intakeOptions} value={form.intakeGuid} onChange={v => setField('intakeGuid', v)} isLoading={intakesQuery.isLoading} />
              </div>
              <div className="fg m-0">
                <label className="lbl">Discount</label>
                <SearchSelect placeholder="All discounts" options={discountOptions} value={form.discountGuid} onChange={v => setField('discountGuid', v)} isLoading={discountsQuery.isLoading} />
              </div>
              <div className="fg m-0">
                <label className="lbl">Status</label>
                <SearchSelect placeholder="All statuses" options={statusOptions} value={form.status} onChange={v => setField('status', v)} isLoading={statusesQuery.isLoading} />
              </div>
              <div className="fg m-0">
                <label className="lbl">Programme <span className="text-g400" style={{ fontWeight: 400 }}>· up to {DISCOUNT_REPORT_MAX_PROGRAMMES}</span></label>
                <MultiSelect placeholder="All programmes" options={programOptions} value={form.programGuids} onChange={v => setField('programGuids', v)} isLoading={programsQuery.isLoading} />
                {errors.programGuids && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.programGuids}</p>}
              </div>
              <div className="fg m-0 span2">
                <label className="lbl" htmlFor="rpt-student">Student</label>
                <div className="inp-wrap">
                  <i className="lni lni-search-alt inp-icon" aria-hidden="true" />
                  <input
                    id="rpt-student"
                    className="ctrl"
                    placeholder="Name, reg no, student number, application ref, phone or email"
                    maxLength={DISCOUNT_REPORT_MAX_SEARCH}
                    value={form.search}
                    onChange={e => setField('search', e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') handleProcess() }}
                    style={errors.search ? { borderColor: 'var(--red)' } : undefined}
                  />
                </div>
                {errors.search && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.search}</p>}
              </div>
            </div>
      </FilterPanel>

      {/* Results */}
      <div className="card">
        {!saved ? (
          <div className="rpt-empty">
            <i className="lni lni-bar-chart" aria-hidden="true" />
            <div className="rpt-empty-title">Set your filters, then Process</div>
            <div style={{ fontSize: 13 }}>The discounts appear here, with totals per currency.</div>
          </div>
        ) : firstPageFailed ? (
          <div className="rpt-empty">
            <i className="lni lni-warning" aria-hidden="true" style={{ color: 'var(--red)' }} />
            <div className="rpt-empty-title">Couldn’t load the report</div>
            <div style={{ fontSize: 13, marginBottom: 14 }}>{errorMessage(preview.error, 'Something went wrong. Please try again.')}</div>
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
            <div className="rpt-empty-title">No discounts match these filters</div>
            <div style={{ fontSize: 13 }}>Try a wider date range or fewer filters.</div>
            {columns.isActive && (
              <button type="button" className="btn btn-neu btn-sm mt-3" onClick={columns.clear}><i className="lni lni-close" aria-hidden="true" /> Clear column filters</button>
            )}
          </div>
        ) : (
          <>
            <div className="rpt-results-hdr">
              <div className="rpt-count">
                <strong>{fmtCount(totalCount)}</strong> rows · <strong>{fmtCount(summary?.totalStudents ?? 0)}</strong> students
                {(summary?.notAppliedCount ?? 0) > 0 && (
                  <> · <strong>{fmtCount(summary!.notAppliedCount!)}</strong> not applied</>
                )}
                {(summary?.cancelledCount ?? 0) > 0 && (
                  <> · <strong>{fmtCount(summary!.cancelledCount!)}</strong> cancelled</>
                )}
              </div>
              <ReportExportControls
                resetKey={runId}
                mockFileName="Discount_Report.xlsx"
                startExport={() => exportDiscountReport(saved!)}
              />
            </div>

            <ScrollTable className="rpt-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Date</th><th>Receipt</th><th>Student No</th><th>Student Name</th><th>Programme</th>
                    <th>Semester</th><th>Discount</th>{columns.header('sources')}{columns.header('payTypes')}{columns.header('currencyGuids')}
                    <th className="num">Discount Amount</th><th>Status</th><th>Assigned</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => {
                    const assigned = isAssignedRow(r)
                    const rowDate = r.payDate ? fmtPayDate(r.payDate) : fmtPayDate(r.assignedDate)
                    const assignedLabel = formatAssigned(r)
                    return (
                    // Same receipt can legitimately repeat (adjustment rows), so
                    // the key includes the position.
                    <tr key={`${r.receipt ?? 'assigned'}-${r.studentNumber}-${r.semCode ?? 0}-${r.discountName}-${i}`}>
                      <td>{rowDate}</td>
                      <td className="rpt-mono">{r.receipt || '—'}</td>
                      <td className="rpt-mono">{r.studentNumber || '—'}</td>
                      <td>{r.studentName || '—'}</td>
                      <td>{codeName(r.programCode, r.programName) || '—'}</td>
                      <td>{r.semesterName || '—'}</td>
                      <td>{r.discountName === 'Unknown discount' ? <span className="text-g400">Unknown discount</span> : (r.discountName || '—')}</td>
                      <td>
                        {r.source ? (
                          <span className={`badge ${r.source.value === 2 ? 'badge-amber' : 'badge-grey'}`}>
                            {SOURCE_LABEL[r.source.value] ?? r.source.name}
                          </span>
                        ) : '—'}
                      </td>
                      <td>{r.payMode ? (PAYMODE_LABEL[r.payMode.value] ?? r.payMode.name) : '—'}</td>
                      <td>{r.currencyCode || '—'}</td>
                      <td className="num">
                        {assigned || r.discountAmount == null ? (
                          <span className="rpt-amt">—</span>
                        ) : (
                          <>
                            <span className="rpt-amt">{fmtAmount(r.discountAmount)}</span>
                            {r.currencyCode && <span className="rpt-cur">{r.currencyCode}</span>}
                          </>
                        )}
                      </td>
                      <td>
                        {r.status ? (
                          <span className={`badge ${STATUS_BADGE[r.status.value] ?? 'badge-grey'}`}>
                            {STATUS_LABEL[r.status.value] ?? r.status.name}
                          </span>
                        ) : (
                          <span className="badge badge-green">Applied</span>
                        )}
                      </td>
                      <td>{assignedLabel || ''}</td>
                    </tr>
                    )
                  })}
                  <tr ref={sentinelRef} className="rpt-foot-row">
                    <td colSpan={13}>
                      {nextPageFailed ? (
                        <span className="inline-flex items-center gap-3">
                          <span style={{ color: 'var(--red)' }}>Couldn’t load more rows.</span>
                          <button className="btn btn-neu btn-sm" onClick={() => preview.fetchNextPage()}><i className="lni lni-reload" aria-hidden="true" /> Retry</button>
                        </span>
                      ) : preview.hasNextPage ? (
                        <span className="inline-flex items-center gap-2"><i className="lni lni-spinner-arrow spin" aria-hidden="true" /> Loading more…</span>
                      ) : (
                        <span>End of report · {fmtCount(rows.length)} rows</span>
                      )}
                    </td>
                  </tr>
                </tbody>
              </table>
            </ScrollTable>

            {/* Pinned summary from page 1. One line per currency, never summed
                across currencies; students are NOT added up across lines. */}
            {summary && (
              <div className="rpt-summary" aria-label="Summary by currency">
                {summary.byCurrency.map(c => (
                  <div key={c.currencyCode} className="rpt-sum-cur">
                    <span className="rpt-sum-code">{c.currencyCode}</span>
                    <span className="rpt-sum-total">{fmtAmount(c.totalDiscount)}</span>
                    <span className="rpt-sum-meta">{fmtCount(c.rowCount)} rows · {fmtCount(c.studentCount)} students</span>
                  </div>
                ))}
                <span className="rpt-sum-note">Totals per discount are in the Excel file</span>
              </div>
            )}
          </>
        )}
      </div>

    </div>
  )
}
