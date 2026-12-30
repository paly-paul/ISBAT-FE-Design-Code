'use client'

import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { EmptyState, TableErrorState } from '@/components/EmptyState'
import { FilterPanel } from '@/components/FilterPanel'
import { ReportExportControls } from '@/components/finance/ReportExportControls'
import { ScrollTable } from '@/components/ScrollTable'
import { SearchSelect } from '@/components/SearchSelect'
import { TableLoadingState } from '@/components/TableLoadingState'
import { useIntakesDropdown } from '@/hooks/academic/useIntakes'
import {
  exportBatchwiseIntakeHistoryReport,
  getBatchwiseIntakeHistoryPreview,
} from '@/lib/api/admission/batchwiseIntakeHistoryReport'
import { fmtReportCount, reportErrorMessage } from '@/lib/reportFormat'

// Batchwise Intake History Report (RPT-084) — erp-docs/pages/students/batchwise-intake-history-report-page.md.
// Academic Intake * → Process → every row in one call (no paging) → Excel export.
// An intake of 20221 or earlier is refused by the API, and its message is shown.

const COLS = 13

export default function BatchwiseIntakeHistoryReportPage() {
  const intakesQuery = useIntakesDropdown()
  const intakeOptions = useMemo(
    () => (intakesQuery.data ?? []).map(i => ({ value: i.intakeGuid, label: i.description || String(i.intakeCode) })),
    [intakesQuery.data],
  )

  const [filtersOpen, setFiltersOpen] = useState(true)
  const [intakeGuid, setIntakeGuid] = useState('')
  // The intake the grid and the export use, set on Process.
  const [saved, setSaved] = useState<{ intakeGuid: string; label: string } | null>(null)
  const [runId, setRunId] = useState(0)

  function handleProcess() {
    if (!intakeGuid) return
    setSaved({ intakeGuid, label: intakeOptions.find(o => o.value === intakeGuid)?.label ?? '' })
    setRunId(r => r + 1)
    setFiltersOpen(false)
  }

  function handleReset() {
    setIntakeGuid('')
    setSaved(null)
    setFiltersOpen(true)
  }

  const preview = useQuery({
    queryKey: ['students', 'batchwise-intake-history-report', saved?.intakeGuid, runId],
    queryFn: () => getBatchwiseIntakeHistoryPreview(saved!.intakeGuid),
    enabled: !!saved,
    gcTime: 0,
  })

  const rows = useMemo(() => preview.data?.rows ?? [], [preview.data])
  const batchCount = useMemo(() => new Set(rows.map(r => r.batchGuid)).size, [rows])

  return (
    <div className="page active" id="page-batchwise-intake-history-report">
      <div className="pg-hdr">
        <div>
          <h1 className="pg-title">Batchwise Intake History Report</h1>
          <p className="pg-sub">How the batches that started in an academic intake moved, semester by semester</p>
        </div>
      </div>

      <FilterPanel
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        activeCount={saved ? 1 : 0}
        leading={saved ? (
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-g500" style={{ fontSize: 'var(--fs-sm)', fontWeight: 600 }}>Showing</span>
            <div className="rpt-recap" style={{ flex: 1 }}>
              <span className="rpt-chip"><span className="rpt-chip-lbl">Intake</span>{saved.label || 'Selected'}</span>
            </div>
          </div>
        ) : (
          <span className="text-g400" style={{ fontSize: 'var(--fs-sm)' }}>Select Academic Intake in Filters, then click Process</span>
        )}
        footer={<>
          <span className="text-g400 mr-auto" style={{ fontSize: 'var(--fs-sm)' }}>Academic Intake is required.</span>
          <button type="button" className="btn btn-neu btn-sm" onClick={handleReset}>Reset</button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={handleProcess}
            disabled={!intakeGuid || preview.isFetching}
            aria-busy={preview.isFetching}
          >
            <i className={`lni ${preview.isFetching ? 'lni-spinner-arrow spin' : 'lni-play'}`} aria-hidden="true" /> {preview.isFetching ? 'Processing…' : 'Process'}
          </button>
        </>}
      >
        <div className="rpt-filter-grid">
          <div className="fg m-0">
            <label className="lbl">Academic Intake <span className="req">*</span></label>
            <SearchSelect
              placeholder="Select Academic Intake"
              options={intakeOptions}
              value={intakeGuid}
              onChange={setIntakeGuid}
              isLoading={intakesQuery.isLoading}
            />
            {intakesQuery.isError && (
              <span style={{ color: 'var(--red)', fontSize: 'var(--fs-sm)' }}>
                {reportErrorMessage(intakesQuery.error, 'Could not load the academic intakes.')}
              </span>
            )}
          </div>
        </div>
      </FilterPanel>

      <div className="card">
        {!saved ? (
          <div className="rpt-empty">
            <i className="lni lni-bar-chart" aria-hidden="true" />
            <div className="rpt-empty-title">Select Academic Intake, then click Process</div>
          </div>
        ) : (
          <>
            <div className="rpt-results-hdr flex-wrap gap-3">
              <div className="rpt-count">
                {preview.data && (
                  <>
                    <strong>{fmtReportCount(rows.length)}</strong> {rows.length === 1 ? 'row' : 'rows'} · <strong>{fmtReportCount(batchCount)}</strong> {batchCount === 1 ? 'batch' : 'batches'} ·{' '}
                  </>
                )}
                {saved.label}
              </div>
              {rows.length > 0 && (
                <ReportExportControls
                  hideWithoutPermission
                  resetKey={runId}
                  mockFileName="Batchwise_Intake_History_Report.xlsx"
                  startExport={() => exportBatchwiseIntakeHistoryReport(saved.intakeGuid)}
                />
              )}
            </div>

            <ScrollTable key={runId} className="rpt-scroll">
              <table>
                <thead>
                  <tr>
                    <th style={{ width: 64 }}>Sl No</th>
                    <th>Batch</th>
                    <th className="num">Active Students</th>
                    <th className="num">Passed Out</th>
                    <th className="num">Yet To Register</th>
                    <th className="num">Drop Out</th>
                    <th className="num">Programme Transfer</th>
                    <th className="num">Drop Out Rejoin</th>
                    <th className="num">Resumed Students</th>
                    <th className="num">Lateral Entry</th>
                    <th className="num">Credit Exemption</th>
                    <th className="num">Semester</th>
                    <th className="num">Academic Session</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.isLoading ? (
                    <TableLoadingState colSpan={COLS} />
                  ) : preview.isError ? (
                    <TableErrorState
                      colSpan={COLS}
                      title={reportErrorMessage(preview.error, 'Could not load the report.')}
                      onRetry={() => { void preview.refetch() }}
                    />
                  ) : rows.length === 0 ? (
                    <EmptyState colSpan={COLS} title="No batches for this intake" subtitle="Choose another academic intake." />
                  ) : (
                    rows.map((r, i) => (
                      <tr key={`${r.batchGuid}-${r.academicSessionGuid}-${i}`}>
                        <td className="text-g400">{i + 1}</td>
                        <td className="rpt-mono" style={{ whiteSpace: 'nowrap' }}>{r.batchCode || '—'}</td>
                        <td className="num">{r.activeStudents}</td>
                        <td className="num">{r.passedOut}</td>
                        <td className="num">{r.yetToRegister}</td>
                        <td className="num">{r.dropOut}</td>
                        <td className="num">{r.programmeTransfer}</td>
                        <td className="num">{r.dropOutRejoin}</td>
                        <td className="num">{r.resumedStudents}</td>
                        <td className="num">{r.lateralEntry}</td>
                        <td className="num">{r.creditExemption}</td>
                        <td className="num">{r.semesterCode ?? '—'}</td>
                        <td className="num">{r.academicSessionCode ?? '—'}</td>
                      </tr>
                    ))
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
