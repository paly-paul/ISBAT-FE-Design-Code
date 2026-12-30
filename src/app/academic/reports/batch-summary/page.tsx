'use client'

import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { EmptyState, TableErrorState } from '@/components/EmptyState'
import { FilterPanel } from '@/components/FilterPanel'
import { ReportExportControls } from '@/components/finance/ReportExportControls'
import { Pagination } from '@/components/Pagination'
import { ScrollTable } from '@/components/ScrollTable'
import { SearchSelect } from '@/components/SearchSelect'
import { TableLoadingState } from '@/components/TableLoadingState'
import { useCampusDropdown } from '@/hooks/config/useCampuses'
import {
  BATCH_SUMMARY_PAGE_SIZE,
  BATCH_SUMMARY_SEARCH_MAX,
  exportBatchSummaryReport,
  getBatchSummaryPreview,
  type BatchSummaryFilters,
} from '@/lib/api/academic/batchSummaryReport'
import { fmtReportCount, reportErrorMessage } from '@/lib/reportFormat'

// Batch Summary report — erp-docs/pages/academic/batch-summary-page.md.
// Loads on open with no filters; there is no Process button. Separate from
// Batch Management, and from the old /academic/batch-summary redirect.
// Head counts and totals come from the API as they are.

const COLS = 6
const PAGE_SIZE_OPTIONS = [25, 50, 100, 200].map(n => ({ value: String(n), label: String(n) }))

export default function BatchSummaryReportPage() {
  const campusesQuery = useCampusDropdown()
  const campusOptions = useMemo(
    () => (campusesQuery.data ?? []).map(c => ({ value: c.campusGuid, label: c.campusName })),
    [campusesQuery.data],
  )

  const [filtersOpen, setFiltersOpen] = useState(false)
  const [searchText, setSearchText] = useState('')
  // What the grid shows and the export sends. Any change goes back to page 1.
  const [filters, setFilters] = useState<BatchSummaryFilters>({ campusGuid: '', search: '' })
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(BATCH_SUMMARY_PAGE_SIZE)
  const [filterRun, setFilterRun] = useState(0)

  function handleReset() {
    setSearchText('')
    setFilters({ campusGuid: '', search: '' })
    setPage(1)
    setPageSize(BATCH_SUMMARY_PAGE_SIZE)
    setFilterRun(r => r + 1)
  }

  function applyFilters(patch: Partial<BatchSummaryFilters>) {
    setFilters(prev => ({ ...prev, ...patch }))
    setPage(1)
    setFilterRun(r => r + 1)
  }

  useEffect(() => {
    const search = searchText.trim()
    if (search === filters.search) return
    const t = setTimeout(() => applyFilters({ search }), 300)
    return () => clearTimeout(t)
  }, [searchText, filters.search])

  const preview = useQuery({
    queryKey: ['academic', 'batch-summary-report', filters, page, pageSize],
    queryFn: () => getBatchSummaryPreview(filters, page, pageSize),
    placeholderData: prev => prev,
    gcTime: 0,
  })
  const data = preview.data
  const items = data?.items ?? []
  const totalCount = data?.totalCount ?? 0
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize))
  const refetching = preview.isFetching && !preview.isLoading

  return (
    <div className="page active" id="page-batch-summary-report">
      <div className="pg-hdr">
        <div>
          <h1 className="pg-title">Batch Summary</h1>
          <p className="pg-sub">Batches running in the current academic intake, with programme, semester, faculty and head count</p>
        </div>
      </div>

      <FilterPanel
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        activeCount={(filters.campusGuid ? 1 : 0) + (filters.search ? 1 : 0)}
        leading={(filters.campusGuid || filters.search) ? (
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-g500" style={{ fontSize: 'var(--fs-sm)', fontWeight: 600 }}>Showing</span>
            <div className="rpt-recap" style={{ flex: 1 }}>
              {filters.campusGuid && <span className="rpt-chip"><span className="rpt-chip-lbl">Campus</span>{campusOptions.find(c => c.value === filters.campusGuid)?.label ?? 'Selected'}</span>}
              {filters.search && <span className="rpt-chip"><span className="rpt-chip-lbl">Search</span>{filters.search}</span>}
            </div>
          </div>
        ) : (
          <span className="text-g400" style={{ fontSize: 'var(--fs-sm)' }}>Filter by campus, batch/programme code, or rows per page</span>
        )}
        footer={<>
          <span className="text-g400 mr-auto" style={{ fontSize: 'var(--fs-sm)' }}>Filters apply automatically as you type or select.</span>
          <button type="button" className="btn btn-neu btn-sm" onClick={handleReset} disabled={!filters.campusGuid && !searchText && pageSize === BATCH_SUMMARY_PAGE_SIZE}>Reset</button>
        </>}
      >
        <div className="rpt-filter-grid">
          <div className="fg m-0">
            <label className="lbl">Campus</label>
            <SearchSelect
              placeholder="All Campuses"
              options={campusOptions}
              value={filters.campusGuid}
              onChange={campusGuid => applyFilters({ campusGuid })}
              isLoading={campusesQuery.isLoading}
            />
            {campusesQuery.isError && (
              <span role="alert" style={{ color: 'var(--red)', fontSize: 'var(--fs-sm)' }}>
                {reportErrorMessage(campusesQuery.error, 'Could not load the campuses.')}
              </span>
            )}
          </div>
          <div className="fg m-0">
            <label className="lbl" htmlFor="batch-summary-search">Search</label>
            <input
              id="batch-summary-search"
              className="ctrl"
              placeholder="Batch code or programme code"
              maxLength={BATCH_SUMMARY_SEARCH_MAX}
              value={searchText}
              onChange={e => setSearchText(e.target.value)}
            />
          </div>
          <div className="fg m-0">
            <label className="lbl">Rows per page</label>
            <SearchSelect
              options={PAGE_SIZE_OPTIONS}
              value={String(pageSize)}
              onChange={v => { setPageSize(Number(v)); setPage(1) }}
            />
          </div>
        </div>
      </FilterPanel>

      <div className="card">
        <div className="rpt-results-hdr">
          <div className="rpt-count" aria-live="polite">
            {data && (
              <>
                <strong>{fmtReportCount(totalCount)}</strong> {totalCount === 1 ? 'batch' : 'batches'} · <strong>{fmtReportCount(data.totalHeadCount)}</strong> {data.totalHeadCount === 1 ? 'student' : 'students'}
                {data.intakeName && <> · {data.intakeName}</>}
              </>
            )}
          </div>
          <ReportExportControls
            hideWithoutPermission
            resetKey={filterRun}
            mockFileName="Batch_Summary.xlsx"
            startExport={() => exportBatchSummaryReport(filters)}
          />
        </div>

        <div className={`tbl-refetch-wrap${refetching ? ' is-refetching' : ''}`} aria-busy={refetching}>
          <ScrollTable className="rpt-scroll">
            <table>
              <thead>
                <tr>
                  <th style={{ width: 70 }}>Sl No</th>
                  <th>Batch</th>
                  <th>Programme</th>
                  <th className="num">Semester</th>
                  <th>Faculty</th>
                  <th className="num">Head Count</th>
                </tr>
              </thead>
              <tbody>
                {preview.isLoading ? (
                  <TableLoadingState colSpan={COLS} />
                ) : preview.isError ? (
                  <TableErrorState
                    colSpan={COLS}
                    title={reportErrorMessage(preview.error, 'Could not load the batches.')}
                    onRetry={() => { void preview.refetch() }}
                  />
                ) : items.length === 0 ? (
                  <EmptyState colSpan={COLS} title="No records found." subtitle="Try another campus or search." />
                ) : (
                  items.map(r => (
                    <tr key={r.batchGuid}>
                      <td className="text-g400">{r.serialNumber}</td>
                      <td className="rpt-mono" style={{ fontWeight: 600 }}>{r.batchCode}</td>
                      <td className="rpt-mono" title={r.programName ?? undefined}>{r.programCode}</td>
                      <td className="num" title={r.semesterName ?? undefined}>{r.semesterCode}</td>
                      <td>{r.facultyName}</td>
                      <td className="num">{fmtReportCount(r.headCount)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </ScrollTable>
        </div>

        <Pagination
          page={page}
          totalPages={totalPages}
          totalCount={totalCount}
          itemLabel="batches"
          disabled={refetching}
          onPageChange={setPage}
        />
      </div>
    </div>
  )
}
