'use client'
import { useEffect, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { ScrollTable } from '@/components/ScrollTable'
import { Pagination } from '@/components/Pagination'
import { EmptyState, TableErrorState } from '@/components/EmptyState'
import { TableLoadingState } from '@/components/TableLoadingState'
import {
  APP_STATUS_LOOKUP_MIN_SEARCH, APP_STATUS_LOOKUP_PAGE_SIZE, lookupApplicationStatus,
} from '@/lib/api/admission/applicationStatusLookup'

// Application Status — erp-docs/pages/admission/application-status-lookup-page.md.
// An advisor searches by student name or application reference number and
// sees the status. Read only: no detail view, no export. Nothing is called
// until 3 characters are typed, then 300 ms after typing stops.

const COLS = 4

export default function ApplicationStatusLookupPage() {
  const [input, setInput] = useState('')
  const [searchTerm, setSearchTerm] = useState('')
  const [page, setPage] = useState(1)

  useEffect(() => {
    const t = setTimeout(() => {
      const next = input.trim()
      setSearchTerm(next.length >= APP_STATUS_LOOKUP_MIN_SEARCH ? next : '')
      setPage(1)
    }, 300)
    return () => clearTimeout(t)
  }, [input])

  const enabled = searchTerm.length >= APP_STATUS_LOOKUP_MIN_SEARCH
  const { data, isLoading, isFetching, isError, error, refetch } = useQuery({
    queryKey: ['admissions', 'application-status-lookup', searchTerm, page],
    queryFn: () => lookupApplicationStatus(searchTerm, page),
    enabled,
    placeholderData: keepPreviousData,
  })

  const items = enabled ? (data?.items ?? []) : []
  const totalCount = enabled ? (data?.totalCount ?? 0) : 0
  const totalPages = Math.max(1, Math.ceil(totalCount / APP_STATUS_LOOKUP_PAGE_SIZE))
  const tooShort = input.trim().length > 0 && input.trim().length < APP_STATUS_LOOKUP_MIN_SEARCH

  return (
    <div className="page active">
      <div className="pg-hdr">
        <div>
          <div className="pg-title">Application Status</div>
          <div className="pg-sub">Look up an application by student name or application reference number</div>
        </div>
      </div>

      <div className="card">
        <div className="fg" style={{ maxWidth: 480 }}>
          <label className="lbl" htmlFor="app-status-search">Search</label>
          <input
            id="app-status-search"
            className="ctrl"
            type="search"
            placeholder="Student name or App Ref No"
            value={input}
            onChange={e => setInput(e.target.value)}
            autoComplete="off"
          />
          {tooShort && <div className="text-g500" style={{ fontSize: 12, marginTop: 4 }}>Type at least {APP_STATUS_LOOKUP_MIN_SEARCH} characters.</div>}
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
              {!enabled ? (
                <EmptyState colSpan={COLS} title="Search for an application" subtitle={`Type at least ${APP_STATUS_LOOKUP_MIN_SEARCH} characters of a student name or application reference number.`} />
              ) : isError ? (
                <TableErrorState colSpan={COLS} title="Couldn't search applications" error={error} onRetry={() => refetch()} />
              ) : isLoading ? (
                <TableLoadingState colSpan={COLS} title="Searching…" />
              ) : items.length === 0 ? (
                <EmptyState colSpan={COLS} hasFilters title="No applications found" subtitle="No application matches this search." />
              ) : (
                items.map(r => (
                  <tr key={r.appRefNo}>
                    <td className="font-mono">{r.appRefNo}</td>
                    <td>{r.studentName ?? '—'}</td>
                    <td>{r.programName ?? '—'}</td>
                    <td>{r.status ?? '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </ScrollTable>

        {enabled && !isError && totalCount > 0 && (
          <Pagination page={page} totalPages={totalPages} totalCount={totalCount} itemLabel="applications" disabled={isFetching} onPageChange={setPage} />
        )}
      </div>
    </div>
  )
}
