'use client'

import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AuthError } from '@/lib/api/client'
import { EmptyState, TableErrorState } from '@/components/EmptyState'
import { FilterPanel } from '@/components/FilterPanel'
import { ReportExportControls } from '@/components/finance/ReportExportControls'
import { Pagination } from '@/components/Pagination'
import { ScrollTable } from '@/components/ScrollTable'
import { SearchSelect } from '@/components/SearchSelect'
import { TableLoadingState } from '@/components/TableLoadingState'
import { useCampusDropdown } from '@/hooks/config/useCampuses'
import {
  ASSESSMENT_ABSENTEE_CATEGORIES,
  ASSESSMENT_ABSENTEE_PAGE_SIZE,
  ASSESSMENT_ABSENTEE_TERMS,
  exportAssessmentAbsenteeReport,
  getAssessmentAbsenteePreview,
  type AssessmentAbsenteeFilters,
  type AssessmentAbsenteeRow,
} from '@/lib/api/assessment/assessmentAbsenteeReport'
import { fmtReportCount, reportErrorMessage } from '@/lib/reportFormat'

const CATEGORY_OPTIONS = ASSESSMENT_ABSENTEE_CATEGORIES.map(c => ({ value: String(c.value), label: c.label }))
const TERM_OPTIONS = ASSESSMENT_ABSENTEE_TERMS.map(t => ({ value: String(t.value), label: t.label }))

function friendlyError(err: unknown, fallback: string): string {
  if (err instanceof AuthError && (err.code === 'forbidden' || err.status === 403)) {
    return 'Access denied'
  }
  const msg = reportErrorMessage(err, fallback)
  return msg === 'unknown' ? fallback : msg
}

/**
 * RPT-025 — Assessment Absentee Report (/assessment/reports/assessment-absentee).
 * Lists students of the current intake who missed Class Test or Course Work 1.
 */
export default function AssessmentAbsenteeReportPage() {
  const campusesQuery = useCampusDropdown()
  const campusOptions = useMemo(
    () => [
      { value: '', label: 'All campuses' },
      ...(campusesQuery.data ?? []).map(c => ({ value: c.campusGuid, label: c.campusName })),
    ],
    [campusesQuery.data],
  )

  const [category, setCategory] = useState('')
  const [campusGuid, setCampusGuid] = useState('')
  const [term, setTerm] = useState('0')
  const [filtersOpen, setFiltersOpen] = useState(true)

  const [saved, setSaved] = useState<AssessmentAbsenteeFilters | null>(null)
  const [savedLabels, setSavedLabels] = useState<{ category: string; campus: string; term: string } | null>(null)
  const [page, setPage] = useState(1)
  const [runId, setRunId] = useState(0)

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
      campus: campusGuid ? (campusOptions.find(o => o.value === campusGuid)?.label ?? 'Selected campus') : 'All campuses',
      term: TERM_OPTIONS.find(o => o.value === String(parsedTerm))?.label ?? 'All terms',
    })
    setPage(1)
    setRunId(r => r + 1)
    setFiltersOpen(false)
  }

  function handleReset() {
    setCategory('')
    setCampusGuid('')
    setTerm('0')
    setSaved(null)
    setSavedLabels(null)
    setPage(1)
  }

  const preview = useQuery({
    queryKey: ['assessment', 'assessment-absentee-report', runId, saved, page],
    queryFn: () => getAssessmentAbsenteePreview(saved as AssessmentAbsenteeFilters, page, ASSESSMENT_ABSENTEE_PAGE_SIZE),
    enabled: !!saved,
    placeholderData: (prev, prevQuery) => {
      const prevRunId = (prevQuery?.queryKey as unknown[] | undefined)?.[2]
      return prevRunId === runId ? prev : undefined
    },
  })

  const items: AssessmentAbsenteeRow[] = preview.data?.items ?? []
  const totalCount = preview.data?.totalCount ?? 0
  const totalPages = Math.max(1, Math.ceil(totalCount / ASSESSMENT_ABSENTEE_PAGE_SIZE))
  const isInitialLoading = preview.isLoading
  const isPaging = preview.isFetching && !preview.isLoading
  const isForbidden = preview.error instanceof AuthError && (preview.error.code === 'forbidden' || preview.error.status === 403)
  const hasRows = items.length > 0

  const recap = savedLabels ? [
    { label: 'Assessment Type', value: savedLabels.category },
    { label: 'Campus', value: savedLabels.campus },
    { label: 'Term', value: savedLabels.term },
  ] : []

  return (
    <div className="page active" id="page-assessment-absentee-report">
      <div className="pg-hdr">
        <div>
          <h1 className="pg-title">Assessment Absentee Report</h1>
          <p className="pg-sub">Students of the current intake who have not completed Class Test or Course Work 1</p>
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
          <span className="text-g400" style={{ fontSize: 'var(--fs-sm)' }}>Select Assessment Type in Filters, then Process</span>
        )}
        footer={(
          <>
            <span className="text-g400 mr-auto" style={{ fontSize: 'var(--fs-sm)' }}>
              Assessment Type is required. Current intake only.
            </span>
            <button type="button" className="btn btn-neu btn-sm" onClick={handleReset}>Reset</button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={handleProcess}
              disabled={!category || preview.isFetching}
              aria-busy={preview.isFetching}
            >
              <i className={`lni ${preview.isFetching ? 'lni-spinner-arrow spin' : 'lni-play'}`} aria-hidden="true" /> {preview.isFetching ? 'Loading…' : 'Process'}
            </button>
          </>
        )}
      >
        <div className="rpt-filter-grid">
          <div className="fg m-0 span2">
            <label className="lbl">Assessment Type <span className="req">*</span></label>
            <SearchSelect
              placeholder="Select assessment type…"
              options={CATEGORY_OPTIONS}
              value={category}
              onChange={setCategory}
              disabled={preview.isFetching}
            />
          </div>
          <div className="fg m-0">
            <label className="lbl">Campus</label>
            <SearchSelect
              placeholder="All campuses"
              options={campusOptions}
              value={campusGuid}
              onChange={setCampusGuid}
              disabled={preview.isFetching}
              isLoading={campusesQuery.isLoading}
            />
          </div>
          <div className="fg m-0">
            <label className="lbl">Term</label>
            <SearchSelect
              placeholder="All terms"
              options={TERM_OPTIONS}
              value={term}
              onChange={setTerm}
              disabled={preview.isFetching}
            />
          </div>
        </div>
      </FilterPanel>

      <div className="card">
        {!saved ? (
          <div className="rpt-empty">
            <i className="lni lni-users" aria-hidden="true" />
            <div className="rpt-empty-title">Choose Assessment Type, then Process</div>
            <div style={{ fontSize: 13 }}>Absentee students for the current intake will appear here with contact details.</div>
          </div>
        ) : (
          <>
            <div className="rpt-results-hdr">
              <div className="rpt-count">
                <strong>{fmtReportCount(totalCount)}</strong> {totalCount === 1 ? 'record' : 'records'}
              </div>
              {hasRows && (
                <ReportExportControls
                  hideWithoutPermission
                  resetKey={runId}
                  mockFileName="Assessment_Absentee_Report.xlsx"
                  startExport={() => exportAssessmentAbsenteeReport(saved)}
                />
              )}
            </div>

            <div className={`tbl-refetch-wrap${isPaging ? ' is-refetching' : ''}`} aria-busy={isPaging}>
              <ScrollTable className="rpt-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Sl No</th>
                      <th>Student Number</th>
                      <th>Student Name</th>
                      <th>Programme</th>
                      <th>Semester</th>
                      <th>Course Unit Code</th>
                      <th>Course Unit Name</th>
                      <th>Phone</th>
                      <th>Email</th>
                    </tr>
                  </thead>
                  <tbody>
                    {isInitialLoading ? (
                      <TableLoadingState colSpan={9} />
                    ) : preview.isError ? (
                      <TableErrorState
                        colSpan={9}
                        title={friendlyError(preview.error, 'Could not load the Assessment Absentee Report.')}
                        onRetry={isForbidden ? undefined : () => { void preview.refetch() }}
                      />
                    ) : items.length === 0 ? (
                      <EmptyState
                        colSpan={9}
                        title="No absentee records found"
                        subtitle="No students match the selected filters for the current intake."
                        hasFilters
                        onClearFilters={handleReset}
                      />
                    ) : (
                      items.map((r, i) => (
                        <tr key={`${r.studentGuid}-${r.courseUnitGuid}-${i}`}>
                          <td className="text-g400">{(page - 1) * ASSESSMENT_ABSENTEE_PAGE_SIZE + i + 1}</td>
                          <td className="rpt-mono" style={{ whiteSpace: 'nowrap' }}>{r.studentNumber || '—'}</td>
                          <td style={{ fontWeight: 600 }}>{r.studentName || '—'}</td>
                          <td>{r.programmeCode || '—'}</td>
                          <td>{r.semesterCode ?? '—'}</td>
                          <td className="rpt-mono">{r.unitCode || '—'}</td>
                          <td>{r.unitName || '—'}</td>
                          <td className="rpt-mono" style={{ whiteSpace: 'nowrap' }}>{r.phone || '—'}</td>
                          <td>{r.email || '—'}</td>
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
                itemLabel="records"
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
