'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { ScrollTable } from '@/components/ScrollTable'
import { SearchSelect } from '@/components/SearchSelect'
import { ReportExportControls } from '@/components/finance/ReportExportControls'
import { FilterPanel } from '@/components/FilterPanel'
import { useIntakesDropdown } from '@/hooks/academic/useIntakes'
import { useCampusDropdown } from '@/hooks/config/useCampuses'
import { useProgramDropdown } from '@/hooks/academic/useProgramMaster'
import { useSemestersForProgram } from '@/hooks/academic/useSemesters'
import { getBatchDropdown } from '@/lib/api/academic/batch'
import {
  STUDENT_LIST_LEARNING_MODES, STUDENT_LIST_REG_STATUSES, StudentListFilters, StudentListRow,
  exportStudentListReport, getStudentListPreview,
} from '@/lib/api/student/studentListReport'
import { fmtReportCount, reportErrorMessage } from '@/lib/reportFormat'

// Student List Report — erp-docs/pages/students/student-list-report-page.md.
// Works like the Students in Programme Report: Process → 15 rows → infinite
// scroll → Export to Excel in the background. Every filter is optional; none
// at all lists every student.
// Semester: the doc's GET /academic/semesters/dropdown isn't documented
// anywhere, so semesters come from the chosen programme's list (as on
// Students in Programme) and need a programme first.

interface FormState {
  programGuid: string
  semesterGuid: string
  batchGuid: string
  intakeGuid: string
  joinedIntakeGuid: string
  academicIntake: string
  campusGuid: string
  learningMode: string
  regStatus: string
  searchTerm: string
}
const EMPTY_FORM: FormState = { programGuid: '', semesterGuid: '', batchGuid: '', intakeGuid: '', joinedIntakeGuid: '', academicIntake: '', campusGuid: '', learningMode: '', regStatus: '', searchTerm: '' }
const REG_STATUS_OPTIONS = STUDENT_LIST_REG_STATUSES.map(s => ({ value: String(s.value), label: s.label }))
const LEARNING_MODE_OPTIONS = STUDENT_LIST_LEARNING_MODES.map(m => ({ value: String(m.value), label: m.label }))

function toFilters(f: FormState): StudentListFilters {
  return {
    programGuid: f.programGuid || undefined,
    semesterGuid: f.semesterGuid || undefined,
    batchGuid: f.batchGuid || undefined,
    intakeGuid: f.intakeGuid || undefined,
    joinedIntakeGuid: f.joinedIntakeGuid || undefined,
    academicIntake: f.academicIntake ? Number(f.academicIntake) : undefined,
    campusGuid: f.campusGuid || undefined,
    learningMode: f.learningMode ? Number(f.learningMode) : undefined,
    regStatus: f.regStatus ? Number(f.regStatus) : undefined,
    searchTerm: f.searchTerm.trim() || undefined,
  }
}

// Same colours as Students in Programme; Drop Out and Passout are muted.
const STATUS_BADGE: Record<string, string> = { Registered: 'badge-green', 'Yet to Register': 'badge-amber', 'Drop Out': 'badge-grey', 'Yet to Clear': 'badge-blue', Passout: 'badge-grey' }
const MUTED_STATUSES = new Set(['Drop Out', 'Passout'])
const COLS = 12

export default function StudentListReportPage() {
  // ── Filter dropdowns (step 1) ───────────────────────────────────────────
  const programsQuery = useProgramDropdown()
  const intakesQuery = useIntakesDropdown()
  const campusesQuery = useCampusDropdown()

  // ── Form ────────────────────────────────────────────────────────────────
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [filtersOpen, setFiltersOpen] = useState(true)
  function setField<K extends keyof FormState>(k: K, v: FormState[K]) { setForm(prev => ({ ...prev, [k]: v })) }
  // Semesters belong to the programme and batches to both, so a change
  // clears what depends on it.
  function pickProgram(v: string) { setForm(prev => (v === prev.programGuid ? prev : { ...prev, programGuid: v, semesterGuid: '', batchGuid: '' })) }
  function pickSemester(v: string) { setForm(prev => (v === prev.semesterGuid ? prev : { ...prev, semesterGuid: v, batchGuid: '' })) }

  const semestersQuery = useSemestersForProgram(form.programGuid || null, !!form.programGuid)
  const batchesQuery = useQuery({
    queryKey: ['students', 'student-list-report', 'batches', form.programGuid, form.semesterGuid],
    queryFn: () => getBatchDropdown(form.programGuid || undefined, form.semesterGuid || undefined),
    staleTime: 5 * 60 * 1000,
  })

  const programOptions = useMemo(() => (programsQuery.data ?? []).map(p => ({ value: p.programGuid, label: `${p.programName} (${p.programCode})` })), [programsQuery.data])
  const semesterOptions = useMemo(() => (semestersQuery.data ?? []).map(s => ({ value: s.semesterGuid, label: s.semName })), [semestersQuery.data])
  const batchOptions = useMemo(() => (batchesQuery.data ?? []).map(b => ({ value: b.batchGuid, label: b.batchCode })), [batchesQuery.data])
  const campusOptions = useMemo(() => (campusesQuery.data ?? []).map(c => ({ value: c.campusGuid, label: c.campusName })), [campusesQuery.data])
  const intakeOptions = useMemo(() => (intakesQuery.data ?? []).map(i => ({ value: i.intakeGuid, label: `${i.intakeCode} — ${i.description}${i.currentIntake ? ' (current)' : ''}` })), [intakesQuery.data])

  // ── Process: the saved copy of the filters ──────────────────────────────
  const [saved, setSaved] = useState<StudentListFilters | null>(null)
  const [recap, setRecap] = useState<{ label: string; value: string }[]>([])
  const [runId, setRunId] = useState(0)

  function handleProcess() {
    const f = form
    const label = (opts: { value: string; label: string }[], v: string) => opts.find(o => o.value === v)?.label ?? '1 selected'
    const chips: { label: string; value: string }[] = []
    if (f.programGuid) chips.push({ label: 'Programme', value: label(programOptions, f.programGuid) })
    if (f.semesterGuid) chips.push({ label: 'Semester', value: label(semesterOptions, f.semesterGuid) })
    if (f.batchGuid) chips.push({ label: 'Batch', value: label(batchOptions, f.batchGuid) })
    if (f.intakeGuid) chips.push({ label: 'Intake', value: label(intakeOptions, f.intakeGuid) })
    if (f.joinedIntakeGuid) chips.push({ label: 'Joined intake', value: label(intakeOptions, f.joinedIntakeGuid) })
    if (f.academicIntake) chips.push({ label: 'Academic intake', value: f.academicIntake })
    if (f.campusGuid) chips.push({ label: 'Campus', value: label(campusOptions, f.campusGuid) })
    if (f.learningMode) chips.push({ label: 'Learning mode', value: label(LEARNING_MODE_OPTIONS, f.learningMode) })
    if (f.regStatus) chips.push({ label: 'Reg status', value: label(REG_STATUS_OPTIONS, f.regStatus) })
    if (f.searchTerm.trim()) chips.push({ label: 'Search', value: f.searchTerm.trim() })
    setSaved(toFilters(f))
    setRecap(chips)
    setRunId(r => r + 1)
    setFiltersOpen(false)
  }

  // Back to how the page opened: default filters and no report.
  function handleReset() {
    setForm(EMPTY_FORM)
    setSaved(null)
    setRecap([])
  }

  // ── Preview: infinite scroll ────────────────────────────────────────────
  const preview = useInfiniteQuery({
    queryKey: ['students', 'student-list-report', runId, saved],
    queryFn: ({ pageParam }) => getStudentListPreview(saved as StudentListFilters, pageParam),
    initialPageParam: 1,
    getNextPageParam: (last, all) => {
      const loaded = all.reduce((n, p) => n + p.items.items.length, 0)
      return loaded < last.items.totalCount && last.items.items.length > 0 ? all.length + 1 : undefined
    },
    enabled: !!saved,
    gcTime: 0,
  })

  const pages = useMemo(() => preview.data?.pages ?? [], [preview.data])
  const rows: StudentListRow[] = useMemo(() => pages.flatMap(p => p.items.items), [pages])
  const totalCount = pages[0]?.items.totalCount ?? 0
  const hasResult = pages.length > 0
  const isEmpty = hasResult && totalCount === 0
  const firstPageFailed = preview.isError && !hasResult
  const nextPageFailed = preview.isFetchNextPageError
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

  // ── Render ──────────────────────────────────────────────────────────────
  return (
    <div className="page active">
      <div className="pg-hdr">
        <div>
          <div className="pg-title">Student List Report</div>
          <div className="pg-sub">Students across programmes, intakes, batches, campuses, learning modes and statuses</div>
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
                : <span className="rpt-chip">All students</span>}
            </div>
          </div>
        ) : (
          <span className="text-g400" style={{ fontSize: 'var(--fs-sm)' }}>Choose filters, then Process</span>
        )}
        footer={<>
          <span className="text-g400 mr-auto" style={{ fontSize: 'var(--fs-sm)' }}>All filters are optional. With none, every student is listed.</span>
          <button type="button" className="btn btn-neu btn-sm" onClick={handleReset}>Reset</button>
          <button type="button" className="btn btn-primary btn-sm" onClick={handleProcess} disabled={processing} aria-busy={processing}>
            <i className={`lni ${processing ? 'lni-spinner-arrow spin' : 'lni-play'}`} aria-hidden="true" /> {processing ? 'Processing…' : 'Process'}
          </button>
        </>}
      >
        <div className="rpt-filter-grid" id="rpt-filters">
          <div className="fg m-0 span2">
            <label className="lbl">Programme</label>
            <SearchSelect placeholder="All programmes" options={programOptions} value={form.programGuid} onChange={pickProgram} isLoading={programsQuery.isLoading} />
          </div>
          <div className="fg m-0">
            <label className="lbl">Semester</label>
            <SearchSelect placeholder={form.programGuid ? 'All semesters' : 'Choose a programme first'} options={semesterOptions} value={form.semesterGuid} onChange={pickSemester} disabled={!form.programGuid} isLoading={semestersQuery.isFetching} />
          </div>
          <div className="fg m-0">
            <label className="lbl">Batch</label>
            <SearchSelect placeholder="All batches" options={batchOptions} value={form.batchGuid} onChange={v => setField('batchGuid', v)} isLoading={batchesQuery.isFetching} />
          </div>
          <div className="fg m-0">
            <label className="lbl">Intake</label>
            <SearchSelect placeholder="All intakes" options={intakeOptions} value={form.intakeGuid} onChange={v => setField('intakeGuid', v)} isLoading={intakesQuery.isLoading} />
          </div>
          <div className="fg m-0">
            <label className="lbl">Joined Intake</label>
            <SearchSelect placeholder="All intakes" options={intakeOptions} value={form.joinedIntakeGuid} onChange={v => setField('joinedIntakeGuid', v)} isLoading={intakesQuery.isLoading} />
          </div>
          <div className="fg m-0">
            <label className="lbl">Academic Intake</label>
            <input
              className="ctrl" type="text" inputMode="numeric" maxLength={9} placeholder="e.g. 20262"
              value={form.academicIntake} onChange={e => setField('academicIntake', e.target.value.replace(/\D/g, ''))}
            />
          </div>
          <div className="fg m-0">
            <label className="lbl">Campus</label>
            <SearchSelect placeholder="All campuses" options={campusOptions} value={form.campusGuid} onChange={v => setField('campusGuid', v)} isLoading={campusesQuery.isLoading} />
          </div>
          <div className="fg m-0">
            <label className="lbl">Learning Mode</label>
            <SearchSelect placeholder="All modes" options={LEARNING_MODE_OPTIONS} value={form.learningMode} onChange={v => setField('learningMode', v)} />
          </div>
          <div className="fg m-0">
            <label className="lbl">Reg Status</label>
            <SearchSelect placeholder="All statuses" options={REG_STATUS_OPTIONS} value={form.regStatus} onChange={v => setField('regStatus', v)} />
          </div>
          <div className="fg m-0 span2">
            <label className="lbl">Search</label>
            <input
              className="ctrl" type="text" placeholder="Student name or reg no…"
              value={form.searchTerm} onChange={e => setField('searchTerm', e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && !processing) handleProcess() }}
            />
          </div>
        </div>
      </FilterPanel>

      <div className="card">
        {!saved ? (
          <div className="rpt-empty">
            <i className="lni lni-bar-chart" aria-hidden="true" />
            <div className="rpt-empty-title">Choose filters, then Process</div>
            <div style={{ fontSize: 13 }}>Process with no filters to list every student.</div>
          </div>
        ) : firstPageFailed ? (
          <div className="rpt-empty">
            <i className="lni lni-warning" aria-hidden="true" style={{ color: 'var(--red)' }} />
            <div className="rpt-empty-title">Couldn’t load the report</div>
            <div style={{ fontSize: 13, marginBottom: 14 }}>{reportErrorMessage(preview.error, 'Something went wrong. Please try again.')}</div>
            <button className="btn btn-neu btn-sm" onClick={() => preview.refetch()}><i className="lni lni-reload" aria-hidden="true" /> Try again</button>
          </div>
        ) : !hasResult ? (
          <div className="rpt-empty">
            <i className="lni lni-spinner-arrow spin" aria-hidden="true" />
            <div className="rpt-empty-title">Building the report…</div>
          </div>
        ) : (
          <>
            <div className="rpt-results-hdr">
              <div className="rpt-count">
                <strong>{fmtReportCount(totalCount)}</strong> {totalCount === 1 ? 'student' : 'students'}
              </div>
              {!isEmpty && (
                <ReportExportControls
                  resetKey={runId}
                  mockFileName="Student_List_Report.xlsx"
                  startExport={() => exportStudentListReport(saved)}
                  hideWithoutPermission
                />
              )}
            </div>

            {isEmpty ? (
              <div className="rpt-empty">
                <i className="lni lni-search-alt" aria-hidden="true" />
                <div className="rpt-empty-title">No students for these filters</div>
              </div>
            ) : (
              <ScrollTable key={runId} className="rpt-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Reg No</th><th>Student Name</th><th>Programme Code</th><th>Programme</th><th>Semester</th>
                      <th>Batch</th><th>Academic Intake</th><th>Reg Status</th><th>Nationality</th><th>Joined Intake</th>
                      <th>Campus</th><th>Learning Mode</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(r => (
                      <tr key={r.studentGuid} className={r.regStatusName && MUTED_STATUSES.has(r.regStatusName) ? 'text-g400' : undefined}>
                        <td className="rpt-mono">{r.studentRegNo || '—'}</td>
                        <td>{r.studentName || '—'}</td>
                        <td className="rpt-mono">{r.programCode || '—'}</td>
                        <td>{r.programName || '—'}</td>
                        <td>{r.semesterName || '—'}</td>
                        <td className="rpt-mono">{r.batchCode || '—'}</td>
                        <td className="rpt-mono">{r.academicIntake ?? '—'}</td>
                        <td>{r.regStatusName ? <span className={`badge ${STATUS_BADGE[r.regStatusName] ?? 'badge-blue'}`}>{r.regStatusName}</span> : '—'}</td>
                        <td>{r.nationality || '—'}</td>
                        <td>{r.joinedIntakeName || '—'}</td>
                        <td>{r.campusName || '—'}</td>
                        <td>{r.learningModeLabel || '—'}</td>
                      </tr>
                    ))}
                    <tr ref={sentinelRef} className="rpt-foot-row">
                      <td colSpan={COLS}>
                        {nextPageFailed ? (
                          <span className="inline-flex items-center gap-3">
                            <span style={{ color: 'var(--red)' }}>Couldn’t load more students.</span>
                            <button className="btn btn-neu btn-sm" onClick={() => preview.fetchNextPage()}><i className="lni lni-reload" aria-hidden="true" /> Retry</button>
                          </span>
                        ) : preview.hasNextPage ? (
                          <span className="inline-flex items-center gap-2"><i className="lni lni-spinner-arrow spin" aria-hidden="true" /> Loading more…</span>
                        ) : (
                          <span>End of report · {fmtReportCount(rows.length)} students</span>
                        )}
                      </td>
                    </tr>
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
