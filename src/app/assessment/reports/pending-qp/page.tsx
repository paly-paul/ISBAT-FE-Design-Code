'use client'
import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { FilterPanel } from '@/components/FilterPanel'
import { ScrollTable } from '@/components/ScrollTable'
import { SearchSelect } from '@/components/SearchSelect'
import { Pagination } from '@/components/Pagination'
import { ReportExportControls } from '@/components/finance/ReportExportControls'
import { useCampusDropdown } from '@/hooks/config/useCampuses'
import { AuthError } from '@/lib/api/client'
import {
  PENDING_QP_CATEGORIES,
  PENDING_QP_PAGE_SIZE,
  PENDING_QP_TERMS,
  PendingQpReportFilters,
  PendingQpReportRow,
  exportPendingQpReport,
  getPendingQpReportPreview,
} from '@/lib/api/assessment/pendingQpReport'
import { fmtReportCount, reportErrorMessage } from '@/lib/reportFormat'

// Pending QP Upload Report — erp-docs/pages/assessment/pending-qp-report-page.md.
// Category * (Question Bank / Coursework / Class Activity / University Exam),
// Campus (optional), Term (optional, 0 = all terms) → Process → paged grid + Excel export.

const CATEGORY_OPTIONS = PENDING_QP_CATEGORIES.map(c => ({ value: String(c.value), label: c.label }))
const TERM_OPTIONS = PENDING_QP_TERMS.map(t => ({ value: String(t.value), label: t.label }))

export default function PendingQpReportPage() {
  const campusesQuery = useCampusDropdown()
  const campusOptions = useMemo(
    () => (campusesQuery.data ?? []).map(c => ({ value: c.campusGuid, label: c.campusName })),
    [campusesQuery.data],
  )

  const [filtersOpen, setFiltersOpen] = useState(true)
  const [category, setCategory] = useState('')
  const [campusGuid, setCampusGuid] = useState('')
  const [term, setTerm] = useState('0')

  const [saved, setSaved] = useState<PendingQpReportFilters | null>(null)
  const [savedLabels, setSavedLabels] = useState<{ category: string; campus: string; term: string }>({
    category: '',
    campus: '',
    term: 'All terms',
  })
  const [page, setPage] = useState(1)
  const [runId, setRunId] = useState(0)
  // The run Reset cleared: its rows aren't shown again while the next one loads.
  const [clearedRun, setClearedRun] = useState(-1)

  function handleProcess() {
    if (!category) return
    const parsedTerm = term === '' ? 0 : Number(term)
    setSaved({
      category: Number(category),
      campusGuid: campusGuid || undefined,
      term: parsedTerm,
    })
    setSavedLabels({
      category: CATEGORY_OPTIONS.find(o => o.value === category)?.label ?? '',
      campus: campusGuid ? (campusOptions.find(o => o.value === campusGuid)?.label ?? '') : 'All campuses',
      term: TERM_OPTIONS.find(o => o.value === String(parsedTerm))?.label ?? 'All terms',
    })
    setPage(1)
    setRunId(r => r + 1)
    setFiltersOpen(false)
  }

  // Back to how the page opened: default filters and no report.
  function handleReset() {
    setCategory('')
    setCampusGuid('')
    setTerm('0')
    setSaved(null)
    setPage(1)
    setClearedRun(runId)
    setFiltersOpen(true)
  }

  const preview = useQuery({
    queryKey: ['assessment', 'pending-qp-report', runId, saved, page],
    queryFn: () => getPendingQpReportPreview(saved as PendingQpReportFilters, page, PENDING_QP_PAGE_SIZE),
    enabled: saved !== null,
    placeholderData: (prev, prevQuery) => (Number(prevQuery?.queryKey[2] ?? -1) > clearedRun ? prev : undefined),
    gcTime: 0,
  })

  const data = preview.data
  const rows: PendingQpReportRow[] = data?.items ?? []
  const totalCount = data?.totalCount ?? 0
  const totalPages = Math.max(1, Math.ceil(totalCount / PENDING_QP_PAGE_SIZE))
  const isEmpty = !!data && totalCount === 0
  const loading = preview.isFetching

  return (
    <div className="page active">
      <div className="pg-hdr">
        <div>
          <div className="pg-title">Pending QP Upload Report</div>
          <div className="pg-sub">Course units and lecturers in the current intake with fewer active questions than required</div>
        </div>
      </div>

      <FilterPanel
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        activeCount={saved ? 1 + (saved.campusGuid ? 1 : 0) + (saved.term ? 1 : 0) : 0}
        leading={saved ? (
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-g500" style={{ fontSize: 'var(--fs-sm)', fontWeight: 600 }}>Showing</span>
            <div className="rpt-recap" style={{ flex: 1 }}>
              <span className="rpt-chip"><span className="rpt-chip-lbl">Category</span>{savedLabels.category}</span>
              <span className="rpt-chip"><span className="rpt-chip-lbl">Campus</span>{savedLabels.campus}</span>
              <span className="rpt-chip"><span className="rpt-chip-lbl">Term</span>{savedLabels.term}</span>
            </div>
          </div>
        ) : (
          <span className="text-g400" style={{ fontSize: 'var(--fs-sm)' }}>Select Category in Filters, then click Process</span>
        )}
        footer={<>
          <span className="text-g400 mr-auto" style={{ fontSize: 'var(--fs-sm)' }}>
            Category is required. Current intake only; counts active questions.
          </span>
          <button type="button" className="btn btn-neu btn-sm" onClick={handleReset} disabled={loading}>Reset</button>
          <button type="button" className="btn btn-primary btn-sm" onClick={handleProcess} disabled={!category || loading} aria-busy={loading}>
            <i className={`lni ${loading ? 'lni-spinner-arrow spin' : 'lni-play'}`} aria-hidden="true" /> {loading ? 'Processing…' : 'Process'}
          </button>
        </>}
      >
        <div className="rpt-filter-grid" id="rpt-filters">
          <div className="fg m-0">
            <label className="lbl">Category <span className="req">*</span></label>
            <SearchSelect
              placeholder="Select Category"
              options={CATEGORY_OPTIONS}
              value={category}
              onChange={setCategory}
            />
            {category === '3' && (
              <p className="field-hint mt-1" style={{ fontSize: 12, color: 'var(--g500)' }}>
                Class Activity is not in use at present — every CA unit in the current intake appears as pending.
              </p>
            )}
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
            <label className="lbl">Term</label>
            <SearchSelect
              placeholder="All terms"
              options={TERM_OPTIONS}
              value={term}
              onChange={v => setTerm(v || '0')}
            />
          </div>
        </div>
      </FilterPanel>

      <div className="card">
        {!saved ? (
          <div className="rpt-empty">
            <i className="lni lni-bar-chart" aria-hidden="true" />
            <div className="rpt-empty-title">Select a Category, then Process</div>
          </div>
        ) : preview.isError && !data ? (
          <div className="rpt-empty">
            <i className="lni lni-warning" aria-hidden="true" style={{ color: 'var(--red)' }} />
            <div className="rpt-empty-title">
              {preview.error instanceof AuthError && preview.error.status === 403 ? 'Access denied' : 'Couldn’t load the report'}
            </div>
            <div style={{ fontSize: 13 }}>{reportErrorMessage(preview.error, 'Something went wrong. Please try again.')}</div>
          </div>
        ) : !data ? (
          <div className="rpt-empty">
            <i className="lni lni-spinner-arrow spin" aria-hidden="true" />
            <div className="rpt-empty-title">Building the report…</div>
          </div>
        ) : (
          <>
            <div className="rpt-results-hdr">
              <div className="rpt-count">
                <strong>{fmtReportCount(totalCount)}</strong> {totalCount === 1 ? 'pending unit' : 'pending units'}
                {saved.category === 3 && (
                  <span className="ml-2 text-xs text-g400">(Class Activity not in use — all CA units shown)</span>
                )}
              </div>
              {!isEmpty && (
                <ReportExportControls
                  resetKey={runId}
                  mockFileName="Pending_QP_Upload_Report.xlsx"
                  hideWithoutPermission
                  startExport={() => exportPendingQpReport(saved)}
                />
              )}
            </div>

            {isEmpty ? (
              <div className="rpt-empty">
                <i className="lni lni-checkmark-circle" aria-hidden="true" style={{ color: 'var(--green)' }} />
                <div className="rpt-empty-title">No pending course units for these filters</div>
              </div>
            ) : (
              <>
                <ScrollTable className="rpt-scroll" key={`${runId}-${page}`}>
                  <table>
                    <thead>
                      <tr>
                        <th style={{ width: 70 }}>Sl No</th>
                        <th>Code</th>
                        <th>Course Unit</th>
                        <th>Lecturer</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r, i) => (
                        <tr key={`${r.courseUnitGuid}-${r.lecturer}-${i}`}>
                          <td>{(page - 1) * PENDING_QP_PAGE_SIZE + i + 1}</td>
                          <td className="rpt-mono">{r.unitCode || '—'}</td>
                          <td>{r.unitName || '—'}</td>
                          <td>{r.lecturer || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </ScrollTable>
                <Pagination
                  page={page}
                  totalPages={totalPages}
                  totalCount={totalCount}
                  itemLabel="units"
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
