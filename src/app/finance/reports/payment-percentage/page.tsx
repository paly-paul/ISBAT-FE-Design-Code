'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { ScrollTable } from '@/components/ScrollTable'
import { SearchSelect } from '@/components/SearchSelect'
import { ReportExportControls } from '@/components/finance/ReportExportControls'
import { FilterPanel } from '@/components/FilterPanel'
import { useIntakesDropdown } from '@/hooks/academic/useIntakes'
import { getCampusDropdown } from '@/lib/api/academic/campus'
import { getApprovedProgramsByCampus, getProgramDropdown } from '@/lib/api/academic/programMaster'
import { getBatchDropdown } from '@/lib/api/academic/batch'
import { codeName } from '@/lib/codeName'
import {
  NOT_CLEARED_OPTIONS, PAYMENT_PERCENTAGE_STATUS_OPTIONS,
  PaymentPercentageFilters, PaymentPercentageRow,
  exportPaymentPercentageReport, getPaymentPercentagePreview,
} from '@/lib/api/finance/paymentPercentageReport'
import { fmtReportCount, reportErrorMessage } from '@/lib/reportFormat'

// Student Payment Percentage (RPT-055) — erp-docs/pages/finance/
// payment-percentage-report-page.md. Works like the Outstanding Report:
// Process → page 1 (15 rows) → infinite scroll → Export to Excel in the
// background. No summary panel, no PDF.

interface FormState {
  intakeGuid: string
  campusGuid: string
  programGuid: string
  batchGuid: string
  notClearedPercent: string   // '' = Everyone
  regStatus: string           // '' = All statuses
}
function emptyForm(currentIntakeGuid: string): FormState {
  return { intakeGuid: currentIntakeGuid, campusGuid: '', programGuid: '', batchGuid: '', notClearedPercent: '', regStatus: '' }
}

function toFilters(f: FormState): PaymentPercentageFilters {
  return {
    intakeGuid: f.intakeGuid || undefined,
    campusGuid: f.campusGuid || undefined,
    programGuid: f.programGuid || undefined,
    batchGuid: f.batchGuid || undefined,
    notClearedPercent: f.notClearedPercent ? Number(f.notClearedPercent) : undefined,
    regStatus: f.regStatus ? Number(f.regStatus) : undefined,
  }
}

const NOT_CLEARED_SELECT = [{ value: '', label: 'Everyone' }, ...NOT_CLEARED_OPTIONS.map(n => ({ value: String(n), label: `${n}%` }))]
const STATUS_SELECT = [{ value: '', label: 'All statuses' }, ...PAYMENT_PERCENTAGE_STATUS_OPTIONS.map(s => ({ value: String(s.value), label: s.label }))]

const dash = (v: string | null | undefined) => (v?.trim() ? v : '-')

export default function PaymentPercentageReportPage() {
  // ── Filter dropdowns ────────────────────────────────────────────────────
  const intakesQuery = useIntakesDropdown()
  const currentIntakeGuid = intakesQuery.data?.find(i => i.currentIntake)?.intakeGuid ?? ''

  const [form, setForm] = useState<FormState>(() => emptyForm(''))
  const [filtersOpen, setFiltersOpen] = useState(true)
  function setField<K extends keyof FormState>(k: K, v: FormState[K]) {
    setForm(prev => ({ ...prev, [k]: v }))
  }

  // Preselect the current intake once the list arrives (if nothing picked yet).
  useEffect(() => {
    if (currentIntakeGuid) setForm(prev => (prev.intakeGuid ? prev : { ...prev, intakeGuid: currentIntakeGuid }))
  }, [currentIntakeGuid])

  const campusesQuery = useQuery({ queryKey: ['academic', 'campus', 'dropdown'], queryFn: getCampusDropdown })
  // Without a campus the dropdown lists all programmes.
  const programsQuery = useQuery<{ programGuid: string; programCode: string; programName: string }[]>({
    queryKey: ['academic', 'program-master', 'dropdown', form.campusGuid],
    queryFn: () => (form.campusGuid ? getApprovedProgramsByCampus(form.campusGuid) : getProgramDropdown()),
  })
  const batchesQuery = useQuery({
    queryKey: ['academic', 'batches', 'dropdown', form.programGuid],
    queryFn: () => getBatchDropdown(form.programGuid),
    enabled: !!form.programGuid,
  })

  const intakeOptions = useMemo(() => (intakesQuery.data ?? []).map(i => ({ value: i.intakeGuid, label: `${i.intakeCode} — ${i.description}${i.currentIntake ? ' (current)' : ''}` })), [intakesQuery.data])
  const campusOptions = useMemo(() => (campusesQuery.data ?? []).map(c => ({ value: c.campusGuid, label: c.campusName })), [campusesQuery.data])
  const programOptions = useMemo(() => (programsQuery.data ?? []).map(p => ({ value: p.programGuid, label: codeName(p.programCode, p.programName) || p.programName })), [programsQuery.data])
  const batchOptions = useMemo(() => (batchesQuery.data ?? []).map(b => ({ value: b.batchGuid, label: b.batchCode })), [batchesQuery.data])

  // Changing Campus clears Programme and Batch; changing Programme clears Batch.
  function pickCampus(v: string) { setForm(prev => ({ ...prev, campusGuid: v, programGuid: '', batchGuid: '' })) }
  function pickProgram(v: string) { setForm(prev => ({ ...prev, programGuid: v, batchGuid: '' })) }

  // ── Process: the saved copy of the filters ──────────────────────────────
  const [saved, setSaved] = useState<PaymentPercentageFilters | null>(null)
  const [savedForm, setSavedForm] = useState<FormState | null>(null)
  const [runId, setRunId] = useState(0)

  function handleProcess() {
    setSaved(toFilters(form))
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

  // ── Preview: page 1, then infinite scroll ───────────────────────────────
  const preview = useInfiniteQuery({
    queryKey: ['finance', 'payment-percentage-report', runId, saved],
    queryFn: ({ pageParam }) => getPaymentPercentagePreview(saved as PaymentPercentageFilters, pageParam),
    initialPageParam: 1,
    getNextPageParam: (last, all) => {
      const loaded = all.reduce((n, p) => n + p.rows.items.length, 0)
      return loaded < last.rows.totalCount && last.rows.items.length > 0 ? all.length + 1 : undefined
    },
    enabled: !!saved,
    gcTime: 0,
  })

  const pages = preview.data?.pages ?? []
  const rows: PaymentPercentageRow[] = useMemo(() => pages.flatMap(p => p.rows.items), [pages])
  const totalCount = pages[0]?.rows.totalCount ?? 0
  const resultIntake = pages[0]?.intake ?? null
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

  // Recap chips for the filters the CURRENT result was built from. With no
  // intake chosen, the intake the list was built for comes from the response.
  const recap = useMemo(() => {
    if (!savedForm) return []
    const f = savedForm
    const label = (opts: { value: string; label: string }[], v: string) => opts.find(o => o.value === v)?.label ?? 'Selected'
    const chips: { label: string; value: string }[] = []
    chips.push({ label: 'Intake', value: f.intakeGuid ? label(intakeOptions, f.intakeGuid) : (resultIntake ? `${resultIntake.intakeCode} — ${resultIntake.description}` : 'Current intake') })
    if (f.campusGuid) chips.push({ label: 'Campus', value: label(campusOptions, f.campusGuid) })
    if (f.programGuid) chips.push({ label: 'Programme', value: label(programOptions, f.programGuid) })
    if (f.batchGuid) chips.push({ label: 'Batch', value: label(batchOptions, f.batchGuid) })
    if (f.notClearedPercent) chips.push({ label: 'Not cleared', value: `${f.notClearedPercent}%` })
    if (f.regStatus) chips.push({ label: 'Status', value: label(STATUS_SELECT, f.regStatus) })
    return chips
  }, [savedForm, intakeOptions, campusOptions, programOptions, batchOptions, resultIntake])

  const COLS = 11

  // ── Render ──────────────────────────────────────────────────────────────
  return (
    <div className="page active">
      <div className="pg-hdr">
        <div>
          <div className="pg-title">Student Payment Percentage</div>
          <div className="pg-sub">How much of the current semester fee each student has paid</div>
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
          <span className="text-g400" style={{ fontSize: 'var(--fs-sm)' }}>Set filters, then Process</span>
        )}
        footer={<>
          <span className="text-g400 mr-auto" style={{ fontSize: 'var(--fs-sm)' }}>Every filter is optional.</span>
          <button type="button" className="btn btn-neu btn-sm" onClick={handleReset}>Reset</button>
          {/* Page 1 takes several seconds on a whole intake: loading state,
              and disabled until the response arrives. */}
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
            <SearchSelect placeholder="All campuses" options={campusOptions} value={form.campusGuid} onChange={pickCampus} isLoading={campusesQuery.isLoading} />
          </div>
          <div className="fg m-0">
            <label className="lbl">Programme</label>
            <SearchSelect placeholder="All programmes" options={programOptions} value={form.programGuid} onChange={pickProgram} isLoading={programsQuery.isFetching} />
          </div>
          <div className="fg m-0">
            <label className="lbl">Batch</label>
            <SearchSelect placeholder={form.programGuid ? 'All batches' : 'Choose a programme first'} options={batchOptions} value={form.batchGuid} onChange={v => setField('batchGuid', v)} disabled={!form.programGuid} isLoading={batchesQuery.isFetching} />
          </div>
          <div className="fg m-0">
            <label className="lbl">Not Cleared</label>
            <SearchSelect placeholder="Everyone" options={NOT_CLEARED_SELECT} value={form.notClearedPercent} onChange={v => setField('notClearedPercent', v)} />
          </div>
          <div className="fg m-0">
            <label className="lbl">Status</label>
            <SearchSelect placeholder="All statuses" options={STATUS_SELECT} value={form.regStatus} onChange={v => setField('regStatus', v)} />
          </div>
        </div>
      </FilterPanel>

      {/* Results */}
      <div className="card">
        {!saved ? (
          <div className="rpt-empty">
            <i className="lni lni-bar-chart" aria-hidden="true" />
            <div className="rpt-empty-title">Set filters, then Process</div>
            <div style={{ fontSize: 13 }}>The students appear here with how much of the current semester fee they have paid.</div>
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
            <div style={{ fontSize: 13 }}>This can take several seconds for a whole intake.</div>
          </div>
        ) : isEmpty ? (
          <div className="rpt-empty">
            <i className="lni lni-search-alt" aria-hidden="true" />
            <div className="rpt-empty-title">No students for these filters</div>
          </div>
        ) : (
          <>
            <div className="rpt-results-hdr">
              <div className="rpt-count">
                <strong>{fmtReportCount(totalCount)}</strong> students
              </div>
              <ReportExportControls
                resetKey={runId}
                mockFileName="Student_Payment_Percentage.xlsx"
                startExport={() => exportPaymentPercentageReport(saved)}
                hideWithoutPermission
              />
            </div>

            <ScrollTable className="rpt-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Student Number</th><th>Student Name</th><th>Batch</th><th>Semester</th><th>Programme</th>
                    <th>Campus</th><th>Email</th><th>Phone</th><th>Sponsor</th><th>Status</th><th className="num">Cleared %</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(r => (
                    <tr key={r.studentGuid}>
                      <td className="rpt-mono">{dash(r.studentNumber)}</td>
                      <td>{dash(r.studentName)}</td>
                      <td className="rpt-mono">{dash(r.batchCode)}</td>
                      <td>{dash(r.semesterName)}</td>
                      <td>{dash(r.programName)}</td>
                      <td>{dash(r.campusName)}</td>
                      <td>{dash(r.email)}</td>
                      <td className="rpt-mono">{dash(r.phone)}</td>
                      <td>{dash(r.sponsorCategory)}</td>
                      <td>{dash(r.regStatusName)}</td>
                      <td className="num">{r.clearedPercent == null ? '-' : `${r.clearedPercent}%`}</td>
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
          </>
        )}
      </div>
    </div>
  )
}
