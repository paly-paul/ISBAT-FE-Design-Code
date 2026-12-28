'use client'
import { useMemo, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { ScrollTable } from '@/components/ScrollTable'
import { SearchSelect } from '@/components/SearchSelect'
import DatePicker from '@/components/DatePicker'
import { FilterPanel } from '@/components/FilterPanel'
import { ReportExportControls } from '@/components/finance/ReportExportControls'
import { useTicketStatuses } from '@/hooks/student/useServiceTickets'
import {
  ServiceTicketReportFilters, ServiceTicketReportRow,
  exportServiceTicketReport, getServiceTicketReport,
} from '@/lib/api/student/serviceTicketReport'
import { fmtReportCount, fmtReportDate, reportErrorMessage } from '@/lib/reportFormat'

// Service Ticket Report — erp-docs/pages/students/service-ticket-management-report-page.md.
// From date / To date / Status, all optional (dates default to this month so
// far). Nothing loads until Generate → the whole list in one call → Export
// with the same filters. A failed Generate keeps the last grid on screen.

const STATUS_BADGE: Record<string, string> = {
  Open: 'badge-amber',
  InProgress: 'badge-blue',
  Closed: 'badge-green',
  Pending: 'badge-orange',
}
const statusLabel = (name: string) => (name === 'InProgress' ? 'In Progress' : name)

const pad = (n: number) => String(n).padStart(2, '0')
function defaultDates() {
  const now = new Date()
  const ym = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`
  return { fromDate: `${ym}-01`, toDate: `${ym}-${pad(now.getDate())}` }
}

interface FormState { fromDate: string; toDate: string; status: string }
interface Result { filters: ServiceTicketReportFilters; statusLabel: string; rows: ServiceTicketReportRow[]; runId: number }

const DATE_MSG = 'To Date must be on or after From Date.'
const COLS = 11

export default function ServiceTicketReportPage() {
  const statusesQuery = useTicketStatuses()
  const statusOptions = useMemo(() => [
    { value: '', label: 'All' },
    ...(statusesQuery.data ?? []).map(s => ({ value: String(s.value), label: statusLabel(s.name) })),
  ], [statusesQuery.data])

  // ── Form ────────────────────────────────────────────────────────────────
  const [form, setForm] = useState<FormState>(() => ({ ...defaultDates(), status: '' }))
  const [filtersOpen, setFiltersOpen] = useState(true)
  const [resetKey, setResetKey] = useState(0)
  function setField<K extends keyof FormState>(k: K, v: FormState[K]) { setForm(prev => ({ ...prev, [k]: v })) }
  const datesInvalid = !!(form.fromDate && form.toDate && form.toDate < form.fromDate)

  // ── Generate: the last good result stays until a new one arrives ─────────
  const [result, setResult] = useState<Result | null>(null)
  const generate = useMutation({ mutationFn: getServiceTicketReport })

  // Back to how the page opened: default filters and no report. A Generate
  // still running is dropped, so its rows can't appear after the reset.
  function handleReset() {
    setForm({ ...defaultDates(), status: '' })
    setResetKey(k => k + 1)
    generate.reset()
    setResult(null)
  }

  function handleGenerate() {
    if (datesInvalid) return
    const filters: ServiceTicketReportFilters = {
      fromDate: form.fromDate || undefined,
      toDate: form.toDate || undefined,
      status: form.status ? Number(form.status) : undefined,
    }
    const label = statusOptions.find(o => o.value === form.status)?.label ?? 'All'
    generate.mutate(filters, {
      onSuccess: rows => {
        setResult(prev => ({ filters, statusLabel: label, rows, runId: (prev?.runId ?? 0) + 1 }))
        setFiltersOpen(false)
      },
    })
  }

  const processing = generate.isPending
  const saved = result?.filters
  const dateChip = saved
    ? saved.fromDate && saved.toDate ? `${fmtReportDate(saved.fromDate)} – ${fmtReportDate(saved.toDate)}`
      : saved.fromDate ? `From ${fmtReportDate(saved.fromDate)}`
        : saved.toDate ? `Up to ${fmtReportDate(saved.toDate)}`
          : 'All dates'
    : ''
  const isEmpty = !!result && result.rows.length === 0

  return (
    <div className="page active">
      <div className="pg-hdr">
        <div>
          <div className="pg-title">Service Ticket Report</div>
          <div className="pg-sub">Student service tickets raised in a date range, with who responded and their status</div>
        </div>
      </div>

      <FilterPanel
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        activeCount={result ? 2 : 0}
        leading={result ? (
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-g500" style={{ fontSize: 'var(--fs-sm)', fontWeight: 600 }}>Showing</span>
            <div className="rpt-recap" style={{ flex: 1 }}>
              <span className="rpt-chip"><span className="rpt-chip-lbl">Ticket date</span>{dateChip}</span>
              <span className="rpt-chip"><span className="rpt-chip-lbl">Status</span>{result.statusLabel}</span>
            </div>
          </div>
        ) : (
          <span className="text-g400" style={{ fontSize: 'var(--fs-sm)' }}>Use the filters, then Generate</span>
        )}
        footer={<>
          <span className="text-g400 mr-auto" style={{ fontSize: 'var(--fs-sm)' }}>All filters are optional. Leave a date empty for no limit.</span>
          <button type="button" className="btn btn-neu btn-sm" onClick={handleReset}>Reset</button>
          <button type="button" className="btn btn-primary btn-sm" onClick={handleGenerate} disabled={datesInvalid || processing} aria-busy={processing}>
            <i className={`lni ${processing ? 'lni-spinner-arrow spin' : 'lni-play'}`} aria-hidden="true" /> {processing ? 'Generating…' : 'Generate'}
          </button>
        </>}
      >
        <div className="rpt-filter-grid" id="rpt-filters">
          <div className="fg m-0">
            <label className="lbl">From date</label>
            <DatePicker value={form.fromDate} resetKey={resetKey} onChange={v => setField('fromDate', v)} maxYmd={form.toDate || undefined} rangeMessage={DATE_MSG} />
          </div>
          <div className="fg m-0">
            <label className="lbl">To date</label>
            <DatePicker value={form.toDate} resetKey={resetKey} onChange={v => setField('toDate', v)} minYmd={form.fromDate || undefined} rangeMessage={DATE_MSG} hasError={datesInvalid} />
            {datesInvalid && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{DATE_MSG}</p>}
          </div>
          <div className="fg m-0">
            <label className="lbl">Status</label>
            <SearchSelect placeholder="All" options={statusOptions} value={form.status} onChange={v => setField('status', v)} isLoading={statusesQuery.isLoading} />
            {statusesQuery.isError && (
              <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>
                {reportErrorMessage(statusesQuery.error, 'Couldn’t load the statuses.')}
              </p>
            )}
          </div>
        </div>
      </FilterPanel>

      <div className="card">
        {generate.isError && (
          <div className="flex items-center gap-2" role="alert" style={{ color: 'var(--red)', fontSize: 13, padding: '12px 16px', borderBottom: result ? '1px solid var(--g100)' : undefined }}>
            <i className="lni lni-warning" aria-hidden="true" />
            <span>
              {reportErrorMessage(generate.error, 'Couldn’t load the report.')}
              {result && ' Showing the previous results.'}
            </span>
          </div>
        )}

        {!result ? (
          <div className="rpt-empty">
            <i className={`lni ${processing ? 'lni-spinner-arrow spin' : 'lni-bar-chart'}`} aria-hidden="true" />
            <div className="rpt-empty-title">{processing ? 'Building the report…' : 'Use the filters above and click Generate.'}</div>
          </div>
        ) : (
          <>
            <div className="rpt-results-hdr">
              <div className="rpt-count">
                <strong>{fmtReportCount(result.rows.length)}</strong> {result.rows.length === 1 ? 'ticket' : 'tickets'}
              </div>
              {!isEmpty && (
                <ReportExportControls
                  resetKey={result.runId}
                  mockFileName="Service_Ticket_Report.xlsx"
                  hideWithoutPermission
                  startExport={() => exportServiceTicketReport(result.filters)}
                />
              )}
            </div>

            {isEmpty ? (
              <div className="rpt-empty">
                <i className="lni lni-search-alt" aria-hidden="true" />
                <div className="rpt-empty-title">No records found for the selected filters.</div>
              </div>
            ) : (
              <ScrollTable key={result.runId} className="rpt-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>#</th><th>Date</th><th>Student Number</th><th>Student Name</th><th>Ticket ID</th><th>Service</th>
                      <th>Programme</th><th>Semester</th><th>Category</th><th>Username</th><th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.rows.map((r, i) => (
                      <tr key={`${r.ticketId ?? 'row'}-${i}`}>
                        <td>{i + 1}</td>
                        <td style={{ whiteSpace: 'nowrap' }}>{r.date ?? '—'}</td>
                        <td className="rpt-mono">{r.studentNumber ?? '—'}</td>
                        <td>{r.studentName ?? '—'}</td>
                        <td className="rpt-mono" style={{ whiteSpace: 'nowrap' }}>{r.ticketId ?? '—'}</td>
                        <td title={r.service ?? undefined} style={{ maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.service ?? '—'}</td>
                        <td>{r.programme ?? '—'}</td>
                        <td>{r.semester ?? '—'}</td>
                        <td>{r.category ?? '—'}</td>
                        <td>{r.username ?? ''}</td>
                        <td>
                          {r.status ? (
                            <span className={`badge ${STATUS_BADGE[r.status] ?? 'badge-grey'}`}><span className="bdot"></span> {statusLabel(r.status)}</span>
                          ) : '—'}
                        </td>
                      </tr>
                    ))}
                    <tr className="rpt-foot-row">
                      <td colSpan={COLS}>End of report · {fmtReportCount(result.rows.length)} {result.rows.length === 1 ? 'ticket' : 'tickets'}</td>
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
