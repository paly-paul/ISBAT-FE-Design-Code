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
  exportNcheCohortReport,
  getNcheCohortPreview,
  type NcheCohortRow,
} from '@/lib/api/assessment/ncheCohortReport'
import { fmtReportCount, reportChipValue, reportErrorMessage } from '@/lib/reportFormat'

function fmtCohortCell(v: number | null | undefined): string {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : 0
  return fmtReportCount(n)
}

function friendlyPreviewError(err: unknown): string {
  if (err instanceof AuthError && err.status === 404) {
    return 'NCHE Cohort Report endpoint is not yet available on the backend server (404).'
  }
  const msg = reportErrorMessage(err, 'Could not load NCHE Cohort Report. Please try again.')
  return msg === 'unknown' ? 'Could not load NCHE Cohort Report. Please try again.' : msg
}

/**
 * RPT-062 — NCHE Cohort Report (/assessment/reports/nche-cohort).
 * Shows bachelor's degree cohort enrolment and on-time completion by programme length and gender.
 */
export default function NcheCohortReportPage() {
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
    queryKey: ['assessment', 'nche-cohort-report', runId, saved?.intakeGuids],
    queryFn: () => getNcheCohortPreview(saved!.intakeGuids),
    enabled: !!saved && saved.intakeGuids.length > 0,
    retry: false,
    gcTime: 0,
  })

  const rows: NcheCohortRow[] = useMemo(() => preview.data?.rows ?? [], [preview.data])
  const loading = preview.isFetching
  const hasData = !!preview.data && rows.length > 0

  return (
    <div className="page active" id="page-nche-cohort-report">
      <div className="pg-hdr">
        <div>
          <h1 className="pg-title">Bachelor’s Degree Cohort Enrolment and Completion by Programme Length and Gender</h1>
          <p className="pg-sub">NCHE cohort enrolment and on-time completion summary across selected completion sessions</p>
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
              Select at least one completion session. Start cohorts are calculated automatically.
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
            <i className="lni lni-bar-chart" aria-hidden="true" />
            <div className="rpt-empty-title">Select Academic Session(s), then Process</div>
            <div style={{ fontSize: 13 }}>
              Enrolment and on-time completion counts by 3-year and 4-year programme length will appear here.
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
                <TableLoadingState colSpan={5} />
              </tbody>
            </table>
          </ScrollTable>
        ) : rows.length === 0 ? (
          <div className="rpt-empty">
            <i className="lni lni-files" aria-hidden="true" />
            <div className="rpt-empty-title">No records found.</div>
          </div>
        ) : (
          <>
            <div className="rpt-results-hdr">
              <div className="rpt-count">
                <strong>{fmtReportCount(rows.length)}</strong> {rows.length === 1 ? 'row' : 'rows'}
              </div>
              {hasData && (
                <ReportExportControls
                  hideWithoutPermission
                  resetKey={runId}
                  mockFileName="CohortEnrolmentCompletion.xlsx"
                  startExport={async () => {
                    try {
                      return await exportNcheCohortReport(saved.intakeGuids)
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
                    <th style={{ textAlign: 'left' }}>Description</th>
                    <th className="num">3-Year Course - Male</th>
                    <th className="num">3-Year Course - Female</th>
                    <th className="num">4-Year Course - Male</th>
                    <th className="num">4-Year Course - Female</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={`${r.title}-${i}`}>
                      <td style={{ fontWeight: 600, textAlign: 'left' }}>{r.title || '—'}</td>
                      <td className="num tabular-nums">{fmtCohortCell(r.threeYearMale)}</td>
                      <td className="num tabular-nums">{fmtCohortCell(r.threeYearFemale)}</td>
                      <td className="num tabular-nums">{fmtCohortCell(r.fourYearMale)}</td>
                      <td className="num tabular-nums">{fmtCohortCell(r.fourYearFemale)}</td>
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
