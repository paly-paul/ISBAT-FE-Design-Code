'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useInfiniteQuery } from '@tanstack/react-query'
import { FilterPanel } from '@/components/FilterPanel'
import { ReportExportControls } from '@/components/finance/ReportExportControls'
import { PageHelpButton } from '@/components/HelpPanel'
import { MultiSelect } from '@/components/MultiSelect'
import { ScrollTable } from '@/components/ScrollTable'
import { SearchSelect } from '@/components/SearchSelect'
import { useIntakesDropdown } from '@/hooks/academic/useIntakes'
import { useCampusDropdown } from '@/hooks/config/useCampuses'
import { AuthError } from '@/lib/api/client'
import {
  IA_RESULT_CATEGORIES,
  IA_RESULT_MAX_CAMPUSES,
  IA_RESULT_PAGE_SIZE,
  exportIaResultReport,
  getIaResultPreview,
  type IaResultFilters,
  type IaResultRow,
} from '@/lib/api/assessment/iaResultReport'
import { fmtReportCount, reportChipValue, reportErrorMessage } from '@/lib/reportFormat'

const CATEGORY_RADIOS = IA_RESULT_CATEGORIES.map(c => ({
  value: String(c.value) as '1' | '2' | '3',
  label: c.label,
}))

function fmtCell(value: string | null | undefined): string {
  const trimmed = value?.trim()
  return trimmed ? trimmed : '—'
}

function fmtMark(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '—'
  return value.toLocaleString('en-US', { maximumFractionDigits: 6 })
}

function friendlyError(err: unknown, fallback: string): string {
  if (err instanceof AuthError && (err.code === 'forbidden' || err.status === 403)) {
    return err.message && !/^HTTP \d+$/.test(err.message) && err.message !== 'forbidden'
      ? err.message
      : 'Access denied'
  }
  const msg = reportErrorMessage(err, fallback)
  return msg === 'unknown' ? fallback : msg
}

/**
 * RPT-026 — IA Result Report (/assessment/reports/ia-result).
 * Saved internal assessment marks (Class Test, Course Work, Class Activity) for an academic session.
 */
export default function IaResultReportPage() {
  const intakesQuery = useIntakesDropdown()
  const campusesQuery = useCampusDropdown()

  const intakeOptions = useMemo(
    () =>
      (intakesQuery.data ?? []).map(i => ({
        value: i.intakeGuid,
        label: i.description ? `${i.description} (${i.intakeCode})` : String(i.intakeCode),
      })),
    [intakesQuery.data],
  )

  const currentIntakeGuid = useMemo(
    () => (intakesQuery.data ?? []).find(i => i.currentIntake)?.intakeGuid ?? '',
    [intakesQuery.data],
  )

  const campusOptions = useMemo(
    () => (campusesQuery.data ?? []).map(c => ({ value: c.campusGuid, label: c.campusName })),
    [campusesQuery.data],
  )

  // Null means follow the current intake automatically; user selection or clear sets a string.
  const [selectedIntake, setSelectedIntake] = useState<string | null>(null)
  const intakeGuid = selectedIntake ?? currentIntakeGuid
  const [category, setCategory] = useState<'1' | '2' | '3'>('1')
  const [campusGuids, setCampusGuids] = useState<string[]>([])
  const [filtersOpen, setFiltersOpen] = useState(true)

  const [saved, setSaved] = useState<IaResultFilters | null>(null)
  const [savedChips, setSavedChips] = useState<{ label: string; value: string }[]>([])
  const [runId, setRunId] = useState(0)

  const campusCountInvalid = campusGuids.length > IA_RESULT_MAX_CAMPUSES

  const preview = useInfiniteQuery({
    queryKey: ['assessment', 'ia-result-report', runId, saved],
    queryFn: ({ pageParam }) =>
      getIaResultPreview(saved as IaResultFilters, pageParam, IA_RESULT_PAGE_SIZE),
    initialPageParam: 1,
    getNextPageParam: (last, all) => {
      const loaded = all.reduce((n, p) => n + p.items.length, 0)
      return loaded < last.totalCount && last.items.length > 0 ? all.length + 1 : undefined
    },
    enabled: !!saved,
    retry: false,
    gcTime: 0,
  })

  const pages = useMemo(() => preview.data?.pages ?? [], [preview.data?.pages])
  const rows: IaResultRow[] = useMemo(() => pages.flatMap(p => p.items), [pages])
  const totalCount = pages[0]?.totalCount ?? 0
  const hasResult = pages.length > 0
  const isEmpty = hasResult && totalCount === 0
  const firstPageFailed = preview.isError && !hasResult
  const nextPageFailed = preview.isFetchNextPageError
  const processing = preview.isFetching && !preview.isFetchingNextPage
  const isForbidden =
    preview.error instanceof AuthError && (preview.error.code === 'forbidden' || preview.error.status === 403)

  // Synchronous ref guard prevents IntersectionObserver + onScroll from double-firing the same page.
  const nextPageLockRef = useRef(false)
  useEffect(() => {
    if (!preview.isFetching) {
      nextPageLockRef.current = false
    }
  }, [preview.isFetching])

  const { hasNextPage, isFetching, isFetchNextPageError, fetchNextPage } = preview
  const maybeFetchNextPage = useCallback(() => {
    if (hasNextPage && !isFetching && !isFetchNextPageError && !nextPageLockRef.current) {
      nextPageLockRef.current = true
      void fetchNextPage()
    }
  }, [hasNextPage, isFetching, isFetchNextPageError, fetchNextPage])

  const sentinelRef = useRef<HTMLTableRowElement>(null)
  useEffect(() => {
    const el = sentinelRef.current
    const root = el?.closest('.tbl-wrap')
    if (!el || !root || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(
      entries => {
        if (entries[0]?.isIntersecting) maybeFetchNextPage()
      },
      { root, rootMargin: '240px 0px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [maybeFetchNextPage, rows.length])

  function handleTableScroll(e: React.UIEvent<HTMLDivElement>) {
    const el = e.currentTarget
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 240) {
      maybeFetchNextPage()
    }
  }

  function handleProcess() {
    if (!intakeGuid || !category || campusCountInvalid) return
    const nextFilters: IaResultFilters = {
      intakeGuid,
      category: Number(category),
      campusGuids: campusGuids.length ? [...campusGuids] : undefined,
    }
    const intakeChip = intakeOptions.find(o => o.value === intakeGuid)?.label ?? 'Selected session'
    const categoryChip = CATEGORY_RADIOS.find(c => c.value === category)?.label ?? 'Class Test'
    const campusChip = campusGuids.length
      ? reportChipValue(campusOptions, campusGuids, 'campuses')
      : 'All campuses'

    setSaved(nextFilters)
    setSavedChips([
      { label: 'Academic Session', value: intakeChip },
      { label: 'Assessment Type', value: categoryChip },
      { label: 'Campus', value: campusChip },
    ])
    setRunId(r => r + 1)
    setFiltersOpen(false)
  }

  function handleReset() {
    setSelectedIntake(null)
    setCategory('1')
    setCampusGuids([])
    setSaved(null)
    setSavedChips([])
  }

  return (
    <div className="page active" id="page-ia-result-report">
      <div className="pg-hdr">
        <div>
          <h1 className="pg-title">IA Result Report</h1>
          <p className="pg-sub">
            Saved internal assessment marks (Class Test, Course Work, or Class Activity) by academic session
          </p>
        </div>
        <PageHelpButton />
      </div>

      <FilterPanel
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        activeCount={saved ? savedChips.length : 0}
        leading={
          saved ? (
            <div className="flex items-center gap-3 flex-wrap">
              <span className="text-g500" style={{ fontSize: 'var(--fs-sm)', fontWeight: 600 }}>Showing</span>
              <div className="rpt-recap" style={{ flex: 1 }}>
                {savedChips.map(c => (
                  <span key={c.label} className="rpt-chip">
                    <span className="rpt-chip-lbl">{c.label}</span>{c.value}
                  </span>
                ))}
              </div>
            </div>
          ) : (
            <span className="text-g400" style={{ fontSize: 'var(--fs-sm)' }}>
              Choose Academic Session and Assessment Type in Filters, then Process
            </span>
          )
        }
        footer={
          <>
            <span className="text-g400 mr-auto" style={{ fontSize: 'var(--fs-sm)' }}>
              Academic Session and Assessment Type are required. Lists every saved mark.
            </span>
            <button type="button" className="btn btn-neu btn-sm" onClick={handleReset} disabled={processing}>
              Reset
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={handleProcess}
              disabled={!intakeGuid || !category || campusCountInvalid || processing}
              aria-busy={processing}
            >
              <i className={`lni ${processing ? 'lni-spinner-arrow spin' : 'lni-play'}`} aria-hidden="true" />{' '}
              {processing ? 'Processing…' : 'Process'}
            </button>
          </>
        }
      >
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-x-5 gap-y-3.5 items-start">
          <div className="fg m-0">
            <label className="lbl">Academic Session <span className="req">*</span></label>
            <SearchSelect
              placeholder="Select academic session…"
              options={intakeOptions}
              value={intakeGuid}
              onChange={setSelectedIntake}
              isLoading={intakesQuery.isLoading}
              disabled={processing}
            />
            {intakesQuery.isError && (
              <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>
                {friendlyError(intakesQuery.error, 'Could not load academic sessions.')}
              </p>
            )}
          </div>

          <div className="fg m-0 md:col-span-2 lg:col-span-1">
            <label className="lbl">Assessment Type <span className="req">*</span></label>
            <div
              className="flex flex-wrap lg:flex-nowrap items-center gap-x-4 gap-y-1.5"
              style={{ minHeight: 38 }}
              role="radiogroup"
              aria-label="Assessment Type"
            >
              {CATEGORY_RADIOS.map(opt => (
                <label key={opt.value} className="flex items-center gap-1.5 cursor-pointer text-sm whitespace-nowrap">
                  <input
                    type="radio"
                    name="ia-result-category"
                    checked={category === opt.value}
                    onChange={() => setCategory(opt.value)}
                    disabled={processing}
                  />
                  <span>{opt.label}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="fg m-0">
            <label className="lbl">
              Campus <span className="text-g400" style={{ fontWeight: 400 }}>· up to {IA_RESULT_MAX_CAMPUSES}</span>
            </label>
            <MultiSelect
              placeholder="All campuses"
              options={campusOptions}
              value={campusGuids}
              onChange={setCampusGuids}
              isLoading={campusesQuery.isLoading}
              disabled={processing}
            />
            {campusesQuery.isError && (
              <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>
                {friendlyError(campusesQuery.error, 'Could not load campuses.')}
              </p>
            )}
            {campusCountInvalid && (
              <p className="field-err" role="alert" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>
                Select at most {IA_RESULT_MAX_CAMPUSES} campuses.
              </p>
            )}
          </div>
        </div>
      </FilterPanel>

      <div className="card">
        {!saved ? (
          <div className="rpt-empty">
            <i className="lni lni-bar-chart" aria-hidden="true" />
            <div className="rpt-empty-title">Choose Academic Session and Assessment Type, then Process</div>
            <div style={{ fontSize: 13 }}>
              Saved internal assessment marks for the selected session will appear here.
            </div>
          </div>
        ) : firstPageFailed ? (
          <div className="rpt-empty" role="alert">
            <i className="lni lni-warning" aria-hidden="true" style={{ color: 'var(--red)' }} />
            <div className="rpt-empty-title">Couldn’t load the report</div>
            <div style={{ fontSize: 13, marginBottom: isForbidden ? 0 : 14 }}>
              {friendlyError(preview.error, 'Could not load IA Result Report. Please try again.')}
            </div>
            {!isForbidden && (
              <button
                type="button"
                className="btn btn-neu btn-sm"
                disabled={processing}
                onClick={() => {
                  void preview.refetch()
                }}
              >
                <i className={`lni ${processing ? 'lni-spinner-arrow spin' : 'lni-reload'}`} aria-hidden="true" /> Retry
              </button>
            )}
          </div>
        ) : !hasResult ? (
          <div className="rpt-empty">
            <i className="lni lni-spinner-arrow spin" aria-hidden="true" />
            <div className="rpt-empty-title">Building the report…</div>
          </div>
        ) : isEmpty ? (
          <div className="rpt-empty">
            <i className="lni lni-search-alt" aria-hidden="true" />
            <div className="rpt-empty-title">No IA marks match these filters</div>
            <div style={{ fontSize: 13 }}>
              Try selecting a different academic session, assessment type, or campus.
            </div>
          </div>
        ) : (
          <>
            <div className="rpt-results-hdr">
              <div className="rpt-count">
                <strong>{fmtReportCount(totalCount)}</strong> {totalCount === 1 ? 'row' : 'rows'}
              </div>
              <ReportExportControls
                hideWithoutPermission
                resetKey={runId}
                mockFileName="IA_Result_Report.xlsx"
                startExport={async () => {
                  try {
                    return await exportIaResultReport(saved)
                  } catch (err) {
                    if (err instanceof Error && err.message === 'unknown') {
                      throw new Error('Could not start the export. Please try again.')
                    }
                    throw err
                  }
                }}
              />
            </div>

            <ScrollTable key={runId} className="rpt-scroll no-sticky-col" onScroll={handleTableScroll}>
              <table>
                <thead>
                  <tr>
                    <th className="num" style={{ width: 64 }}>#</th>
                    <th>Student Number</th>
                    <th>Student Name</th>
                    <th>Programme</th>
                    <th className="num">Semester</th>
                    <th>Unit Code</th>
                    <th>Course Unit</th>
                    <th className="num">Mark Scored</th>
                    <th className="num">Max Mark</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={`${r.studentNumber ?? 'none'}-${r.unitCode ?? 'u'}-${i}`}>
                      <td className="num text-g400 tabular-nums">{i + 1}</td>
                      <td className="rpt-mono" style={{ whiteSpace: 'nowrap' }}>{fmtCell(r.studentNumber)}</td>
                      <td style={{ fontWeight: 600 }}>{fmtCell(r.studentName)}</td>
                      <td>{fmtCell(r.programCode)}</td>
                      <td className="num tabular-nums">{r.semesterCode ?? '—'}</td>
                      <td className="rpt-mono">{fmtCell(r.unitCode)}</td>
                      <td>{fmtCell(r.unitName)}</td>
                      <td className="num tabular-nums">{fmtMark(r.markScored)}</td>
                      <td className="num tabular-nums">{fmtMark(r.maxMark)}</td>
                    </tr>
                  ))}
                  <tr ref={sentinelRef} className="rpt-foot-row">
                    <td colSpan={9}>
                      {nextPageFailed ? (
                        <span className="inline-flex items-center gap-3">
                          <span style={{ color: 'var(--red)' }}>Couldn’t load more rows.</span>
                          <button
                            type="button"
                            className="btn btn-neu btn-sm"
                            onClick={() => {
                              void preview.fetchNextPage()
                            }}
                          >
                            <i className="lni lni-reload" aria-hidden="true" /> Retry
                          </button>
                        </span>
                      ) : preview.hasNextPage ? (
                        <span className="inline-flex items-center gap-2">
                          <i className="lni lni-spinner-arrow spin" aria-hidden="true" /> Loading more…
                        </span>
                      ) : (
                        <span>End of report · {fmtReportCount(rows.length)} rows</span>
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
