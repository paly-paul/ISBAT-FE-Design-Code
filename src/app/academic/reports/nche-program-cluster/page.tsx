'use client'

import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { FilterPanel } from '@/components/FilterPanel'
import { ReportExportControls } from '@/components/finance/ReportExportControls'
import { MultiSelect } from '@/components/MultiSelect'
import { ScrollTable } from '@/components/ScrollTable'
import { useIntakesDropdown } from '@/hooks/academic/useIntakes'
import {
  exportNcheProgramClusterReport,
  getNcheProgramClusterPreview,
  type NcheProgramClusterColumn,
} from '@/lib/api/academic/ncheProgramClusterReport'
import { fmtReportCount, reportErrorMessage } from '@/lib/reportFormat'

// NCHE Programme Cluster Report (RPT-067) — erp-docs/pages/academic/nche-program-cluster-report-page.md.
// Intake(s) → Report → registered students by cluster (rows) and nationality,
// level and gender (three header rows). No totals: the API returns none.

// Neighbouring columns with the same key share one header cell.
function headerGroups(columns: NcheProgramClusterColumn[], key: (c: NcheProgramClusterColumn) => string, label: (c: NcheProgramClusterColumn) => string) {
  const groups: { key: string; label: string; span: number }[] = []
  for (const c of columns) {
    const last = groups[groups.length - 1]
    if (last?.key === key(c)) last.span += 1
    else groups.push({ key: key(c), label: label(c), span: 1 })
  }
  return groups
}

const LINE = '1px solid rgba(255, 255, 255, 0.18)'
// The global sticky first-column style also matches the first cell of the
// 2nd and 3rd header rows, which isn't the Program Cluster column.
const NOT_STICKY = { position: 'static', boxShadow: 'none', background: 'transparent' } as const

export default function NcheProgramClusterReportPage() {
  const intakesQuery = useIntakesDropdown()
  const intakeOptions = useMemo(
    () => [...(intakesQuery.data ?? [])]
      .sort((a, b) => b.intakeCode - a.intakeCode)
      .map(i => ({ value: i.intakeGuid, label: `${i.description} (${i.intakeCode})` })),
    [intakesQuery.data],
  )

  const [filtersOpen, setFiltersOpen] = useState(true)
  const [intakeGuids, setIntakeGuids] = useState<string[]>([])
  const [error, setError] = useState('')
  // The intakes the grid and the export use, set on Report.
  const [saved, setSaved] = useState<string[] | null>(null)
  const [runId, setRunId] = useState(0)

  function handleReport() {
    if (intakeGuids.length === 0) {
      setError('Please select Intake before proceeding.')
      return
    }
    setSaved(intakeGuids)
    setRunId(r => r + 1)
    setFiltersOpen(false)
  }

  function handleCancel() {
    setIntakeGuids([])
    setError('')
    setSaved(null)
    setFiltersOpen(true)
  }

  const preview = useQuery({
    queryKey: ['academic', 'nche-program-cluster-report', runId, saved],
    queryFn: () => getNcheProgramClusterPreview(saved!),
    enabled: !!saved,
    gcTime: 0,
  })
  const loading = preview.isFetching

  const columns = useMemo(() => preview.data?.columns ?? [], [preview.data])
  const rows = preview.data?.rows ?? []
  const nationalityGroups = useMemo(() => headerGroups(columns, c => c.nationality, c => c.nationality), [columns])
  const levelGroups = useMemo(() => headerGroups(columns, c => `${c.nationality}|${c.levelName}`, c => c.levelName), [columns])

  return (
    <div className="page active" id="page-nche-program-cluster-report">
      <div className="pg-hdr">
        <div>
          <h1 className="pg-title">NCHE Programme Cluster Report</h1>
          <p className="pg-sub">Registered students by programme cluster, nationality, level of education and gender</p>
        </div>
      </div>

      <FilterPanel
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        activeCount={saved?.length ? 1 : 0}
        leading={saved?.length ? (
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-g500" style={{ fontSize: 'var(--fs-sm)', fontWeight: 600 }}>Showing</span>
            <div className="rpt-recap" style={{ flex: 1 }}>
              <span className="rpt-chip"><span className="rpt-chip-lbl">Intake</span>{saved.length === 1 ? (intakeOptions.find(o => o.value === saved[0])?.label ?? '1 intake') : `${saved.length} intakes`}</span>
            </div>
          </div>
        ) : (
          <span className="text-g400" style={{ fontSize: 'var(--fs-sm)' }}>Select one or more intakes in Filters, then click Report</span>
        )}
        footer={<>
          <span className="text-g400 mr-auto" style={{ fontSize: 'var(--fs-sm)' }}>Intake is required.</span>
          <button type="button" className="btn btn-neu btn-sm" onClick={handleCancel}>Cancel</button>
          <button type="button" className="btn btn-primary btn-sm" onClick={handleReport} disabled={loading} aria-busy={loading}>
            <i className={`lni ${loading ? 'lni-spinner-arrow spin' : 'lni-play'}`} aria-hidden="true" /> {loading ? 'Loading…' : 'Report'}
          </button>
        </>}
      >
        <div className="rpt-filter-grid">
          <div className="fg m-0 span2">
            <label className="lbl">Intake <span className="req">*</span></label>
            <MultiSelect
              placeholder="Select intakes"
              options={intakeOptions}
              value={intakeGuids}
              onChange={v => { setIntakeGuids(v); setError('') }}
              isLoading={intakesQuery.isLoading}
            />
            {(error || intakesQuery.isError) && (
              <span role="alert" style={{ color: 'var(--red)', fontSize: 'var(--fs-sm)' }}>
                {error || reportErrorMessage(intakesQuery.error, 'Could not load the intakes.')}
              </span>
            )}
          </div>
        </div>
      </FilterPanel>

      <div className="card">
        {!saved ? (
          <div className="rpt-empty">
            <i className="lni lni-bar-chart" aria-hidden="true" />
            <div className="rpt-empty-title">Select one or more intakes, then click Report</div>
          </div>
        ) : loading ? (
          <div className="rpt-empty">
            <i className="lni lni-spinner-arrow spin" aria-hidden="true" />
            <div className="rpt-empty-title">Building the report…</div>
          </div>
        ) : preview.isError ? (
          <div className="rpt-empty" role="alert">
            <i className="lni lni-warning" aria-hidden="true" style={{ color: 'var(--red)' }} />
            <div className="rpt-empty-title">Couldn’t load the report</div>
            <div style={{ fontSize: 13, marginBottom: 14 }}>{reportErrorMessage(preview.error, 'Something went wrong. Please try again.')}</div>
            <button type="button" className="btn btn-neu btn-sm" onClick={() => { void preview.refetch() }}><i className="lni lni-reload" aria-hidden="true" /> Try again</button>
          </div>
        ) : rows.length === 0 ? (
          <div className="rpt-empty">
            <i className="lni lni-search-alt" aria-hidden="true" />
            <div className="rpt-empty-title">No records found.</div>
          </div>
        ) : (
          <>
            <div className="rpt-results-hdr">
              <div className="rpt-count">
                <strong>{fmtReportCount(rows.length)}</strong> {rows.length === 1 ? 'cluster' : 'clusters'} · {fmtReportCount(saved.length)} {saved.length === 1 ? 'intake' : 'intakes'}
              </div>
              <ReportExportControls
                hideWithoutPermission
                resetKey={runId}
                mockFileName="NCHE_Programme_Cluster_Report.xlsx"
                startExport={() => exportNcheProgramClusterReport(saved)}
              />
            </div>

            <ScrollTable key={runId} className="rpt-scroll">
              <table>
                <thead>
                  <tr>
                    <th rowSpan={3} className="align-middle" style={{ textAlign: 'left' }}>Program Cluster</th>
                    {nationalityGroups.map(g => (
                      <th key={g.key} colSpan={g.span} style={{ textAlign: 'center', borderLeft: LINE, borderBottom: LINE }}>{g.label}</th>
                    ))}
                  </tr>
                  <tr>
                    {levelGroups.map((g, i) => (
                      <th key={g.key} colSpan={g.span} style={{ ...(i === 0 ? NOT_STICKY : {}), textAlign: 'center', borderLeft: LINE, borderBottom: LINE }}>{g.label}</th>
                    ))}
                  </tr>
                  <tr>
                    {columns.map((c, i) => (
                      <th key={`${c.nationality}|${c.levelName}|${c.gender}`} className="num" style={{ ...(i === 0 ? NOT_STICKY : {}), textAlign: 'right', borderLeft: LINE }}>{c.gender}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map(r => (
                    <tr key={r.clusterName}>
                      <td style={{ fontWeight: 600, textAlign: 'left' }}>{r.clusterName}</td>
                      {columns.map((c, i) => (
                        <td key={`${c.nationality}|${c.levelName}|${c.gender}`} className="num">{fmtReportCount(r.counts[i] ?? 0)}</td>
                      ))}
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
