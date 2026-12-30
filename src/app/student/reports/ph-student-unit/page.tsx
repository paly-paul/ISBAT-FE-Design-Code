'use client'

import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { EmptyState, TableErrorState } from '@/components/EmptyState'
import { FilterPanel } from '@/components/FilterPanel'
import { ReportExportControls } from '@/components/finance/ReportExportControls'
import { Pagination } from '@/components/Pagination'
import { ScrollTable } from '@/components/ScrollTable'
import { SearchSelect } from '@/components/SearchSelect'
import { TableLoadingState } from '@/components/TableLoadingState'
import { useMyProfile } from '@/hooks/users/useMyProfile'
import {
  exportPhStudentUnitReport,
  getPhCourseUnits,
  getPhStudentUnitStudents,
  PH_STUDENT_UNIT_PAGE_SIZE,
} from '@/lib/api/student/phStudentUnitReport'
import { fmtReportCount, reportErrorMessage } from '@/lib/reportFormat'

// PH Student Unit Report (RPT-072) — erp-docs/pages/students/ph-student-unit-report-page.md.
// The signed-in Programme Head picks one of their course units → Search →
// every student in their batches with that unit, whatever their status.

const STATUS_BADGE: Record<string, string> = {
  'Registered': 'badge-green', 'Yet to Register': 'badge-amber', 'Yet to Clear': 'badge-blue',
  'DropOut': 'badge-grey', 'Drop Out': 'badge-grey', 'Passout': 'badge-grey',
}

export default function PhStudentUnitReportPage() {
  // From the profile rather than the stored login identity, which can hold a
  // user guid instead of the employee one.
  const profileQuery = useMyProfile()
  const phGuid = profileQuery.data?.employeeGuid ?? ''

  const unitsQuery = useQuery({
    queryKey: ['students', 'ph-student-unit-report', 'course-units', phGuid],
    queryFn: () => getPhCourseUnits(phGuid),
    enabled: !!phGuid,
  })
  const unitOptions = useMemo(
    () => (unitsQuery.data ?? []).map(u => ({ value: u.courseUnitGuid, label: u.displayName || u.courseUnitCode || '—' })),
    [unitsQuery.data],
  )
  const unitsError = profileQuery.error ?? unitsQuery.error
  const noUnits = unitsQuery.data?.length === 0

  const [filtersOpen, setFiltersOpen] = useState(true)
  const [courseUnitGuid, setCourseUnitGuid] = useState('')
  // The unit the grid and the export use, set on Search.
  const [saved, setSaved] = useState<{ courseUnitGuid: string; label: string } | null>(null)
  const [page, setPage] = useState(1)
  const [runId, setRunId] = useState(0)

  function handleSearch() {
    if (!courseUnitGuid) return
    setSaved({ courseUnitGuid, label: unitOptions.find(o => o.value === courseUnitGuid)?.label ?? '' })
    setPage(1)
    setRunId(r => r + 1)
    setFiltersOpen(false)
  }

  function handleReset() {
    setCourseUnitGuid('')
    setSaved(null)
    setPage(1)
    setFiltersOpen(true)
  }

  const students = useQuery({
    queryKey: ['students', 'ph-student-unit-report', 'students', phGuid, saved?.courseUnitGuid, runId, page],
    queryFn: () => getPhStudentUnitStudents(phGuid, saved!.courseUnitGuid, page),
    enabled: !!phGuid && !!saved,
    // Keep the rows while paging, but never another unit's.
    placeholderData: (prev, prevQuery) => (prevQuery?.queryKey[4] === saved?.courseUnitGuid ? prev : undefined),
    gcTime: 0,
  })

  const items = students.data?.items ?? []
  const totalCount = students.data?.totalCount ?? 0
  const totalPages = Math.max(1, Math.ceil(totalCount / PH_STUDENT_UNIT_PAGE_SIZE))
  const isPaging = students.isFetching && !students.isLoading

  return (
    <div className="page active" id="page-ph-student-unit-report">
      <div className="pg-hdr">
        <div>
          <h1 className="pg-title">PH Student Unit Report</h1>
          <p className="pg-sub">Students in your batches who take the selected course unit in the current intake</p>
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
              <span className="rpt-chip"><span className="rpt-chip-lbl">Course Unit</span>{saved.label || 'Selected'}</span>
            </div>
          </div>
        ) : (
          <span className="text-g400" style={{ fontSize: 'var(--fs-sm)' }}>Select Course Unit in Filters, then click Search</span>
        )}
        footer={<>
          <span className="text-g400 mr-auto" style={{ fontSize: 'var(--fs-sm)' }}>Course Unit is required.</span>
          <button type="button" className="btn btn-neu btn-sm" onClick={handleReset}>Reset</button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={handleSearch}
            disabled={!courseUnitGuid || students.isFetching}
            aria-busy={students.isFetching}
          >
            <i className={`lni ${students.isFetching ? 'lni-spinner-arrow spin' : 'lni-search-alt'}`} aria-hidden="true" /> {students.isFetching ? 'Loading…' : 'Search'}
          </button>
        </>}
      >
        <div className="rpt-filter-grid">
          <div className="fg m-0 span2">
            <label className="lbl">Course Unit <span className="req">*</span></label>
            <SearchSelect
              placeholder={noUnits ? 'No course units' : 'Select Course Unit'}
              options={unitOptions}
              value={courseUnitGuid}
              onChange={setCourseUnitGuid}
              disabled={noUnits}
              isLoading={profileQuery.isLoading || unitsQuery.isLoading}
            />
            {unitsError && (
              <span style={{ color: 'var(--red)', fontSize: 'var(--fs-sm)' }}>
                {reportErrorMessage(unitsError, 'Could not load your course units.')}
              </span>
            )}
          </div>
        </div>
      </FilterPanel>

      <div className="card">
        {!saved ? (
          <div className="rpt-empty">
            <i className="lni lni-users" aria-hidden="true" />
            <div className="rpt-empty-title">
              {noUnits ? 'You have no batches in the current intake' : 'Select Course Unit, then click Search'}
            </div>
          </div>
        ) : (
          <>
            <div className="rpt-results-hdr flex-wrap gap-3">
              <div className="rpt-count">
                {students.data && <><strong>{fmtReportCount(totalCount)}</strong> {totalCount === 1 ? 'student' : 'students'} · </>}{saved.label}
              </div>
              {totalCount > 0 && (
                <ReportExportControls
                  resetKey={runId}
                  mockFileName="PH_Student_Unit_Report.xlsx"
                  startExport={() => exportPhStudentUnitReport(phGuid, saved.courseUnitGuid)}
                />
              )}
            </div>

            <div className={`tbl-refetch-wrap${isPaging ? ' is-refetching' : ''}`} aria-busy={isPaging}>
              <ScrollTable className="rpt-scroll">
                <table>
                  <thead>
                    <tr>
                      <th style={{ width: 70 }}>Sl No</th>
                      <th>Student Number</th>
                      <th>Student Name</th>
                      <th>Status</th>
                      <th>Phone</th>
                      <th>Email</th>
                      <th>Learning Mode</th>
                    </tr>
                  </thead>
                  <tbody>
                    {students.isLoading ? (
                      <TableLoadingState colSpan={7} />
                    ) : students.isError ? (
                      <TableErrorState
                        colSpan={7}
                        title={reportErrorMessage(students.error, 'Could not load the students.')}
                        onRetry={() => { void students.refetch() }}
                      />
                    ) : items.length === 0 ? (
                      <EmptyState colSpan={7} title="No students found" subtitle="No students in your batches take this course unit." />
                    ) : (
                      items.map((r, i) => (
                        <tr key={r.studentGuid}>
                          <td className="text-g400">{(page - 1) * PH_STUDENT_UNIT_PAGE_SIZE + i + 1}</td>
                          <td className="rpt-mono">{r.studentNum || '—'}</td>
                          <td style={{ fontWeight: 600 }}>{r.studentName || '—'}</td>
                          <td>{r.regStatus ? <span className={`badge ${STATUS_BADGE[r.regStatus] ?? 'badge-blue'}`}>{r.regStatus}</span> : '—'}</td>
                          <td className="rpt-mono">{r.phone || '—'}</td>
                          <td>{r.email || '—'}</td>
                          <td>{r.learningMode || '—'}</td>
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
