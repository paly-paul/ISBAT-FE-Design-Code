'use client'

import { useEffect, useState } from 'react'
import { EmptyState, TableErrorState } from '@/components/EmptyState'
import { Pagination } from '@/components/Pagination'
import { ScrollTable } from '@/components/ScrollTable'
import { TableLoadingState } from '@/components/TableLoadingState'
import {
  useApplicationStatusLookup,
  type ApplicationLookupStatus,
} from '@/hooks/admission/useApplicationStatusLookup'
import {
  DEFAULT_APPLICATION_STATUS_PAGE_SIZE,
  MIN_APPLICATION_STATUS_SEARCH_LENGTH,
} from '@/lib/api/admission/applicationStatusLookup'

const SEARCH_DEBOUNCE_MS = 300

const STATUS_BADGE: Record<ApplicationLookupStatus, string> = {
  'Yet to Submit': 'badge-grey',
  Waiting: 'badge-amber',
  Submitted: 'badge-blue',
  Vetted: 'badge-cyan',
  Rejected: 'badge-red',
  Registered: 'badge-green',
}

function renderStatusBadge(status: ApplicationLookupStatus | null) {
  if (!status) return null
  return <span className={`badge ${STATUS_BADGE[status] ?? 'badge-grey'}`}>{status}</span>
}

/**
 * Read-only advisor lookup screen for finding an application's current status
 * by student name, reference number, phone, email, or registration number.
 */
export default function ApplicationStatusLookupPage() {
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [page, setPage] = useState(1)

  const trimmedInput = search.trim()

  useEffect(() => {
    if (trimmedInput.length < MIN_APPLICATION_STATUS_SEARCH_LENGTH) return
    const timer = setTimeout(() => {
      setDebouncedSearch(trimmedInput)
      setPage(1)
    }, SEARCH_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [trimmedInput])

  function handleSearchChange(value: string) {
    setSearch(value)
    if (value.trim().length < MIN_APPLICATION_STATUS_SEARCH_LENGTH) {
      setDebouncedSearch('')
      setPage(1)
    }
  }

  function handleClear() {
    setSearch('')
    setDebouncedSearch('')
    setPage(1)
  }

  const hasActiveQuery = debouncedSearch.length >= MIN_APPLICATION_STATUS_SEARCH_LENGTH
  const query = useApplicationStatusLookup(debouncedSearch, page, DEFAULT_APPLICATION_STATUS_PAGE_SIZE)
  const rows = hasActiveQuery ? (query.data?.items ?? []) : []
  const totalCount = hasActiveQuery ? (query.data?.totalCount ?? 0) : 0
  const totalPages = Math.max(1, Math.ceil(totalCount / DEFAULT_APPLICATION_STATUS_PAGE_SIZE))
  const isWaitingForDebounce = trimmedInput.length >= MIN_APPLICATION_STATUS_SEARCH_LENGTH && trimmedInput !== debouncedSearch
  const showLoader = hasActiveQuery && (query.isLoading || (query.isFetching && query.isPlaceholderData))

  return (
    <div className="page active" id="page-application-status">
      <div className="pg-hdr">
        <div>
          <h1 className="pg-title">Application Status</h1>
          <p className="pg-sub">Look up an application by student name or application reference number and see its current status</p>
        </div>
      </div>

      <div className="card mb-4">
        <div className="p-5">
          <div className="fg mb-0" style={{ maxWidth: 480 }}>
            <label className="lbl" htmlFor="app-status-search">
              Student Name or Application Ref No
            </label>
            <div className="relative flex items-center">
              <input
                id="app-status-search"
                type="search"
                className="ctrl pr-9"
                placeholder="Type at least 3 characters (name, ref no., phone, email or reg no.)"
                value={search}
                onChange={e => handleSearchChange(e.target.value)}
                autoFocus
              />
              {search && (
                <button
                  type="button"
                  onClick={handleClear}
                  aria-label="Clear search"
                  className="absolute right-2.5 text-g400 hover:text-g700"
                  style={{ background: 'transparent', border: 0, cursor: 'pointer', padding: 4 }}
                >
                  <i className="lni lni-close" />
                </button>
              )}
            </div>
            {trimmedInput.length > 0 && trimmedInput.length < MIN_APPLICATION_STATUS_SEARCH_LENGTH && (
              <div className="text-g500 mt-1.5" style={{ fontSize: 'var(--fs-xs)' }}>
                Type {MIN_APPLICATION_STATUS_SEARCH_LENGTH - trimmedInput.length} more character{MIN_APPLICATION_STATUS_SEARCH_LENGTH - trimmedInput.length === 1 ? '' : 's'} to search.
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-hdr">
          <div className="card-title">
            <span className="ctitle-icon"><i className="lni lni-search-alt" /></span> Applications
          </div>
          {hasActiveQuery && query.data && (
            <span className="text-g500" style={{ fontSize: 'var(--fs-sm)' }}>
              {totalCount.toLocaleString()} {totalCount === 1 ? 'application' : 'applications'}
            </span>
          )}
        </div>

        <ScrollTable>
          <table>
            <thead>
              <tr>
                <th>App Ref No</th>
                <th>Student Name</th>
                <th>Programme</th>
                <th>Application Status</th>
              </tr>
            </thead>
            <tbody>
              {!hasActiveQuery ? (
                <EmptyState
                  colSpan={4}
                  title={isWaitingForDebounce ? 'Searching…' : 'Search to view application status'}
                  subtitle="Type at least 3 characters of the student name or application reference number above."
                />
              ) : showLoader ? (
                <TableLoadingState colSpan={4} />
              ) : query.isError ? (
                <TableErrorState
                  colSpan={4}
                  title="Could not load application statuses"
                  error={query.error}
                  onRetry={() => { void query.refetch() }}
                />
              ) : rows.length === 0 ? (
                <EmptyState
                  colSpan={4}
                  hasFilters
                  onClearFilters={handleClear}
                />
              ) : (
                rows.map((row, idx) => (
                  <tr key={`${row.appRefNo}-${idx}`}>
                    <td className="font-mono text-b700" style={{ whiteSpace: 'nowrap' }}>
                      {row.appRefNo}
                    </td>
                    <td style={{ fontWeight: 600 }}>
                      {row.studentName?.trim() || <span className="text-g400">—</span>}
                    </td>
                    <td>
                      {row.programName?.trim() || <span className="text-g400">—</span>}
                    </td>
                    <td>
                      {renderStatusBadge(row.status)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </ScrollTable>

        {hasActiveQuery && (
          <Pagination
            page={Math.min(page, totalPages)}
            totalPages={totalPages}
            totalCount={totalCount}
            itemLabel="applications"
            disabled={query.isFetching}
            onPageChange={setPage}
          />
        )}
      </div>
    </div>
  )
}
