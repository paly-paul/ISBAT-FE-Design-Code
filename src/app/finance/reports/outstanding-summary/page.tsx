'use client'
import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ScrollTable } from '@/components/ScrollTable'
import { SearchSelect } from '@/components/SearchSelect'
import { MultiSelect } from '@/components/MultiSelect'
import { ReportExportControls } from '@/components/finance/ReportExportControls'
import { FilterPanel } from '@/components/FilterPanel'
import { useIntakesDropdown } from '@/hooks/academic/useIntakes'
import { getCampusDropdown } from '@/lib/api/academic/campus'
import { NOT_CLEARED_OPTIONS, PAYMENT_PERCENTAGE_STATUS_OPTIONS } from '@/lib/api/finance/paymentPercentageReport'
import { OutstandingSummaryFilters, OutstandingSummaryTotals, exportOutstandingSummary, getOutstandingSummaryPreview } from '@/lib/api/finance/outstandingSummaryReport'
import { fmtReportCount, reportErrorMessage } from '@/lib/reportFormat'

// Outstanding Fee Summary (RPT-053) — erp-docs/pages/finance/
// outstanding-summary-report-page.md. Student counts per programme group and
// semester; every row in one response (no paging). Numbers shown as received.

interface FormState {
  intakeGuid: string
  campusGuid: string
  regStatuses: string[]    // MultiSelect values; sent as numbers
  clearedPercent: string   // '' = all levels
}
function emptyForm(currentIntakeGuid: string): FormState {
  return { intakeGuid: currentIntakeGuid, campusGuid: '', regStatuses: ['1'], clearedPercent: '' }
}

const STATUS_OPTIONS = PAYMENT_PERCENTAGE_STATUS_OPTIONS.map(s => ({ value: String(s.value), label: s.label }))
const CLEARED_OPTIONS = [{ value: '', label: 'All levels' }, ...NOT_CLEARED_OPTIONS.map(n => ({ value: String(n), label: `${n}%` }))]
// The columns shown when Cleared is empty, matched to clearedLevels[].level.
const LEVEL_COLUMNS = [{ level: 50, label: '50%+' }, { level: 75, label: '75%+' }, { level: 80, label: '80%+' }, { level: 100, label: '100%' }]

export default function OutstandingSummaryReportPage() {
  const intakesQuery = useIntakesDropdown()
  const currentIntakeGuid = intakesQuery.data?.find(i => i.currentIntake)?.intakeGuid ?? ''
  const campusesQuery = useQuery({ queryKey: ['academic', 'campus', 'dropdown'], queryFn: getCampusDropdown })

  const intakeOptions = useMemo(() => (intakesQuery.data ?? []).map(i => ({ value: i.intakeGuid, label: `${i.intakeCode} — ${i.description}${i.currentIntake ? ' (current)' : ''}` })), [intakesQuery.data])
  const campusOptions = useMemo(() => [{ value: '', label: 'All campuses' }, ...(campusesQuery.data ?? []).map(c => ({ value: c.campusGuid, label: c.campusName }))], [campusesQuery.data])

  const [form, setForm] = useState<FormState>(() => emptyForm(''))
  const [filtersOpen, setFiltersOpen] = useState(true)
  function setField<K extends keyof FormState>(k: K, v: FormState[K]) { setForm(prev => ({ ...prev, [k]: v })) }

  // Preselect the current intake once the list arrives (if nothing picked yet).
  useEffect(() => {
    if (currentIntakeGuid) setForm(prev => (prev.intakeGuid ? prev : { ...prev, intakeGuid: currentIntakeGuid }))
  }, [currentIntakeGuid])

  // ── Process: the saved copy of the filters ──────────────────────────────
  const [saved, setSaved] = useState<OutstandingSummaryFilters | null>(null)
  const [savedForm, setSavedForm] = useState<FormState | null>(null)
  const [runId, setRunId] = useState(0)

  function handleProcess() {
    setSaved({
      clearedPercent: form.clearedPercent ? Number(form.clearedPercent) : undefined,
      intakeGuid: form.intakeGuid || undefined,
      campusGuid: form.campusGuid || undefined,
      regStatuses: form.regStatuses.map(Number).sort(),
    })
    setSavedForm(form)
    setRunId(r => r + 1)
    setFiltersOpen(false)
  }

  // Back to how the page opened: default filters and no report.
  function handleReset() {
    setForm(emptyForm(currentIntakeGuid))
    setSaved(null)
    setSavedForm(null)
  }

  const preview = useQuery({
    queryKey: ['finance', 'outstanding-summary-report', runId, saved],
    queryFn: () => getOutstandingSummaryPreview(saved as OutstandingSummaryFilters),
    enabled: !!saved,
    gcTime: 0,
  })
  const result = preview.data
  const processing = preview.isFetching

  const recap = useMemo(() => {
    if (!savedForm) return []
    const f = savedForm
    const label = (opts: { value: string; label: string }[], v: string) => opts.find(o => o.value === v)?.label ?? 'Selected'
    const resultIntake = result?.intake
    return [
      { label: 'Intake', value: f.intakeGuid ? label(intakeOptions, f.intakeGuid) : (resultIntake ? `${resultIntake.intakeCode} — ${resultIntake.description}` : 'Current intake') },
      { label: 'Campus', value: label(campusOptions, f.campusGuid) },
      { label: 'Status', value: (f.regStatuses.length ? f.regStatuses : ['1']).map(s => label(STATUS_OPTIONS, s)).join(', ') },
      { label: 'Cleared', value: label(CLEARED_OPTIONS, f.clearedPercent) },
    ]
  }, [savedForm, intakeOptions, campusOptions, result])

  const allLevels = !!saved && saved.clearedPercent == null
  const count = (n: number | null | undefined) => (n == null ? '-' : fmtReportCount(n))
  const pct = (n: number | null | undefined) => (n == null ? '-' : `${n}%`)
  const levelOf = (f: OutstandingSummaryTotals, level: number) => f.clearedLevels?.find(l => l.level === level)
  const dash = (v: string | number | null) => (v == null || v === '' ? '-' : v)

  return (
    <div className="page active">
      <div className="pg-hdr">
        <div>
          <div className="pg-title">Outstanding Fee Summary</div>
          <div className="pg-sub">Students who have cleared at least the chosen share of the current semester fee, per programme group and semester</div>
        </div>
      </div>

      <FilterPanel
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        activeCount={recap.length}
        leading={recap.length > 0 ? (
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-g500" style={{ fontSize: 'var(--fs-sm)', fontWeight: 600 }}>Showing</span>
            <div className="rpt-recap" style={{ flex: 1 }}>
              {recap.map(c => <span key={c.label} className="rpt-chip"><span className="rpt-chip-lbl">{c.label}</span>{c.value}</span>)}
            </div>
          </div>
        ) : (
          <span className="text-g400" style={{ fontSize: 'var(--fs-sm)' }}>Set filters, then Process</span>
        )}
        footer={<>
          <span className="text-g400 mr-auto" style={{ fontSize: 'var(--fs-sm)' }}>Every filter is optional.</span>
          <button type="button" className="btn btn-neu btn-sm" onClick={handleReset}>Reset</button>
          <button type="button" className="btn btn-primary btn-sm" onClick={handleProcess} disabled={processing} aria-busy={processing}>
            <i className={`lni ${processing ? 'lni-spinner-arrow spin' : 'lni-play'}`} aria-hidden="true" /> {processing ? 'Processing…' : 'Process'}
          </button>
        </>}
      >
        <div className="rpt-filter-grid" id="rpt-filters">
          <div className="fg m-0">
            <label className="lbl">Intake</label>
            <SearchSelect placeholder="Current intake" options={intakeOptions} value={form.intakeGuid} onChange={v => setField('intakeGuid', v)} isLoading={intakesQuery.isLoading} />
          </div>
          <div className="fg m-0">
            <label className="lbl">Campus</label>
            <SearchSelect placeholder="All campuses" options={campusOptions} value={form.campusGuid} onChange={v => setField('campusGuid', v)} isLoading={campusesQuery.isLoading} />
          </div>
          <div className="fg m-0">
            <label className="lbl">Status</label>
            <MultiSelect placeholder="Registered" options={STATUS_OPTIONS} value={form.regStatuses} onChange={v => setField('regStatuses', v)} />
          </div>
          <div className="fg m-0">
            <label className="lbl">Cleared</label>
            <SearchSelect placeholder="All levels" options={CLEARED_OPTIONS} value={form.clearedPercent} onChange={v => setField('clearedPercent', v)} />
          </div>
        </div>
      </FilterPanel>

      <div className="card">
        {!saved ? (
          <div className="rpt-empty">
            <i className="lni lni-bar-chart" aria-hidden="true" />
            <div className="rpt-empty-title">Set filters, then Process</div>
          </div>
        ) : preview.isError ? (
          <div className="rpt-empty">
            <i className="lni lni-warning" aria-hidden="true" style={{ color: 'var(--red)' }} />
            <div className="rpt-empty-title">Couldn’t load the report</div>
            <div style={{ fontSize: 13, marginBottom: 14 }}>{reportErrorMessage(preview.error, 'Something went wrong. Please try again.')}</div>
            <button className="btn btn-neu btn-sm" onClick={() => preview.refetch()}><i className="lni lni-reload" aria-hidden="true" /> Try again</button>
          </div>
        ) : !result ? (
          <div className="rpt-empty">
            <i className="lni lni-spinner-arrow spin" aria-hidden="true" />
            <div className="rpt-empty-title">Building the report…</div>
          </div>
        ) : result.rows.length === 0 ? (
          <div className="rpt-empty">
            <i className="lni lni-search-alt" aria-hidden="true" />
            <div className="rpt-empty-title">No students for these filters</div>
          </div>
        ) : (
          <>
            <div className="rpt-results-hdr">
              <div />
              <ReportExportControls
                resetKey={runId}
                mockFileName="Outstanding_Fee_Summary.xlsx"
                startExport={() => exportOutstandingSummary(saved)}
                hideWithoutPermission
              />
            </div>
            {/* Whole-report figures, exactly as returned. */}
            {result.totals && (
              <div className="rpt-summary" style={{ marginTop: 0, marginBottom: 12 }} aria-label="Totals">
                <div className="rpt-sum-cur">
                  <span className="rpt-sum-code">Total students</span>
                  <span className="rpt-sum-total">{count(result.totals.totalStudents)}</span>
                </div>
                {allLevels ? LEVEL_COLUMNS.map(c => (
                  <div key={c.level} className="rpt-sum-cur">
                    <span className="rpt-sum-code">{c.label}</span>
                    <span className="rpt-sum-total">{count(levelOf(result.totals!, c.level)?.clearedStudents)}</span>
                    <span className="rpt-sum-meta">{pct(levelOf(result.totals!, c.level)?.clearedPercent)}</span>
                  </div>
                )) : (
                  <div className="rpt-sum-cur">
                    <span className="rpt-sum-code">Cleared</span>
                    <span className="rpt-sum-total">{count(result.totals.clearedStudents)}</span>
                    <span className="rpt-sum-meta">{pct(result.totals.clearedPercent)}</span>
                  </div>
                )}
              </div>
            )}
            <ScrollTable className="rpt-scroll">
              <table>
                <thead>
                  <tr><th>Programme</th><th>Semester</th><th className="num">Total Students</th>{allLevels
                    ? LEVEL_COLUMNS.map(c => <th key={c.level} className="num">{c.label}</th>)
                    : <><th className="num">Cleared Students</th><th className="num">% of Cleared Students</th></>}</tr>
                </thead>
                <tbody>
                  {result.rows.map((r, i) => (
                    <tr key={`${r.programGroupName ?? ''}-${r.semCode ?? ''}-${i}`}>
                      <td>{dash(r.programGroupName)}</td>
                      <td>{dash(r.semCode)}</td>
                      <td className="num">{fmtReportCount(r.totalStudents)}</td>
                      {allLevels
                        ? LEVEL_COLUMNS.map(c => <td key={c.level} className="num">{count(levelOf(r, c.level)?.clearedStudents)}</td>)
                        : <><td className="num">{count(r.clearedStudents)}</td><td className="num">{pct(r.clearedPercent)}</td></>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollTable>
          </>
        )}
      </div>
    </div>
  )
}
