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
import { getBatchDropdown } from '@/lib/api/academic/batch'
import { DropoutReportFilters, exportDropoutReport, getDropoutReportPreview } from '@/lib/api/student/dropoutReport'
import { fmtReportCount, reportErrorMessage } from '@/lib/reportFormat'

// Dropout Report (RPT-076) — erp-docs/pages/students/dropout-report-page.md.
// Process → 25 rows → infinite scroll → Export to Excel in the background.
// Programme: the page doc links GET /academic/programs/dropdown, which has no
// API doc, so the documented /academic/program-master/dropdown is used.

interface FormState { intakeGuid: string; campusGuid: string; programGuid: string; batchGuid: string }
const EMPTY_FORM: FormState = { intakeGuid: '', campusGuid: '', programGuid: '', batchGuid: '' }
const COLS = 10

export default function DropoutReportPage() {
  const intakesQuery = useIntakesDropdown()
  const campusesQuery = useCampusDropdown()
  const programsQuery = useProgramDropdown()

  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [filtersOpen, setFiltersOpen] = useState(true)
  function setField(k: keyof FormState, v: string) { setForm(prev => ({ ...prev, [k]: v })) }
  // Batches are listed for the chosen programme, so a new one clears the batch.
  function pickProgram(v: string) { setForm(prev => (v === prev.programGuid ? prev : { ...prev, programGuid: v, batchGuid: '' })) }

  const batchesQuery = useQuery({
    queryKey: ['academic', 'batches', 'dropdown', form.programGuid],
    queryFn: () => getBatchDropdown(form.programGuid || undefined),
    staleTime: 5 * 60 * 1000,
  })

  const intakeOptions = useMemo(() => (intakesQuery.data ?? []).map(i => ({ value: i.intakeGuid, label: `${i.intakeCode} — ${i.description}${i.currentIntake ? ' (current)' : ''}` })), [intakesQuery.data])
  const campusOptions = useMemo(() => (campusesQuery.data ?? []).map(c => ({ value: c.campusGuid, label: c.campusName })), [campusesQuery.data])
  const programOptions = useMemo(() => (programsQuery.data ?? []).map(p => ({ value: p.programGuid, label: `${p.programName} (${p.programCode})` })), [programsQuery.data])
  const batchOptions = useMemo(() => (batchesQuery.data ?? []).map(b => ({ value: b.batchGuid, label: b.batchCode })), [batchesQuery.data])
  const optionsError = intakesQuery.error ?? campusesQuery.error ?? programsQuery.error ?? batchesQuery.error

  // ── Process: the saved copy of the filters ──────────────────────────────
  // Every later page and the export reuse THIS, never the live form.
  const [saved, setSaved] = useState<DropoutReportFilters | null>(null)
  const [recap, setRecap] = useState<{ label: string; value: string }[]>([])
  const [runId, setRunId] = useState(0)

  function handleProcess() {
    const label = (opts: { value: string; label: string }[], v: string) => opts.find(o => o.value === v)?.label ?? '1 selected'
    const chips: { label: string; value: string }[] = []
    if (form.intakeGuid) chips.push({ label: 'Academic Intake', value: label(intakeOptions, form.intakeGuid) })
    if (form.campusGuid) chips.push({ label: 'Campus', value: label(campusOptions, form.campusGuid) })
    if (form.programGuid) chips.push({ label: 'Programme', value: label(programOptions, form.programGuid) })
    if (form.batchGuid) chips.push({ label: 'Batch', value: label(batchOptions, form.batchGuid) })
    setSaved({
      intakeGuid: form.intakeGuid || undefined,
      campusGuid: form.campusGuid || undefined,
      programGuid: form.programGuid || undefined,
      batchGuid: form.batchGuid || undefined,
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
    queryKey: ['students', 'dropout-report', runId, saved],
    queryFn: ({ pageParam }) => getDropoutReportPreview(saved as DropoutReportFilters, pageParam),
    initialPageParam: 1,
    getNextPageParam: (last, all) => {
      const loaded = all.reduce((n, p) => n + p.items.items.length, 0)
      return loaded < last.items.totalCount && last.items.items.length > 0 ? all.length + 1 : undefined
    },
    enabled: !!saved,
    gcTime: 0,
  })

  const pages = useMemo(() => preview.data?.pages ?? [], [preview.data])
  const rows = useMemo(() => pages.flatMap(p => p.items.items), [pages])
  const totalCount = pages[0]?.items.totalCount ?? 0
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
    <div className="page active" id="page-dropout-report">
      <div className="pg-hdr">
        <div>
          <h1 className="pg-title">Dropout Report</h1>
          <p className="pg-sub">Active students whose current registration status is Drop Out</p>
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
                : <span className="rpt-chip">All dropout students</span>}
            </div>
          </div>
        ) : (
          <span className="text-g400" style={{ fontSize: 'var(--fs-sm)' }}>Choose filters, then Process</span>
        )}
        footer={<>
          <span className="text-g400 mr-auto" style={{ fontSize: 'var(--fs-sm)' }}>All filters are optional. With none, every dropout student is listed.</span>
          <button type="button" className="btn btn-neu btn-sm" onClick={handleReset}>Reset</button>
          <button type="button" className="btn btn-primary btn-sm" onClick={handleProcess} disabled={processing} aria-busy={processing}>
            <i className={`lni ${processing ? 'lni-spinner-arrow spin' : 'lni-play'}`} aria-hidden="true" /> {processing ? 'Processing…' : 'Process'}
          </button>
        </>}
      >
        <div className="rpt-filter-grid">
          <div className="fg m-0">
            <label className="lbl">Academic Intake</label>
            <SearchSelect placeholder="Select intake" options={intakeOptions} value={form.intakeGuid} onChange={v => setField('intakeGuid', v)} isLoading={intakesQuery.isLoading} />
          </div>
          <div className="fg m-0">
            <label className="lbl">Campus</label>
            <SearchSelect placeholder="Select campus" options={campusOptions} value={form.campusGuid} onChange={v => setField('campusGuid', v)} isLoading={campusesQuery.isLoading} />
          </div>
          <div className="fg m-0">
            <label className="lbl">Programme</label>
            <SearchSelect placeholder="Select programme" options={programOptions} value={form.programGuid} onChange={pickProgram} isLoading={programsQuery.isLoading} />
          </div>
          <div className="fg m-0">
            <label className="lbl">Batch</label>
            <SearchSelect placeholder="Select batch" options={batchOptions} value={form.batchGuid} onChange={v => setField('batchGuid', v)} isLoading={batchesQuery.isFetching} />
          </div>
        </div>
        {optionsError && (
          <div role="alert" style={{ color: 'var(--red)', fontSize: 'var(--fs-sm)', marginTop: 10 }}>
            {reportErrorMessage(optionsError, 'Some filter options could not be loaded.')}
          </div>
        )}
      </FilterPanel>

      <div className="card">
        {!saved ? (
          <div className="rpt-empty">
            <i className="lni lni-users" aria-hidden="true" />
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
            <div className="rpt-empty-title">No dropout students for these filters</div>
          </div>
        ) : (
          <>
            <div className="rpt-results-hdr">
              <div className="rpt-count">
                <strong>{fmtReportCount(totalCount)}</strong> {totalCount === 1 ? 'student' : 'students'}
              </div>
              <ReportExportControls
                hideWithoutPermission
                resetKey={runId}
                mockFileName="Dropout_Report.xlsx"
                startExport={() => exportDropoutReport(saved)}
              />
            </div>

            <ScrollTable key={runId} className="rpt-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Reg No</th><th>Student Name</th><th>Programme</th><th>Program Code</th><th>Program Name</th>
                    <th>Semester</th><th>Batch</th><th>DropOut Intake</th><th>Email</th><th>Phone</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(r => (
                    <tr key={r.studentGuid}>
                      <td className="rpt-mono">{r.studentRegNo || '—'}</td>
                      <td style={{ fontWeight: 600 }}>{r.studentName || '—'}</td>
                      <td className="rpt-mono">{r.programmeGroupCode || '—'}</td>
                      <td className="rpt-mono">{r.programCode || '—'}</td>
                      <td>{r.programName || '—'}</td>
                      <td>{r.semesterName || '—'}</td>
                      <td className="rpt-mono">{r.batchCode || '—'}</td>
                      <td>{r.academicIntakeName || '—'}</td>
                      <td>{r.email || '—'}</td>
                      <td className="rpt-mono">{r.phone || '—'}</td>
                    </tr>
                  ))}
                  <tr ref={sentinelRef} className="rpt-foot-row">
                    <td colSpan={COLS}>
                      {preview.isFetchNextPageError ? (
                        <span className="inline-flex items-center gap-3">
                          <span style={{ color: 'var(--red)' }}>Couldn’t load more students.</span>
                          <button type="button" className="btn btn-neu btn-sm" onClick={() => { void preview.fetchNextPage() }}><i className="lni lni-reload" aria-hidden="true" /> Retry</button>
                        </span>
                      ) : preview.hasNextPage ? (
                        <span className="inline-flex items-center gap-2"><i className="lni lni-spinner-arrow spin" aria-hidden="true" /> Loading more…</span>
                      ) : (
                        <span>End of report</span>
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
