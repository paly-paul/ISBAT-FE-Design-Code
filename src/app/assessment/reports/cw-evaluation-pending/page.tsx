'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useInfiniteQuery } from '@tanstack/react-query'
import { FilterPanel } from '@/components/FilterPanel'
import { ReportExportControls } from '@/components/finance/ReportExportControls'
import { PageHelpButton } from '@/components/HelpPanel'
import { MultiSelect } from '@/components/MultiSelect'
import { ScrollTable } from '@/components/ScrollTable'
import { useCampusDropdown } from '@/hooks/config/useCampuses'
import { AuthError } from '@/lib/api/client'
import {
  CW_EVALUATION_PENDING_MAX_CAMPUSES,
  CW_EVALUATION_PENDING_PAGE_SIZE,
  CW_EVALUATION_PENDING_TERMS,
  exportCwEvaluationPendingReport,
  getCwEvaluationPendingPreview,
  type CwEvaluationPendingFilters,
  type CwEvaluationPendingRow,
} from '@/lib/api/assessment/cwEvaluationPendingReport'
import { fmtReportCount, reportChipValue, reportErrorMessage } from '@/lib/reportFormat'

const TERM_RADIOS: { value: '' | '1' | '2'; label: string }[] = [
  { value: '', label: 'All' },
  ...CW_EVALUATION_PENDING_TERMS.map(t => ({ value: String(t.value) as '1' | '2', label: t.label })),
]

function friendlyError(err: unknown, fallback: string): string {
  if (err instanceof AuthError && (err.code === 'forbidden' || err.status === 403)) {
    return 'Access denied'
  }
  const msg = reportErrorMessage(err, fallback)
  return msg === 'unknown' ? fallback : msg
}

/**
 * RPT-027 — Course Work Evaluation Pending List (/assessment/reports/cw-evaluation-pending).
 * Lists course units of the current intake with submitted Course Work pending lecturer evaluation.
 */
export default function CwEvaluationPendingReportPage() {
  const campusesQuery = useCampusDropdown()
  const campusOptions = useMemo(
    () => (campusesQuery.data ?? []).map(c => ({ value: c.campusGuid, label: c.campusName })),
    [campusesQuery.data],
  )

  const [campusGuids, setCampusGuids] = useState<string[]>([])
  const [term, setTerm] = useState<'' | '1' | '2'>('')
  const [filtersOpen, setFiltersOpen] = useState(true)

  const [saved, setSaved] = useState<CwEvaluationPendingFilters | null>(null)
  const [savedChips, setSavedChips] = useState<{ label: string; value: string }[]>([])
  const [runId, setRunId] = useState(0)

  const campusCountInvalid = campusGuids.length > CW_EVALUATION_PENDING_MAX_CAMPUSES

  const preview = useInfiniteQuery({
    queryKey: ['assessment', 'cw-evaluation-pending-report', runId, saved],
    queryFn: ({ pageParam }) =>
      getCwEvaluationPendingPreview(saved as CwEvaluationPendingFilters, pageParam, CW_EVALUATION_PENDING_PAGE_SIZE),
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
  const rows: CwEvaluationPendingRow[] = useMemo(() => pages.flatMap(p => p.items), [pages])
  const totalCount = pages[0]?.totalCount ?? 0
  const hasResult = pages.length > 0
  const isEmpty = hasResult && totalCount === 0
  const firstPageFailed = preview.isError && !hasResult
  const nextPageFailed = preview.isFetchNextPageError
  const processing = preview.isFetching && !preview.isFetchingNextPage
  const isForbidden = preview.error instanceof AuthError && (preview.error.code === 'forbidden' || preview.error.status === 403)

  const { hasNextPage, isFetching, isFetchNextPageError, fetchNextPage } = preview
  const maybeFetchNextPage = useCallback(() => {
    if (hasNextPage && !isFetching && !isFetchNextPageError) {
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
    if (campusCountInvalid) return
    const nextFilters: CwEvaluationPendingFilters = {
      campusGuids: campusGuids.length ? [...campusGuids] : undefined,
      ...(term ? { term: Number(term) } : {}),
    }
    const campusChip = campusGuids.length
      ? reportChipValue(campusOptions, campusGuids, 'campuses')
      : 'All campuses'
    const termChip = term === '1' ? 'Term 1' : term === '2' ? 'Term 2' : 'All'

    setSaved(nextFilters)
    setSavedChips([
      { label: 'Campus', value: campusChip },
      { label: 'Assessment Type', value: 'Course Work' },
      { label: 'Term', value: termChip },
    ])
    setRunId(r => r + 1)
    setFiltersOpen(false)
  }

  function handleReset() {
    setCampusGuids([])
    setTerm('')
    setSaved(null)
    setSavedChips([])
  }

  return (
    <div className="page active" id="page-cw-evaluation-pending-report">
      <div className="pg-hdr">
        <div>
          <h1 className="pg-title">Course Work Evaluation Pending List</h1>
          <p className="pg-sub">
            Course units of the current intake with submitted Course Work not yet evaluated by lecturers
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
              Choose Campus and Term in Filters, then Process
            </span>
          )
        }
        footer={
          <>
            <span className="text-g400 mr-auto" style={{ fontSize: 'var(--fs-sm)' }}>
              Current intake only. Units with no pending evaluations are excluded.
            </span>
            <button type="button" className="btn btn-neu btn-sm" onClick={handleReset} disabled={processing}>
              Reset
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={handleProcess}
              disabled={campusCountInvalid || processing}
              aria-busy={processing}
            >
              <i className={`lni ${processing ? 'lni-spinner-arrow spin' : 'lni-play'}`} aria-hidden="true" />{' '}
              {processing ? 'Processing…' : 'Process'}
            </button>
          </>
        }
      >
        <div className="rpt-filter-grid">
          <div className="fg m-0 span2">
            <label className="lbl">
              Campus <span className="text-g400" style={{ fontWeight: 400 }}>· up to {CW_EVALUATION_PENDING_MAX_CAMPUSES}</span>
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
                Select at most {CW_EVALUATION_PENDING_MAX_CAMPUSES} campuses.
              </p>
            )}
          </div>

          <div className="fg m-0">
            <label className="lbl">Assessment Type <span className="req">*</span></label>
            <div
              className="ctrl flex items-center text-g700"
              style={{ background: 'var(--surface)', cursor: 'default', fontWeight: 500 }}
              aria-readonly="true"
            >
              Course Work
            </div>
          </div>

          <div className="fg m-0">
            <label className="lbl">Term</label>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1" style={{ minHeight: 38 }} role="radiogroup" aria-label="Term">
              {TERM_RADIOS.map(opt => (
                <label key={opt.label} className="flex items-center gap-1.5 cursor-pointer text-sm whitespace-nowrap">
                  <input
                    type="radio"
                    name="cw-eval-term"
                    checked={term === opt.value}
                    onChange={() => setTerm(opt.value)}
                    disabled={processing}
                  />
                  <span>{opt.label}</span>
                </label>
              ))}
            </div>
          </div>
        </div>
      </FilterPanel>

      <div className="card">
        {!saved ? (
          <div className="rpt-empty">
            <i className="lni lni-bar-chart" aria-hidden="true" />
            <div className="rpt-empty-title">Choose Campus and Term, then Process</div>
            <div style={{ fontSize: 13 }}>
              Course Work submissions pending lecturer evaluation in the current intake will appear here.
            </div>
          </div>
        ) : firstPageFailed ? (
          <div className="rpt-empty" role="alert">
            <i className="lni lni-warning" aria-hidden="true" style={{ color: 'var(--red)' }} />
            <div className="rpt-empty-title">Couldn’t load the report</div>
            <div style={{ fontSize: 13, marginBottom: isForbidden ? 0 : 14 }}>
              {friendlyError(preview.error, 'Could not load Course Work Evaluation Pending List. Please try again.')}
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
            <div className="rpt-empty-title">No course work is pending evaluation</div>
            <div style={{ fontSize: 13 }}>No pending Course Work submissions match the selected filters.</div>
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
                mockFileName="CW_Evaluation_Pending_List.xlsx"
                startExport={async () => {
                  try {
                    return await exportCwEvaluationPendingReport(saved)
                  } catch (err) {
                    if (err instanceof Error && err.message === 'unknown') {
                      throw new Error('Could not start the export. Please try again.')
                    }
                    throw err
                  }
                }}
              />
            </div>

            <p className="text-g500" style={{ fontSize: 'var(--fs-sm)', margin: '0 0 12px' }}>
              Co-taught course units show one row per planned lecturer with the unit’s full pending count — do not sum Pending Count across rows.
            </p>

            <ScrollTable key={runId} className="rpt-scroll no-sticky-col" onScroll={handleTableScroll}>
              <table>
                <thead>
                  <tr>
                    <th className="num" style={{ width: 72 }}>Sl No</th>
                    <th>Course Unit Code</th>
                    <th>Course Unit Name</th>
                    <th>Lecturer</th>
                    <th className="num">Pending Count</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={`${r.unitCode}-${r.lecturerName ?? 'none'}-${i}`}>
                      <td className="num text-g400 tabular-nums">{i + 1}</td>
                      <td className="rpt-mono">{r.unitCode || '—'}</td>
                      <td>{r.unitName || '—'}</td>
                      <td>{r.lecturerName || '—'}</td>
                      <td className="num tabular-nums">{fmtReportCount(r.pendingCount)}</td>
                    </tr>
                  ))}
                  <tr ref={sentinelRef} className="rpt-foot-row">
                    <td colSpan={5}>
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
