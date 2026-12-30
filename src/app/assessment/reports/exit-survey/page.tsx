'use client'
import { useEffect, useMemo, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { FilterPanel } from '@/components/FilterPanel'
import { ScrollTable } from '@/components/ScrollTable'
import { SearchSelect } from '@/components/SearchSelect'
import { TableSearch } from '@/components/TableSearch'
import { Pagination } from '@/components/Pagination'
import { ReportExportControls } from '@/components/finance/ReportExportControls'
import { AuthError } from '@/lib/api/client'
import {
  EXIT_SURVEY_PAGE_SIZE,
  ExitSurveyReportRow,
  exportExitSurveyReport,
  getExitSurveyReportPreview,
  getExitSurveyReportYears,
} from '@/lib/api/assessment/exitSurveyReport'
import { fmtReportCount, fmtReportDate, reportErrorMessage } from '@/lib/reportFormat'

// Exit Survey Student List — erp-docs/pages/assessment/exit-survey-student-list-page.md.
// Graduation Year * (preselected to currentYear if non-null) → Report →
// paged & searchable table + Excel export (saved year only; search is not applied to Excel).

export default function ExitSurveyReportPage() {
  const yearsQuery = useQuery({
    queryKey: ['assessment', 'exit-survey-report', 'years'],
    queryFn: getExitSurveyReportYears,
    staleTime: Infinity,
    gcTime: Infinity,
  })

  const yearOptions = useMemo(
    () => (yearsQuery.data?.years ?? []).map(y => ({ value: String(y), label: String(y) })),
    [yearsQuery.data],
  )
  const defaultYear = yearsQuery.data?.currentYear != null ? String(yearsQuery.data.currentYear) : ''

  const [filtersOpen, setFiltersOpen] = useState(true)
  const [selectedYear, setSelectedYear] = useState<string | null>(null)
  const year = selectedYear ?? defaultYear

  const [savedYear, setSavedYear] = useState<number | null>(null)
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

  function handleReport() {
    if (!year) return
    const nextYear = Number(year)
    if (savedYear !== null && savedYear !== nextYear) {
      setSearch('')
      setDebouncedSearch('')
    }
    setSavedYear(nextYear)
    setPage(1)
    setRunId(r => r + 1)
    setFiltersOpen(false)
  }

  function handleCancel() {
    setSelectedYear(null)
    setSavedYear(null)
    setSearch('')
    setDebouncedSearch('')
    setPage(1)
    setFiltersOpen(true)
  }

  const preview = useQuery({
    queryKey: ['assessment', 'exit-survey-report', 'preview', runId, savedYear, debouncedSearch, page],
    queryFn: () => getExitSurveyReportPreview(savedYear as number, debouncedSearch || undefined, page, EXIT_SURVEY_PAGE_SIZE),
    enabled: savedYear !== null,
    placeholderData: (prev, prevQuery) => {
      const k = prevQuery?.queryKey as unknown[] | undefined
      return k?.[3] === runId && k?.[4] === savedYear ? prev : undefined
    },
    gcTime: 0,
  })

  const data = preview.data
  const rows: ExitSurveyReportRow[] = data?.items ?? []
  const totalCount = data?.totalCount ?? 0
  const totalPages = Math.max(1, Math.ceil(totalCount / EXIT_SURVEY_PAGE_SIZE))
  const isEmpty = !!data && totalCount === 0
  const loading = preview.isFetching

  return (
    <div className="page active">
      <div className="pg-hdr">
        <div>
          <div className="pg-title">Exit Survey Student List</div>
          <div className="pg-sub">Graduate transcripts printed in a graduation year with exit survey and collection details</div>
        </div>
      </div>

      <FilterPanel
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        activeCount={savedYear !== null ? 1 : 0}
        leading={savedYear !== null ? (
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-g500" style={{ fontSize: 'var(--fs-sm)', fontWeight: 600 }}>Showing</span>
            <div className="rpt-recap" style={{ flex: 1 }}>
              <span className="rpt-chip"><span className="rpt-chip-lbl">Graduation Year</span>{savedYear}</span>
            </div>
          </div>
        ) : (
          <span className="text-g400" style={{ fontSize: 'var(--fs-sm)' }}>Select Graduation Year in Filters, then click Report</span>
        )}
        footer={<>
          <span className="text-g400 mr-auto" style={{ fontSize: 'var(--fs-sm)' }}>
            Graduation Year is required. Search applies on screen only; Excel exports the full year.
          </span>
          <button type="button" className="btn btn-neu btn-sm" onClick={handleCancel} disabled={loading}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={handleReport} disabled={!year || loading} aria-busy={loading}>
            <i className={`lni ${loading ? 'lni-spinner-arrow spin' : 'lni-play'}`} aria-hidden="true" /> {loading ? 'Loading…' : 'Report'}
          </button>
        </>}
      >
        <div className="rpt-filter-grid">
          <div className="fg m-0">
            <label className="lbl">Graduation Year <span className="req">*</span></label>
            <SearchSelect
              placeholder={yearsQuery.isLoading ? 'Loading…' : 'Select Graduation Year'}
              options={yearOptions}
              value={year}
              onChange={setSelectedYear}
              isLoading={yearsQuery.isLoading}
            />
            {yearsQuery.isError && (
              <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>
                {reportErrorMessage(yearsQuery.error, 'Could not load graduation years.')}
              </p>
            )}
          </div>
        </div>
      </FilterPanel>

      <div className="card">
        {savedYear === null ? (
          <div className="rpt-empty">
            <i className="lni lni-bar-chart" aria-hidden="true" />
            <div className="rpt-empty-title">Select Graduation Year, then click Report</div>
          </div>
        ) : preview.isError && !data ? (
          <div className="rpt-empty">
            <i className="lni lni-warning" aria-hidden="true" style={{ color: 'var(--red)' }} />
            <div className="rpt-empty-title">
              {preview.error instanceof AuthError && preview.error.status === 403 ? 'Access denied' : 'Couldn’t load the report'}
            </div>
            <div style={{ fontSize: 13, marginBottom: 12 }}>
              {reportErrorMessage(preview.error, 'Something went wrong. Please try again.')}
            </div>
            {!(preview.error instanceof AuthError && preview.error.status === 403) && (
              <button type="button" className="btn btn-neu btn-sm" onClick={() => preview.refetch()}>
                <i className="lni lni-reload" aria-hidden="true" /> Retry
              </button>
            )}
          </div>
        ) : !data ? (
          <div className="rpt-empty">
            <i className="lni lni-spinner-arrow spin" aria-hidden="true" />
            <div className="rpt-empty-title">Loading exit survey records…</div>
          </div>
        ) : (
          <>
            <div className="rpt-results-hdr flex-wrap gap-3">
              <div className="rpt-count">
                <strong>{fmtReportCount(totalCount)}</strong> {totalCount === 1 ? 'record' : 'records'} · Year {savedYear}
              </div>
              {(!isEmpty || !!debouncedSearch) && (
                <div className="flex items-center gap-2 ml-auto flex-wrap">
                  <TableSearch
                    value={search}
                    onChange={setSearch}
                    onClear={() => setSearch('')}
                    placeholder="Search number, name, survey, collector, phone…"
                    ariaLabel="Search exit survey records"
                  />
                  <ReportExportControls
                    resetKey={runId}
                    mockFileName="Exit_Survey_Student_List.xlsx"
                    hideWithoutPermission
                    startExport={() => exportExitSurveyReport(savedYear)}
                  />
                </div>
              )}
            </div>

            {preview.isError && (
              <div className="flex items-center justify-between gap-2 px-3 py-2 mb-3 rounded-lg text-xs" style={{ background: 'var(--red-bg)', color: 'var(--red)' }}>
                <span>{reportErrorMessage(preview.error, 'Failed to load this page. Please try again.')}</span>
                <button type="button" className="btn btn-neu btn-xs" onClick={() => preview.refetch()}>
                  Retry
                </button>
              </div>
            )}

            {isEmpty ? (
              <div className="rpt-empty">
                <i className="lni lni-search-alt" aria-hidden="true" />
                <div className="rpt-empty-title">No exit survey records found</div>
              </div>
            ) : (
              <>
                <ScrollTable className="rpt-scroll" key={`${runId}-${page}`}>
                  <table>
                    <thead>
                      <tr>
                        <th style={{ width: 70 }}>Sl No</th>
                        <th>Student Number</th>
                        <th>Student Name</th>
                        <th>Exit Survey</th>
                        <th>Collection Date</th>
                        <th>Collected By</th>
                        <th>Phone</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r, i) => (
                        <tr key={`${r.studentNumber}-${i}`}>
                          <td>{(page - 1) * EXIT_SURVEY_PAGE_SIZE + i + 1}</td>
                          <td className="rpt-mono">{r.studentNumber || '—'}</td>
                          <td>{r.studentName || '—'}</td>
                          <td>
                            {r.exitSurvey ? (
                              <span className={`badge ${r.exitSurvey === 'Completed' ? 'badge-green' : 'badge-amber'}`}>
                                {r.exitSurvey}
                              </span>
                            ) : '—'}
                          </td>
                          <td>{r.collectionDate ? fmtReportDate(r.collectionDate) : '—'}</td>
                          <td>{r.collectedBy || '—'}</td>
                          <td className="rpt-mono">{r.phone || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </ScrollTable>
                <Pagination
                  page={page}
                  totalPages={totalPages}
                  totalCount={totalCount}
                  itemLabel="records"
                  disabled={preview.isFetching}
                  onPageChange={setPage}
                />
              </>
            )}
          </>
        )}
      </div>
    </div>
  )
}
