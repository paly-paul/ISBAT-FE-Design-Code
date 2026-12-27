'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useInfiniteQuery, useQueries } from '@tanstack/react-query'
import { ScrollTable } from '@/components/ScrollTable'
import { MultiSelect } from '@/components/MultiSelect'
import { ReportExportControls } from '@/components/finance/ReportExportControls'
import { FilterPanel } from '@/components/FilterPanel'
import { useIntakesDropdown } from '@/hooks/academic/useIntakes'
import { useProgramDropdown } from '@/hooks/academic/useProgramMaster'
import { useCourseUnitDropdown } from '@/hooks/academic/useCourseUnits'
import { getSemestersForProgram } from '@/lib/api/academic/semester'
import {
  ASSESSMENT_SCHEDULE_MAX_VALUES, ASSESSMENT_SCHEDULE_MODES, ASSESSMENT_SCHEDULE_UNIT_TYPES,
  AssessmentScheduleFilters, exportAssessmentScheduleReport, getAssessmentSchedulePreview,
} from '@/lib/api/assessment/assessmentScheduleReport'
import { fmtReportCount, reportChipValue, reportErrorMessage } from '@/lib/reportFormat'

// Assessment Schedule Report (RPT-088) — erp-docs/pages/assessment/assessment-schedule-report-page.md.
// UE, CBT and coursework schedule of each course unit in one row, with
// attendance counts. Process → 15 rows → infinite scroll → Export to Excel.
// Not the Exam Schedule Report, which has its own page.

interface FormState {
  intakeGuids: string[] | null   // null = untouched: the current intake
  programGuids: string[]
  semesterGuids: string[]
  courseUnitGuids: string[]
  unitTypes: string[]
  modes: string[]
}
const EMPTY_FORM: FormState = { intakeGuids: null, programGuids: [], semesterGuids: [], courseUnitGuids: [], unitTypes: [], modes: [] }
const UNIT_TYPE_OPTIONS = ASSESSMENT_SCHEDULE_UNIT_TYPES.map(t => ({ value: String(t.value), label: t.label }))
const MODE_OPTIONS = ASSESSMENT_SCHEDULE_MODES.map(m => ({ value: String(m.value), label: m.label }))
const COLS = 13

function FieldError({ children }: { children: React.ReactNode }) {
  return <span role="alert" style={{ color: 'var(--red)', fontSize: 'var(--fs-sm)' }}>{children}</span>
}

export default function AssessmentScheduleReportPage() {
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [filtersOpen, setFiltersOpen] = useState(true)
  function setField<K extends keyof FormState>(k: K, v: FormState[K]) { setForm(prev => ({ ...prev, [k]: v })) }
  // Semesters belong to the chosen programmes, so changing those clears them.
  function pickPrograms(v: string[]) { setForm(prev => ({ ...prev, programGuids: v, semesterGuids: [] })) }

  // ── Filter dropdowns (step 1) ───────────────────────────────────────────
  const intakesQuery = useIntakesDropdown()
  const programsQuery = useProgramDropdown()
  // Once per chosen programme, merged.
  const semesterQueries = useQueries({
    queries: form.programGuids.slice(0, ASSESSMENT_SCHEDULE_MAX_VALUES).map(p => ({
      queryKey: ['academic', 'semesters', 'dropdownforprogram', p],
      queryFn: () => getSemestersForProgram(p),
    })),
  })
  // Typeahead: the typed text goes to the API as `search`.
  const [unitSearch, setUnitSearch] = useState('')
  const [debouncedUnitSearch, setDebouncedUnitSearch] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setDebouncedUnitSearch(unitSearch.trim()), 300)
    return () => clearTimeout(t)
  }, [unitSearch])
  const unitsQuery = useCourseUnitDropdown(debouncedUnitSearch)

  const intakeOptions = useMemo(() => (intakesQuery.data ?? []).map(i => ({ value: i.intakeGuid, label: `${i.intakeCode} — ${i.description}${i.currentIntake ? ' (current)' : ''}` })), [intakesQuery.data])
  const currentIntake = useMemo(() => (intakesQuery.data ?? []).filter(i => i.currentIntake).map(i => i.intakeGuid), [intakesQuery.data])
  const intakeGuids = form.intakeGuids ?? currentIntake
  const programOptions = useMemo(() => (programsQuery.data ?? []).map(p => ({ value: p.programGuid, label: `${p.programName} (${p.programCode})` })), [programsQuery.data])
  // Every programme has its own "Year One - Semester One", so with more than
  // one programme each semester says whose it is.
  const semesterOptions = (() => {
    const seen = new Map<string, string>()
    semesterQueries.forEach((q, i) => (q.data ?? []).forEach(s => {
      if (seen.has(s.semesterGuid)) return
      const code = programsQuery.data?.find(p => p.programGuid === form.programGuids[i])?.programCode
      seen.set(s.semesterGuid, form.programGuids.length > 1 && code ? `${s.semName} · ${code}` : s.semName)
    }))
    return [...seen].map(([value, label]) => ({ value, label }))
  })()
  const unitOptions = useMemo(() => (unitsQuery.data ?? []).map(u => ({
    value: u.courseUnitGuid,
    label: [u.courseUnitCode, u.courseUnitName].filter(Boolean).join(' — ') || '—',
  })), [unitsQuery.data])
  // Labels of every unit seen, so the recap can name one from an earlier search.
  const unitLabels = useRef(new Map<string, string>())
  useEffect(() => { unitOptions.forEach(o => unitLabels.current.set(o.value, o.label)) }, [unitOptions])

  const semestersError = semesterQueries.find(q => q.isError)?.error
  // The API takes at most 50 values per list.
  const tooMany = (values: string[], noun: string) => values.length > ASSESSMENT_SCHEDULE_MAX_VALUES
    ? `Select at most ${ASSESSMENT_SCHEDULE_MAX_VALUES} ${noun} (now ${values.length}).` : ''
  const limits = {
    intakes: tooMany(intakeGuids, 'intakes'),
    programs: tooMany(form.programGuids, 'programmes'),
    semesters: tooMany(form.semesterGuids, 'semesters'),
    units: tooMany(form.courseUnitGuids, 'course units'),
  }
  const overLimit = Object.values(limits).some(Boolean)

  // ── Process: the saved copy of the filters ──────────────────────────────
  // Every later page and the export reuse THIS, never the live form.
  const [saved, setSaved] = useState<AssessmentScheduleFilters | null>(null)
  const [recap, setRecap] = useState<{ label: string; value: string }[]>([])
  const [runId, setRunId] = useState(0)

  function handleProcess() {
    const units = form.courseUnitGuids.map(v => ({ value: v, label: unitLabels.current.get(v) ?? '1 selected' }))
    const chips: { label: string; value: string }[] = []
    const add = (label: string, options: { value: string; label: string }[], values: string[], noun: string) => {
      if (values.length) chips.push({ label, value: reportChipValue(options, values, noun) })
    }
    add('Intake', intakeOptions, intakeGuids, 'intakes')
    add('Programme', programOptions, form.programGuids, 'programmes')
    add('Semester', semesterOptions, form.semesterGuids, 'semesters')
    add('Course unit', units, form.courseUnitGuids, 'units')
    add('Theory / Practical', UNIT_TYPE_OPTIONS, form.unitTypes, 'types')
    add('Mode', MODE_OPTIONS, form.modes, 'modes')
    setSaved({
      intakeGuids,
      programGuids: form.programGuids,
      semesterGuids: form.semesterGuids,
      courseUnitGuids: form.courseUnitGuids,
      unitTypes: form.unitTypes.map(Number),
      modes: form.modes.map(Number),
    })
    setRecap(chips)
    setRunId(r => r + 1)
    setFiltersOpen(false)
  }

  function handleReset() {
    setForm(EMPTY_FORM)
    setSaved(null)
    setRecap([])
  }

  // ── Preview: infinite scroll ────────────────────────────────────────────
  const preview = useInfiniteQuery({
    queryKey: ['assessment', 'assessment-schedule-report', runId, saved],
    queryFn: ({ pageParam }) => getAssessmentSchedulePreview(saved as AssessmentScheduleFilters, pageParam),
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
    <div className="page active" id="page-assessment-schedule-report">
      <div className="pg-hdr">
        <div>
          <h1 className="pg-title">Assessment Schedule Report</h1>
          <p className="pg-sub">University Exam, CBT and coursework schedule of each course unit, with attendance counts</p>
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
              {recap.length
                ? recap.map(c => <span key={c.label} className="rpt-chip"><span className="rpt-chip-lbl">{c.label}</span>{c.value}</span>)
                : <span className="rpt-chip">All course units</span>}
            </div>
          </div>
        ) : (
          <span className="text-g400" style={{ fontSize: 'var(--fs-sm)' }}>Choose filters, then Process</span>
        )}
        footer={<>
          <span className="text-g400 mr-auto" style={{ fontSize: 'var(--fs-sm)' }}>Keep an intake selected. Without one, rows of every intake are mixed together.</span>
          <button type="button" className="btn btn-neu btn-sm" onClick={handleReset}>Reset</button>
          <button type="button" className="btn btn-primary btn-sm" onClick={handleProcess} disabled={processing || overLimit || intakesQuery.isLoading} aria-busy={processing}>
            <i className={`lni ${processing ? 'lni-spinner-arrow spin' : 'lni-play'}`} aria-hidden="true" /> {processing ? 'Processing…' : 'Process'}
          </button>
        </>}
      >
        <div className="rpt-filter-grid">
          <div className="fg m-0">
            <label className="lbl">Intake</label>
            <MultiSelect placeholder="All intakes" options={intakeOptions} value={intakeGuids} onChange={v => setField('intakeGuids', v)} isLoading={intakesQuery.isLoading} />
            {limits.intakes && <FieldError>{limits.intakes}</FieldError>}
            {intakesQuery.isError && <FieldError>{reportErrorMessage(intakesQuery.error, 'Could not load the intakes.')}</FieldError>}
          </div>
          <div className="fg m-0 span2">
            <label className="lbl">Programme</label>
            <MultiSelect placeholder="All programmes" options={programOptions} value={form.programGuids} onChange={pickPrograms} isLoading={programsQuery.isLoading} />
            {limits.programs && <FieldError>{limits.programs}</FieldError>}
            {programsQuery.isError && <FieldError>{reportErrorMessage(programsQuery.error, 'Could not load the programmes.')}</FieldError>}
          </div>
          <div className="fg m-0">
            <label className="lbl">Semester</label>
            <MultiSelect
              placeholder={form.programGuids.length ? 'All semesters' : 'Choose a programme first'}
              options={semesterOptions} value={form.semesterGuids} onChange={v => setField('semesterGuids', v)}
              disabled={!form.programGuids.length} isLoading={semesterQueries.some(q => q.isLoading)}
            />
            {limits.semesters && <FieldError>{limits.semesters}</FieldError>}
            {semestersError && <FieldError>{reportErrorMessage(semestersError, 'Could not load the semesters.')}</FieldError>}
          </div>
          <div className="fg m-0 span2">
            <label className="lbl">Course unit</label>
            <MultiSelect placeholder="All units" options={unitOptions} value={form.courseUnitGuids} onChange={v => setField('courseUnitGuids', v)} onSearch={setUnitSearch} isLoading={unitsQuery.isLoading} />
            {limits.units && <FieldError>{limits.units}</FieldError>}
            {unitsQuery.isError && <FieldError>{reportErrorMessage(unitsQuery.error, 'Could not load the course units.')}</FieldError>}
          </div>
          <div className="fg m-0">
            <label className="lbl">Theory / Practical</label>
            <MultiSelect placeholder="All" options={UNIT_TYPE_OPTIONS} value={form.unitTypes} onChange={v => setField('unitTypes', v)} />
          </div>
          <div className="fg m-0">
            <label className="lbl">Mode</label>
            <MultiSelect placeholder="All" options={MODE_OPTIONS} value={form.modes} onChange={v => setField('modes', v)} />
          </div>
        </div>
      </FilterPanel>

      <div className="card">
        {!saved ? (
          <div className="rpt-empty">
            <i className="lni lni-calendar" aria-hidden="true" />
            <div className="rpt-empty-title">Choose filters, then Process</div>
          </div>
        ) : firstPageFailed ? (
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
            <div className="rpt-empty-title">No course units match these filters</div>
          </div>
        ) : (
          <>
            <div className="rpt-results-hdr">
              <div className="rpt-count">
                <strong>{fmtReportCount(totalCount)}</strong> {totalCount === 1 ? 'row' : 'rows'}
              </div>
              <ReportExportControls
                hideWithoutPermission
                resetKey={runId}
                mockFileName="Assessment_Schedule_Report.xlsx"
                startExport={() => exportAssessmentScheduleReport(saved)}
              />
            </div>

            <ScrollTable key={runId} className="rpt-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Programme Code</th><th>Programme</th><th>Semester</th><th>Unit Code</th><th>Unit Name</th>
                    <th>Theory / Practical</th><th>Mode</th>
                    <th>UE EXAM (date and time)</th><th>CBT DATE (start and end date)</th><th>CW DATE (start and end date)</th>
                    <th className="num">CBT attendance count</th><th className="num">CW attendance count</th><th className="num">UE attendance count</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => (
                    // The index too: a combined unit's two unscheduled rows can
                    // share one internalAssessmentGuid. Rows are only appended.
                    <tr key={`${r.universityExamGuid ?? r.internalAssessmentGuid}-${i}`}>
                      <td className="rpt-mono">{r.programCode || '—'}</td>
                      <td>{r.programName || '—'}</td>
                      <td>{r.semesterName || '—'}</td>
                      <td className="rpt-mono">{r.unitCode || '—'}</td>
                      <td>{r.unitName || '—'}</td>
                      <td>{r.theoryPractical || '—'}</td>
                      <td>{r.mode || '—'}</td>
                      <td>{r.ueExam || '—'}</td>
                      <td>{r.cbtDate || '—'}</td>
                      <td>{r.cwDate || '—'}</td>
                      <td className="num">{fmtReportCount(r.cbtAttendanceCount)}</td>
                      <td className="num">{fmtReportCount(r.cwAttendanceCount)}</td>
                      <td className="num">{fmtReportCount(r.ueAttendanceCount)}</td>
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
          </>
        )}
      </div>
    </div>
  )
}
