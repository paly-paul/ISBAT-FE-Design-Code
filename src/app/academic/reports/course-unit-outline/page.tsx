'use client'

import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { FilterPanel } from '@/components/FilterPanel'
import { ReportExportControls } from '@/components/finance/ReportExportControls'
import { ScrollTable } from '@/components/ScrollTable'
import { SearchSelect } from '@/components/SearchSelect'
import { usePagePermissions } from '@/hooks/users/usePagePermissions'
import {
  exportCourseUnitOutlineReport,
  getCourseUnitOutlinePreview,
  getOutlineCourseUnits,
} from '@/lib/api/academic/courseUnitOutlineReport'
import { reportErrorMessage } from '@/lib/reportFormat'

// Course Unit Outline — erp-docs/pages/academic/course-unit-outline-page.md.
// Course Unit * → Process → the whole outline in one call → Excel export.
// The server decides which units the user sees. Term is display only.

const NO_UNITS = 'No course units are assigned to you in the current intake.'

export default function CourseUnitOutlineReportPage() {
  const permissions = usePagePermissions()
  const unitsQuery = useQuery({
    queryKey: ['academic', 'course-unit-outline-report', 'course-units'],
    queryFn: getOutlineCourseUnits,
  })
  const unitOptions = useMemo(
    () => (unitsQuery.data ?? []).map(u => ({ value: u.courseUnitGuid, label: `${u.unitName ?? ''} (${u.unitCode ?? ''})` })),
    [unitsQuery.data],
  )
  const noUnits = unitsQuery.data?.length === 0

  const [filtersOpen, setFiltersOpen] = useState(true)
  const [courseUnitGuid, setCourseUnitGuid] = useState('')
  // The unit of the report on screen, set on Process; the export uses it.
  const [savedGuid, setSavedGuid] = useState('')
  const [runId, setRunId] = useState(0)

  function handleProcess() {
    if (!courseUnitGuid) return
    setSavedGuid(courseUnitGuid)
    setRunId(r => r + 1)
    setFiltersOpen(false)
  }

  function handleReset() {
    setCourseUnitGuid('')
    setSavedGuid('')
    setFiltersOpen(true)
  }

  const preview = useQuery({
    queryKey: ['academic', 'course-unit-outline-report', 'preview', savedGuid, runId],
    queryFn: () => getCourseUnitOutlinePreview(savedGuid),
    enabled: !!savedGuid,
    gcTime: 0,
  })
  const data = preview.data

  return (
    <div className="page active" id="page-course-unit-outline-report">
      <div className="pg-hdr">
        <div>
          <h1 className="pg-title">Course Unit Outline</h1>
          <p className="pg-sub">Chapters and topics of a course unit, with its approval status, term and faculty</p>
        </div>
      </div>

      <FilterPanel
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        activeCount={savedGuid ? 1 : 0}
        leading={savedGuid ? (
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-g500" style={{ fontSize: 'var(--fs-sm)', fontWeight: 600 }}>Showing</span>
            <div className="rpt-recap" style={{ flex: 1 }}>
              <span className="rpt-chip"><span className="rpt-chip-lbl">Course Unit</span>{unitOptions.find(o => o.value === savedGuid)?.label ?? 'Selected'}</span>
            </div>
          </div>
        ) : (
          <span className="text-g400" style={{ fontSize: 'var(--fs-sm)' }}>Select Course Unit in Filters, then click Process</span>
        )}
        footer={<>
          <span className="text-g400 mr-auto" style={{ fontSize: 'var(--fs-sm)' }}>Course Unit is required.</span>
          <button type="button" className="btn btn-neu btn-sm" onClick={handleReset} disabled={preview.isFetching}>Reset</button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={handleProcess}
            disabled={!courseUnitGuid || preview.isFetching}
            aria-busy={preview.isFetching}
          >
            <i className={`lni ${preview.isFetching ? 'lni-spinner-arrow spin' : 'lni-play'}`} aria-hidden="true" /> {preview.isFetching ? 'Processing…' : 'Process'}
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
              isLoading={unitsQuery.isLoading}
            />
            {unitsQuery.isError && (
              <span role="alert" style={{ color: 'var(--red)', fontSize: 'var(--fs-sm)' }}>
                {reportErrorMessage(unitsQuery.error, 'Could not load the course units.')}
              </span>
            )}
          </div>
        </div>
      </FilterPanel>

      <div className="card">
        {!savedGuid ? (
          <div className="rpt-empty">
            <i className="lni lni-library" aria-hidden="true" />
            <div className="rpt-empty-title">{noUnits ? NO_UNITS : 'Select Course Unit, then click Process'}</div>
          </div>
        ) : preview.isError ? (
          <div className="rpt-empty" role="alert">
            <i className="lni lni-warning" aria-hidden="true" style={{ color: 'var(--red)' }} />
            <div className="rpt-empty-title">{reportErrorMessage(preview.error, 'Could not load the report.')}</div>
          </div>
        ) : !data ? (
          <div className="rpt-empty">
            <i className="lni lni-spinner-arrow spin" aria-hidden="true" />
            <div className="rpt-empty-title">Loading the outline…</div>
          </div>
        ) : (
          <>
            <div className="rpt-results-hdr">
              <div className="rpt-count">
                <strong>{data.unitName} ({data.unitCode})</strong>{data.intakeName && <> · {data.intakeName}</>}
              </div>
              {data.hasOutline ? (
                <ReportExportControls
                  hideWithoutPermission
                  resetKey={runId}
                  mockFileName="Course_Unit_Outline.xlsx"
                  startExport={() => exportCourseUnitOutlineReport(savedGuid)}
                />
              ) : permissions.export && (
                <button type="button" className="btn btn-primary btn-sm" disabled title="This course unit has no outline to export">
                  <i className="lni lni-download" aria-hidden="true" /> Export to Excel
                </button>
              )}
            </div>

            <div className="rpt-summary" style={{ marginTop: 0, marginBottom: 12 }}>
              {[
                ['Chapters', data.chapterCount],
                ['Status', data.approvalStatus || '—'],
                ['Term', data.term || '—'],
                ['Faculty', data.facultyText || '—'],
              ].map(([label, value]) => (
                <div key={label} className="rpt-count">{label} <strong>{value}</strong></div>
              ))}
            </div>

            {!data.hasOutline ? (
              <div className="rpt-empty">
                <i className="lni lni-inbox" aria-hidden="true" />
                <div className="rpt-empty-title">{data.message}</div>
              </div>
            ) : (
              <ScrollTable key={runId} className="rpt-scroll">
                <table>
                  <thead>
                    <tr>
                      <th style={{ width: 64 }}>Sl No</th>
                      <th className="num">Chapter</th>
                      <th>Chapter Name</th>
                      <th>Code</th>
                      <th>Description</th>
                      <th className="num">Study Sequence</th>
                      <th className="num">No. of Classes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.rows.map(r => (
                      <tr key={r.serialNumber}>
                        <td className="text-g400">{r.serialNumber}</td>
                        <td className="num">{r.chapter}</td>
                        <td>{r.chapterName}</td>
                        <td className="rpt-mono" style={{ whiteSpace: 'nowrap' }}>{r.code}</td>
                        <td style={{ minWidth: 280, whiteSpace: 'normal' }}>{r.description}</td>
                        <td className="num">{r.studySequence}</td>
                        <td className="num">{r.numberOfClasses}</td>
                      </tr>
                    ))}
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
