'use client'

import { useMemo, useRef, useState } from 'react'
import DatePicker from '@/components/DatePicker'
import { FilterPanel } from '@/components/FilterPanel'
import { ReportExportControls } from '@/components/finance/ReportExportControls'
import { ActionResult, ResultPopup } from '@/components/modals/shared/ResultPopup'
import { Pagination } from '@/components/Pagination'
import { ScrollTable } from '@/components/ScrollTable'
import { SearchSelect } from '@/components/SearchSelect'
import { useCampusDropdown } from '@/hooks/config/useCampuses'
import {
  exportDailyCollectionReport,
  getDailyCollectionPreview,
  type DailyCollectionFilters,
  type DailyCollectionRow,
  type DailyCollectionTotal,
} from '@/lib/api/finance/dailyCollectionReport'
import { fmtReportAmount, fmtReportDate, reportErrorMessage } from '@/lib/reportFormat'

const REPORT_TYPE_OPTIONS = [
  { value: '1', label: 'Detailed' },
  { value: '2', label: 'Summary' },
]

const PAY_TYPE_OPTIONS = [
  { value: '0', label: 'All' },
  { value: '1', label: 'Cash' },
  { value: '2', label: 'Bank' },
  { value: '3', label: 'Demand draft' },
]

const BOOK_CATEGORY_OPTIONS = [
  { value: '1', label: 'A' },
  { value: '2', label: 'B' },
  { value: '0', label: 'All' },
]

interface Loaded {
  filters: DailyCollectionFilters
  labels: {
    fromDate: string
    toDate: string
    campus: string
    reportType: string
    payType: string
    bookCategory: string
  }
  totals: DailyCollectionTotal[]
  items: DailyCollectionRow[]
  totalCount: number
  page: number
  pageSize: number
}

type Phase = 'idle' | 'loading' | 'ready' | 'empty' | 'error'

export default function DailyCollectionReportPage() {
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [campusGuid, setCampusGuid] = useState('')
  const [reportType, setReportType] = useState<'1' | '2'>('1')
  const [payType, setPayType] = useState<'0' | '1' | '2' | '3'>('0')
  const [bookCategory, setBookCategory] = useState<'0' | '1' | '2'>('1')

  const campusesQ = useCampusDropdown()
  const campusOptions = useMemo(
    () => (campusesQ.data ?? []).map(c => ({ value: c.campusGuid, label: c.campusName })),
    [campusesQ.data],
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
  const dateInvalid = !!fromDate && !!toDate && toDate < fromDate
  const canLoad = !!fromDate && !!toDate && !dateInvalid && !loading

  function resetReportState() {
    loadSeqRef.current += 1
    setPaging(false)
    setReport(null)
    setPhase('idle')
    setExportResetKey(k => k + 1)
  }

  function handleReset() {
    setFromDate('')
    setToDate('')
    setCampusGuid('')
    setReportType('1')
    setPayType('0')
    setBookCategory('1')
    setDateResetKey(k => k + 1)
    resetReportState()
  }

  async function loadReport() {
    if (!canLoad) return
    const seq = ++loadSeqRef.current
    const filters: DailyCollectionFilters = {
      fromDate,
      toDate,
      campusGuid: campusGuid || null,
      reportType: Number(reportType) as 1 | 2,
      payType: Number(payType) as 0 | 1 | 2 | 3,
      bookCategory: Number(bookCategory) as 0 | 1 | 2,
    }
    const pageSize = report?.pageSize ?? 15
    const labels: Loaded['labels'] = {
      fromDate: fmtReportDate(fromDate),
      toDate: fmtReportDate(toDate),
      campus: campusGuid ? (campusOptions.find(o => o.value === campusGuid)?.label ?? campusGuid) : 'All campuses',
      reportType: REPORT_TYPE_OPTIONS.find(o => o.value === reportType)?.label ?? 'Detailed',
      payType: PAY_TYPE_OPTIONS.find(o => o.value === payType)?.label ?? 'All',
      bookCategory: BOOK_CATEGORY_OPTIONS.find(o => o.value === bookCategory)?.label ?? 'A',
    }
    setPaging(false)
    setPhase('loading')
    setFiltersOpen(false)
    try {
      const res = await getDailyCollectionPreview(filters, 1, pageSize)
      if (seq !== loadSeqRef.current) return
      if (res.totalCount === 0 || res.items.length === 0) {
        setReport(null)
        setPhase('empty')
        return
      }
      setReport({
        filters,
        labels,
        totals: res.totals,
        items: res.items,
        totalCount: res.totalCount,
        page: 1,
        pageSize,
      })
      setPhase('ready')
    } catch (e) {
      if (seq !== loadSeqRef.current) return
      setReport(null)
      setErrorMsg(reportErrorMessage(e, 'Failed to load daily collection report. Please try again.'))
      setPhase('error')
    }
  }

  async function goTo(page: number) {
    if (!report) return
    const seq = ++loadSeqRef.current
    setPaging(true)
    try {
      const res = await getDailyCollectionPreview(report.filters, page, report.pageSize)
      if (seq !== loadSeqRef.current) return
      setReport(prev => (prev ? { ...prev, totals: res.totals, items: res.items, totalCount: res.totalCount, page } : prev))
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
        { label: 'Date', value: `${report.labels.fromDate} – ${report.labels.toDate}` },
        { label: 'Campus', value: report.labels.campus },
        { label: 'Report Type', value: report.labels.reportType },
        { label: 'Payment Type', value: report.labels.payType },
        { label: 'Book', value: report.labels.bookCategory },
      ]
    : []

  return (
    <div className="page active" id="page-daily-collection-report">
      <div className="pg-hdr">
        <div>
          <div className="pg-title">Daily Collection Report (Ledgerwise)</div>
          <div className="pg-sub">Money collected between two dates, grouped by ledger for accounts posting</div>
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
              Choose From Date, To Date, Report Type, and Payment Type in Filters, then Process
            </span>
          )
        }
        footer={
          <div className="flex items-center justify-between gap-2 w-full flex-wrap">
            <span className="text-g500" style={{ fontSize: 'var(--fs-xs)' }}>
              {dateInvalid ? 'To Date must be on or after From Date.' : 'From Date, To Date, Report Type, and Payment Type are required.'}
            </span>
            <div className="flex items-center gap-2">
              <button type="button" className="btn btn-neu btn-sm" onClick={handleReset} disabled={loading}>
                Reset
              </button>
              <button type="button" className="btn btn-primary btn-sm" onClick={loadReport} disabled={!canLoad}>
                <i className={`lni ${loading ? 'lni-spinner-arrow spin' : 'lni-search-alt'}`} aria-hidden="true" />{' '}
                {loading ? 'Processing…' : 'Process'}
              </button>
            </div>
          </div>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div className="fg m-0">
            <label className="lbl">From Date <span className="req">*</span></label>
            <DatePicker
              value={fromDate}
              maxYmd={toDate || undefined}
              rangeMessage="From date must be on or before To date."
              resetKey={dateResetKey}
              onChange={v => { setFromDate(v); resetReportState() }}
              placeholder="Select start date"
              disabled={loading}
            />
          </div>
          <div className="fg m-0">
            <label className="lbl">To Date <span className="req">*</span></label>
            <DatePicker
              value={toDate}
              minYmd={fromDate || undefined}
              rangeMessage="To date must be on or after From date."
              resetKey={dateResetKey}
              onChange={v => { setToDate(v); resetReportState() }}
              placeholder="Select end date"
              disabled={loading}
            />
          </div>
          <div className="fg m-0">
            <label className="lbl">Campus</label>
            <SearchSelect
              options={campusOptions}
              value={campusGuid}
              onChange={v => { setCampusGuid(v); resetReportState() }}
              placeholder="All campuses"
              isLoading={campusesQ.isLoading}
              disabled={loading}
            />
          </div>
          <div className="fg m-0">
            <label className="lbl">Report Type <span className="req">*</span></label>
            <SearchSelect
              options={REPORT_TYPE_OPTIONS}
              value={reportType}
              onChange={v => { setReportType((v === '2' ? '2' : '1')); resetReportState() }}
              disabled={loading}
            />
          </div>
          <div className="fg m-0">
            <label className="lbl">Payment Type <span className="req">*</span></label>
            <SearchSelect
              options={PAY_TYPE_OPTIONS}
              value={payType}
              onChange={v => { setPayType((['0', '1', '2', '3'].includes(v) ? v : '0') as '0' | '1' | '2' | '3'); resetReportState() }}
              disabled={loading}
            />
          </div>
          <div className="fg m-0">
            <label className="lbl">Book Category</label>
            <SearchSelect
              options={BOOK_CATEGORY_OPTIONS}
              value={bookCategory}
              onChange={v => { setBookCategory((['0', '1', '2'].includes(v) ? v : '1') as '0' | '1' | '2'); resetReportState() }}
              disabled={loading}
            />
          </div>
        </div>
      </FilterPanel>

      {phase === 'idle' && (
        <div className="card flex flex-col items-center justify-center text-center py-10 gap-1">
          <div className="att-placeholder-title">Select date range and options, then click Process.</div>
          <div className="att-placeholder-sub">Shows ledger-wise daily collections per currency.</div>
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
        <div className="card flex flex-col items-center justify-center text-center py-10 gap-1" role="alert">
          <div className="att-placeholder-title">Could not load daily collection report</div>
          <div className="att-placeholder-sub">{errorMsg}</div>
        </div>
      )}

      {phase === 'empty' && (
        <div className="card flex flex-col items-center justify-center text-center py-10 gap-1">
          <div className="att-placeholder-title">No records found</div>
          <div className="att-placeholder-sub">No collections match the selected filters.</div>
        </div>
      )}

      {phase === 'ready' && report && (
        <div className="card">
          <div className="card-hdr flex-wrap gap-2">
            <div>
              <div className="card-title">
                {report.filters.reportType === 1 ? 'Daily Collections (Detailed)' : 'Daily Collections (Summary)'}
              </div>
              <div className="text-g500" style={{ fontSize: 'var(--fs-xs)' }}>
                {report.totalCount.toLocaleString()} {report.totalCount === 1 ? 'record' : 'records'}
              </div>
            </div>
            <ReportExportControls
              startExport={() => exportDailyCollectionReport(report.filters)}
              resetKey={exportResetKey}
              mockFileName="daily-collection-report.xlsx"
              hideWithoutPermission
            />
          </div>

          {report.totals.length > 0 && (
            <div className="flex flex-wrap gap-3 mb-3 px-1">
              {report.totals.map((t, ti) => (
                <div key={`${t.currencyCode ?? ti}-${ti}`} className="px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs flex items-center gap-3">
                  <span className="font-semibold text-g800">{t.currencyCode ?? ''}</span>
                  <span>Amount: <strong className="tabular-nums">{typeof t.amount === 'number' ? fmtReportAmount(t.amount) : ''}</strong></span>
                  <span>Discount: <strong className="tabular-nums">{typeof t.discount === 'number' ? fmtReportAmount(t.discount) : ''}</strong></span>
                  <span>Net: <strong className="tabular-nums">{typeof t.net === 'number' ? fmtReportAmount(t.net) : ''}</strong></span>
                </div>
              ))}
            </div>
          )}

          <ScrollTable>
            {report.filters.reportType === 1 ? (
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Receipt</th>
                    <th>Student Number</th>
                    <th>Student Name</th>
                    <th>Programme Code</th>
                    <th>Programme Name</th>
                    <th>Semester</th>
                    <th>Ledger</th>
                    <th>Pay Mode</th>
                    <th>Currency</th>
                    <th className="text-right">Amount</th>
                    <th className="text-right">Discount</th>
                    <th className="text-right">Net</th>
                  </tr>
                </thead>
                <tbody>
                  {report.items.map((r, i) => (
                    <tr key={`${r.receipt ?? i}-${r.ledgerName ?? i}-${i}`}>
                      <td className="whitespace-nowrap">{r.date ? fmtReportDate(r.date) : ''}</td>
                      <td className="font-mono whitespace-nowrap">{r.receipt ?? ''}</td>
                      <td className="font-mono whitespace-nowrap">{r.studentNumber ?? ''}</td>
                      <td>{r.studentName ?? ''}</td>
                      <td className="font-mono whitespace-nowrap">{r.programCode ?? ''}</td>
                      <td>{r.programName ?? ''}</td>
                      <td>{r.semesterName ?? ''}</td>
                      <td>{r.ledgerName ?? ''}</td>
                      <td>{r.payMode?.name ?? ''}</td>
                      <td className="font-mono">{r.currencyCode ?? ''}</td>
                      <td className="text-right tabular-nums">{typeof r.amount === 'number' ? fmtReportAmount(r.amount) : ''}</td>
                      <td className="text-right tabular-nums">{typeof r.discount === 'number' ? fmtReportAmount(r.discount) : ''}</td>
                      <td className="text-right tabular-nums">{typeof r.net === 'number' ? fmtReportAmount(r.net) : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Ledger</th>
                    <th>Currency</th>
                    <th className="text-right">Amount</th>
                    <th className="text-right">Discount</th>
                    <th className="text-right">Net</th>
                  </tr>
                </thead>
                <tbody>
                  {report.items.map((r, i) => (
                    <tr key={`${r.date ?? i}-${r.ledgerName ?? i}-${r.currencyCode ?? i}-${i}`}>
                      <td className="whitespace-nowrap">{r.date ? fmtReportDate(r.date) : ''}</td>
                      <td>{r.ledgerName ?? ''}</td>
                      <td className="font-mono">{r.currencyCode ?? ''}</td>
                      <td className="text-right tabular-nums">{typeof r.amount === 'number' ? fmtReportAmount(r.amount) : ''}</td>
                      <td className="text-right tabular-nums">{typeof r.discount === 'number' ? fmtReportAmount(r.discount) : ''}</td>
                      <td className="text-right tabular-nums">{typeof r.net === 'number' ? fmtReportAmount(r.net) : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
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
