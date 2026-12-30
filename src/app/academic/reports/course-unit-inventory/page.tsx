'use client'
import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Pagination } from '@/components/Pagination'
import { ScrollTable } from '@/components/ScrollTable'
import { SearchSelect } from '@/components/SearchSelect'
import { MultiSelect } from '@/components/MultiSelect'
import { FilterPanel } from '@/components/FilterPanel'
import { ReportExportControls } from '@/components/finance/ReportExportControls'
import { codeName } from '@/lib/codeName'
import { AuthError } from '@/lib/api/client'
import {
  COURSE_UNIT_INVENTORY_PAGE_SIZE,
  INVENTORY_TERMS,
  type CourseUnitInventoryFilterOptions,
  type CourseUnitInventoryFilters,
  type CourseUnitInventoryRow,
  exportCourseUnitInventoryReport,
  getCourseUnitInventoryPreview,
} from '@/lib/api/academic/courseUnitInventoryReport'
import { fmtReportCount, reportChipValue, reportErrorMessage } from '@/lib/reportFormat'

// Course Unit Inventory Report — erp-docs/pages/academic/course-unit-inventory-report-page.md.
// Required Term filter (always current intake): selecting a Term loads filterOptions
// for Programme, Semester and Lecturer without replacing the table; picking a Programme or
// Semester reloads them, narrowed by the backend; Process loads page 1
// (15 rows) with server-side Previous/Next button pagination; Export reuses saved filters.

const TERM_OPTIONS = INVENTORY_TERMS.map(t => ({ value: String(t.value), label: t.label }))
const ELECTIVE_NOTE = 'For elective units, the count is all students allowed to take the unit, not those who chose it.'

function friendlyError(err: unknown, fallback: string): string {
  if (err instanceof AuthError && (err.code === 'forbidden' || err.status === 403)) {
    return 'You do not have permission to view this report.'
  }
  const msg = reportErrorMessage(err, fallback)
  return msg === 'unknown' ? fallback : msg
}

const sameGuids = (a: string[] = [], b: string[] = []) => a.length === b.length && a.every(g => b.includes(g))

function lecturerNames(r: CourseUnitInventoryRow) {
  return r.lecturers.map(l => l.name ?? '—').join(', ')
}

export default function CourseUnitInventoryReportPage() {
  const [term, setTerm] = useState('')
  const [programGuids, setProgramGuids] = useState<string[]>([])
  const [semesterGuids, setSemesterGuids] = useState<string[]>([])
  const [lecturerGuids, setLecturerGuids] = useState<string[]>([])
  const [filtersOpen, setFiltersOpen] = useState(true)

  // Steps 2–3: selecting a Term loads the Programme/Semester/Lecturer options, and
  // changing Programme or Semester reloads them narrowed by the backend, without
  // changing the table. A lecturer narrows nothing, so it isn't in the key.
  const filterOptionsQuery = useQuery({
    queryKey: ['academic', 'course-unit-inventory-options', term, [...programGuids].sort(), [...semesterGuids].sort()],
    queryFn: () => getCourseUnitInventoryPreview({
      term: Number(term),
      programGuids: programGuids.length ? programGuids : undefined,
      semesterGuids: semesterGuids.length ? semesterGuids : undefined,
      lecturerGuids: lecturerGuids.length ? lecturerGuids : undefined,
    }),
    enabled: !!term,
    retry: false,
    staleTime: 5 * 60_000,
  })

  // Saved copy of filters + display chips from the last Process; Export, paging,
  // and Showing bar reuse them verbatim even if the user edits the form.
  const [saved, setSaved] = useState<CourseUnitInventoryFilters | null>(null)
  const [savedChips, setSavedChips] = useState<{ label: string; value: string }[]>([])
  const [page, setPage] = useState(1)
  const [runId, setRunId] = useState(0)

  const preview = useQuery({
    queryKey: ['academic', 'course-unit-inventory-report', runId, saved, page],
    queryFn: () => getCourseUnitInventoryPreview(saved as CourseUnitInventoryFilters, page, COURSE_UNIT_INVENTORY_PAGE_SIZE),
    enabled: saved !== null,
    placeholderData: (prev, prevQuery) => {
      const prevRunId = (prevQuery?.queryKey as unknown[] | undefined)?.[2]
      return prevRunId === runId ? prev : undefined
    },
    retry: false,
    gcTime: 0,
  })

  const data = preview.data
  const rows: CourseUnitInventoryRow[] = useMemo(() => data?.rows.items ?? [], [data])
  const totalCount = data?.rows.totalCount ?? 0
  const totalPages = Math.max(1, Math.ceil(totalCount / COURSE_UNIT_INVENTORY_PAGE_SIZE))
  const paging = preview.isFetching && preview.isPlaceholderData
  const processing = preview.isFetching && !preview.isPlaceholderData
  const isEmpty = !!data && totalCount === 0
  const errorCode = preview.error instanceof AuthError ? preview.error.code : undefined
  const termLabel = (n: number) => INVENTORY_TERMS.find(t => t.value === n)?.label ?? `Term ${n}`

  // Lists for the current selections: from the options call, or from the
  // processed report when it was run with the same selections.
  const processedMatches = !!data && !!saved && data.term === Number(term)
    && sameGuids(saved.programGuids, programGuids) && sameGuids(saved.semesterGuids, semesterGuids)
  const currentOptions: CourseUnitInventoryFilterOptions | null =
    (term ? filterOptionsQuery.data?.filterOptions ?? (processedMatches ? data.filterOptions : null) : null) ?? null

  // The term's last lists stay on screen while narrowed ones load.
  const [lastOptions, setLastOptions] = useState<{ term: string; options: CourseUnitInventoryFilterOptions } | null>(null)
  const activeFilterOptions = currentOptions ?? (term && lastOptions?.term === term ? lastOptions.options : null)

  // Drop selections that are no longer offered. A dropped semester triggers
  // another load, so lecturers are only checked once the semesters are settled.
  useEffect(() => {
    if (!currentOptions) return
    setLastOptions({ term, options: currentOptions })
    const semesters = new Set(currentOptions.semesters.map(s => s.semesterGuid))
    if (semesterGuids.some(g => !semesters.has(g))) {
      setSemesterGuids(semesterGuids.filter(g => semesters.has(g)))
      return
    }
    const lecturers = new Set(currentOptions.lecturers.map(l => l.employeeGuid))
    setLecturerGuids(prev => prev.every(g => lecturers.has(g)) ? prev : prev.filter(g => lecturers.has(g)))
  }, [currentOptions, semesterGuids, term])

  const optionalLoading = !!term && filterOptionsQuery.isFetching && !activeFilterOptions
  const optionalEnabled = !!activeFilterOptions && !processing
  const optionsError =
    term && filterOptionsQuery.isError && !currentOptions
      ? filterOptionsQuery.error instanceof AuthError && filterOptionsQuery.error.code === 'not_found'
        ? 'No current academic intake is set.'
        : friendlyError(filterOptionsQuery.error, 'Could not load filter options for this term.')
      : null

  const programOptions = useMemo(
    () => (activeFilterOptions?.programs ?? []).map(p => ({ value: p.programGuid, label: codeName(p.programCode, p.programName) })),
    [activeFilterOptions],
  )
  const semesterOptions = useMemo(
    // In the order received: grouped by programme, then semester number.
    () => (activeFilterOptions?.semesters ?? [])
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

  // Back to how the page opened: default filters and no report.
  function handleReset() {
    setTerm('')
    clearOptionalFilters()
    setSaved(null)
    setSavedChips([])
    setPage(1)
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
    setPage(1)
    setRunId(r => r + 1)
    setFiltersOpen(false)
  }

  const optionalPlaceholder = (allLabel: string) =>
    optionalLoading ? 'Loading…' : optionalEnabled ? allLabel : term ? 'Not available' : 'Select a term first'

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
            Term is required. Programme, Semester and Lecturer load when a term is selected.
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
            {optionsError && (
              <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{optionsError}</p>
            )}
          </div>
          <div className="fg m-0">
            <label className="lbl">Programme</label>
            <MultiSelect
              placeholder={optionalPlaceholder('All programmes')}
              options={programOptions}
              value={programGuids}
              onChange={setProgramGuids}
              isLoading={optionalLoading}
              disabled={!optionalEnabled}
            />
          </div>
          <div className="fg m-0">
            <label className="lbl">Semester</label>
            <MultiSelect
              placeholder={optionalPlaceholder('All semesters')}
              options={semesterOptions}
              value={semesterGuids}
              onChange={setSemesterGuids}
              isLoading={optionalLoading}
              disabled={!optionalEnabled}
            />
          </div>
          <div className="fg m-0">
            <label className="lbl">Lecturer</label>
            <MultiSelect
              placeholder={optionalPlaceholder('All lecturers')}
              options={lecturerOptions}
              value={lecturerGuids}
              onChange={setLecturerGuids}
              isLoading={optionalLoading}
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
        ) : preview.isError && !data ? (
          <div className="rpt-empty">
            <i className="lni lni-warning" aria-hidden="true" style={{ color: 'var(--red)' }} />
            <div className="rpt-empty-title">Couldn’t load the report</div>
            <div style={{ fontSize: 13, marginBottom: errorCode === 'not_found' || errorCode === 'forbidden' ? 0 : 14 }}>
              {errorCode === 'not_found'
                ? 'No current academic intake is set.'
                : friendlyError(preview.error, 'Something went wrong. Please try again.')}
            </div>
            {errorCode !== 'not_found' && errorCode !== 'forbidden' && (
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
                {' · '}
                <strong>{fmtReportCount(totalCount)}</strong> {totalCount === 1 ? 'row' : 'rows'}
              </div>
              {!isEmpty && (
                <ReportExportControls
                  resetKey={runId}
                  mockFileName="Course_Unit_Inventory_Report.xlsx"
                  hideWithoutPermission
                  startExport={async () => {
                    try {
                      return await exportCourseUnitInventoryReport(saved)
                    } catch (err) {
                      if (err instanceof Error && err.message === 'unknown') {
                        throw new Error('Could not start the export. Please try again.')
                      }
                      throw err
                    }
                  }}
                />
              )}
            </div>
            <p className="text-g500" style={{ fontSize: 'var(--fs-sm)', margin: '0 0 12px' }}>{ELECTIVE_NOTE}</p>

            {preview.isError && (
              <div className="flex items-center justify-between gap-2 px-3 py-2 mb-3 rounded-lg text-xs" style={{ background: 'var(--red-bg)', color: 'var(--red)' }}>
                <span>{friendlyError(preview.error, 'Failed to load this page. Please try again.')}</span>
                <button type="button" className="btn btn-neu btn-xs" onClick={() => preview.refetch()} disabled={paging}>
                  Retry
                </button>
              </div>
            )}

            {isEmpty ? (
              <div className="rpt-empty">
                <i className="lni lni-search-alt" aria-hidden="true" />
                <div className="rpt-empty-title">
                  {saved.programGuids || saved.semesterGuids || saved.lecturerGuids
                    ? 'No rows match these filters'
                    : 'No course units are running in this term'}
                </div>
              </div>
            ) : (
              <>
                <div className={`tbl-refetch-wrap${paging ? ' is-refetching' : ''}`} aria-busy={paging}>
                  <ScrollTable key={`${runId}-${page}`} className="rpt-scroll no-sticky-col">
                    <table>
                      <thead>
                        <tr>
                          <th>Unit Code</th><th>Unit Name</th><th>Programme</th><th>Semester</th>
                          <th>Category</th><th>Unit Type</th><th>Lecturer</th><th className="num">Eligible Students</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((r, i) => (
                          <tr key={`${r.unitGuid}-${r.programGuid}-${r.semesterGuid}-${r.unitCategoryGuid}-${r.unitTypeGuid}-${i}`}>
                            <td className="rpt-mono">{r.unitCode}</td>
                            <td>{r.unitName}</td>
                            <td title={r.programName}>{r.programCode}</td>
                            <td>{r.semesterName}</td>
                            <td>{r.unitCategoryName}</td>
                            <td>{r.unitTypeName}</td>
                            <td>{r.lecturers.length ? lecturerNames(r) : '—'}</td>
                            <td className="num tabular-nums">{fmtReportCount(r.eligibleStudents)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </ScrollTable>
                </div>
                <Pagination
                  page={Math.min(page, totalPages)}
                  totalPages={totalPages}
                  totalCount={totalCount}
                  itemLabel="rows"
                  disabled={paging}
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
