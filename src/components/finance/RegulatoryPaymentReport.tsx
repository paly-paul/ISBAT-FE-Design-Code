'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { ScrollTable } from '@/components/ScrollTable'
import { SearchSelect } from '@/components/SearchSelect'
import DatePicker from '@/components/DatePicker'
import { ReportExportControls } from '@/components/finance/ReportExportControls'
import { FilterPanel } from '@/components/FilterPanel'
import { formatDateTime } from '@/lib/date'
import { getCampusDropdown } from '@/lib/api/academic/campus'
import { parseUtcNoZ } from '@/lib/api/finance/discountReport'
import {
  RegulatoryPaymentRow, RegulatoryReportFilters, RegulatoryReportKind,
  exportRegulatoryReport, getRegulatoryReportPreview,
} from '@/lib/api/finance/regulatoryPaymentReport'
import { fmtReportAmount, fmtReportCount, fmtReportDate, reportErrorMessage } from '@/lib/reportFormat'

// Guild Payment Report (RPT-049) and NCHE Payment Report (RPT-050): the same
// screen over two fees. Process → page 1 → rows loaded on scroll → Export to
// Excel through the shared Downloads list. Rows and Sl No are shown as
// received. Cancelled payments get their own table, never in the main list
// or any figure.
//
// Differences, per each page doc:
// - Guild: Show cancelled is always on (shown, can't be switched off);
//   showCancelled=true goes on the first call and the export only.
// - NCHE: Show cancelled is a checkbox, off by default; cancelledDate is UTC.

const CONFIG: Record<RegulatoryReportKind, {
  title: string
  sub: string
  refLabel: string
  ref: (r: RegulatoryPaymentRow) => string | null | undefined
  key: (r: RegulatoryPaymentRow) => string
  fileName: string
}> = {
  guild: {
    title: 'Guild Payment Report',
    sub: 'Guild fees collected in a date range, for one campus or all',
    refLabel: 'Bank Deposit Slip Number',
    ref: r => r.bankDepositSlipNumber,
    key: r => r.paymentGuildGuid ?? String(r.serialNumber),
    fileName: 'Guild_Payment_Report.xlsx',
  },
  nche: {
    title: 'NCHE Payment Report',
    sub: 'NCHE fees collected in a date range, for one campus or all',
    refLabel: 'PRN Number',
    ref: r => r.prnNumber,
    key: r => r.paymentNcheGuid ?? String(r.serialNumber),
    fileName: 'NCHE_Payment_Report.xlsx',
  },
}

interface FormState { fromDate: string; toDate: string; campusGuid: string; showCancelled: boolean }

const dash = (v: string | null | undefined) => (v?.trim() ? v : '—')

export function RegulatoryPaymentReport({ kind }: { kind: RegulatoryReportKind }) {
  const cfg = CONFIG[kind]
  const cancelledAlwaysOn = kind === 'guild'
  const emptyForm: FormState = { fromDate: '', toDate: '', campusGuid: '', showCancelled: cancelledAlwaysOn }

  const campusesQuery = useQuery({ queryKey: ['academic', 'campus', 'dropdown'], queryFn: getCampusDropdown })
  const campusOptions = useMemo(() => [{ value: '', label: 'All campuses' }, ...(campusesQuery.data ?? []).map(c => ({ value: c.campusGuid, label: c.campusName }))], [campusesQuery.data])

  const [form, setForm] = useState<FormState>(emptyForm)
  const [filtersOpen, setFiltersOpen] = useState(true)
  function setField<K extends keyof FormState>(k: K, v: FormState[K]) {
    setForm(prev => ({ ...prev, [k]: v }))
  }

  // ── Process: the saved copy of the filters (each run starts at page 1) ──
  const [saved, setSaved] = useState<RegulatoryReportFilters | null>(null)
  const [savedForm, setSavedForm] = useState<FormState | null>(null)
  const [runId, setRunId] = useState(0)

  // No checks here: a missing date or From after To comes back as a 400
  // whose message is shown as received.
  function handleProcess() {
    setSaved({ fromDate: form.fromDate, toDate: form.toDate, campusGuid: form.campusGuid || undefined, showCancelled: cancelledAlwaysOn || form.showCancelled })
    setSavedForm(form)
    setRunId(r => r + 1)
    setFiltersOpen(false)
  }

  // Back to how the page opened: default filters and no report.
  function handleReset() {
    setForm(emptyForm)
    setSaved(null)
    setSavedForm(null)
  }

  const preview = useInfiniteQuery({
    queryKey: ['finance', `${kind}-payment-report`, runId, saved],
    // Guild: showCancelled on the first call only. NCHE: on every call.
    queryFn: ({ pageParam }) => getRegulatoryReportPreview(kind, saved as RegulatoryReportFilters, pageParam, kind === 'nche' || pageParam === 1),
    initialPageParam: 1,
    getNextPageParam: (last, all) => {
      const loaded = all.reduce((n, p) => n + p.rows.items.length, 0)
      return loaded < all[0].rows.totalCount && last.rows.items.length > 0 ? all.length + 1 : undefined
    },
    enabled: !!saved,
    gcTime: 0,
  })

  const pages = preview.data?.pages ?? []
  const rows: RegulatoryPaymentRow[] = useMemo(() => pages.flatMap(p => p.rows.items), [pages])
  // The cancelled list comes whole with page 1.
  const cancelledRows = pages[0]?.cancelledRows ?? null
  const totalCount = pages[0]?.rows.totalCount ?? 0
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
    const chips = [
      { label: 'Dates', value: `${f.fromDate ? fmtReportDate(f.fromDate) : '—'} – ${f.toDate ? fmtReportDate(f.toDate) : '—'}` },
      { label: 'Campus', value: campusOptions.find(o => o.value === f.campusGuid)?.label ?? 'All campuses' },
    ]
    if (!cancelledAlwaysOn && f.showCancelled) chips.push({ label: 'Cancelled', value: 'Shown' })
    return chips
  }, [savedForm, campusOptions, cancelledAlwaysOn])

  const fmtCancelledOn = (v: string | null) => (!v ? '—' : kind === 'nche' ? formatDateTime(parseUtcNoZ(v)) : fmtReportDate(v))
  const headers = (
    <>
      <th className="num">Sl No</th><th>Payment Date</th><th>Student Number</th><th>Student Name</th>
      <th>Programme</th><th>{cfg.refLabel}</th><th className="num">Amount</th>
    </>
  )
  const cells = (r: RegulatoryPaymentRow) => (
    <>
      <td className="num">{r.serialNumber}</td>
      <td>{fmtReportDate(r.paymentDate)}</td>
      <td className="rpt-mono">{dash(r.studentNumber)}</td>
      <td>{dash(r.studentName)}</td>
      <td>{dash(r.programmeName)}</td>
      <td className="rpt-mono">{dash(cfg.ref(r))}</td>
      <td className="num">{fmtReportAmount(r.amount)}</td>
    </>
  )

  return (
    <div className="page active">
      <div className="pg-hdr">
        <div>
          <div className="pg-title">{cfg.title}</div>
          <div className="pg-sub">{cfg.sub}</div>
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
          <span className="text-g400 mr-auto" style={{ fontSize: 'var(--fs-sm)' }}>From date and To date are required.</span>
          <button type="button" className="btn btn-neu btn-sm" onClick={handleReset}>Reset</button>
          <button type="button" className="btn btn-primary btn-sm" onClick={handleProcess} disabled={processing} aria-busy={processing}>
            <i className={`lni ${processing ? 'lni-spinner-arrow spin' : 'lni-play'}`} aria-hidden="true" /> {processing ? 'Processing…' : 'Process'}
          </button>
        </>}
      >
        <div className="rpt-filter-grid" id="rpt-filters">
          <div className="fg m-0">
            <label className="lbl">From date <span className="req">*</span></label>
            <DatePicker value={form.fromDate} onChange={v => setField('fromDate', v)} />
          </div>
          <div className="fg m-0">
            <label className="lbl">To date <span className="req">*</span></label>
            <DatePicker value={form.toDate} onChange={v => setField('toDate', v)} />
          </div>
          <div className="fg m-0">
            <label className="lbl">Campus</label>
            <SearchSelect placeholder="All campuses" options={campusOptions} value={form.campusGuid} onChange={v => setField('campusGuid', v)} isLoading={campusesQuery.isLoading} />
          </div>
          <div className="fg m-0" style={{ alignSelf: 'end' }}>
            <label className="flex items-center gap-2 cursor-pointer" style={{ fontSize: 'var(--fs-md)' }}>
              <input
                type="checkbox"
                checked={cancelledAlwaysOn || form.showCancelled}
                disabled={cancelledAlwaysOn}
                onChange={e => setField('showCancelled', e.target.checked)}
              />
              Show cancelled
            </label>
          </div>
        </div>
      </FilterPanel>

      <div className="card">
        {!saved ? (
          <div className="rpt-empty">
            <i className="lni lni-bar-chart" aria-hidden="true" />
            <div className="rpt-empty-title">Choose the dates, then Process</div>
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
              <div className="rpt-count">
                <strong>{fmtReportCount(totalCount)}</strong> payments
                {cancelledRows && cancelledRows.totalCount > 0 && <> · {fmtReportCount(cancelledRows.totalCount)} cancelled</>}
              </div>
              <ReportExportControls
                resetKey={runId}
                mockFileName={cfg.fileName}
                startExport={() => exportRegulatoryReport(kind, saved)}
                hideWithoutPermission
              />
            </div>

            <ScrollTable className="rpt-scroll">
              <table>
                <thead><tr>{headers}</tr></thead>
                <tbody>
                  {rows.map(r => <tr key={cfg.key(r)}>{cells(r)}</tr>)}
                  <tr ref={sentinelRef} className="rpt-foot-row">
                    <td colSpan={7}>
                      {nextPageFailed ? (
                        <span className="inline-flex items-center gap-3">
                          <span style={{ color: 'var(--red)' }}>Couldn’t load more payments.</span>
                          <button className="btn btn-neu btn-sm" onClick={() => preview.fetchNextPage()}><i className="lni lni-reload" aria-hidden="true" /> Retry</button>
                        </span>
                      ) : preview.hasNextPage ? (
                        <span className="inline-flex items-center gap-2"><i className="lni lni-spinner-arrow spin" aria-hidden="true" /> Loading more…</span>
                      ) : null}
                    </td>
                  </tr>
                </tbody>
              </table>
            </ScrollTable>
          </>
        )}
      </div>

      {/* Cancelled payments: their own table, marked CANCELLED, never mixed
          into the rows above or any figure. */}
      {saved?.showCancelled && hasResult && cancelledRows && cancelledRows.items.length > 0 && (
        <div className="card">
          <div className="card-hdr">
            <div className="card-title">
              <span className="ctitle-icon"><i className="lni lni-ban" aria-hidden="true" /></span> Cancelled payments
              <span className="badge badge-red ml-2">CANCELLED</span>
            </div>
          </div>
          <ScrollTable className="rpt-scroll">
            <table>
              <thead><tr>{headers}<th>Cancelled By</th><th>Cancelled On</th><th>Reason</th></tr></thead>
              <tbody>
                {cancelledRows.items.map(r => (
                  <tr key={cfg.key(r)}>
                    {cells(r)}
                    <td>{dash(r.cancelledByName)}</td>
                    <td>{fmtCancelledOn(r.cancelledDate)}</td>
                    <td>{dash(r.cancelReason)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollTable>
        </div>
      )}
    </div>
  )
}
