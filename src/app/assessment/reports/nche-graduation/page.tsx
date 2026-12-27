'use client'

import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { FilterPanel } from '@/components/FilterPanel'
import { ReportExportControls } from '@/components/finance/ReportExportControls'
import { PageHelpButton } from '@/components/HelpPanel'
import { MultiSelect } from '@/components/MultiSelect'
import { ScrollTable } from '@/components/ScrollTable'
import { TableLoadingState } from '@/components/TableLoadingState'
import { useIntakesDropdown } from '@/hooks/academic/useIntakes'
import { AuthError } from '@/lib/api/client'
import {
  exportNcheGraduationReport,
  getNcheGraduationPreview,
} from '@/lib/api/assessment/ncheGraduationReport'
import { fmtReportCount, reportChipValue, reportErrorMessage } from '@/lib/reportFormat'

function friendlyPreviewError(err: unknown): string {
  if (err instanceof AuthError && err.status === 404) {
    return 'NCHE Graduation Report endpoint is not yet available on the backend server (404).'
  }
  const msg = reportErrorMessage(err, 'Could not load NCHE Graduation Report. Please try again.')
  return msg === 'unknown' ? 'Could not load NCHE Graduation Report. Please try again.' : msg
}

/**
 * RPT-063 — NCHE Graduation Report (/assessment/reports/nche-graduation).
 * Counts graduation-list students across selected sessions by programme cluster, level, and gender.
 */
export default function NcheGraduationReportPage() {
  const intakesQuery = useIntakesDropdown()

  const intakeOptions = useMemo(
    () =>
      (intakesQuery.data ?? []).map(i => ({
        value: i.intakeGuid,
        label: i.description ? `${i.description} (${i.intakeCode})` : String(i.intakeCode),
      })),
    [intakesQuery.data],
  )

  const defaultIntakes = useMemo(() => {
    const cur = (intakesQuery.data ?? []).find(i => i.currentIntake)
    return cur ? [cur.intakeGuid] : []
  }, [intakesQuery.data])

  const [selectedIntakes, setSelectedIntakes] = useState<string[] | null>(null)
  const intakeGuids = selectedIntakes ?? defaultIntakes
  const [filtersOpen, setFiltersOpen] = useState(true)

  const [saved, setSaved] = useState<{ intakeGuids: string[]; chipValue: string } | null>(null)
  const [runId, setRunId] = useState(0)

  function handleProcess() {
    if (intakeGuids.length === 0) return
    setSaved({
      intakeGuids: [...intakeGuids],
      chipValue: reportChipValue(intakeOptions, intakeGuids, 'sessions'),
    })
    setRunId(r => r + 1)
    setFiltersOpen(false)
  }

  function handleReset() {
    setSelectedIntakes([])
    setSaved(null)
  }

  const preview = useQuery({
    queryKey: ['assessment', 'nche-graduation-report', runId, saved?.intakeGuids],
    queryFn: () => getNcheGraduationPreview(saved!.intakeGuids),
    enabled: !!saved && saved.intakeGuids.length > 0,
    retry: false,
    gcTime: 0,
  })

  const columns = useMemo(() => preview.data?.columns ?? [], [preview.data])
  const rows = useMemo(() => preview.data?.rows ?? [], [preview.data])
  const totals = useMemo(() => preview.data?.totals ?? [], [preview.data])

  const levelGroups = useMemo(() => {
    const groups: { levelName: string; span: number }[] = []
    for (const col of columns) {
      const last = groups[groups.length - 1]
      if (last && last.levelName === col.levelName) {
        last.span += 1
      } else {
        groups.push({ levelName: col.levelName, span: 1 })
      }
    }
    return groups
  }, [columns])

  const isEmpty = !!preview.data && (columns.length === 0 || rows.length === 0)
  const hasData = !!preview.data && columns.length > 0 && rows.length > 0
  const loading = preview.isFetching
  const grandTotal = useMemo(() => totals.reduce((sum, n) => sum + (Number.isFinite(n) ? n : 0), 0), [totals])

  return (
    <div className="page active" id="page-nche-graduation-report">
      <div className="pg-hdr">
        <div>
          <h1 className="pg-title">NCHE Graduation Report</h1>
          <p className="pg-sub">Graduation list counts by programme cluster, programme level, and gender</p>
        </div>
        <PageHelpButton />
      </div>

      <FilterPanel
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        activeCount={saved ? 1 : 0}
        leading={
          saved ? (
            <div className="flex items-center gap-3 flex-wrap">
              <span className="text-g500" style={{ fontSize: 'var(--fs-sm)', fontWeight: 600 }}>Showing</span>
              <div className="rpt-recap" style={{ flex: 1 }}>
                <span className="rpt-chip">
                  <span className="rpt-chip-lbl">Academic Session</span>{saved.chipValue}
                </span>
              </div>
            </div>
          ) : (
            <span className="text-g400" style={{ fontSize: 'var(--fs-sm)' }}>
              Select one or more Academic Sessions in Filters, then Process
            </span>
          )
        }
        footer={
          <>
            <span className="text-g400 mr-auto" style={{ fontSize: 'var(--fs-sm)' }}>
              Select at least one academic session. Duplicate students across chosen sessions are counted once.
            </span>
            <button type="button" className="btn btn-neu btn-sm" onClick={handleReset} disabled={loading}>
              Reset
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={handleProcess}
              disabled={intakeGuids.length === 0 || loading}
              aria-busy={loading}
            >
              <i className={`lni ${loading ? 'lni-spinner-arrow spin' : 'lni-play'}`} aria-hidden="true" />{' '}
              {loading ? 'Processing…' : 'Process'}
            </button>
          </>
        }
      >
        <div className="rpt-filter-grid">
          <div className="fg m-0 span2">
            <label className="lbl">Academic Session <span className="req">*</span></label>
            <MultiSelect
              placeholder="Select academic sessions…"
              options={intakeOptions}
              value={intakeGuids}
              onChange={setSelectedIntakes}
              isLoading={intakesQuery.isLoading}
              disabled={loading}
            />
            {intakesQuery.isError && (
              <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>
                {reportErrorMessage(intakesQuery.error, 'Could not load academic sessions.')}
              </p>
            )}
          </div>
        </div>
      </FilterPanel>

      <div className="card">
        {!saved ? (
          <div className="rpt-empty">
            <i className="lni lni-graduation" aria-hidden="true" />
            <div className="rpt-empty-title">Select Academic Session(s), then Process</div>
            <div style={{ fontSize: 13 }}>
              Graduate counts grouped by programme cluster, programme level, and gender will appear here.
            </div>
          </div>
        ) : preview.isError && !preview.data ? (
          <div className="rpt-empty" role="alert">
            <i className="lni lni-warning" aria-hidden="true" style={{ color: 'var(--red)' }} />
            <div className="rpt-empty-title">Couldn’t load the report</div>
            <div style={{ fontSize: 13, marginBottom: 14 }}>
              {friendlyPreviewError(preview.error)}
            </div>
            <button type="button" className="btn btn-neu btn-sm" onClick={() => { void preview.refetch() }} disabled={loading}>
              <i className={`lni ${loading ? 'lni-spinner-arrow spin' : 'lni-reload'}`} aria-hidden="true" /> Retry
            </button>
          </div>
        ) : preview.isLoading ? (
          <ScrollTable className="rpt-scroll">
            <table>
              <tbody>
                <TableLoadingState colSpan={4} />
              </tbody>
            </table>
          </ScrollTable>
        ) : isEmpty ? (
          <div className="rpt-empty">
            <i className="lni lni-files" aria-hidden="true" />
            <div className="rpt-empty-title">No records found.</div>
            <div style={{ fontSize: 13 }}>No graduation-list entries match the selected academic sessions.</div>
          </div>
        ) : (
          <>
            <div className="rpt-results-hdr">
              <div className="rpt-count">
                <strong>{fmtReportCount(rows.length)}</strong> {rows.length === 1 ? 'cluster' : 'clusters'}
                {' · '}
                <strong>{fmtReportCount(grandTotal)}</strong> {grandTotal === 1 ? 'graduate' : 'graduates'}
              </div>
              {hasData && (
                <ReportExportControls
                  hideWithoutPermission
                  resetKey={runId}
                  mockFileName="NcheGraduationReport.xlsx"
                  startExport={async () => {
                    try {
                      return await exportNcheGraduationReport(saved.intakeGuids)
                    } catch (err) {
                      if (err instanceof Error && err.message === 'unknown') {
                        throw new Error('Could not start the export. Please try again.')
                      }
                      throw err
                    }
                  }}
                />
              )}
            </div>

            <ScrollTable key={runId} className="rpt-scroll">
              <table>
                <thead>
                  <tr>
                    <th rowSpan={2} className="align-middle" style={{ textAlign: 'left' }}>Programme Cluster</th>
                    {levelGroups.map((g, i) => (
                      <th
                        key={`${g.levelName}-${i}`}
                        colSpan={g.span}
                        style={{
                          textAlign: 'center',
                          borderLeft: '1px solid rgba(255, 255, 255, 0.18)',
                          borderBottom: '1px solid rgba(255, 255, 255, 0.18)',
                        }}
                      >
                        {g.levelName}
                      </th>
                    ))}
                  </tr>
                  <tr>
                    {columns.map((c, i) => (
                      <th
                        key={`${c.levelName}-${c.gender}-${i}`}
                        className="num"
                        style={{
                          ...(i === 0 ? { position: 'static', boxShadow: 'none', background: 'transparent' } : {}),
                          borderLeft: '1px solid rgba(255, 255, 255, 0.15)',
                          textAlign: 'right',
                        }}
                      >
                        {c.gender}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, rowIdx) => (
                    <tr key={`${r.clusterName}-${rowIdx}`}>
                      <td style={{ fontWeight: 600, textAlign: 'left' }}>{r.clusterName || '—'}</td>
                      {columns.map((_, colIdx) => (
                        <td key={colIdx} className="num tabular-nums">
                          {fmtReportCount(r.counts[colIdx] ?? 0)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td style={{ textAlign: 'left' }}>Total</td>
                    {columns.map((_, colIdx) => (
                      <td key={colIdx} className="num tabular-nums">
                        {fmtReportCount(totals[colIdx] ?? 0)}
                      </td>
                    ))}
                  </tr>
                </tfoot>
              </table>
            </ScrollTable>
          </>
        )}
      </div>
    </div>
  )
}
