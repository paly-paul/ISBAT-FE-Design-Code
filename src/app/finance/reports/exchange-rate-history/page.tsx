'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { ScrollTable } from '@/components/ScrollTable'
import { MultiSelect } from '@/components/MultiSelect'
import DatePicker from '@/components/DatePicker'
import { ReportExportControls } from '@/components/finance/ReportExportControls'
import { FilterPanel } from '@/components/FilterPanel'
import { getFinanceCurrencies } from '@/lib/api/finance/currency'
import {
  ExchangeRateReportFilters, ExchangeRateReportRow,
  exportExchangeRateReport, getExchangeRateReportPreview,
} from '@/lib/api/finance/exchangeRateReport'
import { fmtReportAmount, fmtReportCount, fmtReportDate, reportChipValue, reportErrorMessage } from '@/lib/reportFormat'

// Exchange Rate History (RPT-048) — erp-docs/pages/finance/
// exchange-rate-history-report-page.md. Read-only: Process → page 1 →
// rows loaded on scroll → Export to Excel through the shared Downloads list.
// Separate from the Exchange Rates settings page.

interface FormState { fromDate: string; toDate: string; currencyGuids: string[] }
const EMPTY_FORM: FormState = { fromDate: '', toDate: '', currencyGuids: [] }

export default function ExchangeRateHistoryReportPage() {
  const currenciesQuery = useQuery({ queryKey: ['finance', 'currencies', 'dropdown'], queryFn: getFinanceCurrencies })
  const currencyOptions = useMemo(() => (currenciesQuery.data ?? []).map(c => ({ value: c.currencyGuid, label: c.currencyName ? `${c.currencyCode} — ${c.currencyName}` : c.currencyCode })), [currenciesQuery.data])

  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [filtersOpen, setFiltersOpen] = useState(true)
  function setField<K extends keyof FormState>(k: K, v: FormState[K]) {
    setForm(prev => ({ ...prev, [k]: v }))
  }

  // ── Process: the saved copy of the filters (each run starts at page 1) ──
  const [saved, setSaved] = useState<ExchangeRateReportFilters | null>(null)
  const [savedForm, setSavedForm] = useState<FormState | null>(null)
  const [runId, setRunId] = useState(0)

  function handleProcess() {
    setSaved({ fromDate: form.fromDate || undefined, toDate: form.toDate || undefined, currencyGuids: form.currencyGuids })
    setSavedForm(form)
    setRunId(r => r + 1)
    setFiltersOpen(false)
  }

  // Back to how the page opened: default filters and no report.
  function handleReset() {
    setForm(EMPTY_FORM)
    setSaved(null)
    setSavedForm(null)
  }

  const preview = useInfiniteQuery({
    queryKey: ['finance', 'exchange-rate-report', runId, saved],
    queryFn: ({ pageParam }) => getExchangeRateReportPreview(saved as ExchangeRateReportFilters, pageParam),
    initialPageParam: 1,
    getNextPageParam: (last, all) => {
      const loaded = all.reduce((n, p) => n + p.items.length, 0)
      return loaded < last.totalCount && last.items.length > 0 ? all.length + 1 : undefined
    },
    enabled: !!saved,
    gcTime: 0,
  })

  const pages = preview.data?.pages ?? []
  const rows: ExchangeRateReportRow[] = useMemo(() => pages.flatMap(p => p.items), [pages])
  const totalCount = pages[0]?.totalCount ?? 0
  const hasResult = pages.length > 0
  const isEmpty = hasResult && totalCount === 0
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

  const recap = useMemo(() => {
    if (!savedForm) return []
    const f = savedForm
    const chips: { label: string; value: string }[] = []
    if (f.fromDate || f.toDate) chips.push({ label: 'Dates', value: `${f.fromDate ? fmtReportDate(f.fromDate) : 'Start'} – ${f.toDate ? fmtReportDate(f.toDate) : 'Today'}` })
    if (f.currencyGuids.length) chips.push({ label: 'Currency', value: reportChipValue(currencyOptions, f.currencyGuids, 'currencies') })
    return chips
  }, [savedForm, currencyOptions])

  return (
    <div className="page active">
      <div className="pg-hdr">
        <div>
          <div className="pg-title">Exchange Rate History</div>
          <div className="pg-sub">The exchange rates entered in the system for a date range</div>
        </div>
      </div>

      <FilterPanel
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        activeCount={recap.length}
        leading={saved ? (
          recap.length > 0 ? (
            <div className="flex items-center gap-3 flex-wrap">
              <span className="text-g500" style={{ fontSize: 'var(--fs-sm)', fontWeight: 600 }}>Showing</span>
              <div className="rpt-recap" style={{ flex: 1 }}>
                {recap.map(c => <span key={c.label} className="rpt-chip"><span className="rpt-chip-lbl">{c.label}</span>{c.value}</span>)}
              </div>
            </div>
          ) : <span className="text-g400" style={{ fontSize: 'var(--fs-sm)' }}>Showing the full history</span>
        ) : (
          <span className="text-g400" style={{ fontSize: 'var(--fs-sm)' }}>Set filters, then Process</span>
        )}
        footer={<>
          <span className="text-g400 mr-auto" style={{ fontSize: 'var(--fs-sm)' }}>Every filter is optional.</span>
          <button type="button" className="btn btn-neu btn-sm" onClick={handleReset}>Reset</button>
          <button type="button" className="btn btn-primary btn-sm" onClick={handleProcess} disabled={processing} aria-busy={processing}>
            <i className={`lni ${processing ? 'lni-spinner-arrow spin' : 'lni-play'}`} aria-hidden="true" /> {processing ? 'Processing…' : 'Process'}
          </button>
        </>}
      >
        <div className="rpt-filter-grid" id="rpt-filters">
          <div className="fg m-0">
            <label className="lbl">From date</label>
            <DatePicker value={form.fromDate} onChange={v => setField('fromDate', v)} />
          </div>
          <div className="fg m-0">
            <label className="lbl">To date</label>
            <DatePicker value={form.toDate} onChange={v => setField('toDate', v)} />
          </div>
          <div className="fg m-0 span2">
            <label className="lbl">Currency</label>
            <MultiSelect placeholder="All currencies" options={currencyOptions} value={form.currencyGuids} onChange={v => setField('currencyGuids', v)} isLoading={currenciesQuery.isLoading} />
          </div>
        </div>
      </FilterPanel>

      <div className="card">
        {!saved ? (
          <div className="rpt-empty">
            <i className="lni lni-bar-chart" aria-hidden="true" />
            <div className="rpt-empty-title">Set filters, then Process</div>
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
            <div className="rpt-empty-title">No records found</div>
          </div>
        ) : (
          <>
            <div className="rpt-results-hdr">
              <div />
              <ReportExportControls
                resetKey={runId}
                mockFileName="Exchange_Rate_History.xlsx"
                startExport={() => exportExchangeRateReport(saved)}
                hideWithoutPermission
              />
            </div>

            <ScrollTable className="rpt-scroll">
              <table>
                <thead><tr><th>Date</th><th>Currency</th><th className="num">Exchange Rate</th></tr></thead>
                <tbody>
                  {rows.map(r => (
                    <tr key={r.exchangeRateGuid}>
                      <td>{fmtReportDate(r.exDate)}</td>
                      <td>{r.currencyName} ({r.currencyCode})</td>
                      <td className="num">{fmtReportAmount(r.exRate)}</td>
                    </tr>
                  ))}
                  <tr ref={sentinelRef} className="rpt-foot-row">
                    <td colSpan={3}>
                      {nextPageFailed ? (
                        <span className="inline-flex items-center gap-3">
                          <span style={{ color: 'var(--red)' }}>Couldn’t load more rates.</span>
                          <button className="btn btn-neu btn-sm" onClick={() => preview.fetchNextPage()}><i className="lni lni-reload" aria-hidden="true" /> Retry</button>
                        </span>
                      ) : preview.hasNextPage ? (
                        <span className="inline-flex items-center gap-2"><i className="lni lni-spinner-arrow spin" aria-hidden="true" /> Loading more…</span>
                      ) : (
                        <span>End of report · {fmtReportCount(rows.length)} rates</span>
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
