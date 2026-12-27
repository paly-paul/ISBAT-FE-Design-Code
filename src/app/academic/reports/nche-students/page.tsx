'use client'

import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { FilterPanel } from '@/components/FilterPanel'
import { ReportExportControls } from '@/components/finance/ReportExportControls'
import { PageHelpButton } from '@/components/HelpPanel'
import { MultiSelect } from '@/components/MultiSelect'
import { Pagination } from '@/components/Pagination'
import { ScrollTable } from '@/components/ScrollTable'
import { TableLoadingState } from '@/components/TableLoadingState'
import { useIntakesDropdown } from '@/hooks/academic/useIntakes'
import { usePagePermissions } from '@/hooks/users/usePagePermissions'
import { AuthError } from '@/lib/api/client'
import {
  ALL_NCHE_STUDENT_EXPORT_REPORTS,
  exportNcheStudentReports,
  getNcheStudentsAgePreview,
  getNcheStudentsHecPreview,
  getNcheStudentsInternationalPreview,
  getNcheStudentsListPreview,
  type NcheStudentListRow,
  type NcheStudentReportExportType,
  type NcheStudentReportTab,
} from '@/lib/api/academic/ncheStudentReports'
import { fmtReportCount, fmtReportDate, reportChipValue, reportErrorMessage } from '@/lib/reportFormat'

const LIST_PAGE_SIZE = 25

const REPORT_TABS: { id: NcheStudentReportTab; label: string; icon: string }[] = [
  { id: 'list', label: 'List', icon: 'lni-list' },
  { id: 'age', label: 'Age', icon: 'lni-users' },
  { id: 'hec', label: 'HEC Categories', icon: 'lni-graduation' },
  { id: 'international', label: 'International Students', icon: 'lni-world' },
]

const EXPORT_REPORT_OPTIONS: { value: NcheStudentReportExportType; label: string }[] = [
  { value: 'List', label: 'List' },
  { value: 'Age', label: 'Age' },
  { value: 'Hec', label: 'HEC Categories' },
  { value: 'International', label: 'International Students' },
]

interface MatrixColumn {
  groupLabel: string
  subLabel: string
}

interface MatrixRow {
  label: string
  counts: number[]
  total?: number
}

interface ColumnGroup {
  label: string
  span: number
}

function groupMatrixColumns(columns: MatrixColumn[]): ColumnGroup[] {
  const groups: ColumnGroup[] = []
  for (const col of columns) {
    const prev = groups[groups.length - 1]
    if (prev && prev.label === col.groupLabel) {
      prev.span += 1
    } else {
      groups.push({ label: col.groupLabel, span: 1 })
    }
  }
  return groups
}

function friendlyPreviewError(err: unknown): string {
  if (err instanceof AuthError && err.status === 404) {
    return 'NCHE Student Reports endpoint is not yet available on the backend server (404).'
  }
  const msg = reportErrorMessage(err, 'Could not load NCHE Student Reports. Please try again.')
  return msg === 'unknown' ? 'Could not load NCHE Student Reports. Please try again.' : msg
}

function GroupedMatrixTable({
  scrollKey,
  rowHeaderLabel,
  columns,
  rows,
  showTotalColumn = false,
  footerRow,
}: {
  scrollKey: string
  rowHeaderLabel: string
  columns: MatrixColumn[]
  rows: MatrixRow[]
  showTotalColumn?: boolean
  footerRow?: MatrixRow
}) {
  const columnGroups = useMemo(() => groupMatrixColumns(columns), [columns])

  return (
    <ScrollTable key={scrollKey} className="rpt-scroll">
      <table>
        <thead>
          <tr>
            <th rowSpan={2} className="align-middle" style={{ textAlign: 'left' }}>
              {rowHeaderLabel}
            </th>
            {columnGroups.map((g, i) => (
              <th
                key={`${g.label}-${i}`}
                colSpan={g.span}
                style={{
                  textAlign: 'center',
                  borderLeft: '1px solid rgba(255, 255, 255, 0.18)',
                  borderBottom: '1px solid rgba(255, 255, 255, 0.18)',
                }}
              >
                {g.label}
              </th>
            ))}
            {showTotalColumn && (
              <th
                rowSpan={2}
                className="align-middle num"
                style={{
                  borderLeft: '1px solid rgba(255, 255, 255, 0.18)',
                  textAlign: 'right',
                }}
              >
                Total
              </th>
            )}
          </tr>
          <tr>
            {columns.map((c, i) => (
              <th
                key={`${c.groupLabel}-${c.subLabel}-${i}`}
                className="num"
                style={{
                  // Row 1 col 0 uses rowSpan=2, so this first subheader is CSS :first-child;
                  // clear sticky-left rules from globals.css so it scrolls normally under column 0.
                  ...(i === 0 ? { position: 'static', boxShadow: 'none', background: 'transparent' } : {}),
                  borderLeft: '1px solid rgba(255, 255, 255, 0.15)',
                  textAlign: 'right',
                }}
              >
                {c.subLabel}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, rowIdx) => (
            <tr key={`${r.label}-${rowIdx}`}>
              <td style={{ fontWeight: 600, textAlign: 'left' }}>{r.label || '—'}</td>
              {columns.map((_, colIdx) => (
                <td key={colIdx} className="num tabular-nums">
                  {fmtReportCount(r.counts[colIdx] ?? 0)}
                </td>
              ))}
              {showTotalColumn && (
                <td className="num tabular-nums" style={{ fontWeight: 600 }}>
                  {fmtReportCount(r.total ?? 0)}
                </td>
              )}
            </tr>
          ))}
        </tbody>
        {footerRow && (
          <tfoot>
            <tr>
              <td style={{ textAlign: 'left' }}>{footerRow.label || 'Total'}</td>
              {columns.map((_, colIdx) => (
                <td key={colIdx} className="num tabular-nums">
                  {fmtReportCount(footerRow.counts[colIdx] ?? 0)}
                </td>
              ))}
              {showTotalColumn && (
                <td className="num tabular-nums">
                  {fmtReportCount(footerRow.total ?? 0)}
                </td>
              )}
            </tr>
          </tfoot>
        )}
      </table>
    </ScrollTable>
  )
}

/**
 * NCHE Student Reports (/academic/reports/nche-students).
 * Combines List, Age, HEC Categories, and International Students (RPT-064) returns
 * for selected academic intakes with multi-sheet Excel export.
 */
export default function NcheStudentReportsPage() {
  const intakesQuery = useIntakesDropdown()
  const permissions = usePagePermissions()
  const hasExportPerm = Boolean(permissions.export)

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
  const [activeTab, setActiveTab] = useState<NcheStudentReportTab>('list')
  const [selectedReports, setSelectedReports] = useState<NcheStudentReportExportType[]>([
    ...ALL_NCHE_STUDENT_EXPORT_REPORTS,
  ])

  const [saved, setSaved] = useState<{ intakeGuids: string[]; chipValue: string } | null>(null)
  const [runId, setRunId] = useState(0)
  const [exportResetKey, setExportResetKey] = useState(0)
  const [page, setPage] = useState(1)

  const savedIntakeGuids = saved?.intakeGuids
  const canFetch = !!savedIntakeGuids && savedIntakeGuids.length > 0

  const listQuery = useQuery({
    queryKey: ['academic', 'nche-students', 'list', runId, savedIntakeGuids],
    queryFn: () => getNcheStudentsListPreview(savedIntakeGuids!),
    enabled: canFetch && activeTab === 'list',
    retry: false,
    staleTime: Infinity,
  })

  const ageQuery = useQuery({
    queryKey: ['academic', 'nche-students', 'age', runId, savedIntakeGuids],
    queryFn: () => getNcheStudentsAgePreview(savedIntakeGuids!),
    enabled: canFetch && activeTab === 'age',
    retry: false,
    staleTime: Infinity,
  })

  const hecQuery = useQuery({
    queryKey: ['academic', 'nche-students', 'hec', runId, savedIntakeGuids],
    queryFn: () => getNcheStudentsHecPreview(savedIntakeGuids!),
    enabled: canFetch && activeTab === 'hec',
    retry: false,
    staleTime: Infinity,
  })

  const intlQuery = useQuery({
    queryKey: ['academic', 'nche-students', 'international', runId, savedIntakeGuids],
    queryFn: () => getNcheStudentsInternationalPreview(savedIntakeGuids!),
    enabled: canFetch && activeTab === 'international',
    retry: false,
    staleTime: Infinity,
  })

  const activeQuery =
    activeTab === 'list'
      ? listQuery
      : activeTab === 'age'
        ? ageQuery
        : activeTab === 'hec'
          ? hecQuery
          : intlQuery

  const loading = activeQuery.isFetching

  function handleProcess() {
    if (intakeGuids.length === 0) return
    setSaved({
      intakeGuids: [...intakeGuids],
      chipValue: reportChipValue(intakeOptions, intakeGuids, 'intakes'),
    })
    setPage(1)
    setRunId(r => r + 1)
    setExportResetKey(k => k + 1)
    setFiltersOpen(false)
  }

  function handleReset() {
    setSelectedIntakes([])
    setSaved(null)
    setPage(1)
    setSelectedReports([...ALL_NCHE_STUDENT_EXPORT_REPORTS])
    setExportResetKey(k => k + 1)
  }

  function toggleReportExport(reportType: NcheStudentReportExportType) {
    setSelectedReports(prev => {
      const next = prev.includes(reportType)
        ? prev.filter(r => r !== reportType)
        : ALL_NCHE_STUDENT_EXPORT_REPORTS.filter(r => r === reportType || prev.includes(r))
      return next
    })
    setExportResetKey(k => k + 1)
  }

  // List tab data & client-side pagination
  const listRows: NcheStudentListRow[] = useMemo(() => listQuery.data?.rows ?? [], [listQuery.data])
  const listTotalPages = Math.max(1, Math.ceil(listRows.length / LIST_PAGE_SIZE))
  const listPagedRows = useMemo(
    () => listRows.slice((page - 1) * LIST_PAGE_SIZE, page * LIST_PAGE_SIZE),
    [listRows, page],
  )

  // Age tab data & footer split
  const ageColumns: MatrixColumn[] = useMemo(
    () => (ageQuery.data?.columns ?? []).map(c => ({ groupLabel: `Year ${c.year}`, subLabel: c.gender })),
    [ageQuery.data],
  )
  const ageAllRows = useMemo(() => ageQuery.data?.rows ?? [], [ageQuery.data])
  const ageBodyRows: MatrixRow[] = useMemo(
    () =>
      ageAllRows
        .filter(r => r.ageGroup.toLowerCase() !== 'total')
        .map(r => ({ label: r.ageGroup, counts: r.counts, total: r.total })),
    [ageAllRows],
  )
  const ageFooterRow: MatrixRow | undefined = useMemo(() => {
    const totalRow = ageAllRows.find(r => r.ageGroup.toLowerCase() === 'total')
    return totalRow ? { label: totalRow.ageGroup, counts: totalRow.counts, total: totalRow.total } : undefined
  }, [ageAllRows])

  // HEC Categories tab data
  const hecColumns: MatrixColumn[] = useMemo(
    () => (hecQuery.data?.columns ?? []).map(c => ({ groupLabel: c.nationality, subLabel: c.gender })),
    [hecQuery.data],
  )
  const hecRows: MatrixRow[] = useMemo(
    () => (hecQuery.data?.rows ?? []).map(r => ({ label: r.categoryName, counts: r.counts })),
    [hecQuery.data],
  )

  // International Students (RPT-064) tab data
  const intlColumns: MatrixColumn[] = useMemo(
    () => (intlQuery.data?.columns ?? []).map(c => ({ groupLabel: c.levelName, subLabel: c.gender })),
    [intlQuery.data],
  )
  const intlRows: MatrixRow[] = useMemo(
    () => (intlQuery.data?.rows ?? []).map(r => ({ label: r.countryName, counts: r.counts })),
    [intlQuery.data],
  )

  const activeRowCount =
    activeTab === 'list'
      ? listRows.length
      : activeTab === 'age'
        ? ageAllRows.length
        : activeTab === 'hec'
          ? hecRows.length
          : intlRows.length

  const isEmpty = !!saved && !activeQuery.isLoading && !activeQuery.isError && activeRowCount === 0
  const showIntakeRequiredErr = !intakesQuery.isLoading && !intakesQuery.isError && intakeGuids.length === 0

  function renderCountSummary() {
    if (activeQuery.isLoading) return 'Loading…'
    if (activeQuery.isError) return 'Preview unavailable'
    if (activeTab === 'list') {
      return (
        <>
          <strong>{fmtReportCount(listRows.length)}</strong> {listRows.length === 1 ? 'student' : 'students'}
        </>
      )
    }
    if (activeTab === 'age') {
      return (
        <>
          <strong>{fmtReportCount(ageBodyRows.length)}</strong> {ageBodyRows.length === 1 ? 'age group' : 'age groups'}
          {ageFooterRow && (
            <>
              {' · '}
              <strong>{fmtReportCount(ageFooterRow.total ?? 0)}</strong>{' '}
              {(ageFooterRow.total ?? 0) === 1 ? 'student' : 'students'}
            </>
          )}
        </>
      )
    }
    if (activeTab === 'hec') {
      return (
        <>
          <strong>{fmtReportCount(hecRows.length)}</strong> {hecRows.length === 1 ? 'category' : 'categories'}
        </>
      )
    }
    return (
      <>
        <strong>{fmtReportCount(intlRows.length)}</strong> {intlRows.length === 1 ? 'country' : 'countries'}
      </>
    )
  }

  return (
    <div className="page active" id="page-nche-student-reports">
      <div className="pg-hdr">
        <div>
          <h1 className="pg-title">NCHE Student Reports</h1>
          <p className="pg-sub">
            NCHE student returns — student list, age distribution, HEC categories, and international students by intake
          </p>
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
                  <span className="rpt-chip-lbl">Intake</span>{saved.chipValue}
                </span>
              </div>
            </div>
          ) : (
            <span className="text-g400" style={{ fontSize: 'var(--fs-sm)' }}>
              Select one or more Intakes in Filters, then Process
            </span>
          )
        }
        footer={
          <>
            <span className="text-g400 mr-auto" style={{ fontSize: 'var(--fs-sm)' }}>
              {showIntakeRequiredErr
                ? 'Select at least one intake.'
                : 'Select one or more intakes. Each student is counted once on their highest selected intake.'}
            </span>
            <button type="button" className="btn btn-neu btn-sm" onClick={handleReset} disabled={loading}>
              Cancel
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
            <label className="lbl">Intake <span className="req">*</span></label>
            <MultiSelect
              placeholder="Select intakes…"
              options={intakeOptions}
              value={intakeGuids}
              onChange={setSelectedIntakes}
              isLoading={intakesQuery.isLoading}
              disabled={loading}
            />
            {intakesQuery.isError && (
              <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>
                {reportErrorMessage(intakesQuery.error, 'Could not load intakes.')}
              </p>
            )}
            {showIntakeRequiredErr && (
              <p className="field-err" role="alert" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>
                Select at least one intake.
              </p>
            )}
          </div>
        </div>
      </FilterPanel>

      <div className="card p-0 overflow-hidden">
        <div className="tab-bar" role="tablist" aria-label="NCHE student reports">
          {REPORT_TABS.map(t => {
            const active = activeTab === t.id
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                id={`nche-tab-${t.id}`}
                aria-selected={active}
                aria-controls="nche-report-panel"
                className={`tab-btn${active ? ' active' : ''}`}
                style={{ borderBottomColor: active ? 'var(--b600)' : 'transparent' }}
                onClick={() => setActiveTab(t.id)}
              >
                <i className={`lni ${t.icon}`} aria-hidden="true" /> {t.label}
              </button>
            )
          })}
        </div>

        <div className="p-5" role="tabpanel" id="nche-report-panel" aria-labelledby={`nche-tab-${activeTab}`}>
          {!saved ? (
            <div className="rpt-empty">
              <i className="lni lni-bar-chart" aria-hidden="true" />
              <div className="rpt-empty-title">Select Intake(s), then Process</div>
              <div style={{ fontSize: 13 }}>
                View registered student returns across List, Age, HEC Categories, and International Students tabs.
              </div>
            </div>
          ) : (
            <>
              <div className="rpt-results-hdr" style={{ marginBottom: 14 }}>
                <div className="rpt-count">{renderCountSummary()}</div>
                {hasExportPerm && (
                  <div className="flex items-center gap-3 flex-wrap justify-end">
                    <div
                      role="group"
                      aria-label="Reports to include in Excel export"
                      className="flex items-center gap-3 flex-wrap"
                    >
                      <span className="text-g500" style={{ fontSize: 'var(--fs-sm)', fontWeight: 600 }}>
                        Reports:
                      </span>
                      {EXPORT_REPORT_OPTIONS.map(opt => {
                        const checked = selectedReports.includes(opt.value)
                        return (
                          <label
                            key={opt.value}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 6,
                              fontSize: 'var(--fs-sm)',
                              color: 'var(--g700)',
                              cursor: 'pointer',
                              userSelect: 'none',
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleReportExport(opt.value)}
                            />
                            <span>{opt.label}</span>
                          </label>
                        )
                      })}
                      {selectedReports.length === 0 && (
                        <span role="alert" style={{ color: 'var(--red)', fontSize: 12, fontWeight: 600 }}>
                          Select at least one report.
                        </span>
                      )}
                    </div>
                    <ReportExportControls
                      hideWithoutPermission
                      resetKey={exportResetKey}
                      mockFileName="NcheStudentReports.xlsx"
                      startExport={async () => {
                        if (selectedReports.length === 0) {
                          throw new Error('Select at least one report.')
                        }
                        try {
                          return await exportNcheStudentReports(saved.intakeGuids, selectedReports)
                        } catch (err) {
                          if (err instanceof Error && err.message === 'unknown') {
                            throw new Error(
                              'Export request was rejected by the server. One or more selected reports may not be available on the backend yet.',
                            )
                          }
                          throw err
                        }
                      }}
                    />
                  </div>
                )}
              </div>

              {activeQuery.isError && !activeQuery.data ? (
                <div className="rpt-empty" role="alert">
                  <i className="lni lni-warning" aria-hidden="true" style={{ color: 'var(--red)' }} />
                  <div className="rpt-empty-title">Couldn’t load the report</div>
                  <div style={{ fontSize: 13, marginBottom: 14 }}>
                    {friendlyPreviewError(activeQuery.error)}
                  </div>
                  <button
                    type="button"
                    className="btn btn-neu btn-sm"
                    disabled={loading}
                    onClick={() => {
                      void activeQuery.refetch()
                    }}
                  >
                    <i className={`lni ${loading ? 'lni-spinner-arrow spin' : 'lni-reload'}`} aria-hidden="true" /> Retry
                  </button>
                </div>
              ) : activeQuery.isLoading ? (
                <ScrollTable className="rpt-scroll">
                  <table>
                    <tbody>
                      <TableLoadingState colSpan={activeTab === 'list' ? 10 : 5} />
                    </tbody>
                  </table>
                </ScrollTable>
              ) : isEmpty ? (
                <div className="rpt-empty">
                  <i className="lni lni-files" aria-hidden="true" />
                  <div className="rpt-empty-title">No records found.</div>
                  <div style={{ fontSize: 13 }}>No student records match the selected intakes for this view.</div>
                </div>
              ) : activeTab === 'list' ? (
                <>
                  <ScrollTable key={`list-${runId}-${page}`} className="rpt-scroll no-sticky-col">
                    <table>
                      <thead>
                        <tr>
                          <th className="num">Sl No</th>
                          <th>Student Number</th>
                          <th>Student Name</th>
                          <th>Programme</th>
                          <th>Level</th>
                          <th>Cluster</th>
                          <th className="num">Academic Session</th>
                          <th>Gender</th>
                          <th>Date of Birth</th>
                          <th>Country</th>
                        </tr>
                      </thead>
                      <tbody>
                        {listPagedRows.map((r, i) => (
                          <tr key={`${r.studentNumber}-${r.slNo}-${i}`}>
                            <td className="num tabular-nums">{r.slNo}</td>
                            <td className="rpt-mono">{r.studentNumber || '—'}</td>
                            <td style={{ fontWeight: 600 }}>{r.studentName || '—'}</td>
                            <td>{r.programme || '—'}</td>
                            <td>{r.level || '—'}</td>
                            <td>{r.cluster || '—'}</td>
                            <td className="num tabular-nums">{r.academicSession ?? '—'}</td>
                            <td>{r.gender || '—'}</td>
                            <td>{r.dob ? fmtReportDate(r.dob) : '—'}</td>
                            <td>{r.country || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </ScrollTable>
                  <Pagination
                    page={page}
                    totalPages={listTotalPages}
                    totalCount={listRows.length}
                    itemLabel="students"
                    onPageChange={setPage}
                  />
                </>
              ) : activeTab === 'age' ? (
                <GroupedMatrixTable
                  scrollKey={`age-${runId}`}
                  rowHeaderLabel="Age Group"
                  columns={ageColumns}
                  rows={ageBodyRows}
                  showTotalColumn
                  footerRow={ageFooterRow}
                />
              ) : activeTab === 'hec' ? (
                <GroupedMatrixTable
                  scrollKey={`hec-${runId}`}
                  rowHeaderLabel="Category"
                  columns={hecColumns}
                  rows={hecRows}
                />
              ) : (
                <GroupedMatrixTable
                  scrollKey={`intl-${runId}`}
                  rowHeaderLabel="Country"
                  columns={intlColumns}
                  rows={intlRows}
                />
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
