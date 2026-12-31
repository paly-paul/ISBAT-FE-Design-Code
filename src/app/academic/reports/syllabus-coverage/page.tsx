'use client'
import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Pagination } from '@/components/Pagination'
import { ScrollTable } from '@/components/ScrollTable'
import { SearchSelect } from '@/components/SearchSelect'
import { FilterPanel } from '@/components/FilterPanel'
import { ReportExportControls } from '@/components/finance/ReportExportControls'
import { useIntakesDropdown } from '@/hooks/academic/useIntakes'
import { AuthError } from '@/lib/api/client'
import {
  SYLLABUS_TERMS, SyllabusCoverageFilters,
  exportSyllabusCoverageReport, getSyllabusCoverageLecturers, getSyllabusCoveragePreview,
} from '@/lib/api/academic/syllabusCoverageReport'
import { fmtReportCount, reportErrorMessage } from '@/lib/reportFormat'

// Syllabus Coverage — erp-docs/pages/academic/syllabus-coverage-page.md.
// Intake (defaults to the current one, which is sent as no intakeGuid),
// Term * and Lecturer * (reloaded and cleared when Term or Intake changes).
// Process → page 1 → the pager and Export reuse the saved filters.

const TERM_OPTIONS = SYLLABUS_TERMS.map(t => ({ value: String(t.value), label: t.label }))
const termText = (n: number) => (n === 3 ? 'Both terms' : `Term ${n}`)

export default function SyllabusCoverageReportPage() {
  // ── Intake ──────────────────────────────────────────────────────────────
  const intakesQuery = useIntakesDropdown()
  const intakeOptions = useMemo(() => (intakesQuery.data ?? []).map(i => ({ value: i.intakeGuid, label: `${i.intakeCode} — ${i.description}${i.currentIntake ? ' (current)' : ''}` })), [intakesQuery.data])
  const currentIntakeGuid = intakesQuery.data?.find(i => i.currentIntake)?.intakeGuid ?? ''

  const [intakeGuid, setIntakeGuid] = useState('')
  const [term, setTerm] = useState('')
  const [lecturerGuid, setLecturerGuid] = useState('')
  const [lecturerLabel, setLecturerLabel] = useState('')
  const [filtersOpen, setFiltersOpen] = useState(true)

  // Select the current intake once the list arrives (if nothing picked yet).
  useEffect(() => {
    if (currentIntakeGuid) setIntakeGuid(prev => prev || currentIntakeGuid)
  }, [currentIntakeGuid])

  // The current intake is sent as no intakeGuid.
  const sentIntakeGuid = intakeGuid && intakeGuid !== currentIntakeGuid ? intakeGuid : undefined

  function clearLecturer() { setLecturerGuid(''); setLecturerLabel(''); setLecturerSearch('') }
  function changeIntake(v: string) { if (v !== intakeGuid) { setIntakeGuid(v); clearLecturer() } }
  function changeTerm(v: string) { if (v !== term) { setTerm(v); clearLecturer() } }

  // ── Lecturer: planned in that term of that intake ───────────────────────
  const [lecturerSearch, setLecturerSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(lecturerSearch.trim()), 300)
    return () => clearTimeout(t)
  }, [lecturerSearch])
  const lecturersQuery = useQuery({
    queryKey: ['academic', 'syllabus-coverage-report', 'lecturers', term, sentIntakeGuid ?? '', debouncedSearch],
    queryFn: () => getSyllabusCoverageLecturers(Number(term), sentIntakeGuid, debouncedSearch || undefined),
    enabled: !!term,
  })
  const lecturerOptions = useMemo(() => {
    const opts = (lecturersQuery.data ?? []).map(l => ({ value: l.employeeGuid, label: l.empName ?? '—' }))
    // Keep the chosen lecturer's name when a later search doesn't list them.
    if (lecturerGuid && !opts.some(o => o.value === lecturerGuid)) opts.unshift({ value: lecturerGuid, label: lecturerLabel })
    return opts
  }, [lecturersQuery.data, lecturerGuid, lecturerLabel])
  function changeLecturer(v: string) {
    setLecturerGuid(v)
    setLecturerLabel(lecturerOptions.find(o => o.value === v)?.label ?? '')
  }

  // ── Process: the saved copy of the filters ──────────────────────────────
  const [saved, setSaved] = useState<SyllabusCoverageFilters | null>(null)
  const [savedLabels, setSavedLabels] = useState<{ intake: string; term: string; lecturer: string } | null>(null)
  const [runId, setRunId] = useState(0)
  const [page, setPage] = useState(1)

  function handleProcess() {
    if (!term || !lecturerGuid) return
    setSaved({ term: Number(term), lecturerGuid, intakeGuid: sentIntakeGuid })
    setSavedLabels({
      intake: intakeOptions.find(o => o.value === intakeGuid)?.label ?? 'Current intake',
      term: TERM_OPTIONS.find(o => o.value === term)?.label ?? term,
      lecturer: lecturerLabel,
    })
    setRunId(r => r + 1)
    setPage(1)
    setFiltersOpen(false)
  }
  // Back to how the page opened: default filters and no report.
  function handleReset() {
    setIntakeGuid(currentIntakeGuid)
    setTerm('')
    clearLecturer()
    setSaved(null)
    setSavedLabels(null)
  }

  const preview = useQuery({
    queryKey: ['academic', 'syllabus-coverage-report', 'preview', runId, saved, page],
    queryFn: () => getSyllabusCoveragePreview(saved as SyllabusCoverageFilters, page),
    enabled: !!saved,
    // The current page stays up while another page of the same report loads.
    placeholderData: (prev, prevQuery) => (prevQuery?.queryKey[3] === runId ? prev : undefined),
    gcTime: 0,
  })
  const data = preview.data
  const paging = preview.isFetching && preview.isPlaceholderData
  const processing = preview.isFetching && !preview.isPlaceholderData
  const errorCode = preview.error instanceof AuthError ? preview.error.code : undefined
  const isEmpty = data?.totalCount === 0

  return (
    <div className="page active">
      <div className="pg-hdr">
        <div>
          <div className="pg-title">Syllabus Coverage</div>
          <div className="pg-sub">How much of each planned course unit’s syllabus a lecturer has taught</div>
        </div>
      </div>

      <FilterPanel
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        activeCount={savedLabels ? 3 : 0}
        leading={savedLabels ? (
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-g500" style={{ fontSize: 'var(--fs-sm)', fontWeight: 600 }}>Showing</span>
            <div className="rpt-recap" style={{ flex: 1 }}>
              <span className="rpt-chip"><span className="rpt-chip-lbl">Intake</span>{savedLabels.intake}</span>
              <span className="rpt-chip"><span className="rpt-chip-lbl">Term</span>{savedLabels.term}</span>
              <span className="rpt-chip"><span className="rpt-chip-lbl">Lecturer</span>{savedLabels.lecturer}</span>
            </div>
          </div>
        ) : (
          <span className="text-g400" style={{ fontSize: 'var(--fs-sm)' }}>Choose a term and a lecturer in Filters, then Process</span>
        )}
        footer={<>
          <span className="text-g400 mr-auto" style={{ fontSize: 'var(--fs-sm)' }}>Term and Lecturer are required.</span>
          <button type="button" className="btn btn-neu btn-sm" onClick={handleReset}>Reset</button>
          <button type="button" className="btn btn-primary btn-sm" onClick={handleProcess} disabled={!term || !lecturerGuid || processing} aria-busy={processing}>
            <i className={`lni ${processing ? 'lni-spinner-arrow spin' : 'lni-play'}`} aria-hidden="true" /> {processing ? 'Processing…' : 'Process'}
          </button>
        </>}
      >
        <div className="rpt-filter-grid" id="rpt-filters">
          <div className="fg m-0">
            <label className="lbl">Intake</label>
            <SearchSelect placeholder="Current intake" options={intakeOptions} value={intakeGuid} onChange={changeIntake} isLoading={intakesQuery.isLoading} />
          </div>
          <div className="fg m-0">
            <label className="lbl">Term <span className="req">*</span></label>
            <SearchSelect placeholder="Select term" options={TERM_OPTIONS} value={term} onChange={changeTerm} />
          </div>
          <div className="fg m-0">
            <label className="lbl">Lecturer <span className="req">*</span></label>
            <SearchSelect
              placeholder={term ? 'Select lecturer' : 'Select a term first'}
              options={lecturerOptions}
              value={lecturerGuid}
              onChange={changeLecturer}
              onSearch={setLecturerSearch}
              disabled={!term}
              isLoading={lecturersQuery.isFetching}
              emptyText={debouncedSearch ? 'No matches' : 'No lecturers planned in this term'}
            />
            {lecturersQuery.isError && (
              <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>
                {reportErrorMessage(lecturersQuery.error, 'Couldn’t load the lecturers.')}
              </p>
            )}
          </div>
        </div>
      </FilterPanel>

      <div className="card">
        {!saved ? (
          <div className="rpt-empty">
            <i className="lni lni-bar-chart" aria-hidden="true" />
            <div className="rpt-empty-title">Choose a term and a lecturer, then Process</div>
          </div>
        ) : preview.isError ? (
          <div className="rpt-empty">
            <i className="lni lni-warning" aria-hidden="true" style={{ color: 'var(--red)' }} />
            <div className="rpt-empty-title">Couldn’t load the report</div>
            <div style={{ fontSize: 13, marginBottom: errorCode === 'attendance_unavailable' ? 14 : 0 }}>
              {reportErrorMessage(preview.error, 'Something went wrong. Please try again.')}
            </div>
            {errorCode === 'attendance_unavailable' && (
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
                <strong>{data.lecturerName ?? '—'}</strong> · {data.intakeName} · {termText(data.term)}
              </div>
              {!isEmpty && (
                <ReportExportControls
                  resetKey={runId}
                  mockFileName="Syllabus_Coverage.xlsx"
                  hideWithoutPermission
                  startExport={() => exportSyllabusCoverageReport(saved)}
                />
              )}
            </div>

            {isEmpty ? (
              <div className="rpt-empty">
                <i className="lni lni-search-alt" aria-hidden="true" />
                <div className="rpt-empty-title">This lecturer has no planned course units in this term</div>
              </div>
            ) : (
              <>
              <div className={`tbl-refetch-wrap${paging ? ' is-refetching' : ''}`} aria-busy={paging}>
              <ScrollTable key={`${runId}-${page}`} className="rpt-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Term</th><th>Unit Code</th><th>Unit Name</th>
                      <th className="num">Total Topics</th><th className="num">Completed Topics</th><th className="num">Completed %</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.rows.map((r, i) => (
                      <tr key={`${r.term}-${r.unitGuid}-${i}`}>
                        <td>{r.term}</td>
                        <td className="rpt-mono">{r.unitCode}</td>
                        <td>{r.unitName}</td>
                        <td className="num">{fmtReportCount(r.totalTopics)}</td>
                        <td className="num">{fmtReportCount(r.completedTopics)}</td>
                        <td className="num">{r.completedPercentage == null ? '—' : r.completedPercentage.toFixed(1)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ScrollTable>
              </div>
              {data.totalCount > data.pageSize && (
                <Pagination page={page} totalPages={Math.ceil(data.totalCount / data.pageSize)} totalCount={data.totalCount} itemLabel="rows" disabled={paging} onPageChange={setPage} />
              )}
              </>
            )}
          </>
        )}
      </div>
    </div>
  )
}
