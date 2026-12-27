'use client'

import { useMemo, useRef, useState } from 'react'
import { FilterPanel } from '@/components/FilterPanel'
import { ReportExportControls } from '@/components/finance/ReportExportControls'
import { ActionResult, ResultPopup } from '@/components/modals/shared/ResultPopup'
import { Pagination } from '@/components/Pagination'
import { ScrollTable } from '@/components/ScrollTable'
import { SearchSelect } from '@/components/SearchSelect'
import { useCampusDropdown } from '@/hooks/config/useCampuses'
import {
  exportUeQpReport,
  getUeQpPreview,
  getUeQpSummary,
  type UeQpPreviewRow,
  type UeQpSummary,
} from '@/lib/api/assessment/ueQpReport'
import { fmtReportCount, reportErrorMessage } from '@/lib/reportFormat'

const TERM_OPTIONS = [
  { value: '1', label: 'Term 1' },
  { value: '2', label: 'Term 2' },
]

interface LoadedDetailed {
  mode: 0
  campusGuid: string
  term: number
  labels: { campus: string; term: string; type: string }
  items: UeQpPreviewRow[]
  totalCount: number
  page: number
  pageSize: number
}

interface LoadedSummary {
  mode: 1
  campusGuid: string
  term: number
  labels: { campus: string; term: string; type: string }
  summary: UeQpSummary
}

type Loaded = LoadedDetailed | LoadedSummary
type Phase = 'idle' | 'loading' | 'ready' | 'empty' | 'error'

function StatusBadge({ ok }: { ok: boolean }) {
  return (
    <span className={`badge ${ok ? 'badge-green' : 'badge-red'}`}>
      {ok ? 'Yes' : 'No'}
    </span>
  )
}

export default function UeQpReportPage() {
  const [campusGuid, setCampusGuid] = useState('')
  const [reportType, setReportType] = useState<0 | 1>(0)
  const [term, setTerm] = useState('')

  const campusesQ = useCampusDropdown()
  const campusOptions = useMemo(
    () => (campusesQ.data ?? []).map(c => ({ value: c.campusGuid, label: c.campusName })),
    [campusesQ.data],
  )

  const [filtersOpen, setFiltersOpen] = useState(true)
  const [phase, setPhase] = useState<Phase>('idle')
  const [report, setReport] = useState<Loaded | null>(null)
  const [errorMsg, setErrorMsg] = useState('')
  const [paging, setPaging] = useState(false)
  const [result, setResult] = useState<ActionResult | null>(null)
  const [exportResetKey, setExportResetKey] = useState(0)
  const loadSeqRef = useRef(0)

  const loading = phase === 'loading'
  const canLoad = !!campusGuid && !!term && !loading

  function resetReportState() {
    loadSeqRef.current += 1
    setPaging(false)
    setReport(null)
    setPhase('idle')
    setExportResetKey(k => k + 1)
  }

  function handleReset() {
    setCampusGuid('')
    setReportType(0)
    setTerm('')
    resetReportState()
  }

  async function loadReport() {
    if (!canLoad) return
    const seq = ++loadSeqRef.current
    const termNum = Number(term)
    const labels = {
      campus: campusOptions.find(o => o.value === campusGuid)?.label ?? campusGuid,
      term: `Term ${termNum}`,
      type: reportType === 0 ? 'Detailed' : 'Summary',
    }
    setPaging(false)
    setPhase('loading')
    setFiltersOpen(false)
    try {
      if (reportType === 0) {
        const pageSize = report?.mode === 0 ? report.pageSize : 15
        const res = await getUeQpPreview(campusGuid, termNum, 1, pageSize)
        if (seq !== loadSeqRef.current) return
        if (res.totalCount === 0 || res.items.length === 0) {
          setReport(null)
          setPhase('empty')
          return
        }
        setReport({
          mode: 0,
          campusGuid,
          term: termNum,
          labels,
          items: res.items,
          totalCount: res.totalCount,
          page: 1,
          pageSize,
        })
      } else {
        const summary = await getUeQpSummary(campusGuid, termNum)
        if (seq !== loadSeqRef.current) return
        if (!summary) {
          setReport(null)
          setErrorMsg('Could not load summary data for UE QP report.')
          setPhase('error')
          return
        }
        setReport({
          mode: 1,
          campusGuid,
          term: termNum,
          labels,
          summary,
        })
      }
      setPhase('ready')
    } catch (e) {
      if (seq !== loadSeqRef.current) return
      setReport(null)
      const msg = reportErrorMessage(e, 'Failed to load UE QP report. Please try again.')
      setErrorMsg(msg === 'unknown' || msg === 'forbidden' ? 'Failed to load UE QP report. Please try again.' : msg)
      setPhase('error')
    }
  }

  async function goTo(page: number) {
    if (!report || report.mode !== 0) return
    const seq = ++loadSeqRef.current
    setPaging(true)
    try {
      const res = await getUeQpPreview(report.campusGuid, report.term, page, report.pageSize)
      if (seq !== loadSeqRef.current) return
      setReport(prev => (prev && prev.mode === 0 ? { ...prev, items: res.items, totalCount: res.totalCount, page } : prev))
    } catch (e) {
      if (seq === loadSeqRef.current) {
        setResult({ ok: false, title: "Couldn't Load Page", msg: reportErrorMessage(e, 'Failed to load that page. Please try again.') })
      }
    } finally {
      if (seq === loadSeqRef.current) setPaging(false)
    }
  }

  const recap = report
    ? [
        { label: 'Campus', value: report.labels.campus },
        { label: 'Type', value: report.labels.type },
        { label: 'Term', value: report.labels.term },
      ]
    : []

  return (
    <div className="page active" id="page-ue-qp-report">
      <div className="pg-hdr">
        <div>
          <div className="pg-title">UE QP Detailed Report</div>
          <div className="pg-sub">Current intake University Exam question paper submission, verification, and print status</div>
        </div>
      </div>

      <FilterPanel
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        activeCount={recap.length}
        leading={
          recap.length > 0 ? (
            <div className="flex items-center gap-3 flex-wrap">
              <span className="text-g500" style={{ fontSize: 'var(--fs-sm)', fontWeight: 600 }}>Showing</span>
              <div className="rpt-recap" style={{ flex: 1 }}>
                {recap.map(c => (
                  <span key={c.label} className="rpt-chip">
                    <span className="rpt-chip-lbl">{c.label}</span>{c.value}
                  </span>
                ))}
              </div>
            </div>
          ) : (
            <span className="text-g400" style={{ fontSize: 'var(--fs-sm)' }}>
              Choose Campus, Type, and Term in Filters, then Load Report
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
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="fg m-0">
            <label className="lbl">Campus <span className="req">*</span></label>
            <SearchSelect
              options={campusOptions}
              value={campusGuid}
              onChange={v => { setCampusGuid(v); resetReportState() }}
              placeholder="Select campus"
              isLoading={campusesQ.isLoading}
              disabled={loading}
            />
            {campusesQ.isError && (
              <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>
                {reportErrorMessage(campusesQ.error, 'Could not load campuses.')}
              </p>
            )}
          </div>
          <div className="fg m-0">
            <label className="lbl">Term <span className="req">*</span></label>
            <SearchSelect
              options={TERM_OPTIONS}
              value={term}
              onChange={v => { setTerm(v); resetReportState() }}
              placeholder="Select term"
              disabled={loading}
            />
          </div>
          <div className="fg m-0">
            <label className="lbl">Type <span className="req">*</span></label>
            <div className="flex items-center gap-4" style={{ minHeight: 38 }} role="radiogroup" aria-label="Report Type">
              <label className="flex items-center gap-1.5 cursor-pointer text-sm">
                <input
                  type="radio"
                  name="ue-qp-type"
                  checked={reportType === 0}
                  onChange={() => { setReportType(0); resetReportState() }}
                  disabled={loading}
                />
                <span>Detailed</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer text-sm">
                <input
                  type="radio"
                  name="ue-qp-type"
                  checked={reportType === 1}
                  onChange={() => { setReportType(1); resetReportState() }}
                  disabled={loading}
                />
                <span>Summary</span>
              </label>
            </div>
          </div>
        </div>
      </FilterPanel>

      {phase === 'idle' && (
        <div className="card flex flex-col items-center justify-center text-center py-10 gap-1">
          <div className="att-placeholder-title">Select Campus, Type, and Term to view UE QP status.</div>
          <div className="att-placeholder-sub">Reports only the current academic intake.</div>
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
          <div className="att-placeholder-title">Could not load UE QP report</div>
          <div className="att-placeholder-sub">{errorMsg}</div>
          <button type="button" className="btn btn-neu btn-sm mt-2" onClick={loadReport}>
            <i className="lni lni-reload" aria-hidden="true" /> Retry
          </button>
        </div>
      )}

      {phase === 'empty' && (
        <div className="card flex flex-col items-center justify-center text-center py-10 gap-1">
          <div className="att-placeholder-title">No course units found for the selected filters.</div>
          <div className="att-placeholder-sub">Try another campus or term.</div>
        </div>
      )}

      {phase === 'ready' && report && (
        <div className="card">
          <div className="card-hdr flex-wrap gap-2">
            <div>
              <div className="card-title">
                {report.mode === 0 ? 'UE QP Detailed List' : 'UE QP Summary'}
              </div>
              <div className="text-g500" style={{ fontSize: 'var(--fs-xs)' }}>
                {report.mode === 0
                  ? `${report.totalCount.toLocaleString()} ${report.totalCount === 1 ? 'unit' : 'units'}`
                  : '1 summary row'}
              </div>
            </div>
            <ReportExportControls
              startExport={() =>
                exportUeQpReport({
                  campusGuid: report.campusGuid,
                  term: report.term,
                  reportType: report.mode,
                })
              }
              resetKey={exportResetKey}
              mockFileName="ue-qp-report.xlsx"
              hideWithoutPermission
            />
          </div>

          {report.mode === 0 ? (
            <>
              <ScrollTable>
                <table>
                  <thead>
                    <tr>
                      <th style={{ width: 64 }}>Sl No</th>
                      <th>Code</th>
                      <th>Name</th>
                      <th>Faculty</th>
                      <th>Submitted</th>
                      <th>Verified</th>
                      <th>Printed</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.items.map((r, i) => (
                      <tr key={`${r.courseUnitGuid}-${r.unitCode}-${r.faculty ?? i}-${i}`}>
                        <td className="tabular-nums text-g500">{(report.page - 1) * report.pageSize + i + 1}</td>
                        <td className="font-mono whitespace-nowrap">{r.unitCode || '—'}</td>
                        <td>{r.unitName || '—'}</td>
                        <td>{r.faculty || '—'}</td>
                        <td><StatusBadge ok={r.submitted} /></td>
                        <td><StatusBadge ok={r.verified} /></td>
                        <td><StatusBadge ok={r.printed} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ScrollTable>

              <Pagination
                page={report.page}
                totalPages={Math.max(1, Math.ceil(report.totalCount / report.pageSize))}
                totalCount={report.totalCount}
                itemLabel="units"
                disabled={paging}
                onPageChange={p => void goTo(p)}
              />
            </>
          ) : (
            <ScrollTable>
              <table>
                <thead>
                  <tr>
                    <th className="text-right">Unit Count</th>
                    <th className="text-right">Submitted</th>
                    <th className="text-right">Verified</th>
                    <th className="text-right">Printed</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="text-right tabular-nums font-semibold">{fmtReportCount(report.summary.unitCount)}</td>
                    <td className="text-right tabular-nums">{fmtReportCount(report.summary.submitted)}</td>
                    <td className="text-right tabular-nums">{fmtReportCount(report.summary.verified)}</td>
                    <td className="text-right tabular-nums">{fmtReportCount(report.summary.printed)}</td>
                  </tr>
                </tbody>
              </table>
            </ScrollTable>
          )}
        </div>
      )}

      {result && <ResultPopup result={result} onClose={() => setResult(null)} />}
    </div>
  )
}
