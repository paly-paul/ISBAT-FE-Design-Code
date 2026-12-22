'use client'
import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ScrollTable } from '@/components/ScrollTable'
import { SearchSelect } from '@/components/SearchSelect'
import { MultiSelect } from '@/components/MultiSelect'
import { FilterPanel } from '@/components/FilterPanel'
import { ReportExportControls } from '@/components/finance/ReportExportControls'
import { codeName } from '@/lib/codeName'
import { AuthError } from '@/lib/api/client'
import {
  INVENTORY_TERMS,
  type CourseUnitInventoryFilterOptions,
  type CourseUnitInventoryFilters,
  type CourseUnitInventoryRow,
  exportCourseUnitInventoryReport,
  getCourseUnitInventoryPreview,
} from '@/lib/api/academic/courseUnitInventoryReport'
import { fmtReportCount, reportChipValue, reportErrorMessage } from '@/lib/reportFormat'

// Course Unit Inventory Report — erp-docs/pages/academic/course-unit-inventory-report-page.md.
// Required Term filter (always the current intake), plus optional multi-select
// Programme, Semester and Lecturer filters populated from preview filterOptions
// after the term has been processed once → Export to Excel reuses the saved filters.

const TERM_OPTIONS = INVENTORY_TERMS.map(t => ({ value: String(t.value), label: t.label }))
const ELECTIVE_NOTE = 'For elective units, the count is all students allowed to take the unit, not those who chose it.'

function lecturerNames(r: CourseUnitInventoryRow) {
  return r.lecturers.map(l => l.name ?? '—').join(', ')
}

export default function CourseUnitInventoryReportPage() {
  const [term, setTerm] = useState('')
  const [programGuids, setProgramGuids] = useState<string[]>([])
  const [semesterGuids, setSemesterGuids] = useState<string[]>([])
  const [lecturerGuids, setLecturerGuids] = useState<string[]>([])
  const [filtersOpen, setFiltersOpen] = useState(true)

  // Saved copy of filters + display chips from the last Process; Export and
  // Showing bar reuse them verbatim even if the user edits/resets the form.
  const [saved, setSaved] = useState<CourseUnitInventoryFilters | null>(null)
  const [savedChips, setSavedChips] = useState<{ label: string; value: string }[]>([])
  const [runId, setRunId] = useState(0)

  const preview = useQuery({
    queryKey: ['academic', 'course-unit-inventory-report', runId, saved],
    queryFn: () => getCourseUnitInventoryPreview(saved as CourseUnitInventoryFilters),
    enabled: saved !== null,
    gcTime: 0,
  })

  const data = preview.data
  const processing = preview.isFetching
  const errorCode = preview.error instanceof AuthError ? preview.error.code : undefined
  const isEmpty = !!data && data.rows.length === 0
  const termLabel = (n: number) => INVENTORY_TERMS.find(t => t.value === n)?.label ?? `Term ${n}`

  const activeFilterOptions: CourseUnitInventoryFilterOptions | null =
    term && data?.term === Number(term) ? (data.filterOptions ?? null) : null

  const optionalEnabled = !!activeFilterOptions && !processing

  const programOptions = useMemo(
    () => (activeFilterOptions?.programs ?? []).map(p => ({ value: p.programGuid, label: codeName(p.programCode, p.programName) })),
    [activeFilterOptions],
  )
  const semesterOptions = useMemo(
    () => [...(activeFilterOptions?.semesters ?? [])]
      .sort((a, b) => a.semCode - b.semCode || a.programCode.localeCompare(b.programCode))
      .map(s => ({ value: s.semesterGuid, label: `${s.semesterName} (${s.programCode})` })),
    [activeFilterOptions],
  )
  const lecturerOptions = useMemo(
    () => (activeFilterOptions?.lecturers ?? []).map(l => ({ value: l.employeeGuid, label: l.name ?? '—' })),
    [activeFilterOptions],
  )

  function clearOptionalFilters() {
    setProgramGuids([])
    setSemesterGuids([])
    setLecturerGuids([])
  }

  function handleTermChange(nextTerm: string) {
    if (nextTerm !== term) {
      setTerm(nextTerm)
      clearOptionalFilters()
    }
  }

  function handleReset() {
    setTerm('')
    clearOptionalFilters()
  }

  function handleProcess() {
    if (!term) return
    const nextSaved: CourseUnitInventoryFilters = {
      term: Number(term),
      programGuids: programGuids.length ? [...programGuids] : undefined,
      semesterGuids: semesterGuids.length ? [...semesterGuids] : undefined,
      lecturerGuids: lecturerGuids.length ? [...lecturerGuids] : undefined,
    }
    const chips: { label: string; value: string }[] = [{ label: 'Term', value: termLabel(nextSaved.term) }]
    if (nextSaved.programGuids?.length) chips.push({ label: 'Programme', value: reportChipValue(programOptions, nextSaved.programGuids, 'selected') })
    if (nextSaved.semesterGuids?.length) chips.push({ label: 'Semester', value: reportChipValue(semesterOptions, nextSaved.semesterGuids, 'selected') })
    if (nextSaved.lecturerGuids?.length) chips.push({ label: 'Lecturer', value: reportChipValue(lecturerOptions, nextSaved.lecturerGuids, 'selected') })
    setSaved(nextSaved)
    setSavedChips(chips)
    setRunId(r => r + 1)
    setFiltersOpen(false)
  }

  return (
    <div className="page active">
      <div className="pg-hdr">
        <div>
          <div className="pg-title">Course Unit Inventory Report</div>
          <div className="pg-sub">Every course unit running in a term of the current intake, with its lecturers and eligible students</div>
        </div>
      </div>

      <FilterPanel
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        activeCount={savedChips.length}
        leading={saved ? (
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-g500" style={{ fontSize: 'var(--fs-sm)', fontWeight: 600 }}>Showing</span>
            <div className="rpt-recap" style={{ flex: 1 }}>
              {savedChips.map(c => (
                <span key={c.label} className="rpt-chip"><span className="rpt-chip-lbl">{c.label}</span>{c.value}</span>
              ))}
            </div>
          </div>
        ) : (
          <span className="text-g400" style={{ fontSize: 'var(--fs-sm)' }}>Choose a term in Filters, then Process</span>
        )}
        footer={<>
          <span className="text-g400 mr-auto" style={{ fontSize: 'var(--fs-sm)' }}>
            Term is required. Programme, Semester and Lecturer load after Process.
          </span>
          <button type="button" className="btn btn-neu btn-sm" onClick={handleReset} disabled={processing}>Reset</button>
          <button type="button" className="btn btn-primary btn-sm" onClick={handleProcess} disabled={!term || processing} aria-busy={processing}>
            <i className={`lni ${processing ? 'lni-spinner-arrow spin' : 'lni-play'}`} aria-hidden="true" /> {processing ? 'Processing…' : 'Process'}
          </button>
        </>}
      >
        <div className="rpt-filter-grid" id="rpt-filters">
          <div className="fg m-0">
            <label className="lbl">Term <span className="req">*</span></label>
            <SearchSelect placeholder="Select term" options={TERM_OPTIONS} value={term} onChange={handleTermChange} />
          </div>
          <div className="fg m-0">
            <label className="lbl">Programme</label>
            <MultiSelect
              placeholder={optionalEnabled ? 'All programmes' : 'Process a term first'}
              options={programOptions}
              value={programGuids}
              onChange={setProgramGuids}
              disabled={!optionalEnabled}
            />
          </div>
          <div className="fg m-0">
            <label className="lbl">Semester</label>
            <MultiSelect
              placeholder={optionalEnabled ? 'All semesters' : 'Process a term first'}
              options={semesterOptions}
              value={semesterGuids}
              onChange={setSemesterGuids}
              disabled={!optionalEnabled}
            />
          </div>
          <div className="fg m-0">
            <label className="lbl">Lecturer</label>
            <MultiSelect
              placeholder={optionalEnabled ? 'All lecturers' : 'Process a term first'}
              options={lecturerOptions}
              value={lecturerGuids}
              onChange={setLecturerGuids}
              disabled={!optionalEnabled}
            />
          </div>
        </div>
      </FilterPanel>

      <div className="card">
        {saved == null ? (
          <div className="rpt-empty">
            <i className="lni lni-bar-chart" aria-hidden="true" />
            <div className="rpt-empty-title">Choose a term, then Process</div>
          </div>
        ) : preview.isError ? (
          <div className="rpt-empty">
            <i className="lni lni-warning" aria-hidden="true" style={{ color: 'var(--red)' }} />
            <div className="rpt-empty-title">Couldn’t load the report</div>
            <div style={{ fontSize: 13, marginBottom: errorCode === 'students_unavailable' ? 14 : 0 }}>
              {errorCode === 'not_found'
                ? 'No current academic intake is set.'
                : reportErrorMessage(preview.error, 'Something went wrong. Please try again.')}
            </div>
            {errorCode === 'students_unavailable' && (
              <button className="btn btn-neu btn-sm" onClick={() => preview.refetch()} disabled={processing}>
                <i className={`lni ${processing ? 'lni-spinner-arrow spin' : 'lni-reload'}`} aria-hidden="true" /> Retry
              </button>
            )}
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
                <strong>{data.intakeName}</strong> · {termLabel(data.term)}
              </div>
              {!isEmpty && (
                <ReportExportControls
                  resetKey={runId}
                  mockFileName="Course_Unit_Inventory_Report.xlsx"
                  hideWithoutPermission
                  startExport={() => exportCourseUnitInventoryReport(saved)}
                />
              )}
            </div>
            <p className="text-g500" style={{ fontSize: 'var(--fs-sm)', margin: '0 0 12px' }}>{ELECTIVE_NOTE}</p>

            {isEmpty ? (
              <div className="rpt-empty">
                <i className="lni lni-search-alt" aria-hidden="true" />
                <div className="rpt-empty-title">No course units are running in this term</div>
              </div>
            ) : (
              <ScrollTable key={runId} className="rpt-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Unit Code</th><th>Unit Name</th><th>Programme</th><th>Semester</th>
                      <th>Category</th><th>Unit Type</th><th>Lecturer</th><th className="num">Eligible Students</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.rows.map((r, i) => (
                      <tr key={`${r.unitGuid}-${r.programGuid}-${r.semesterGuid}-${r.unitCategoryGuid}-${r.unitTypeGuid}-${i}`}>
                        <td className="rpt-mono">{r.unitCode}</td>
                        <td>{r.unitName}</td>
                        <td title={r.programName}>{r.programCode}</td>
                        <td>{r.semesterName}</td>
                        <td>{r.unitCategoryName}</td>
                        <td>{r.unitTypeName}</td>
                        <td>{r.lecturers.length ? lecturerNames(r) : '—'}</td>
                        <td className="num">{fmtReportCount(r.eligibleStudents)}</td>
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
