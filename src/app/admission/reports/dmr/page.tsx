'use client'

import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import DatePicker from '@/components/DatePicker'
import { FieldError } from '@/components/FieldError'
import { FilterPanel } from '@/components/FilterPanel'
import { MultiSelect } from '@/components/MultiSelect'
import { Pagination } from '@/components/Pagination'
import { ScrollTable } from '@/components/ScrollTable'
import { ReportExportControls } from '@/components/finance/ReportExportControls'
import { getCampusDropdown } from '@/lib/api/academic/campus'
import { exportDmrReport, getDmrReportPreview, type DmrReportFilters, type DmrReportRow } from '@/lib/api/admission/dmrReport'
import { optionsLoadError } from '@/lib/loadError'
import { fmtReportCount, fmtReportDate, reportChipValue, reportErrorMessage } from '@/lib/reportFormat'
import { scrollToFirstError } from '@/lib/scrollToFirstError'

const EMPTY_FORM: DmrReportFilters = { fromDate: '', toDate: '', campusGuids: [] }

const COUNT_COLUMNS: { key: Exclude<keyof DmrReportRow, 'date'>; label: string }[] = [
  { key: 'facebook', label: 'Facebook' },
  { key: 'twitter', label: 'Twitter' },
  { key: 'instagram', label: 'Instagram' },
  { key: 'whatsApp', label: 'WhatsApp' },
  { key: 'frontDesk', label: 'Front Desk' },
  { key: 'telecaller', label: 'Telecaller' },
  { key: 'website', label: 'Website' },
  { key: 'direct', label: 'Direct' },
  { key: 'odel', label: 'ODeL' },
  { key: 'otherSources', label: 'Other Sources' },
  { key: 'total', label: 'Total' },
  { key: 'followUps', label: 'No. of Follow-Ups' },
  { key: 'registrations', label: 'No. of Registrations' },
]

export default function DmrReportPage() {
  const campusesQuery = useQuery({ queryKey: ['academic', 'campus', 'dropdown'], queryFn: getCampusDropdown })
  const campusOptions = useMemo(() => (campusesQuery.data ?? []).map(c => ({ value: c.campusGuid, label: c.campusName })), [campusesQuery.data])

  const [form, setForm] = useState<DmrReportFilters>(EMPTY_FORM)
  const [errors, setErrors] = useState<{ fromDate?: string; toDate?: string }>({})
  const [filtersOpen, setFiltersOpen] = useState(true)
  const [resetKey, setResetKey] = useState(0)

  // The filters the table was loaded with; paging and the export send these, not the form.
  const [saved, setSaved] = useState<DmrReportFilters | null>(null)
  const [runId, setRunId] = useState(0)
  const [page, setPage] = useState(1)

  function setField<K extends keyof DmrReportFilters>(k: K, v: DmrReportFilters[K]) {
    setForm(prev => ({ ...prev, [k]: v }))
    setErrors(prev => ({ ...prev, [k]: undefined }))
  }

  // The order and one-year rules are the API's; its message shows in the card.
  function handleProcess() {
    const e: typeof errors = {}
    if (!form.fromDate) e.fromDate = 'Select From Date.'
    if (!form.toDate) e.toDate = 'Select To Date.'
    setErrors(e)
    if (e.fromDate || e.toDate) {
      scrollToFirstError(e)
      return
    }
    setSaved(form)
    setRunId(r => r + 1)
    setPage(1)
    setFiltersOpen(false)
  }

  // Back to how the page opened: default filters and no report.
  function handleReset() {
    setForm(EMPTY_FORM)
    setErrors({})
    setResetKey(k => k + 1)
    setSaved(null)
    setPage(1)
  }

  const preview = useQuery({
    queryKey: ['admissions', 'dmr-report', runId, saved, page],
    queryFn: () => getDmrReportPreview(saved as DmrReportFilters, page),
    enabled: !!saved,
    // The current page stays up while another page of the same report loads.
    placeholderData: (prev, prevQuery) => (prevQuery?.queryKey[2] === runId ? prev : undefined),
    gcTime: 0,
  })
  const data = preview.data
  const paging = preview.isFetching && preview.isPlaceholderData
  const processing = preview.isFetching && !preview.isPlaceholderData

  const recap = saved ? [
    { label: 'Dates', value: `${fmtReportDate(saved.fromDate)} – ${fmtReportDate(saved.toDate)}` },
    ...(saved.campusGuids.length ? [{ label: 'Campus', value: reportChipValue(campusOptions, saved.campusGuids, 'campuses') }] : []),
  ] : []

  return (
    <div className="page active" id="page-dmr-report">
      <div className="pg-hdr">
        <div>
          <h1 className="pg-title">DMR Report</h1>
          <p className="pg-sub">Enquiries from each source, follow-ups made and students registered, day by day</p>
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
          <span className="text-g400" style={{ fontSize: 'var(--fs-sm)' }}>Choose the dates in Filters, then Process</span>
        )}
        footer={(
          <>
            <span className="text-g400 mr-auto" style={{ fontSize: 'var(--fs-sm)' }}>From date and To date are required. Campus is optional.</span>
            <button type="button" className="btn btn-neu btn-sm" onClick={handleReset}>Reset</button>
            <button type="button" className="btn btn-primary btn-sm" onClick={handleProcess} disabled={processing} aria-busy={processing}>
              <i className={`lni ${processing ? 'lni-spinner-arrow spin' : 'lni-play'}`} aria-hidden="true" /> {processing ? 'Processing…' : 'Process'}
            </button>
          </>
        )}
      >
        <div className="rpt-filter-grid" id="rpt-filters">
          <div className="fg m-0">
            <label className="lbl">From date <span className="req">*</span></label>
            <DatePicker value={form.fromDate} resetKey={resetKey} onChange={v => setField('fromDate', v)} hasError={!!errors.fromDate} />
            <FieldError msg={errors.fromDate} />
          </div>
          <div className="fg m-0">
            <label className="lbl">To date <span className="req">*</span></label>
            <DatePicker value={form.toDate} resetKey={resetKey} onChange={v => setField('toDate', v)} hasError={!!errors.toDate} />
            <FieldError msg={errors.toDate} />
          </div>
          <div className="fg m-0 span2">
            <label className="lbl">Campus</label>
            <MultiSelect placeholder="All campuses" options={campusOptions} value={form.campusGuids} onChange={v => setField('campusGuids', v)} isLoading={campusesQuery.isLoading} />
            <FieldError msg={optionsLoadError('campuses', campusesQuery.isError, campusesQuery.error)} />
          </div>
        </div>
      </FilterPanel>

      <div className="card">
        {!saved ? (
          <div className="rpt-empty">
            <i className="lni lni-bar-chart" aria-hidden="true" />
            <div className="rpt-empty-title">Choose the dates, then Process</div>
          </div>
        ) : preview.isError ? (
          <div className="rpt-empty" role="alert">
            <i className="lni lni-warning" aria-hidden="true" style={{ color: 'var(--red)' }} />
            <div className="rpt-empty-title">Couldn’t load the report</div>
            <div style={{ fontSize: 13 }}>{reportErrorMessage(preview.error, 'Something went wrong. Please try again.')}</div>
          </div>
        ) : !data ? (
          <div className="rpt-empty">
            <i className="lni lni-spinner-arrow spin" aria-hidden="true" />
            <div className="rpt-empty-title">Building the report…</div>
          </div>
        ) : data.totalCount === 0 ? (
          <div className="rpt-empty">
            <i className="lni lni-search-alt" aria-hidden="true" />
            <div className="rpt-empty-title">No activity for these dates</div>
          </div>
        ) : (
          <>
            <div className="rpt-results-hdr" style={{ justifyContent: 'flex-end' }}>
              <ReportExportControls
                resetKey={runId}
                mockFileName="DMR_Report.xlsx"
                hideWithoutPermission
                startExport={() => exportDmrReport(saved)}
              />
            </div>
            <div className={`tbl-refetch-wrap${paging ? ' is-refetching' : ''}`} aria-busy={paging}>
            <ScrollTable key={`${runId}-${page}`} className="rpt-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    {COUNT_COLUMNS.map(c => <th key={c.key} className="num">{c.label}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map(r => (
                    <tr key={r.date}>
                      <td style={{ whiteSpace: 'nowrap' }}>{fmtReportDate(r.date)}</td>
                      {COUNT_COLUMNS.map(c => <td key={c.key} className="num">{fmtReportCount(r[c.key])}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollTable>
            </div>
            {/* No totalCount until the paged API is deployed: every row, no pager. */}
            {data.totalCount > 0 && (
              <Pagination page={page} totalPages={Math.ceil(data.totalCount / data.pageSize)} totalCount={data.totalCount} itemLabel={data.totalCount === 1 ? 'day' : 'days'} disabled={paging} onPageChange={setPage} />
            )}
          </>
        )}
      </div>
    </div>
  )
}
