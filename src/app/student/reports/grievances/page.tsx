'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useInfiniteQuery } from '@tanstack/react-query'
import { FilterPanel } from '@/components/FilterPanel'
import { ScrollTable } from '@/components/ScrollTable'
import { SearchSelect } from '@/components/SearchSelect'
import { ReportExportControls } from '@/components/finance/ReportExportControls'
import { useIntakesDropdown } from '@/hooks/academic/useIntakes'
import { AuthError } from '@/lib/api/client'
import {
  GRIEVANCE_STATUS_OPTIONS,
  GrievanceReportFilters,
  GrievanceReportRow,
  exportGrievanceReport,
  getGrievanceReportPreview,
} from '@/lib/api/students/grievanceReport'
import { fmtReportCount, reportErrorMessage } from '@/lib/reportFormat'

// Grievance Report — erp-docs/pages/students/grievance-report-page.md.
// Academic Intake (optional, pre-selects current intake) and Status (optional)
// → Process → page 1 (15 rows) → infinite scroll → Export to Excel with saved filters.

const STATUS_BADGE: Record<string, string> = {
  Open: 'b-blue',
  Closed: 'b-green',
  'In Progress': 'b-amber',
  Pending: 'b-gray',
}

export default function GrievanceReportPage() {
  const intakesQuery = useIntakesDropdown()
  const intakeOptions = useMemo(
    () => (intakesQuery.data ?? []).map(i => ({
      value: i.intakeGuid,
      label: `${i.intakeCode} — ${i.description}${i.currentIntake ? ' (current)' : ''}`,
    })),
    [intakesQuery.data],
  )
  const currentIntakeGuid = intakesQuery.data?.find(i => i.currentIntake)?.intakeGuid ?? ''

  const [filtersOpen, setFiltersOpen] = useState(true)
  const [selectedIntakeGuid, setSelectedIntakeGuid] = useState<string | null>(null)
  const intakeGuid = selectedIntakeGuid ?? currentIntakeGuid
  const [status, setStatus] = useState('')

  const [saved, setSaved] = useState<GrievanceReportFilters | null>(null)
  const [savedIntakeLabel, setSavedIntakeLabel] = useState('')
  const [savedStatusLabel, setSavedStatusLabel] = useState('')
  const [runId, setRunId] = useState(0)

  function handleProcess() {
    setSaved({
      academicIntakeGuid: intakeGuid || undefined,
      grievanceStatus: status ? Number(status) : undefined,
    })
    setSavedIntakeLabel(intakeGuid ? (intakeOptions.find(o => o.value === intakeGuid)?.label ?? '') : '')
    setSavedStatusLabel(status ? (GRIEVANCE_STATUS_OPTIONS.find(o => o.value === status)?.label ?? '') : '')
    setRunId(r => r + 1)
    setFiltersOpen(false)
  }

  // Back to how the page opened: default filters and no report.
  function handleReset() {
    setSelectedIntakeGuid('')
    setStatus('')
    setSaved(null)
    setFiltersOpen(true)
  }

  const preview = useInfiniteQuery({
    queryKey: ['students', 'grievance-report', runId, saved],
    queryFn: ({ pageParam }) => getGrievanceReportPreview(saved as GrievanceReportFilters, pageParam),
    initialPageParam: 1,
    getNextPageParam: (last, all) => {
      const loaded = all.reduce((n, p) => n + p.items.items.length, 0)
      return loaded < last.items.totalCount && last.items.items.length > 0 ? all.length + 1 : undefined
    },
    enabled: saved !== null,
    gcTime: 0,
  })

  const pages = useMemo(() => preview.data?.pages ?? [], [preview.data])
  const rows: GrievanceReportRow[] = useMemo(() => pages.flatMap(p => p.items.items), [pages])
  const totalCount = pages[0]?.items.totalCount ?? 0
  const hasResult = pages.length > 0
  const isEmpty = hasResult && totalCount === 0
  const firstPageFailed = preview.isError && !hasResult
  const nextPageFailed = preview.isFetchNextPageError
  const processing = preview.isFetching && !preview.isFetchingNextPage
  const { hasNextPage, isFetching, isFetchNextPageError, fetchNextPage } = preview

  const sentinelRef = useRef<HTMLTableRowElement>(null)
  useEffect(() => {
    const el = sentinelRef.current
    const root = el?.closest('.tbl-wrap')
    if (!el || !root) return
    const io = new IntersectionObserver(entries => {
      if (entries[0]?.isIntersecting && hasNextPage && !isFetching && !isFetchNextPageError) {
        fetchNextPage()
      }
    }, { root, rootMargin: '240px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [hasNextPage, isFetching, isFetchNextPageError, fetchNextPage, rows.length])

  const COLS = 8

  return (
    <div className="page active">
      <div className="pg-hdr">
        <div>
          <div className="pg-title">Grievance Report</div>
          <div className="pg-sub">Exam grievances filtered by academic intake and status</div>
        </div>
      </div>

      <FilterPanel
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        activeCount={saved ? (saved.academicIntakeGuid ? 1 : 0) + (saved.grievanceStatus != null ? 1 : 0) : 0}
        leading={saved ? (
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-g500" style={{ fontSize: 'var(--fs-sm)', fontWeight: 600 }}>Showing</span>
            <div className="rpt-recap" style={{ flex: 1 }}>
              {savedIntakeLabel && <span className="rpt-chip"><span className="rpt-chip-lbl">Intake</span>{savedIntakeLabel}</span>}
              {savedStatusLabel && <span className="rpt-chip"><span className="rpt-chip-lbl">Status</span>{savedStatusLabel}</span>}
              {!savedIntakeLabel && !savedStatusLabel && <span className="rpt-chip"><span className="rpt-chip-lbl">Filters</span>All grievances</span>}
            </div>
          </div>
        ) : (
          <span className="text-g400" style={{ fontSize: 'var(--fs-sm)' }}>Set your filters, then click Process</span>
        )}
        footer={<>
          <span className="text-g400 mr-auto" style={{ fontSize: 'var(--fs-sm)' }}>Both filters are optional — leave empty to load all grievances.</span>
          <button type="button" className="btn btn-neu btn-sm" onClick={handleReset} disabled={processing}>Reset</button>
          <button type="button" className="btn btn-primary btn-sm" onClick={handleProcess} disabled={processing} aria-busy={processing}>
            <i className={`lni ${processing ? 'lni-spinner-arrow spin' : 'lni-play'}`} aria-hidden="true" /> {processing ? 'Processing…' : 'Process'}
          </button>
        </>}
      >
        <div className="rpt-filter-grid" id="rpt-filters">
          <div className="fg m-0">
            <label className="lbl">Academic Intake</label>
            <SearchSelect
              placeholder="All intakes"
              options={intakeOptions}
              value={intakeGuid}
              onChange={setSelectedIntakeGuid}
              isLoading={intakesQuery.isLoading}
            />
          </div>
          <div className="fg m-0">
            <label className="lbl">Status</label>
            <SearchSelect
              placeholder="All statuses"
              options={[...GRIEVANCE_STATUS_OPTIONS]}
              value={status}
              onChange={setStatus}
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
        ) : firstPageFailed ? (
          <div className="rpt-empty">
            <i className="lni lni-warning" aria-hidden="true" style={{ color: 'var(--red)' }} />
            <div className="rpt-empty-title">
              {preview.error instanceof AuthError && preview.error.status === 403 ? 'Access denied' : 'Couldn’t load the report'}
            </div>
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
                <strong>{fmtReportCount(totalCount)}</strong> {totalCount === 1 ? 'grievance' : 'grievances'}
              </div>
              {!isEmpty && (
                <ReportExportControls
                  resetKey={runId}
                  mockFileName="Grievance_Report.xlsx"
                  hideWithoutPermission
                  startExport={() => exportGrievanceReport(saved)}
                />
              )}
            </div>

            {isEmpty ? (
              <div className="rpt-empty">
                <i className="lni lni-search-alt" aria-hidden="true" />
                <div className="rpt-empty-title">No grievances for these filters</div>
              </div>
            ) : (
              <ScrollTable key={runId} className="rpt-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Reg No</th>
                      <th>Student Name</th>
                      <th>Programme</th>
                      <th>Batch</th>
                      <th>Course Unit</th>
                      <th>Status</th>
                      <th>Receipt</th>
                      <th>Matching Code</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, i) => (
                      <tr key={`${r.studentRegNo}-${r.courseUnit}-${i}`}>
                        <td className="rpt-mono">{r.studentRegNo || '—'}</td>
                        <td>{r.studentName || '—'}</td>
                        <td>{r.programme || '—'}</td>
                        <td>{r.batch || '—'}</td>
                        <td>{r.courseUnit || '—'}</td>
                        <td>
                          {r.status ? (
                            <span className={`badge ${STATUS_BADGE[r.status] ?? 'b-gray'}`}>{r.status}</span>
                          ) : '—'}
                        </td>
                        <td className={r.receipt && r.receipt !== 'Not Paid' ? 'rpt-mono' : 'text-g400'}>
                          {r.receipt || '—'}
                        </td>
                        <td className="rpt-mono">{r.matchingCode || '—'}</td>
                      </tr>
                    ))}
                    <tr ref={sentinelRef} className="rpt-foot-row">
                      <td colSpan={COLS}>
                        {nextPageFailed ? (
                          <span className="inline-flex items-center gap-3">
                            <span style={{ color: 'var(--red)' }}>Couldn’t load more grievances.</span>
                            <button className="btn btn-neu btn-sm" onClick={() => preview.fetchNextPage()}>
                              <i className="lni lni-reload" aria-hidden="true" /> Retry
                            </button>
                          </span>
                        ) : preview.hasNextPage ? (
                          <span className="inline-flex items-center gap-2">
                            <i className="lni lni-spinner-arrow spin" aria-hidden="true" /> Loading more…
                          </span>
                        ) : null}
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
