'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { FilterPanel } from '@/components/FilterPanel'
import { ScrollTable } from '@/components/ScrollTable'
import { MultiSelect } from '@/components/MultiSelect'
import { Toast } from '@/components/Toast'
import { ReportExportControls } from '@/components/finance/ReportExportControls'
import { getProgramLevelsDropdown } from '@/lib/api/academic/programLevel'
import { exportRepetitionMatrixReport, getRepetitionMatrixPreview } from '@/lib/api/academic/courseUnitRepetitionMatrixReport'
import { fmtReportCount, reportErrorMessage } from '@/lib/reportFormat'

// Course Unit Repetition Matrix — erp-docs/pages/academic/course-unit-repetition-matrix-page.md.
// Optional multi-select Programme Level filter; loads on open and re-fetches
// when Programme Level changes. Refresh clears the filter and loads every level again,
// keeping the table on screen until the new data arrives.
// Unit columns come from data.maxUnitCount, never a fixed number.

export default function CourseUnitRepetitionMatrixPage() {
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [runId, setRunId] = useState(0)
  const [programLevelGuids, setProgramLevelGuids] = useState<string[]>([])
  const [toast, setToast] = useState<{ msg: string; type: string } | null>(null)
  function showToast(msg: string, type = '') { setToast({ msg, type }); setTimeout(() => setToast(null), 3500) }

  const levelsQuery = useQuery({
    queryKey: ['academic', 'program-levels', 'dropdown'],
    queryFn: () => getProgramLevelsDropdown(),
    staleTime: Infinity,
    gcTime: Infinity,
  })
  const levelOptions = useMemo(
    () => (levelsQuery.data ?? []).map(l => ({ value: l.guid, label: l.name })),
    [levelsQuery.data],
  )

  const preview = useQuery({
    queryKey: ['academic', 'course-unit-repetition-matrix-report', runId, programLevelGuids],
    queryFn: () => getRepetitionMatrixPreview(programLevelGuids),
    // Only a Refresh keeps the old table; a filter change shows the loading state.
    placeholderData: (prev, prevQuery) => (prevQuery?.queryKey[2] !== runId ? prev : undefined),
    gcTime: 0,
  })
  const data = preview.data
  const loading = preview.isFetching

  // Confirm a Refresh once its data has arrived.
  const refreshPending = useRef(false)
  useEffect(() => {
    if (!refreshPending.current || preview.isFetching) return
    refreshPending.current = false
    if (preview.isSuccess) showToast('Report refreshed', 'success')
  }, [preview.isFetching, preview.isSuccess, runId])

  function handleRefresh() {
    refreshPending.current = true
    setProgramLevelGuids([])
    setRunId(r => r + 1)
  }

  const isEmpty = !!data && data.rows.length === 0
  const unitCols = Array.from({ length: data?.maxUnitCount ?? 0 }, (_, i) => i)

  return (
    <div className="page active">
      <div className="pg-hdr">
        <div>
          <div className="pg-title">Course Unit Repetition Matrix</div>
          <div className="pg-sub">Every repetition tag with the course units that carry it</div>
        </div>
        <div>
          <button type="button" className="btn btn-neu btn-sm" onClick={handleRefresh} disabled={loading} aria-busy={loading}>
            <i className={`lni ${loading ? 'lni-spinner-arrow spin' : 'lni-reload'}`} aria-hidden="true" /> Refresh
          </button>
        </div>
      </div>

      <FilterPanel
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        activeCount={programLevelGuids.length > 0 ? 1 : 0}
        leading={programLevelGuids.length > 0 ? (
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-g500" style={{ fontSize: 'var(--fs-sm)', fontWeight: 600 }}>Showing</span>
            <div className="rpt-recap" style={{ flex: 1 }}>
              <span className="rpt-chip"><span className="rpt-chip-lbl">Programme Level</span>{programLevelGuids.length === 1 ? (levelOptions.find(o => o.value === programLevelGuids[0])?.label ?? '1 level') : `${programLevelGuids.length} levels`}</span>
            </div>
          </div>
        ) : (
          <span className="text-g400" style={{ fontSize: 'var(--fs-sm)' }}>All programme levels — open Filters to narrow</span>
        )}
        footer={<>
          <span className="text-g400 mr-auto" style={{ fontSize: 'var(--fs-sm)' }}>Optional — updates matrix automatically.</span>
          <button type="button" className="btn btn-neu btn-sm" onClick={() => setProgramLevelGuids([])} disabled={programLevelGuids.length === 0 || loading}>Reset</button>
        </>}
      >
        <div className="rpt-filter-grid">
          <div className="fg m-0">
            <label className="lbl">Programme Level</label>
            <MultiSelect
              placeholder="All programme levels"
              options={levelOptions}
              value={programLevelGuids}
              onChange={setProgramLevelGuids}
              isLoading={levelsQuery.isLoading}
            />
          </div>
        </div>
      </FilterPanel>

      <div className="card">
        {preview.isError ? (
          <div className="rpt-empty">
            <i className="lni lni-warning" aria-hidden="true" style={{ color: 'var(--red)' }} />
            <div className="rpt-empty-title">Couldn’t load the report</div>
            <div style={{ fontSize: 13 }}>{reportErrorMessage(preview.error, 'Something went wrong. Please try again.')}</div>
          </div>
        ) : !data ? (
          <div className="rpt-empty">
            <i className="lni lni-spinner-arrow spin" aria-hidden="true" />
            <div className="rpt-empty-title">Loading the matrix…</div>
          </div>
        ) : (
          <>
            <div className="rpt-results-hdr">
              <div className="rpt-count">
                <strong>{fmtReportCount(data.rows.length)}</strong> tags
              </div>
              {!isEmpty && (
                <ReportExportControls
                  resetKey={runId}
                  mockFileName="Course_Unit_Repetition_Matrix.xlsx"
                  hideWithoutPermission
                  startExport={() => exportRepetitionMatrixReport(programLevelGuids)}
                />
              )}
            </div>

            {isEmpty ? (
              <div className="rpt-empty">
                <i className="lni lni-search-alt" aria-hidden="true" />
                <div className="rpt-empty-title">No repetition tags found</div>
              </div>
            ) : (
              <div className={`tbl-refetch-wrap${preview.isPlaceholderData ? ' is-refetching' : ''}`} aria-busy={preview.isPlaceholderData}>
              <ScrollTable key={runId} className="rpt-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Tag Code</th><th>Tag Name</th><th>Programme Level</th>
                      {unitCols.map(i => <th key={i}>Unit {i + 1}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {data.rows.map((r, ri) => (
                      <tr key={`${r.tagCode}-${ri}`}>
                        <td className="rpt-mono">{r.tagCode}</td>
                        <td>{r.tagName}</td>
                        <td>{r.programLevelName}</td>
                        {unitCols.map(i => <td key={i} className="rpt-mono">{r.unitCodes[i] ?? ''}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ScrollTable>
              </div>
            )}
          </>
        )}
      </div>
      <Toast toast={toast} />
    </div>
  )
}
