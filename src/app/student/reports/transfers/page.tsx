'use client'

import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import DatePicker from '@/components/DatePicker'
import { EmptyState, TableErrorState } from '@/components/EmptyState'
import { FilterPanel } from '@/components/FilterPanel'
import { ReportExportControls } from '@/components/finance/ReportExportControls'
import { Pagination } from '@/components/Pagination'
import { ScrollTable } from '@/components/ScrollTable'
import { SearchSelect } from '@/components/SearchSelect'
import { TableLoadingState } from '@/components/TableLoadingState'
import { useCampusDropdown } from '@/hooks/config/useCampuses'
import {
  TRANSFER_REPORT_PAGE_SIZE,
  TRANSFER_TYPES,
  exportTransferReport,
  getTransferReport,
  type TransferReportFilters,
  type TransferReportRow,
} from '@/lib/api/student/transferReport'
import { fmtReportCount, fmtReportDate, reportErrorMessage } from '@/lib/reportFormat'

const TYPE_OPTIONS = [
  { value: '', label: 'All types' },
  ...TRANSFER_TYPES.map(t => ({ value: String(t.value), label: t.label })),
]

const TYPE_BADGE: Record<number, string> = {
  1: 'badge-amber',
  2: 'badge-blue',
  3: 'badge-purple',
}

function getTransferValues(r: TransferReportRow): { oldValue: string; newValue: string } {
  if (r.transferType === 1) {
    return { oldValue: r.oldFee || '—', newValue: r.newFee || '—' }
  }
  if (r.transferType === 2) {
    return { oldValue: r.oldBatch || '—', newValue: r.newBatch || '—' }
  }
  return { oldValue: r.oldProgramme || '—', newValue: r.newProgramme || '—' }
}

/**
 * RPT-090 — Transfer Report (/student/reports/transfers).
 * Displays Fee, Batch, and Programme transfers with optional filters and Excel export.
 */
export default function TransferReportPage() {
  const campusesQuery = useCampusDropdown()
  const campusOptions = useMemo(
    () => [
      { value: '', label: 'All campuses' },
      ...(campusesQuery.data ?? []).map(c => ({ value: c.campusGuid, label: c.campusName })),
    ],
    [campusesQuery.data],
  )

  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [campusGuid, setCampusGuid] = useState('')
  const [transferType, setTransferType] = useState('')
  const [filtersOpen, setFiltersOpen] = useState(true)
  const [resetKey, setResetKey] = useState(0)

  const [saved, setSaved] = useState<TransferReportFilters | null>(null)
  const [savedLabels, setSavedLabels] = useState<{ dates: string | null; campus: string; type: string } | null>(null)
  const [page, setPage] = useState(1)
  const [runId, setRunId] = useState(0)

  const datesInvalid = !!(fromDate && toDate && fromDate > toDate)

  function handleSearch() {
    if (datesInvalid) return
    const nextFilters: TransferReportFilters = {
      fromDate: fromDate || undefined,
      toDate: toDate || undefined,
      campusGuid: campusGuid || undefined,
      transferType: transferType ? Number(transferType) : undefined,
    }
    setSaved(nextFilters)
    setSavedLabels({
      dates: fromDate || toDate ? `${fromDate ? fmtReportDate(fromDate) : 'Start'} – ${toDate ? fmtReportDate(toDate) : 'Today'}` : null,
      campus: campusGuid ? (campusOptions.find(o => o.value === campusGuid)?.label ?? 'Selected campus') : 'All campuses',
      type: transferType ? (TYPE_OPTIONS.find(o => o.value === transferType)?.label ?? 'Selected type') : 'All types',
    })
    setPage(1)
    setRunId(r => r + 1)
    setFiltersOpen(false)
  }

  function handleReset() {
    setFromDate('')
    setToDate('')
    setCampusGuid('')
    setTransferType('')
    setSaved(null)
    setSavedLabels(null)
    setPage(1)
    setResetKey(k => k + 1)
  }

  const query = useQuery({
    queryKey: ['students', 'transfer-report', runId, saved, page],
    queryFn: () => getTransferReport(saved as TransferReportFilters, page, TRANSFER_REPORT_PAGE_SIZE),
    enabled: !!saved,
    placeholderData: (prev, prevQuery) => {
      const prevRunId = (prevQuery?.queryKey as unknown[] | undefined)?.[2]
      return prevRunId === runId ? prev : undefined
    },
  })

  const rowsData = query.data?.rows
  const items: TransferReportRow[] = rowsData?.items ?? []
  const totalCount = rowsData?.totalCount ?? 0
  const totalPages = Math.max(1, Math.ceil(totalCount / TRANSFER_REPORT_PAGE_SIZE))
  const isInitialLoading = query.isLoading
  const isPaging = query.isFetching && !query.isLoading
  const hasRows = items.length > 0

  const recap = savedLabels ? [
    ...(savedLabels.dates ? [{ label: 'Dates', value: savedLabels.dates }] : []),
    { label: 'Campus', value: savedLabels.campus },
    { label: 'Type', value: savedLabels.type },
  ] : []

  return (
    <div className="page active" id="page-transfer-report">
      <div className="pg-hdr">
        <div>
          <h1 className="pg-title">Transfer Report</h1>
          <p className="pg-sub">Student fee, batch, and programme transfers with date range, campus, and type filters</p>
        </div>
      </div>

      <FilterPanel
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        activeCount={recap.length}
        leading={savedLabels ? (
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-g500" style={{ fontSize: 'var(--fs-sm)', fontWeight: 600 }}>Showing</span>
            <div className="rpt-recap" style={{ flex: 1 }}>
              {recap.map(c => <span key={c.label} className="rpt-chip"><span className="rpt-chip-lbl">{c.label}</span>{c.value}</span>)}
            </div>
          </div>
        ) : (
          <span className="text-g400" style={{ fontSize: 'var(--fs-sm)' }}>All filters are optional — click Search to load transfers</span>
        )}
        footer={(
          <>
            <span className="text-g400 mr-auto" style={{ fontSize: 'var(--fs-sm)' }}>
              All filters are optional.
            </span>
            <button type="button" className="btn btn-neu btn-sm" onClick={handleReset}>Reset</button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={handleSearch}
              disabled={datesInvalid || query.isFetching}
              aria-busy={query.isFetching}
            >
              <i className={`lni ${query.isFetching ? 'lni-spinner-arrow spin' : 'lni-search-alt'}`} aria-hidden="true" /> {query.isFetching ? 'Searching…' : 'Search'}
            </button>
          </>
        )}
      >
        <div className="rpt-filter-grid">
          <div className="fg m-0">
            <label className="lbl">From Date</label>
            <DatePicker
              value={fromDate}
              resetKey={resetKey}
              onChange={setFromDate}
              maxYmd={toDate || undefined}
              rangeMessage="From date can’t be after To date"
            />
          </div>
          <div className="fg m-0">
            <label className="lbl">To Date</label>
            <DatePicker
              value={toDate}
              resetKey={resetKey}
              onChange={setToDate}
              minYmd={fromDate || undefined}
              rangeMessage="To date can’t be before From date"
              hasError={datesInvalid}
            />
            {datesInvalid && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>To date can’t be before From date</p>}
          </div>
          <div className="fg m-0">
            <label className="lbl">Campus</label>
            <SearchSelect
              placeholder="All campuses"
              options={campusOptions}
              value={campusGuid}
              onChange={setCampusGuid}
              isLoading={campusesQuery.isLoading}
            />
          </div>
          <div className="fg m-0">
            <label className="lbl">Transfer Type</label>
            <SearchSelect
              placeholder="All types"
              options={TYPE_OPTIONS}
              value={transferType}
              onChange={setTransferType}
            />
          </div>
        </div>
      </FilterPanel>

      <div className="card">
        {!saved ? (
          <div className="rpt-empty">
            <i className="lni lni-shuffle" aria-hidden="true" />
            <div className="rpt-empty-title">Click Search to load transfers</div>
            <div style={{ fontSize: 13 }}>Fee, batch, and programme transfers appear here newest first.</div>
          </div>
        ) : (
          <>
            <div className="rpt-results-hdr">
              <div className="rpt-count">
                <strong>{fmtReportCount(totalCount)}</strong> {totalCount === 1 ? 'transfer' : 'transfers'}
              </div>
              {hasRows && (
                <ReportExportControls
                  hideWithoutPermission
                  resetKey={runId}
                  mockFileName="Transfer_Report.xlsx"
                  startExport={() => exportTransferReport(saved)}
                />
              )}
            </div>

            <div className={`tbl-refetch-wrap${isPaging ? ' is-refetching' : ''}`} aria-busy={isPaging}>
              <ScrollTable className="rpt-scroll">
                <table>
                  <thead>
                    <tr>
                      <th style={{ width: 64 }}>Sl No</th>
                      <th>Transfer Code</th>
                      <th>Type</th>
                      <th>Student Number</th>
                      <th>Student Name</th>
                      <th>Transfer Date</th>
                      <th>Old Value</th>
                      <th>New Value</th>
                    </tr>
                  </thead>
                  <tbody>
                    {isInitialLoading ? (
                      <TableLoadingState colSpan={8} />
                    ) : query.isError ? (
                      <TableErrorState
                        colSpan={8}
                        title={reportErrorMessage(query.error, 'Could not load transfer report.')}
                        onRetry={() => { void query.refetch() }}
                      />
                    ) : items.length === 0 ? (
                      <EmptyState
                        colSpan={8}
                        title="No transfers found"
                        subtitle="No student transfers match the selected filters."
                        hasFilters={!!(saved.fromDate || saved.toDate || saved.campusGuid || saved.transferType)}
                        onClearFilters={handleReset}
                      />
                    ) : (
                      items.map((r, i) => {
                        const { oldValue, newValue } = getTransferValues(r)
                        return (
                          <tr key={r.transferGuid}>
                            <td className="text-g400">{(page - 1) * TRANSFER_REPORT_PAGE_SIZE + i + 1}</td>
                            <td className="rpt-mono" style={{ whiteSpace: 'nowrap' }}>{r.transferCode}</td>
                            <td>
                              <span className={`badge ${TYPE_BADGE[r.transferType] ?? 'badge-grey'}`}>
                                {r.transferName}
                              </span>
                            </td>
                            <td className="rpt-mono" style={{ whiteSpace: 'nowrap' }}>{r.studentNumber || '—'}</td>
                            <td style={{ fontWeight: 600 }}>{r.studentName || '—'}</td>
                            <td style={{ whiteSpace: 'nowrap' }}>{r.transferDate ? fmtReportDate(r.transferDate) : '—'}</td>
                            <td>{oldValue}</td>
                            <td>{newValue}</td>
                          </tr>
                        )
                      })
                    )}
                  </tbody>
                </table>
              </ScrollTable>
            </div>

            {totalCount > 0 && (
              <Pagination
                page={Math.min(page, totalPages)}
                totalPages={totalPages}
                totalCount={totalCount}
                itemLabel="transfers"
                disabled={isPaging}
                onPageChange={setPage}
              />
            )}
          </>
        )}
      </div>
    </div>
  )
}
