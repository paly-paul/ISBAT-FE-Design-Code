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
  exportUePendingMarkEntryReport,
  getUePendingMarkEntryPreview,
  type UePendingMarkEntryFilters,
  type UePendingMarkEntryRow,
} from '@/lib/api/assessment/uePendingMarkEntryReport'
import { fmtReportCount, reportErrorMessage } from '@/lib/reportFormat'

const TERM_OPTIONS = [
  { value: '0', label: 'All Terms' },
  { value: '1', label: 'Term 1' },
  { value: '2', label: 'Term 2' },
]

interface Loaded {
  filters: UePendingMarkEntryFilters
  labels: { campus: string | null; term: string }
  items: UePendingMarkEntryRow[]
  totalCount: number
  page: number
  pageSize: number
}

type Phase = 'idle' | 'loading' | 'ready' | 'empty' | 'error'

export default function UePendingMarkEntryReportPage() {
  const [campusGuid, setCampusGuid] = useState('')
  const [term, setTerm] = useState('0')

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

  function resetReportState() {
    loadSeqRef.current += 1
    setPaging(false)
    setReport(null)
    setPhase('idle')
    setExportResetKey(k => k + 1)
  }

  function handleReset() {
    setCampusGuid('')
    setTerm('0')
    resetReportState()
  }

  async function loadReport() {
    if (loading) return
    const seq = ++loadSeqRef.current
    const termNum = Number(term)
    const filters: UePendingMarkEntryFilters = {
      campusGuid: campusGuid || null,
      term: Number.isFinite(termNum) ? termNum : 0,
    }
    const pageSize = report?.pageSize ?? 15
    const labels: Loaded['labels'] = {
      campus: campusOptions.find(o => o.value === campusGuid)?.label ?? null,
      term: TERM_OPTIONS.find(o => o.value === term)?.label ?? 'All Terms',
    }
    setPaging(false)
    setPhase('loading')
    setFiltersOpen(false)
    try {
      const res = await getUePendingMarkEntryPreview(filters, 1, pageSize)
      if (seq !== loadSeqRef.current) return
      if (res.totalCount === 0 || res.items.length === 0) {
        setReport(null)
        setPhase('empty')
        return
      }
      setReport({
        filters,
        labels,
        items: res.items,
        totalCount: res.totalCount,
        page: 1,
        pageSize,
      })
      setPhase('ready')
    } catch (e) {
      if (seq !== loadSeqRef.current) return
      setReport(null)
      const msg = reportErrorMessage(e, 'Failed to load UE mark entry pending list. Please try again.')
      setErrorMsg(msg === 'unknown' || msg === 'forbidden' ? 'Failed to load UE mark entry pending list. Please try again.' : msg)
      setPhase('error')
    }
  }

  async function goTo(page: number, pageSize = report?.pageSize ?? 15) {
    if (!report) return
    const seq = ++loadSeqRef.current
    setPaging(true)
    try {
      const res = await getUePendingMarkEntryPreview(report.filters, page, pageSize)
      if (seq !== loadSeqRef.current) return
      setReport(prev => (prev ? { ...prev, items: res.items, totalCount: res.totalCount, page, pageSize } : prev))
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
        ...(report.labels.campus ? [{ label: 'Campus', value: report.labels.campus }] : []),
        { label: 'Term', value: report.labels.term },
      ]
    : []

  return (
    <div className="page active" id="page-ue-pending-mark-entry">
      <div className="pg-hdr">
        <div>
          <div className="pg-title">UE Mark Entry Pending List</div>
          <div className="pg-sub">Current intake University Exams where marks are still pending, per lecturer</div>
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
              Choose Campus and Term in Filters, then Load Report
            </span>
          )
        }
        footer={
          <div className="flex items-center justify-end gap-2 w-full flex-wrap">
            <button type="button" className="btn btn-neu btn-sm" onClick={handleReset} disabled={loading}>
              Reset
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={loadReport} disabled={loading}>
              <i className={`lni ${loading ? 'lni-spinner-arrow spin' : 'lni-search-alt'}`} aria-hidden="true" />{' '}
              {loading ? 'Loading…' : 'Load Report'}
            </button>
          </div>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="fg m-0">
            <label className="lbl">Campus</label>
            <SearchSelect
              options={campusOptions}
              value={campusGuid}
              onChange={v => { setCampusGuid(v); resetReportState() }}
              placeholder="All campuses"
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
            <label className="lbl">Term</label>
            <SearchSelect
              options={TERM_OPTIONS}
              value={term}
              onChange={v => { setTerm(v || '0'); resetReportState() }}
              disabled={loading}
            />
          </div>
        </div>
      </FilterPanel>

      {phase === 'idle' && (
        <div className="card flex flex-col items-center justify-center text-center py-10 gap-1">
          <div className="att-placeholder-title">Run the report to view pending UE mark entries.</div>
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
          <div className="att-placeholder-title">Could not load UE mark entry pending list</div>
          <div className="att-placeholder-sub">{errorMsg}</div>
          <button type="button" className="btn btn-neu btn-sm mt-2" onClick={loadReport}>
            <i className="lni lni-reload" aria-hidden="true" /> Retry
          </button>
        </div>
      )}

      {phase === 'empty' && (
        <div className="card flex flex-col items-center justify-center text-center py-10 gap-1">
          <div className="att-placeholder-title">No pending mark entries found for the selected filters.</div>
          <div className="att-placeholder-sub">All scheduled exams for this selection have marks entered.</div>
        </div>
      )}

      {phase === 'ready' && report && (
        <div className="card">
          <div className="card-hdr flex-wrap gap-2">
            <div>
              <div className="card-title">Pending Mark Entries</div>
              <div className="text-g500" style={{ fontSize: 'var(--fs-xs)' }}>
                {report.totalCount.toLocaleString()} {report.totalCount === 1 ? 'record' : 'records'}
              </div>
            </div>
            <ReportExportControls
              startExport={() => exportUePendingMarkEntryReport(report.filters)}
              resetKey={exportResetKey}
              mockFileName="ue-pending-mark-entry.xlsx"
              hideWithoutPermission
            />
          </div>

          <ScrollTable>
            <table>
              <thead>
                <tr>
                  <th style={{ width: 64 }}>Sl No</th>
                  <th>Programme</th>
                  <th>Semester</th>
                  <th>Course Unit</th>
                  <th>Type</th>
                  <th>Lecturer</th>
                  <th className="text-right">Pending Count</th>
                </tr>
              </thead>
              <tbody>
                {report.items.map((r, i) => (
                  <tr key={`${r.programmeCode ?? i}-${r.semesterCode ?? i}-${r.courseUnit ?? i}-${r.lecturer ?? i}-${i}`}>
                    <td className="tabular-nums text-g500">{(report.page - 1) * report.pageSize + i + 1}</td>
                    <td className="font-mono whitespace-nowrap">{r.programmeCode || '—'}</td>
                    <td className="tabular-nums">{r.semesterCode ?? '—'}</td>
                    <td>{r.courseUnit || '—'}</td>
                    <td>{r.type || '—'}</td>
                    <td>{r.lecturer || '—'}</td>
                    <td className="text-right tabular-nums">{fmtReportCount(r.pendingCount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollTable>

          <Pagination
            page={report.page}
            totalPages={Math.max(1, Math.ceil(report.totalCount / report.pageSize))}
            totalCount={report.totalCount}
            itemLabel="records"
            disabled={paging}
            onPageChange={p => void goTo(p)}
          />
        </div>
      )}

      {result && <ResultPopup result={result} onClose={() => setResult(null)} />}
    </div>
  )
}
