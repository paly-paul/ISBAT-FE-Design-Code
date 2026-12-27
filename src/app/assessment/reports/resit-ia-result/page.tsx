'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { ScrollTable } from '@/components/ScrollTable'
import { SearchSelect } from '@/components/SearchSelect'
import { MultiSelect } from '@/components/MultiSelect'
import { TableSearch } from '@/components/TableSearch'
import { ReportExportControls } from '@/components/finance/ReportExportControls'
import { FilterPanel } from '@/components/FilterPanel'
import { useIntakesDropdown } from '@/hooks/academic/useIntakes'
import { useCampusDropdown } from '@/hooks/config/useCampuses'
import { useProgramDropdown } from '@/hooks/academic/useProgramMaster'
import { getResitConfigs } from '@/lib/api/assessment/resitConfig'
import {
  RESIT_IA_REPORT_CATEGORIES, RESIT_IA_REPORT_MAX_SEARCH, RESIT_IA_REPORT_MAX_VALUES,
  ResitIaReportCategory, ResitIaReportFilters, exportResitIaReport, getResitIaReportCourseUnits, getResitIaReportPreview,
} from '@/lib/api/assessment/resitIaResultReport'
import { fmtReportCount, reportChipValue, reportErrorMessage } from '@/lib/reportFormat'

// Resit IA Result Report — erp-docs/pages/assessment/resit/resit-ia-result-report-page.md.
// Process → 15 rows → search / infinite scroll → Export to Excel. The Resit IA
// Result list (/assessment/resit-ia-results) is a separate page and stays.

interface FormState {
  intakeGuid: string | null   // null = untouched: the current intake
  category: ResitIaReportCategory
  resitConfigGuid: string
  campusGuids: string[]
  programGuids: string[]
  courseUnitGuids: string[]
}
const EMPTY_FORM: FormState = { intakeGuid: null, category: 1, resitConfigGuid: '', campusGuids: [], programGuids: [], courseUnitGuids: [] }
const COLS = 7

function FieldError({ children }: { children: React.ReactNode }) {
  return <span role="alert" style={{ color: 'var(--red)', fontSize: 'var(--fs-sm)' }}>{children}</span>
}

export default function ResitIaResultReportPage() {
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [filtersOpen, setFiltersOpen] = useState(true)
  function setField<K extends keyof FormState>(k: K, v: FormState[K]) { setForm(prev => ({ ...prev, [k]: v })) }
  // Resits belong to a session, so a new session goes back to All resits.
  function pickIntake(v: string) { setForm(prev => ({ ...prev, intakeGuid: v, resitConfigGuid: '' })) }

  // ── Filter dropdowns (step 1) ───────────────────────────────────────────
  const intakesQuery = useIntakesDropdown()
  const campusesQuery = useCampusDropdown()
  const programsQuery = useProgramDropdown()
  const intakeGuid = form.intakeGuid ?? intakesQuery.data?.find(i => i.currentIntake)?.intakeGuid ?? ''

  const resitsQuery = useQuery({
    queryKey: ['assessment', 'resit-ia-result-report', 'resits', intakeGuid],
    queryFn: () => getResitConfigs(1, 100, intakeGuid),
    enabled: !!intakeGuid,
  })
  // Reloaded whenever session, type or resit changes (gcTime 0: never an old list).
  const unitsQuery = useQuery({
    queryKey: ['assessment', 'resit-ia-result-report', 'course-units', intakeGuid, form.category, form.resitConfigGuid],
    queryFn: () => getResitIaReportCourseUnits({ intakeGuid, category: form.category, resitConfigGuid: form.resitConfigGuid || undefined }),
    enabled: !!intakeGuid,
    gcTime: 0,
  })
  // Drop selected units that are no longer in the list.
  const units = unitsQuery.data
  useEffect(() => {
    if (!units) return
    setForm(prev => {
      const kept = prev.courseUnitGuids.filter(g => units.some(u => u.courseUnitGuid === g))
      return kept.length === prev.courseUnitGuids.length ? prev : { ...prev, courseUnitGuids: kept }
    })
  }, [units])

  const intakeOptions = useMemo(() => (intakesQuery.data ?? []).map(i => ({ value: i.intakeGuid, label: `${i.intakeCode} — ${i.description}${i.currentIntake ? ' (current)' : ''}` })), [intakesQuery.data])
  const resitOptions = useMemo(() => (resitsQuery.data?.items ?? []).map(r => ({ value: r.resitConfigGuid, label: r.refCode || '—' })), [resitsQuery.data])
  const campusOptions = useMemo(() => (campusesQuery.data ?? []).map(c => ({ value: c.campusGuid, label: c.campusName })), [campusesQuery.data])
  const programOptions = useMemo(() => (programsQuery.data ?? []).map(p => ({ value: p.programGuid, label: `${p.programName} (${p.programCode})` })), [programsQuery.data])
  const unitOptions = useMemo(() => (units ?? []).map(u => ({ value: u.courseUnitGuid, label: [u.unitCode, u.unitName].filter(Boolean).join(' - ') || '—' })), [units])

  // The API takes at most 50 values per list.
  const tooMany = (values: string[], noun: string) => values.length > RESIT_IA_REPORT_MAX_VALUES
    ? `Select at most ${RESIT_IA_REPORT_MAX_VALUES} ${noun} (now ${values.length}).` : ''
  const limits = {
    campuses: tooMany(form.campusGuids, 'campuses'),
    programs: tooMany(form.programGuids, 'programmes'),
    units: tooMany(form.courseUnitGuids, 'course units'),
  }
  const overLimit = Object.values(limits).some(Boolean)
  // A chosen unit can't be trusted until the list for the new scope is in.
  const unitsPending = form.courseUnitGuids.length > 0 && !units

  // ── Process: the saved copy of the filters ──────────────────────────────
  // Search, every later page and the export reuse THIS, never the live form.
  const [saved, setSaved] = useState<ResitIaReportFilters | null>(null)
  const [recap, setRecap] = useState<{ label: string; value: string }[]>([])
  const [runId, setRunId] = useState(0)
  const [searchText, setSearchText] = useState('')

  function handleProcess() {
    const chips = [
      { label: 'Academic Session', value: reportChipValue(intakeOptions, [intakeGuid], 'sessions') },
      { label: 'Assessment Type', value: RESIT_IA_REPORT_CATEGORIES.find(c => c.value === form.category)!.label },
    ]
    if (form.resitConfigGuid) chips.push({ label: 'Resit', value: reportChipValue(resitOptions, [form.resitConfigGuid], 'resits') })
    if (form.campusGuids.length) chips.push({ label: 'Campus', value: reportChipValue(campusOptions, form.campusGuids, 'campuses') })
    if (form.programGuids.length) chips.push({ label: 'Programme', value: reportChipValue(programOptions, form.programGuids, 'programmes') })
    if (form.courseUnitGuids.length) chips.push({ label: 'Course unit', value: reportChipValue(unitOptions, form.courseUnitGuids, 'units') })
    setSaved({
      intakeGuid,
      category: form.category,
      resitConfigGuid: form.resitConfigGuid || undefined,
      campusGuids: form.campusGuids,
      programGuids: form.programGuids,
      courseUnitGuids: form.courseUnitGuids,
      search: searchText.trim() || undefined,
    })
    setRecap(chips)
    setRunId(r => r + 1)
    setFiltersOpen(false)
  }

  function handleReset() {
    setForm(EMPTY_FORM)
    setSearchText('')
    setSaved(null)
    setRecap([])
  }

  // Search the saved filters 400 ms after typing stops; the text becomes part
  // of them, so scrolling and the export use it too.
  useEffect(() => {
    const search = searchText.trim() || undefined
    if (!saved || saved.search === search) return
    const t = setTimeout(() => {
      setSaved({ ...saved, search })
      setRunId(r => r + 1)
    }, 400)
    return () => clearTimeout(t)
  }, [searchText, saved])

  // ── Preview: infinite scroll ────────────────────────────────────────────
  const preview = useInfiniteQuery({
    queryKey: ['assessment', 'resit-ia-result-report', 'preview', runId, saved],
    queryFn: ({ pageParam }) => getResitIaReportPreview(saved as ResitIaReportFilters, pageParam),
    initialPageParam: 1,
    getNextPageParam: (last, all) => {
      const loaded = all.reduce((n, p) => n + p.items.length, 0)
      return loaded < last.totalCount && last.items.length > 0 ? all.length + 1 : undefined
    },
    enabled: !!saved,
    gcTime: 0,
  })

  const pages = useMemo(() => preview.data?.pages ?? [], [preview.data])
  const rows = useMemo(() => pages.flatMap(p => p.items), [pages])
  const totalCount = pages[0]?.totalCount ?? 0
  const hasResult = pages.length > 0
  const firstPageFailed = preview.isError && !hasResult
  const processing = preview.isFetching && !preview.isFetchingNextPage

  // Next page as the sentinel nears the bottom — never while a request is
  // running, never automatically after a failure (that waits for Retry).
  const sentinelRef = useRef<HTMLTableRowElement>(null)
  useEffect(() => {
    const el = sentinelRef.current
    const root = el?.closest('.tbl-wrap')
    if (!el || !root) return
    const io = new IntersectionObserver(entries => {
      if (entries[0]?.isIntersecting && preview.hasNextPage && !preview.isFetching && !preview.isFetchNextPageError) {
        preview.fetchNextPage()
      }
    }, { root, rootMargin: '240px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [preview.hasNextPage, preview.isFetching, preview.isFetchNextPageError, preview.fetchNextPage, rows.length])

  return (
    <div className="page active" id="page-resit-ia-result-report">
      <div className="pg-hdr">
        <div>
          <h1 className="pg-title">Resit IA Result Report</h1>
          <p className="pg-sub">Submitted marks of resit internal assessments, by academic session</p>
        </div>
      </div>

      <FilterPanel
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        activeCount={recap.length}
        leading={saved ? (
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-g500" style={{ fontSize: 'var(--fs-sm)', fontWeight: 600 }}>Showing</span>
            <div className="rpt-recap" style={{ flex: 1 }}>
              {recap.map(c => <span key={c.label} className="rpt-chip"><span className="rpt-chip-lbl">{c.label}</span>{c.value}</span>)}
            </div>
          </div>
        ) : (
          <span className="text-g400" style={{ fontSize: 'var(--fs-sm)' }}>Choose filters, then Process</span>
        )}
        footer={<>
          <button type="button" className="btn btn-neu btn-sm" onClick={handleReset}>Reset</button>
          <button type="button" className="btn btn-primary btn-sm" onClick={handleProcess} disabled={!intakeGuid || processing || overLimit || unitsPending} aria-busy={processing}>
            <i className={`lni ${processing ? 'lni-spinner-arrow spin' : 'lni-play'}`} aria-hidden="true" /> {processing ? 'Processing…' : 'Process'}
          </button>
        </>}
      >
        <div className="rpt-filter-grid">
          <div className="fg m-0">
            <label className="lbl">Academic Session <span className="req">*</span></label>
            <SearchSelect placeholder="Select session" options={intakeOptions} value={intakeGuid} onChange={pickIntake} isLoading={intakesQuery.isLoading} />
            {intakesQuery.isError && <FieldError>{reportErrorMessage(intakesQuery.error, 'Could not load the sessions.')}</FieldError>}
          </div>
          <div className="fg m-0">
            <span className="lbl" id="resit-ia-report-type">Assessment Type <span className="req">*</span></span>
            <div className="flex items-center gap-4" style={{ minHeight: 38 }} role="radiogroup" aria-labelledby="resit-ia-report-type">
              {RESIT_IA_REPORT_CATEGORIES.map(c => (
                <label key={c.value} className="flex items-center gap-1.5 cursor-pointer text-sm">
                  <input type="radio" name="resit-ia-report-type" checked={form.category === c.value} onChange={() => setField('category', c.value)} />
                  <span>{c.label}</span>
                </label>
              ))}
            </div>
          </div>
          <div className="fg m-0">
            <label className="lbl">Resit</label>
            <SearchSelect placeholder="All resits" options={resitOptions} value={form.resitConfigGuid} onChange={v => setField('resitConfigGuid', v)} disabled={!intakeGuid} isLoading={resitsQuery.isLoading} />
            {resitsQuery.isError && <FieldError>{reportErrorMessage(resitsQuery.error, 'Could not load the resits.')}</FieldError>}
          </div>
          <div className="fg m-0">
            <label className="lbl">Campus</label>
            <MultiSelect placeholder="All campuses" options={campusOptions} value={form.campusGuids} onChange={v => setField('campusGuids', v)} isLoading={campusesQuery.isLoading} />
            {limits.campuses && <FieldError>{limits.campuses}</FieldError>}
            {campusesQuery.isError && <FieldError>{reportErrorMessage(campusesQuery.error, 'Could not load the campuses.')}</FieldError>}
          </div>
          <div className="fg m-0 span2">
            <label className="lbl">Programme</label>
            <MultiSelect placeholder="All programmes" options={programOptions} value={form.programGuids} onChange={v => setField('programGuids', v)} isLoading={programsQuery.isLoading} />
            {limits.programs && <FieldError>{limits.programs}</FieldError>}
            {programsQuery.isError && <FieldError>{reportErrorMessage(programsQuery.error, 'Could not load the programmes.')}</FieldError>}
          </div>
          <div className="fg m-0 span2">
            <label className="lbl">Course unit</label>
            <MultiSelect placeholder="All units with resit marks" options={unitOptions} value={form.courseUnitGuids} onChange={v => setField('courseUnitGuids', v)} disabled={!intakeGuid} isLoading={unitsQuery.isLoading} />
            {limits.units && <FieldError>{limits.units}</FieldError>}
            {unitsQuery.isError && <FieldError>{reportErrorMessage(unitsQuery.error, 'Could not load the course units.')}</FieldError>}
          </div>
        </div>
      </FilterPanel>

      <div className="card">
        {!saved ? (
          <div className="rpt-empty">
            <i className="lni lni-bar-chart" aria-hidden="true" />
            <div className="rpt-empty-title">Choose filters, then Process</div>
          </div>
        ) : (
          <>
            <div className="rpt-results-hdr flex-wrap gap-3">
              <div className="rpt-count" aria-live="polite">
                {hasResult && <><strong>{fmtReportCount(totalCount)}</strong> {totalCount === 1 ? 'row' : 'rows'}</>}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <TableSearch
                  value={searchText}
                  onChange={v => setSearchText(v.slice(0, RESIT_IA_REPORT_MAX_SEARCH))}
                  placeholder="Search student, programme, unit"
                  ariaLabel="Search student, programme, unit"
                />
                {totalCount > 0 && (
                  <ReportExportControls
                    hideWithoutPermission
                    resetKey={runId}
                    mockFileName="Resit_IA_Result_Report.xlsx"
                    startExport={() => exportResitIaReport(saved)}
                  />
                )}
              </div>
            </div>

            {firstPageFailed ? (
              <div className="rpt-empty" role="alert">
                <i className="lni lni-warning" aria-hidden="true" style={{ color: 'var(--red)' }} />
                <div className="rpt-empty-title">Couldn’t load the report</div>
                <div style={{ fontSize: 13, marginBottom: 14 }}>{reportErrorMessage(preview.error, 'Something went wrong. Please try again.')}</div>
                <button type="button" className="btn btn-neu btn-sm" onClick={() => { void preview.refetch() }}><i className="lni lni-reload" aria-hidden="true" /> Try again</button>
              </div>
            ) : !hasResult ? (
              <div className="rpt-empty">
                <i className="lni lni-spinner-arrow spin" aria-hidden="true" />
                <div className="rpt-empty-title">Building the report…</div>
              </div>
            ) : totalCount === 0 ? (
              <div className="rpt-empty">
                <i className="lni lni-search-alt" aria-hidden="true" />
                <div className="rpt-empty-title">No resit IA marks match these filters</div>
              </div>
            ) : (
              <ScrollTable key={runId} className="rpt-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Student Number</th><th>Student Name</th><th>Programme Code</th><th>Unit Code</th><th>Unit Name</th>
                      <th className="num">Mark Scored</th><th className="num">Max Mark</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, i) => (
                      // No id in the row, and rows are only ever appended.
                      <tr key={i}>
                        <td className="rpt-mono">{r.studentNumber || '—'}</td>
                        <td style={{ fontWeight: 600 }}>{r.studentName || '—'}</td>
                        <td className="rpt-mono">{r.programCode || '—'}</td>
                        <td className="rpt-mono">{r.unitCode || '—'}</td>
                        <td>{r.unitName || '—'}</td>
                        <td className="num">{r.markScored ?? '—'}</td>
                        <td className="num">{r.maxMark ?? '—'}</td>
                      </tr>
                    ))}
                    {(preview.hasNextPage || preview.isFetchNextPageError) && (
                      <tr ref={sentinelRef} className="rpt-foot-row">
                        <td colSpan={COLS}>
                          {preview.isFetchNextPageError ? (
                            <span className="inline-flex items-center gap-3">
                              <span style={{ color: 'var(--red)' }}>Couldn’t load more rows.</span>
                              <button type="button" className="btn btn-neu btn-sm" onClick={() => { void preview.fetchNextPage() }}><i className="lni lni-reload" aria-hidden="true" /> Retry</button>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-2"><i className="lni lni-spinner-arrow spin" aria-hidden="true" /> Loading more…</span>
                          )}
                        </td>
                      </tr>
                    )}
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
