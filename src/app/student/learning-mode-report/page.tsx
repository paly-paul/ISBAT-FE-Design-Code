'use client'
import { useEffect, useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { SearchSelect } from '@/components/SearchSelect'
import { ScrollTable } from '@/components/ScrollTable'
import { Pagination } from '@/components/Pagination'
import { FilterPanel } from '@/components/FilterPanel'
import { ReportExportControls } from '@/components/finance/ReportExportControls'
import { useCampusDropdown } from '@/hooks/config/useCampuses'
import { useIntakesDropdown } from '@/hooks/academic/useIntakes'
import { LEARNING_MODE_KEY, useLearningModeOptions, useLearningModeReport } from '@/hooks/student/useLearningMode'
import { LearningModeReportFilters, exportLearningModeReport } from '@/lib/api/student/learningMode'
import { fmtReportCount, reportErrorMessage } from '@/lib/reportFormat'

// Learning Mode Report — erp-docs/pages/students/student-learning-mode-page.md,
// "Run the roster report" (updated 2026-12-21). Campus, Learning Mode, Change
// Request Status, Intake and Search, all optional (no campus = all campuses).
// Load → GET /students/learning-mode/report, paged from totalCount → Export
// with the same filters (POST /report/export, reportType LEARNING_MODE).
// Split out of the Learning Mode page on 2026-09-29.

// The doc's own default is 25 — narrowed to 10 to match this app's usual
// table-page-size convention.
const PAGE_SIZE = 10
const COLS = 9

// No lookup API: 1 = Applied (pending approval), 2 = Approved.
const CHANGE_STATUS_OPTIONS = [
  { value: '1', label: 'Pending approval' },
  { value: '2', label: 'Approved' },
]

interface FormState { campusGuid: string; mode: string; changeStatus: string; intakeGuid: string; search: string }
const EMPTY_FORM: FormState = { campusGuid: '', mode: '', changeStatus: '', intakeGuid: '', search: '' }
interface Saved { filters: LearningModeReportFilters; chips: { label: string; value: string }[] }

export default function Page() {
  const { data: modeOptions = [], isLoading: modesLoading } = useLearningModeOptions()
  const { data: campuses = [], isLoading: campusesLoading } = useCampusDropdown()
  const { data: intakes = [], isLoading: intakesLoading } = useIntakesDropdown()
  const campusOptions = useMemo(() => campuses.map(c => ({ value: c.campusGuid, label: c.campusName })), [campuses])
  const modeSelectOptions = useMemo(() => modeOptions.map(o => ({ value: String(o.value), label: o.label })), [modeOptions])
  const intakeOptions = useMemo(() => intakes.map(i => ({ value: i.intakeGuid, label: i.description })), [intakes])

  // ── Form ────────────────────────────────────────────────────────────────
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [filtersOpen, setFiltersOpen] = useState(true)
  function setField<K extends keyof FormState>(k: K, v: FormState[K]) { setForm(prev => ({ ...prev, [k]: v })) }

  // ── Load: the saved copy of the filters ─────────────────────────────────
  const [saved, setSaved] = useState<Saved | null>(null)
  const [runId, setRunId] = useState(0)
  const [page, setPage] = useState(1)
  const [cleared, setCleared] = useState(false)
  const qc = useQueryClient()
  const report = useLearningModeReport(saved?.filters ?? null, page, PAGE_SIZE)

  function handleLoad() {
    const search = form.search.trim().slice(0, 50)
    const label = (opts: { value: string; label: string }[], v: string) => opts.find(o => o.value === v)?.label ?? v
    const chips = [
      { label: 'Campus', value: form.campusGuid ? label(campusOptions, form.campusGuid) : 'All campuses' },
      ...(form.mode ? [{ label: 'Mode', value: label(modeSelectOptions, form.mode) }] : []),
      ...(form.changeStatus ? [{ label: 'Change request', value: label(CHANGE_STATUS_OPTIONS, form.changeStatus) }] : []),
      ...(form.intakeGuid ? [{ label: 'Intake', value: label(intakeOptions, form.intakeGuid) }] : []),
      ...(search ? [{ label: 'Search', value: search }] : []),
    ]
    const filters: LearningModeReportFilters = {
      campusGuid: form.campusGuid || null,
      learningMode: form.mode ? Number(form.mode) : null,
      learningModeChangeStatus: form.changeStatus ? (Number(form.changeStatus) as 1 | 2) : null,
      intakeGuid: form.intakeGuid || null,
      search: search || null,
    }
    // Same filters on page 1: the query key doesn't change, so load again.
    if (saved && page === 1 && JSON.stringify(filters) === JSON.stringify(saved.filters)) report.refetch()
    setSaved({ filters, chips })
    setPage(1)
    setRunId(r => r + 1)
    setFiltersOpen(false)
  }

  // Back to how the page opened: default filters and no report.
  function handleReset() {
    setForm(EMPTY_FORM)
    setSaved(null)
    setPage(1)
    setCleared(true)
    // So the same filters load fresh rows, not the ones just cleared.
    qc.removeQueries({ queryKey: [...LEARNING_MODE_KEY, 'report'] })
  }

  // While a report loads the hook keeps the last rows; after a Reset those are
  // the cleared ones, so they stay hidden until the new report arrives.
  useEffect(() => {
    if (cleared && saved && report.data && !report.isPlaceholderData) setCleared(false)
  }, [cleared, saved, report.data, report.isPlaceholderData])
  const data = cleared && report.isPlaceholderData ? undefined : report.data
  const items = data?.items ?? []
  const total = data?.totalCount ?? 0
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const loading = report.isFetching
  const isEmpty = !!data && total === 0

  return (
    <div className="page active">
      <div className="pg-hdr">
        <div>
          <div className="pg-title">Learning Mode Report</div>
          <div className="pg-sub">Active, registered students by learning mode (campus, blended or online)</div>
        </div>
      </div>

      <FilterPanel
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        activeCount={saved ? saved.chips.length : 0}
        leading={saved ? (
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-g500" style={{ fontSize: 'var(--fs-sm)', fontWeight: 600 }}>Showing</span>
            <div className="rpt-recap" style={{ flex: 1 }}>
              {saved.chips.map(c => <span key={c.label} className="rpt-chip"><span className="rpt-chip-lbl">{c.label}</span>{c.value}</span>)}
            </div>
          </div>
        ) : (
          <span className="text-g400" style={{ fontSize: 'var(--fs-sm)' }}>Choose filters, then Load</span>
        )}
        footer={<>
          <span className="text-g400 mr-auto" style={{ fontSize: 'var(--fs-sm)' }}>All filters are optional. No campus shows every campus.</span>
          <button type="button" className="btn btn-neu btn-sm" onClick={handleReset}>Reset</button>
          <button type="button" className="btn btn-primary btn-sm" onClick={handleLoad} disabled={loading} aria-busy={loading}>
            <i className={`lni ${loading ? 'lni-spinner-arrow spin' : 'lni-play'}`} aria-hidden="true" /> {loading ? 'Loading…' : 'Load'}
          </button>
        </>}
      >
        <div className="rpt-filter-grid" id="rpt-filters">
          <div className="fg m-0">
            <label className="lbl">Campus</label>
            <SearchSelect placeholder="All campuses" options={campusOptions} value={form.campusGuid} onChange={v => setField('campusGuid', v)} isLoading={campusesLoading} />
          </div>
          <div className="fg m-0">
            <label className="lbl">Learning Mode</label>
            <SearchSelect placeholder="All modes" options={modeSelectOptions} value={form.mode} onChange={v => setField('mode', v)} isLoading={modesLoading} />
          </div>
          <div className="fg m-0">
            <label className="lbl">Change Request Status</label>
            <SearchSelect placeholder="All students" options={CHANGE_STATUS_OPTIONS} value={form.changeStatus} onChange={v => setField('changeStatus', v)} />
          </div>
          <div className="fg m-0">
            <label className="lbl">Intake</label>
            <SearchSelect placeholder="All intakes" options={intakeOptions} value={form.intakeGuid} onChange={v => setField('intakeGuid', v)} isLoading={intakesLoading} />
          </div>
          <div className="fg m-0">
            <label className="lbl">Search</label>
            <input
              className="ctrl" type="text" maxLength={50} placeholder="Student number, reg. no, or name…"
              value={form.search} onChange={e => setField('search', e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && !loading) handleLoad() }}
            />
          </div>
        </div>
      </FilterPanel>

      <div className="card">
        {!saved ? (
          <div className="rpt-empty">
            <i className="lni lni-bar-chart" aria-hidden="true" />
            <div className="rpt-empty-title">Choose filters, then Load</div>
          </div>
        ) : report.isError ? (
          <div className="rpt-empty">
            <i className="lni lni-warning" aria-hidden="true" style={{ color: 'var(--red)' }} />
            <div className="rpt-empty-title">Couldn’t load the report</div>
            <div style={{ fontSize: 13 }}>{reportErrorMessage(report.error, 'Something went wrong. Please try again.')}</div>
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
                <strong>{fmtReportCount(total)}</strong> {total === 1 ? 'student' : 'students'}
              </div>
              {!isEmpty && (
                <ReportExportControls
                  resetKey={runId}
                  mockFileName="Learning_Mode_Report.xlsx"
                  hideWithoutPermission
                  startExport={() => exportLearningModeReport(saved.filters)}
                />
              )}
            </div>

            {isEmpty ? (
              <div className="rpt-empty">
                <i className="lni lni-search-alt" aria-hidden="true" />
                <div className="rpt-empty-title">No students match these filters</div>
              </div>
            ) : (
              <>
                <ScrollTable key={runId} className="rpt-scroll">
                  <table style={{ opacity: report.isPlaceholderData ? 0.6 : 1 }}>
                    <thead>
                      <tr>
                        <th>Reg No</th><th>Student No.</th><th>Student Name</th><th>Campus</th><th>Programme Code</th>
                        <th>Programme</th><th>Semester</th><th>Batch</th><th>Learning Mode</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map(r => (
                        <tr key={r.studentGuid}>
                          <td className="rpt-mono">{r.studentRegNo ?? '—'}</td>
                          <td className="rpt-mono">{r.studentNum ?? '—'}</td>
                          <td><strong>{r.studentName ?? '—'}</strong></td>
                          <td>{r.campusName ?? '—'}</td>
                          <td className="rpt-mono">{r.programCode ?? '—'}</td>
                          <td>{r.programName ?? '—'}</td>
                          <td>{r.semesterName ?? '—'}</td>
                          <td>{r.batchCode ?? '—'}</td>
                          <td><span className="pill pill-blue">{r.learningModeLabel}</span></td>
                        </tr>
                      ))}
                      {items.length === 0 && (
                        <tr><td colSpan={COLS} className="text-g400 text-center">No students on this page.</td></tr>
                      )}
                    </tbody>
                  </table>
                </ScrollTable>
                <Pagination page={page} totalPages={totalPages} totalCount={total} itemLabel="students" onPageChange={setPage} />
              </>
            )}
          </>
        )}
      </div>
    </div>
  )
}
