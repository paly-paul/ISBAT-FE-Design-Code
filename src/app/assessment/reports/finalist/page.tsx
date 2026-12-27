'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { FilterPanel } from '@/components/FilterPanel'
import { ReportExportControls } from '@/components/finance/ReportExportControls'
import { ActionResult, ResultPopup } from '@/components/modals/shared/ResultPopup'
import { Pagination } from '@/components/Pagination'
import { ScrollTable } from '@/components/ScrollTable'
import { SearchSelect } from '@/components/SearchSelect'
import { TableSearch } from '@/components/TableSearch'
import { useIntakesDropdown } from '@/hooks/academic/useIntakes'
import { exportFinalistReport, getFinalistPreview, type FinalistRow } from '@/lib/api/assessment/finalistReport'
import { AuthError } from '@/lib/api/client'
import { fmtReportCount, reportErrorMessage } from '@/lib/reportFormat'

function friendlyError(err: unknown, fallback: string): string {
  if (err instanceof AuthError && (err.code === 'forbidden' || err.status === 403)) {
    return 'You do not have permission to view the Finalist Report.'
  }
  const msg = reportErrorMessage(err, fallback)
  return msg === 'unknown' ? fallback : msg
}

interface Loaded {
  intakeGuid: string
  intakeLabel: string
  items: FinalistRow[]
  totalCount: number
  page: number
  pageSize: number
}

type Phase = 'idle' | 'loading' | 'ready' | 'empty' | 'error'

export default function FinalistReportPage() {
  const [intakeGuid, setIntakeGuid] = useState('')
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')

  const intakesQ = useIntakesDropdown()
  const intakeOptions = useMemo(
    () =>
      (intakesQ.data ?? [])
        .filter(i => Number(i.intakeCode) > 20221)
        .map(i => ({
          value: i.intakeGuid,
          label: i.description ? `${i.description} (${i.intakeCode})` : String(i.intakeCode),
        })),
    [intakesQ.data],
  )

  const loadSeqRef = useRef(0)
  const didAutoSelectRef = useRef(false)
  const lastLoadedSearchRef = useRef('')

  useEffect(() => {
    if (didAutoSelectRef.current || !intakesQ.data) return
    didAutoSelectRef.current = true
    const current = intakesQ.data.find(i => i.currentIntake && Number(i.intakeCode) > 20221)
    if (current) setIntakeGuid(current.intakeGuid)
  }, [intakesQ.data])

  const [filtersOpen, setFiltersOpen] = useState(true)
  const [phase, setPhase] = useState<Phase>('idle')
  const [report, setReport] = useState<Loaded | null>(null)
  const [errorMsg, setErrorMsg] = useState('')
  const [paging, setPaging] = useState(false)
  const [result, setResult] = useState<ActionResult | null>(null)
  const [exportResetKey, setExportResetKey] = useState(0)

  const loading = phase === 'loading'
  const canLoad = !!intakeGuid && !loading

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 300)
    return () => clearTimeout(t)
  }, [search])

  useEffect(() => {
    if (!report || debouncedSearch === lastLoadedSearchRef.current) return
    let active = true
    const seq = ++loadSeqRef.current
    lastLoadedSearchRef.current = debouncedSearch
    setPaging(true)
    void getFinalistPreview(report.intakeGuid, debouncedSearch, 1, report.pageSize)
      .then(res => {
        if (!active || seq !== loadSeqRef.current) return
        setReport(prev => (prev ? { ...prev, items: res.items, totalCount: res.totalCount, page: 1 } : prev))
      })
      .catch(e => {
        if (active && seq === loadSeqRef.current) {
          setResult({ ok: false, title: "Couldn't Search", msg: friendlyError(e, 'Failed to filter finalists. Please try again.') })
        }
      })
      .finally(() => {
        if (active && seq === loadSeqRef.current) setPaging(false)
      })
    return () => { active = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch])

  function resetReportState() {
    loadSeqRef.current += 1
    lastLoadedSearchRef.current = ''
    setPaging(false)
    setReport(null)
    setPhase('idle')
    setSearch('')
    setDebouncedSearch('')
    setExportResetKey(k => k + 1)
  }

  function handleReset() {
    setIntakeGuid('')
    resetReportState()
  }

  async function loadReport() {
    if (!canLoad) return
    const seq = ++loadSeqRef.current
    const intakeLabel = intakeOptions.find(o => o.value === intakeGuid)?.label ?? intakeGuid
    const pageSize = report?.pageSize ?? 15

    lastLoadedSearchRef.current = ''
    setSearch('')
    setDebouncedSearch('')
    setReport(null)
    setPaging(false)
    setPhase('loading')
    setFiltersOpen(false)
    try {
      const res = await getFinalistPreview(intakeGuid, '', 1, pageSize)
      if (seq !== loadSeqRef.current) return
      if (res.totalCount === 0 || res.items.length === 0) {
        setReport(null)
        setPhase('empty')
        return
      }
      setReport({
        intakeGuid,
        intakeLabel,
        items: res.items,
        totalCount: res.totalCount,
        page: 1,
        pageSize,
      })
      setPhase('ready')
    } catch (e) {
      if (seq !== loadSeqRef.current) return
      setReport(null)
      setErrorMsg(friendlyError(e, 'Failed to load finalist report. Please try again.'))
      setPhase('error')
    }
  }

  async function goTo(page: number) {
    if (!report) return
    const seq = ++loadSeqRef.current
    setPaging(true)
    try {
      const res = await getFinalistPreview(report.intakeGuid, debouncedSearch, page, report.pageSize)
      if (seq !== loadSeqRef.current) return
      setReport(prev => (prev ? { ...prev, items: res.items, totalCount: res.totalCount, page } : prev))
    } catch (e) {
      if (seq === loadSeqRef.current) {
        setResult({ ok: false, title: "Couldn't Load Page", msg: friendlyError(e, 'Failed to load that page. Please try again.') })
      }
    } finally {
      if (seq === loadSeqRef.current) setPaging(false)
    }
  }

  return (
    <div className="page active" id="page-finalist-report">
      <div className="pg-hdr">
        <div>
          <div className="pg-title">Finalist Report</div>
          <div className="pg-sub">Students in the last semester of their programme for the selected academic session</div>
        </div>
      </div>

      <FilterPanel
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        activeCount={report ? 1 : 0}
        leading={
          report ? (
            <div className="flex items-center gap-3 flex-wrap">
              <span className="text-g500" style={{ fontSize: 'var(--fs-sm)', fontWeight: 600 }}>Showing</span>
              <div className="rpt-recap" style={{ flex: 1 }}>
                <span className="rpt-chip">
                  <span className="rpt-chip-lbl">Academic Session</span>{report.intakeLabel}
                </span>
              </div>
            </div>
          ) : (
            <span className="text-g400" style={{ fontSize: 'var(--fs-sm)' }}>
              Choose Academic Session in Filters, then Load Report
            </span>
          )
        }
        footer={
          <div className="flex items-center justify-end gap-2 w-full flex-wrap">
            <button type="button" className="btn btn-neu btn-sm" onClick={handleReset} disabled={loading}>
              Reset
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={loadReport} disabled={!canLoad}>
              <i className={`lni ${loading ? 'lni-spinner-arrow spin' : 'lni-search-alt'}`} aria-hidden="true" />{' '}
              {loading ? 'Loading…' : 'Load Report'}
            </button>
          </div>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="fg m-0">
            <label className="lbl">Academic Session <span className="req">*</span></label>
            <SearchSelect
              options={intakeOptions}
              value={intakeGuid}
              onChange={v => { setIntakeGuid(v); resetReportState() }}
              placeholder="Select academic session"
              isLoading={intakesQ.isLoading}
              disabled={loading}
            />
            {intakesQ.isError && (
              <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>
                {friendlyError(intakesQ.error, 'Could not load academic sessions.')}
              </p>
            )}
          </div>
        </div>
      </FilterPanel>

      {phase === 'idle' && (
        <div className="card flex flex-col items-center justify-center text-center py-10 gap-1">
          <div className="att-placeholder-title">Select an Academic Session to view finalists.</div>
          <div className="att-placeholder-sub">Lists students in their final semester with passed and resit unit counts.</div>
        </div>
      )}

      {phase === 'loading' && (
        <div className="card abd-panel" aria-hidden="true">
          <span className="abd-skel abd-skel--title" />
          <span className="abd-skel abd-skel--row" />
          <span className="abd-skel abd-skel--row" />
          <span className="abd-skel abd-skel--row" />
        </div>
      )}

      {phase === 'error' && (
        <div className="card flex flex-col items-center justify-center text-center py-10 gap-2" role="alert">
          <div className="att-placeholder-title">Could not load finalist report</div>
          <div className="att-placeholder-sub">{errorMsg}</div>
          <button type="button" className="btn btn-neu btn-sm mt-2" onClick={loadReport}>
            <i className="lni lni-reload" aria-hidden="true" /> Retry
          </button>
        </div>
      )}

      {phase === 'empty' && (
        <div className="card flex flex-col items-center justify-center text-center py-10 gap-1">
          <div className="att-placeholder-title">No records found.</div>
          <div className="att-placeholder-sub">No finalists were found for this academic session.</div>
        </div>
      )}

      {phase === 'ready' && report && (
        <div className="card">
          <div className="card-hdr flex-wrap gap-2">
            <div>
              <div className="card-title">Finalists</div>
              <div className="text-g500" style={{ fontSize: 'var(--fs-xs)' }}>
                {report.totalCount.toLocaleString()} {report.totalCount === 1 ? 'student' : 'students'}
              </div>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <TableSearch
                className="w-full sm:w-64"
                placeholder="Search student, programme, batch, resit…"
                value={search}
                onChange={setSearch}
                onClear={() => setSearch('')}
              />
              <ReportExportControls
                startExport={() => exportFinalistReport(report.intakeGuid)}
                resetKey={exportResetKey}
                mockFileName="finalist-report.xlsx"
                hideWithoutPermission
              />
            </div>
          </div>

          <ScrollTable>
            <table>
              <thead>
                <tr>
                  <th style={{ width: 64 }}>Sl No</th>
                  <th>Student Number</th>
                  <th>Student Name</th>
                  <th>Email</th>
                  <th>Mobile</th>
                  <th>Programme</th>
                  <th>Semester</th>
                  <th>Batch</th>
                  <th>Category</th>
                  <th>Registration Type</th>
                  <th>Campus</th>
                  <th>UserName</th>
                  <th className="text-right">Total Units</th>
                  <th className="text-right">Passed Units</th>
                  <th className="text-right">Resit Count</th>
                  <th>Resit Units</th>
                </tr>
              </thead>
              <tbody>
                {report.items.length === 0 ? (
                  <tr>
                    <td colSpan={16} className="text-center py-8 text-g500">
                      No records found.
                    </td>
                  </tr>
                ) : report.items.map((r, i) => (
                  <tr key={`${r.studentNumber ?? i}-${i}`}>
                    <td className="tabular-nums text-g500">{(report.page - 1) * report.pageSize + i + 1}</td>
                    <td className="font-mono whitespace-nowrap">{r.studentNumber || '—'}</td>
                    <td>{r.studentName || '—'}</td>
                    <td>{r.email || '—'}</td>
                    <td className="whitespace-nowrap">{r.mobile || '—'}</td>
                    <td className="font-mono whitespace-nowrap">{r.programme || '—'}</td>
                    <td className="tabular-nums">{r.semester ?? '—'}</td>
                    <td className="font-mono whitespace-nowrap">{r.batch || '—'}</td>
                    <td>{r.category || '—'}</td>
                    <td>{r.registrationType || '—'}</td>
                    <td>{r.campus || '—'}</td>
                    <td>{r.userName || '—'}</td>
                    <td className="text-right tabular-nums">{fmtReportCount(r.totalUnits)}</td>
                    <td className="text-right tabular-nums">{fmtReportCount(r.passedUnits)}</td>
                    <td className="text-right tabular-nums">{fmtReportCount(r.resitCount)}</td>
                    <td className="font-mono">{r.resitUnits || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollTable>

          <Pagination
            page={report.page}
            totalPages={Math.max(1, Math.ceil(report.totalCount / report.pageSize))}
            totalCount={report.totalCount}
            itemLabel="students"
            disabled={paging}
            onPageChange={p => void goTo(p)}
          />
        </div>
      )}

      {result && <ResultPopup result={result} onClose={() => setResult(null)} />}
    </div>
  )
}
