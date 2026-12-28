'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import DatePicker from '@/components/DatePicker'
import { FieldError } from '@/components/FieldError'
import { FilterPanel } from '@/components/FilterPanel'
import { ScrollTable } from '@/components/ScrollTable'
import { SearchSelect } from '@/components/SearchSelect'
import { ReportExportControls } from '@/components/finance/ReportExportControls'
import {
  exportPendingFollowUpReport,
  getPendingFollowUpPreview,
  type PendingFollowUpFilters,
} from '@/lib/api/admission/pendingFollowUpReport'
import { getEmployeeDropdown } from '@/lib/api/employee/employee'
import { optionsLoadError } from '@/lib/loadError'
import { fmtReportCount, fmtReportDate, reportErrorMessage } from '@/lib/reportFormat'

const EMPTY_FORM: PendingFollowUpFilters = { advisorGuid: '', fromDate: '', toDate: '' }
const COLS = 12

export default function PendingFollowUpReportPage() {
  const employeesQuery = useQuery({ queryKey: ['users', 'employees', 'dropdown'], queryFn: getEmployeeDropdown })
  const advisorOptions = useMemo(() => (employeesQuery.data ?? []).map(e => ({ value: e.employeeGuid, label: e.displayName })), [employeesQuery.data])

  const [form, setForm] = useState<PendingFollowUpFilters>(EMPTY_FORM)
  // A half-typed or impossible date stays in the box (the picker says why) but
  // never reaches the form, so Process stops rather than ignoring that filter.
  const [badDates, setBadDates] = useState({ fromDate: false, toDate: false })
  const [filtersOpen, setFiltersOpen] = useState(true)
  const [resetKey, setResetKey] = useState(0)

  // The filters the table was loaded with; scrolling and export reuse them.
  const [saved, setSaved] = useState<PendingFollowUpFilters | null>(null)
  const [runId, setRunId] = useState(0)

  function setField(k: keyof PendingFollowUpFilters, v: string) {
    setForm(prev => ({ ...prev, [k]: v }))
  }
  function setBadDate(k: keyof typeof badDates, bad: boolean) {
    setBadDates(prev => ({ ...prev, [k]: bad }))
  }

  // Due from later than Due to is the API's rule; its message shows in the card.
  function handleProcess() {
    if (badDates.fromDate || badDates.toDate) return
    setSaved(form)
    setRunId(r => r + 1)
    setFiltersOpen(false)
  }

  // Back to how the page opened: default filters and no report.
  function handleReset() {
    setForm(EMPTY_FORM)
    setBadDates({ fromDate: false, toDate: false })
    setResetKey(k => k + 1)
    setSaved(null)
  }

  const preview = useInfiniteQuery({
    queryKey: ['admissions', 'pending-follow-up-report', runId, saved],
    queryFn: ({ pageParam }) => getPendingFollowUpPreview(saved as PendingFollowUpFilters, pageParam),
    initialPageParam: 1,
    getNextPageParam: (last, all) => {
      const loaded = all.reduce((sum, p) => sum + p.items.length, 0)
      return loaded < last.totalCount && last.items.length > 0 ? all.length + 1 : undefined
    },
    enabled: !!saved,
    gcTime: 0,
  })

  const pages = preview.data?.pages
  const rows = useMemo(() => pages?.flatMap(p => p.items) ?? [], [pages])
  const totalCount = pages?.[0]?.totalCount ?? 0
  const processing = preview.isFetching && !preview.isFetchingNextPage

  const sentinelRef = useRef<HTMLTableRowElement>(null)
  const { hasNextPage, isFetching, isFetchNextPageError, fetchNextPage } = preview
  useEffect(() => {
    const el = sentinelRef.current
    const root = el?.closest('.tbl-wrap')
    if (!el || !root) return
    const io = new IntersectionObserver(entries => {
      if (entries[0]?.isIntersecting && hasNextPage && !isFetching && !isFetchNextPageError) void fetchNextPage()
    }, { root, rootMargin: '240px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [hasNextPage, isFetching, isFetchNextPageError, fetchNextPage, rows.length])

  const recap = saved ? [
    { label: 'Advisor', value: saved.advisorGuid ? (advisorOptions.find(o => o.value === saved.advisorGuid)?.label ?? '1 selected') : 'All advisors' },
    ...(saved.fromDate ? [{ label: 'Due from', value: fmtReportDate(saved.fromDate) }] : []),
    ...(saved.toDate ? [{ label: 'Due to', value: fmtReportDate(saved.toDate) }] : []),
  ] : []
  const activeCount = saved ? Object.values(saved).filter(Boolean).length : 0

  return (
    <div className="page active" id="page-pending-follow-up-report">
      <div className="pg-hdr">
        <div>
          <h1 className="pg-title">Pending Follow Up Report</h1>
          <p className="pg-sub">Enquiries whose follow-up is due and still open</p>
        </div>
      </div>

      <FilterPanel
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        activeCount={activeCount}
        leading={saved ? (
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-g500" style={{ fontSize: 'var(--fs-sm)', fontWeight: 600 }}>Showing</span>
            <div className="rpt-recap" style={{ flex: 1 }}>
              {recap.map(c => <span key={c.label} className="rpt-chip"><span className="rpt-chip-lbl">{c.label}</span>{c.value}</span>)}
            </div>
          </div>
        ) : (
          <span className="text-g400" style={{ fontSize: 'var(--fs-sm)' }}>Choose filters, then Process</span>
        )}
        footer={(
          <>
            <span className="text-g400 mr-auto" style={{ fontSize: 'var(--fs-sm)' }}>All filters are optional.</span>
            <button type="button" className="btn btn-neu btn-sm" onClick={handleReset}>Reset</button>
            <button type="button" className="btn btn-primary btn-sm" onClick={handleProcess} disabled={processing} aria-busy={processing}>
              <i className={`lni ${processing ? 'lni-spinner-arrow spin' : 'lni-play'}`} aria-hidden="true" /> {processing ? 'Processing…' : 'Process'}
            </button>
          </>
        )}
      >
        <div className="rpt-filter-grid" id="rpt-filters">
          <div className="fg m-0 span2">
            <label className="lbl">Advisor</label>
            <SearchSelect placeholder="All advisors" options={advisorOptions} value={form.advisorGuid} onChange={v => setField('advisorGuid', v)} isLoading={employeesQuery.isLoading} />
            <FieldError msg={optionsLoadError('advisors', employeesQuery.isError, employeesQuery.error)} />
          </div>
          {/* Typing clears the flag first; the picker raises it again if the text still isn't a date. */}
          <div className="fg m-0" onInputCapture={() => setBadDate('fromDate', false)}>
            <label className="lbl">Due from</label>
            <DatePicker
              value={form.fromDate}
              resetKey={resetKey}
              onChange={v => { setField('fromDate', v); setBadDate('fromDate', false) }}
              onError={() => setBadDate('fromDate', true)}
            />
          </div>
          <div className="fg m-0" onInputCapture={() => setBadDate('toDate', false)}>
            <label className="lbl">Due to</label>
            <DatePicker
              value={form.toDate}
              resetKey={resetKey}
              onChange={v => { setField('toDate', v); setBadDate('toDate', false) }}
              onError={() => setBadDate('toDate', true)}
            />
          </div>
        </div>
      </FilterPanel>

      <div className="card">
        {!saved ? (
          <div className="rpt-empty">
            <i className="lni lni-bar-chart" aria-hidden="true" />
            <div className="rpt-empty-title">Choose filters, then Process</div>
          </div>
        ) : preview.isError && !pages ? (
          <div className="rpt-empty" role="alert">
            <i className="lni lni-warning" aria-hidden="true" style={{ color: 'var(--red)' }} />
            <div className="rpt-empty-title">Couldn’t load the report</div>
            <div style={{ fontSize: 13 }}>{reportErrorMessage(preview.error, 'Something went wrong. Please try again.')}</div>
          </div>
        ) : !pages ? (
          <div className="rpt-empty">
            <i className="lni lni-spinner-arrow spin" aria-hidden="true" />
            <div className="rpt-empty-title">Building the report…</div>
          </div>
        ) : rows.length === 0 ? (
          <div className="rpt-empty">
            <i className="lni lni-search-alt" aria-hidden="true" />
            <div className="rpt-empty-title">No pending follow-ups</div>
          </div>
        ) : (
          <>
            <div className="rpt-results-hdr">
              <div className="rpt-count"><strong>{fmtReportCount(totalCount)}</strong> pending</div>
              <ReportExportControls
                resetKey={runId}
                mockFileName="Pending_Follow_Up_Report.xlsx"
                hideWithoutPermission
                startExport={() => exportPendingFollowUpReport(saved)}
              />
            </div>
            <ScrollTable key={runId} className="rpt-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Enquiry Code</th>
                    <th>Student Name</th>
                    <th>Programme</th>
                    <th>Email</th>
                    <th>Country Code</th>
                    <th>Mobile</th>
                    <th>Advisor</th>
                    <th>Follow-up Status</th>
                    <th>Next Follow-up</th>
                    <th>Enquiry Remarks</th>
                    <th>Last Follow-up Remarks</th>
                    <th>Intake</th>
                  </tr>
                </thead>
                <tbody>
                  {/* Missing values are left blank, not dashed. */}
                  {rows.map(r => (
                    <tr key={r.enquiryGuid}>
                      <td className="rpt-mono" style={{ whiteSpace: 'nowrap' }}>{r.enquiryCode}</td>
                      <td>{r.studentName}</td>
                      <td>{r.programName}</td>
                      <td>{r.email}</td>
                      <td className="rpt-mono">{r.mobileCountryCode}</td>
                      <td className="rpt-mono" style={{ whiteSpace: 'nowrap' }}>{r.mobile}</td>
                      <td>{r.advisorName}</td>
                      <td>{r.followUpStatusName}</td>
                      <td style={{ whiteSpace: 'nowrap' }}>{r.nextFollowDate && fmtReportDate(r.nextFollowDate)}</td>
                      <td>{r.enquiryRemarks}</td>
                      <td>{r.lastFollowUpRemarks}</td>
                      <td style={{ whiteSpace: 'nowrap' }}>{r.intakeName}</td>
                    </tr>
                  ))}
                  <tr ref={sentinelRef} className="rpt-foot-row">
                    <td colSpan={COLS}>
                      {isFetchNextPageError ? (
                        <span className="inline-flex items-center gap-3">
                          <span style={{ color: 'var(--red)' }}>Couldn’t load more follow-ups.</span>
                          <button type="button" className="btn btn-neu btn-sm" onClick={() => { void fetchNextPage() }}>
                            <i className="lni lni-reload" aria-hidden="true" /> Retry
                          </button>
                        </span>
                      ) : hasNextPage ? (
                        <span className="inline-flex items-center gap-2"><i className="lni lni-spinner-arrow spin" aria-hidden="true" /> Loading more…</span>
                      ) : (
                        <span>End of report · {fmtReportCount(rows.length)} pending</span>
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
