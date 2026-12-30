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
import { TableSearch } from '@/components/TableSearch'
import { useIntakesDropdown } from '@/hooks/academic/useIntakes'
import {
  exportGownListReport,
  getGownListPreview,
  GOWN_LIST_MIN_INTAKE_CODE,
  GOWN_LIST_PAGE_SIZE,
} from '@/lib/api/assessment/gownListReport'
import { codeName } from '@/lib/codeName'
import { fmtReportCount, reportErrorMessage } from '@/lib/reportFormat'

// Gown Collected Report (RPT-057) — erp-docs/pages/assessment/gown-collected-report-page.md.
// Academic Session * → Search → paged, searchable list + Excel export of the
// whole session (the search box is not applied to the file).

export default function GownCollectedReportPage() {
  const intakesQuery = useIntakesDropdown()
  const intakeOptions = useMemo(
    () => (intakesQuery.data ?? [])
      .filter(i => Number(i.intakeCode) > GOWN_LIST_MIN_INTAKE_CODE)
      .map(i => ({ value: i.intakeGuid, label: i.description ? `${i.description} (${i.intakeCode})` : String(i.intakeCode) })),
    [intakesQuery.data],
  )

  const [filtersOpen, setFiltersOpen] = useState(true)
  const [intakeGuid, setIntakeGuid] = useState('')
  // The session the grid and the export use, set on Search.
  const [saved, setSaved] = useState<{ intakeGuid: string; label: string } | null>(null)
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [page, setPage] = useState(1)
  const [runId, setRunId] = useState(0)

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search.trim())
      setPage(1)
    }, 300)
    return () => clearTimeout(t)
  }, [search])

  function clearSearch() {
    setSearch('')
    setDebouncedSearch('')
    setPage(1)
  }

  function handleSearch() {
    if (!intakeGuid) return
    if (saved?.intakeGuid !== intakeGuid) clearSearch()
    setSaved({ intakeGuid, label: intakeOptions.find(o => o.value === intakeGuid)?.label ?? '' })
    setPage(1)
    setRunId(r => r + 1)
    setFiltersOpen(false)
  }

  function handleReset() {
    setIntakeGuid('')
    setSaved(null)
    clearSearch()
    setFiltersOpen(true)
  }

  const preview = useQuery({
    queryKey: ['assessment', 'gown-list-report', saved?.intakeGuid, runId, debouncedSearch, page],
    queryFn: () => getGownListPreview(saved!.intakeGuid, debouncedSearch, page),
    enabled: !!saved,
    // Keep the rows while paging or searching, but never another session's.
    placeholderData: (prev, prevQuery) => (prevQuery?.queryKey[2] === saved?.intakeGuid ? prev : undefined),
    gcTime: 0,
  })

  const items = preview.data?.items ?? []
  const totalCount = preview.data?.totalCount ?? 0
  const totalPages = Math.max(1, Math.ceil(totalCount / GOWN_LIST_PAGE_SIZE))
  const isPaging = preview.isFetching && !preview.isLoading
  // A search with no matches doesn't mean the session is empty, and the file
  // ignores the search, so export stays available then.
  const canExport = !!preview.data && (totalCount > 0 || !!debouncedSearch)

  return (
    <div className="page active" id="page-gown-collected-report">
      <div className="pg-hdr">
        <div>
          <h1 className="pg-title">Gown Collected Report</h1>
          <p className="pg-sub">Students of a graduation session who have collected their gown</p>
        </div>
      </div>

      <FilterPanel
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        activeCount={saved ? 1 : 0}
        leading={saved ? (
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-g500" style={{ fontSize: 'var(--fs-sm)', fontWeight: 600 }}>Showing</span>
            <div className="rpt-recap" style={{ flex: 1 }}>
              <span className="rpt-chip"><span className="rpt-chip-lbl">Session</span>{saved.label || 'Selected'}</span>
            </div>
          </div>
        ) : (
          <span className="text-g400" style={{ fontSize: 'var(--fs-sm)' }}>Select Academic Session in Filters, then click Search</span>
        )}
        footer={<>
          <span className="text-g400 mr-auto" style={{ fontSize: 'var(--fs-sm)' }}>Academic Session is required.</span>
          <button type="button" className="btn btn-neu btn-sm" onClick={handleReset}>Reset</button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={handleSearch}
            disabled={!intakeGuid || preview.isFetching}
            aria-busy={preview.isFetching}
          >
            <i className={`lni ${preview.isFetching ? 'lni-spinner-arrow spin' : 'lni-search-alt'}`} aria-hidden="true" /> {preview.isFetching ? 'Loading…' : 'Search'}
          </button>
        </>}
      >
        <div className="rpt-filter-grid">
          <div className="fg m-0">
            <label className="lbl">Academic Session <span className="req">*</span></label>
            <SearchSelect
              placeholder="Select Academic Session"
              options={intakeOptions}
              value={intakeGuid}
              onChange={setIntakeGuid}
              isLoading={intakesQuery.isLoading}
            />
            {intakesQuery.isError && (
              <span style={{ color: 'var(--red)', fontSize: 'var(--fs-sm)' }}>
                {reportErrorMessage(intakesQuery.error, 'Could not load the academic sessions.')}
              </span>
            )}
          </div>
        </div>
      </FilterPanel>

      <div className="card">
        {!saved ? (
          <div className="rpt-empty">
            <i className="lni lni-graduation" aria-hidden="true" />
            <div className="rpt-empty-title">Select Academic Session, then click Search</div>
          </div>
        ) : (
          <>
            <div className="rpt-results-hdr flex-wrap gap-3">
              <div className="rpt-count">
                {preview.data && <><strong>{fmtReportCount(totalCount)}</strong> {totalCount === 1 ? 'student' : 'students'} · </>}{saved.label}
              </div>
              <div className="flex items-center gap-2 ml-auto flex-wrap">
                <TableSearch
                  value={search}
                  onChange={setSearch}
                  onClear={clearSearch}
                  placeholder="Search number, name, programme, batch…"
                  ariaLabel="Search gown collected students"
                />
                {canExport && (
                  <ReportExportControls
                    hideWithoutPermission
                    resetKey={runId}
                    mockFileName="GownList.xlsx"
                    startExport={() => exportGownListReport(saved.intakeGuid)}
                  />
                )}
              </div>
            </div>

            <div className={`tbl-refetch-wrap${isPaging ? ' is-refetching' : ''}`} aria-busy={isPaging}>
              <ScrollTable className="rpt-scroll">
                <table>
                  <thead>
                    <tr>
                      <th style={{ width: 70 }}>Sl No</th>
                      <th>Student Number</th>
                      <th>Student Name</th>
                      <th>Programme</th>
                      <th>Batch</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.isLoading ? (
                      <TableLoadingState colSpan={5} />
                    ) : preview.isError ? (
                      <TableErrorState
                        colSpan={5}
                        title={reportErrorMessage(preview.error, 'Could not load the Gown Collected Report.')}
                        onRetry={() => { void preview.refetch() }}
                      />
                    ) : items.length === 0 ? (
                      <EmptyState
                        colSpan={5}
                        title="No Student found!!"
                        subtitle={debouncedSearch ? 'No students match your search.' : 'No gowns have been collected for this session.'}
                        hasFilters={!!debouncedSearch}
                        onClearFilters={clearSearch}
                      />
                    ) : (
                      items.map((r, i) => (
                        <tr key={`${r.studentNumber}-${i}`}>
                          <td className="text-g400">{(page - 1) * GOWN_LIST_PAGE_SIZE + i + 1}</td>
                          <td className="rpt-mono">{r.studentNumber}</td>
                          <td style={{ fontWeight: 600 }}>{r.studentName}</td>
                          <td>{codeName(r.programCode, r.programName)}</td>
                          <td>{r.batchCode}</td>
                        </tr>
                      ))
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
                itemLabel="students"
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
