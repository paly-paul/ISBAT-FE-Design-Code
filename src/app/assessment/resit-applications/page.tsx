'use client'

import { useEffect, useMemo, useState } from 'react'
import { useResitAppCourseUnits, useResitApplications, useResitApplicationsMulti } from '@/hooks/assessment/useResitApplications'
import { SearchSelect } from '@/components/SearchSelect'
import { ScrollTable } from '@/components/ScrollTable'
import { EmptyState } from '@/components/EmptyState'
import { TableLoadingState } from '@/components/TableLoadingState'
import { Pagination } from '@/components/Pagination'
import { FilterTh } from '@/components/FilterTh'
import { GuidColumnFilter } from '@/components/GuidColumnFilter'

// Resit Applications (resit-applications-list-page.md) — read-only list of
// every resit application under the active resit of the current intake.

const PAGE_SIZE = 10
const NO_RESIT_MSG = 'There is no active resit in this academic intake.'
const FEE_COL_OPTS = ['Paid', 'Unpaid']

function errMsg(err: unknown, fallback: string) {
  return (err as { message?: string } | null)?.message || fallback
}

export default function ResitApplicationsListPage() {
  const [unitGuids, setUnitGuids] = useState<string[]>([])
  const [feeColFilter, setFeeColFilter] = useState<string[]>([])
  const [openFilter, setOpenFilter] = useState<'unit' | 'fee' | null>(null)
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)

  const feeStatus: number | undefined =
    feeColFilter.length === 1 ? (feeColFilter[0] === 'Paid' ? 1 : 0) : undefined

  const { data: courseUnits, isLoading: courseUnitsLoading } = useResitAppCourseUnits()
  const unitOptions = useMemo(
    () => (courseUnits ?? []).map(u => ({ value: u.courseUnitGuid, label: `${u.unitName} (${u.unitCode})` })),
    [courseUnits],
  )

  const isMultiUnits = unitGuids.length > 1
  const singleQuery = useResitApplications(
    {
      courseUnitGuid: unitGuids[0] || undefined,
      feeStatus,
      search: search || undefined,
      page,
      pageSize: PAGE_SIZE,
    },
    !isMultiUnits,
  )
  const multiQuery = useResitApplicationsMulti(
    unitGuids,
    { feeStatus, search: search || undefined },
    page,
    PAGE_SIZE,
    isMultiUnits,
  )

  const resit = isMultiUnits ? multiQuery.resit : singleQuery.data?.resit
  const hasLoaded = isMultiUnits ? !multiQuery.isLoading : Boolean(singleQuery.data)
  const items = isMultiUnits ? multiQuery.items : singleQuery.data?.applications.items ?? []
  const totalCount = isMultiUnits ? multiQuery.totalCount : singleQuery.data?.applications.totalCount ?? 0
  const summary = (isMultiUnits ? multiQuery.summary : singleQuery.data?.summary) ?? { total: 0, paid: 0, unpaid: 0 }
  const isLoading = isMultiUnits ? multiQuery.isLoading : singleQuery.isLoading
  const isFetching = isMultiUnits ? multiQuery.isFetching : singleQuery.isFetching
  const isError = isMultiUnits ? multiQuery.isError : singleQuery.isError
  const queryError = isMultiUnits ? multiQuery.error : singleQuery.error

  const noResit = hasLoaded && resit === null
  const filtered = unitGuids.length > 0 || feeStatus !== undefined || Boolean(search)

  // Page past the end (e.g. rows removed meanwhile) → go back to the last page.
  useEffect(() => {
    if (hasLoaded && items.length === 0 && totalCount > 0 && page > 1) {
      setPage(Math.max(1, Math.ceil(totalCount / PAGE_SIZE)))
    }
  }, [hasLoaded, items.length, totalCount, page])

  function applyUnits(next: string[]) {
    setUnitGuids(next)
    setPage(1)
    setOpenFilter(null)
  }

  function applyFeeCol(vals: string[]) {
    // Selecting both Paid & Unpaid is equivalent to All.
    setFeeColFilter(vals.length === 2 ? [] : vals)
    setPage(1)
    setOpenFilter(null)
  }

  function setFeePill(val: number | undefined) {
    setFeeColFilter(val === 1 ? ['Paid'] : val === 0 ? ['Unpaid'] : [])
    setPage(1)
  }

  function doSearch() { setSearch(searchInput.trim()); setPage(1) }
  function doClear() { setSearchInput(''); setSearch(''); setPage(1) }
  function clearAllFilters() {
    setUnitGuids([])
    setFeeColFilter([])
    setOpenFilter(null)
    doClear()
  }

  const feeOptions: { value: number | undefined; label: string; count: number }[] = [
    { value: undefined, label: 'All', count: summary.total },
    { value: 1, label: 'Paid', count: summary.paid },
    { value: 0, label: 'Unpaid', count: summary.unpaid },
  ]

  const emptyTitle = noResit
    ? NO_RESIT_MSG
    : filtered ? 'No applications match the filters.' : 'No resit applications yet.'

  return (
    <div className="page active">
      <div className="pg-hdr">
        <div>
          <div className="pg-title">Resit Applications</div>
          <div className="pg-sub">
            {resit ? <>Active resit: <strong>{resit.refCode}</strong></> : isLoading ? 'Loading the active resit…' : 'No active resit'}
          </div>
        </div>
      </div>

      {noResit && <div className="warn-box mb-5"><i className="lni lni-warning mt-0.5"></i><span>{NO_RESIT_MSG}</span></div>}

      <div className="card">
        <div className="p-4 border-b border-slate-100 flex flex-col gap-3">
          <div className="flex flex-col md:flex-row gap-3 md:items-end">
            <div className="w-full md:w-80">
              <label className="lbl">Course Unit</label>
              <SearchSelect
                placeholder={unitGuids.length > 1 ? `${unitGuids.length} units selected` : 'All units'}
                value={unitGuids.length === 1 ? unitGuids[0] : ''}
                onChange={v => applyUnits(v ? [v] : [])}
                disabled={courseUnitsLoading || noResit}
                className="w-full mt-1"
                options={[
                  { value: '', label: 'All units' },
                  ...unitOptions,
                ]}
              />
            </div>
            <div>
              <label className="lbl">Fee</label>
              <div className="flex flex-wrap gap-2 mt-1">
                {feeOptions.map(o => (
                  <button
                    key={o.label}
                    className={`btn btn-sm ${feeStatus === o.value ? 'btn-primary' : 'btn-neu'}`}
                    onClick={() => setFeePill(o.value)}
                    disabled={noResit}
                  >
                    {o.label} <span className="font-mono">{o.count.toLocaleString()}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 items-center">
            <div className="relative w-full sm:w-96">
              <i className="lni lni-search-alt absolute left-3 top-1/2 -translate-y-1/2 text-g400 pointer-events-none"></i>
              <input
                className="ctrl w-full"
                style={{ paddingLeft: 34 }}
                placeholder="Reg no, student no, name, unit code or name"
                maxLength={100}
                value={searchInput}
                onChange={e => setSearchInput(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') doSearch() }}
                disabled={noResit}
              />
            </div>
            <button className="btn btn-neu" onClick={doSearch} disabled={noResit}>Search</button>
            <button className="btn btn-neu" onClick={doClear} disabled={!searchInput && !search}>Clear</button>
          </div>
        </div>

        {isError ? (
          <div className="empty">
            <div className="empty-icon"><i className="lni lni-warning"></i></div>
            <div className="empty-title">Couldn&apos;t load applications</div>
            <div className="empty-sub">{errMsg(queryError, 'Please try again.')}</div>
            <button className="btn btn-neu btn-sm mt-3" onClick={() => singleQuery.refetch()}><i className="lni lni-reload"></i> Retry</button>
          </div>
        ) : (
          <ScrollTable
            className="no-sticky-col"
            filters={{ courseUnitGuid: unitGuids, fee: feeColFilter }}
            onResetFilters={() => { applyUnits([]); applyFeeCol([]) }}
          >
            <table>
              <thead>
                <tr>
                  <th style={{ textAlign: 'left' }}>Student No</th>
                  <th>Student Name</th>
                  <th>Programme</th>
                  <th>Campus</th>
                  <th>Code</th>
                  <GuidColumnFilter
                    label="Course Unit"
                    options={unitOptions}
                    isLoading={courseUnitsLoading}
                    disabled={noResit}
                    isOpen={openFilter === 'unit'}
                    activeFilter={unitGuids}
                    onToggle={e => { e.stopPropagation(); setOpenFilter(p => (p === 'unit' ? null : 'unit')) }}
                    onSelect={applyUnits}
                    onClear={() => applyUnits([])}
                    onClose={() => setOpenFilter(null)}
                  />
                  <th>Type</th>
                  <th className="text-center">CW</th>
                  <th className="text-center">UE</th>
                  <FilterTh
                    label="Fee"
                    opts={FEE_COL_OPTS}
                    isOpen={openFilter === 'fee'}
                    activeFilter={feeColFilter}
                    onToggle={e => { e.stopPropagation(); setOpenFilter(p => (p === 'fee' ? null : 'fee')) }}
                    onSelect={applyFeeCol}
                    onClear={() => applyFeeCol([])}
                    onClose={() => setOpenFilter(null)}
                  />
                  <th>Email</th>
                  <th>Phone</th>
                </tr>
              </thead>
              <tbody style={{ opacity: isFetching && !isLoading ? 0.6 : 1 }}>
                {isLoading ? (
                  <TableLoadingState colSpan={12} title="Loading applications..." />
                ) : items.length === 0 ? (
                  <EmptyState colSpan={12} title={emptyTitle} hasFilters={filtered && !noResit} onClearFilters={clearAllFilters} />
                ) : (
                  items.map(app => (
                    <tr key={app.resitApplicationGuid}>
                      <td className="font-mono whitespace-nowrap" style={{ textAlign: 'left' }}>{app.studentRegNo || '—'}</td>
                      <td><strong>{app.studentName || '—'}</strong></td>
                      <td><div className="truncate max-w-[220px]" title={app.programName}>{app.programName || '—'}</div></td>
                      <td><div className="truncate max-w-[180px]" title={app.campusName}>{app.campusName || '—'}</div></td>
                      <td className="font-mono whitespace-nowrap">{app.unitCode}</td>
                      <td><div className="truncate max-w-[220px]" title={app.unitName}>{app.unitName}</div></td>
                      <td>{app.unitTypeName || '—'}</td>
                      <td className="text-center">{app.cw ? <span className="badge badge-blue">Yes</span> : <span className="text-g400">No</span>}</td>
                      <td className="text-center">{app.ue ? <span className="badge badge-blue">Yes</span> : <span className="text-g400">No</span>}</td>
                      <td className="text-center">
                        {app.feeStatus === 1 ? <span className="badge badge-green">Paid</span> : <span className="badge badge-amber">Unpaid</span>}
                      </td>
                      <td>{app.email ? <a href={`mailto:${app.email}`} className="text-blue hover:underline">{app.email}</a> : '—'}</td>
                      <td className="whitespace-nowrap">{app.phone ? <a href={`tel:${app.phone}`} className="text-blue hover:underline">{app.phone}</a> : '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </ScrollTable>
        )}

        {totalCount > PAGE_SIZE && (
          <Pagination page={page} totalPages={Math.ceil(totalCount / PAGE_SIZE)} totalCount={totalCount} itemLabel="applications" onPageChange={setPage} />
        )}
      </div>
    </div>
  )
}
