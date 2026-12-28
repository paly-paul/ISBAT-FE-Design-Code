'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useInfiniteQuery } from '@tanstack/react-query'
import { ScrollTable } from '@/components/ScrollTable'
import { MultiSelect } from '@/components/MultiSelect'
import DatePicker from '@/components/DatePicker'
import { FilterPanel } from '@/components/FilterPanel'
import { ReportExportControls } from '@/components/finance/ReportExportControls'
import { useCampusDropdown } from '@/hooks/config/useCampuses'
import {
  ApplicationPaymentFilters, ApplicationPaymentRow,
  exportApplicationPaymentReport, getApplicationPaymentPreview,
} from '@/lib/api/admission/applicationPaymentReport'
import { fmtReportAmount, fmtReportCount, fmtReportDate, reportChipValue, reportErrorMessage } from '@/lib/reportFormat'

// Application Payment Report — erp-docs/pages/admission/application-payment-report-page.md.
// From date * / To date * / Campus → Process → page 1 (summary + 15 rows) →
// infinite scroll (includeSummary=false) → Export to Excel with the saved
// filters. Totals are shown per currency exactly as returned, never added up.

interface FormState { fromDate: string; toDate: string; campusGuids: string[] }
const EMPTY_FORM: FormState = { fromDate: '', toDate: '', campusGuids: [] }

export default function ApplicationPaymentReportPage() {
  const campusesQuery = useCampusDropdown()
  const campusOptions = useMemo(() => (campusesQuery.data ?? []).map(c => ({ value: c.campusGuid, label: c.campusName })), [campusesQuery.data])

  // ── Form ────────────────────────────────────────────────────────────────
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [filtersOpen, setFiltersOpen] = useState(true)
  const [resetKey, setResetKey] = useState(0)
  function setField<K extends keyof FormState>(k: K, v: FormState[K]) { setForm(prev => ({ ...prev, [k]: v })) }
  const datesInvalid = !!(form.fromDate && form.toDate && form.fromDate > form.toDate)

  // ── Process: the saved copy of the filters ──────────────────────────────
  const [saved, setSaved] = useState<ApplicationPaymentFilters | null>(null)
  const [savedCampusChip, setSavedCampusChip] = useState('')
  const [runId, setRunId] = useState(0)

  function handleProcess() {
    if (!form.fromDate || !form.toDate || datesInvalid) return
    setSaved({
      fromDate: form.fromDate,
      toDate: form.toDate,
      campusGuids: form.campusGuids.length ? [...form.campusGuids] : undefined,
    })
    setSavedCampusChip(form.campusGuids.length ? reportChipValue(campusOptions, form.campusGuids, 'campuses') : '')
    setRunId(r => r + 1)
    setFiltersOpen(false)
  }
  // Back to how the page opened: default filters and no report.
  function handleReset() {
    setForm(EMPTY_FORM)
    setResetKey(k => k + 1)
    setSaved(null)
    setSavedCampusChip('')
  }

  // ── Preview: page 1 with summary, then infinite scroll ──────────────────
  const preview = useInfiniteQuery({
    queryKey: ['admissions', 'application-payment-report', runId, saved],
    queryFn: ({ pageParam }) => getApplicationPaymentPreview(saved as ApplicationPaymentFilters, pageParam),
    initialPageParam: 1,
    getNextPageParam: (last, all) => {
      const loaded = all.reduce((n, p) => n + p.rows.items.length, 0)
      return loaded < last.rows.totalCount && last.rows.items.length > 0 ? all.length + 1 : undefined
    },
    enabled: !!saved,
    gcTime: 0,
  })

  const pages = preview.data?.pages ?? []
  const rows: ApplicationPaymentRow[] = useMemo(() => pages.flatMap(p => p.rows.items), [pages])
  const summary = pages[0]?.summary ?? null
  const totalCount = pages[0]?.rows.totalCount ?? 0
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
  }, [preview.hasNextPage, preview.isFetching, preview.isFetchNextPageError, preview.fetchNextPage, rows.length])

  const COLS = 11

  return (
    <div className="page active">
      <div className="pg-hdr">
        <div>
          <div className="pg-title">Application Payment Report</div>
          <div className="pg-sub">Application fee payments and exemptions by payment date</div>
        </div>
      </div>

      <FilterPanel
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        activeCount={saved ? (saved.campusGuids?.length ? 2 : 1) : 0}
        leading={saved ? (
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-g500" style={{ fontSize: 'var(--fs-sm)', fontWeight: 600 }}>Showing</span>
            <div className="rpt-recap" style={{ flex: 1 }}>
              <span className="rpt-chip"><span className="rpt-chip-lbl">Paid</span>{fmtReportDate(saved.fromDate)} – {fmtReportDate(saved.toDate)}</span>
              {saved.campusGuids?.length ? <span className="rpt-chip"><span className="rpt-chip-lbl">Campus</span>{savedCampusChip || 'Selected'}</span> : null}
            </div>
          </div>
        ) : (
          <span className="text-g400" style={{ fontSize: 'var(--fs-sm)' }}>Choose the payment dates in Filters, then Process</span>
        )}
        footer={<>
          <span className="text-g400 mr-auto" style={{ fontSize: 'var(--fs-sm)' }}>From date and To date are required.</span>
          <button type="button" className="btn btn-neu btn-sm" onClick={handleReset}>Reset</button>
          <button type="button" className="btn btn-primary btn-sm" onClick={handleProcess} disabled={!form.fromDate || !form.toDate || datesInvalid || processing} aria-busy={processing}>
            <i className={`lni ${processing ? 'lni-spinner-arrow spin' : 'lni-play'}`} aria-hidden="true" /> {processing ? 'Processing…' : 'Process'}
          </button>
        </>}
      >
        <div className="rpt-filter-grid" id="rpt-filters">
          <div className="fg m-0">
            <label className="lbl">From date <span className="req">*</span></label>
            <DatePicker value={form.fromDate} resetKey={resetKey} onChange={v => setField('fromDate', v)} maxYmd={form.toDate || undefined} rangeMessage="'From Date' should be less than or equal to 'To Date'." />
          </div>
          <div className="fg m-0">
            <label className="lbl">To date <span className="req">*</span></label>
            <DatePicker value={form.toDate} resetKey={resetKey} onChange={v => setField('toDate', v)} minYmd={form.fromDate || undefined} rangeMessage="'From Date' should be less than or equal to 'To Date'." hasError={datesInvalid} />
            {datesInvalid && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>&apos;From Date&apos; should be less than or equal to &apos;To Date&apos;.</p>}
          </div>
          <div className="fg m-0">
            <label className="lbl">Campus</label>
            <MultiSelect placeholder="All campuses" options={campusOptions} value={form.campusGuids} onChange={v => setField('campusGuids', v)} isLoading={campusesQuery.isLoading} />
          </div>
        </div>
      </FilterPanel>

      <div className="card">
        {!saved ? (
          <div className="rpt-empty">
            <i className="lni lni-bar-chart" aria-hidden="true" />
            <div className="rpt-empty-title">Choose the payment dates, then Process</div>
          </div>
        ) : firstPageFailed ? (
          <div className="rpt-empty">
            <i className="lni lni-warning" aria-hidden="true" style={{ color: 'var(--red)' }} />
            <div className="rpt-empty-title">Couldn’t load the report</div>
            <div style={{ fontSize: 13 }}>{reportErrorMessage(preview.error, 'Something went wrong. Please try again.')}</div>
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
                <strong>{fmtReportCount(summary?.totalRecords ?? totalCount)}</strong> records
              </div>
              {!isEmpty && (
                <ReportExportControls
                  resetKey={runId}
                  mockFileName="Application_Payment_Report.xlsx"
                  hideWithoutPermission
                  startExport={() => exportApplicationPaymentReport(saved)}
                />
              )}
            </div>

            {isEmpty ? (
              <div className="rpt-empty">
                <i className="lni lni-search-alt" aria-hidden="true" />
                <div className="rpt-empty-title">No application payments for these filters</div>
              </div>
            ) : (
              <ScrollTable key={runId} className="rpt-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Sl No</th><th>Payment Date</th><th>Reference Number</th><th>Student Name</th><th>Programme</th>
                      <th>Campus</th><th>Email</th><th>Receipt</th><th className="num">Amount</th><th>Currency</th><th>Exemption Type</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, i) => (
                      <tr key={r.paymentGuid}>
                        <td>{i + 1}</td>
                        <td>{fmtReportDate(r.paymentDate)}</td>
                        <td className="rpt-mono">{r.referenceNumber}</td>
                        <td>{r.studentName}</td>
                        <td>{r.programName ?? '—'}</td>
                        <td>{r.campusName ?? '—'}</td>
                        <td>{r.email ?? '—'}</td>
                        <td className="rpt-mono">{r.receiptNo ?? '—'}</td>
                        <td className="num">{fmtReportAmount(r.amount)}</td>
                        <td>{r.currencyCode ?? '—'}</td>
                        <td>{r.exemptionTypeName ?? '—'}</td>
                      </tr>
                    ))}
                    <tr ref={sentinelRef} className="rpt-foot-row">
                      <td colSpan={COLS}>
                        {nextPageFailed ? (
                          <span className="inline-flex items-center gap-3">
                            <span style={{ color: 'var(--red)' }}>Couldn’t load more records.</span>
                            <button className="btn btn-neu btn-sm" onClick={() => preview.fetchNextPage()}><i className="lni lni-reload" aria-hidden="true" /> Retry</button>
                          </span>
                        ) : preview.hasNextPage ? (
                          <span className="inline-flex items-center gap-2"><i className="lni lni-spinner-arrow spin" aria-hidden="true" /> Loading more…</span>
                        ) : (
                          <span>End of report · {fmtReportCount(rows.length)} records</span>
                        )}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </ScrollTable>
            )}

            {/* Summary from page 1, exactly as returned: one line per
                currency, never converted or added together. */}
            {summary && !isEmpty && (
              <div className="rpt-summary" aria-label="Summary by currency">
                {summary.currencyTotals.map(c => (
                  <div key={c.currencyCode} className="rpt-sum-cur">
                    <span className="rpt-sum-code">{c.currencyCode}</span>
                    <span className="rpt-sum-total">{fmtReportAmount(c.totalAmount)}</span>
                    <span className="rpt-sum-meta">{fmtReportCount(c.paymentCount)} {c.paymentCount === 1 ? 'payment' : 'payments'}</span>
                  </div>
                ))}
                <div className="rpt-sum-cur">
                  <span className="rpt-sum-code">Exempted</span>
                  <span className="rpt-sum-total">{fmtReportCount(summary.exemptedCount)}</span>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
