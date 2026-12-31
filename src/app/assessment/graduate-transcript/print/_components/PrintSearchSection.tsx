'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { AuthError } from '@/lib/api/client'
import { extractApiErrorMessage } from '@/lib/errorMessages'
import { printPdfBlob } from '@/lib/printPdf'
import {
  GraduateTranscriptPrintSearchRow,
  PRINT_SEARCH_MAX_CHARS,
  PRINT_SEARCH_MIN_CHARS,
  PRINT_SEARCH_PAGE_SIZE,
  validatePrintSearchTerm,
} from '@/lib/api/assessment/graduateTranscript'
import {
  useDownloadGraduateTranscriptPdf,
  useDownloadGraduateTranscriptPrintPdf,
  useGraduateTranscriptPrintSearch,
} from '@/hooks/assessment/useGraduateTranscript'
import { ScrollTable } from '@/components/ScrollTable'
import { Pagination } from '@/components/Pagination'
import { TableLoadingState } from '@/components/TableLoadingState'
import { EmptyState } from '@/components/EmptyState'
import { FailurePopupModal } from '@/components/modals/shared/FailurePopup'

interface ControllerOptions {
  onActivateSearch?: () => void
  onClearedSearch?: () => void
}

function formatPrintSearchError(err: unknown, fallback: string): string {
  const e = err as { status?: number; code?: string } | null
  if (err instanceof AuthError) {
    if (err.status === 401 || err.code === 'session_expired' || err.code === 'unauthorized') {
      return 'Session expired. Please sign in again.'
    }
    if (err.status === 403 || err.code === 'forbidden') {
      return 'Access denied'
    }
  } else if (e?.status === 401 || e?.code === 'unauthorized' || e?.code === 'session_expired') {
    return 'Session expired. Please sign in again.'
  } else if (e?.status === 403 || e?.code === 'forbidden') {
    return 'Access denied'
  }
  return extractApiErrorMessage(err, fallback)
}

export function useStudentPrintSearch({ onActivateSearch, onClearedSearch }: ControllerOptions = {}) {
  const [searchInput, setSearchInput] = useState('')
  const [validationError, setValidationError] = useState<string | null>(null)
  const [submittedTerm, setSubmittedTerm] = useState('')
  const [searchNonce, setSearchNonce] = useState(0)
  const [page, setPage] = useState(1)

  const [busyAction, setBusyAction] = useState<{ key: string; label: string } | null>(null)
  const [failurePopup, setFailurePopup] = useState<{ title: string; subtitle?: string } | null>(null)

  const searchParams = submittedTerm
    ? { searchTerm: submittedTerm, page, pageSize: PRINT_SEARCH_PAGE_SIZE }
    : null

  const searchQuery = useGraduateTranscriptPrintSearch(searchParams, Boolean(submittedTerm))
  const certPdfMut = useDownloadGraduateTranscriptPdf()
  const fullPdfMut = useDownloadGraduateTranscriptPrintPdf()

  const data = submittedTerm ? searchQuery.data : undefined
  const items = data?.items ?? []
  const totalCount = data?.totalCount ?? 0
  const totalPages = Math.max(1, Math.ceil(totalCount / PRINT_SEARCH_PAGE_SIZE))
  const safePage = Math.min(page, totalPages)

  // Auto-search once 3+ non-whitespace characters are entered (debounced so typing stays smooth).
  useEffect(() => {
    const trimmed = searchInput.trim()
    const timer = window.setTimeout(() => {
      if (trimmed.length < PRINT_SEARCH_MIN_CHARS) {
        if (submittedTerm) {
          setSubmittedTerm('')
          setPage(1)
          onClearedSearch?.()
        }
        return
      }
      if (trimmed.length > PRINT_SEARCH_MAX_CHARS) {
        setValidationError(`Search term must be ${PRINT_SEARCH_MIN_CHARS} to ${PRINT_SEARCH_MAX_CHARS} characters.`)
        return
      }
      if (trimmed !== submittedTerm) {
        setValidationError(null)
        setPage(1)
        setSubmittedTerm(trimmed)
        setSearchNonce(n => n + 1)
        onActivateSearch?.()
      }
    }, 350)
    return () => window.clearTimeout(timer)
  }, [searchInput, submittedTerm, onActivateSearch, onClearedSearch])

  function handleSearchChange(value: string) {
    setSearchInput(value)
    if (validationError) setValidationError(null)
    if (value.trim().length === 0) {
      if (submittedTerm) {
        setSubmittedTerm('')
        onClearedSearch?.()
      }
      setPage(1)
    }
  }

  function clearSearch() {
    setSearchInput('')
    setValidationError(null)
    if (submittedTerm) {
      setSubmittedTerm('')
    }
    setPage(1)
  }

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault()
    const err = validatePrintSearchTerm(searchInput)
    if (err) {
      setValidationError(err)
      return
    }
    setValidationError(null)
    const trimmed = searchInput.trim()
    setPage(1)
    onActivateSearch?.()
    if (trimmed === submittedTerm && page === 1 && searchNonce > 0) {
      void searchQuery.refetch()
      return
    }
    setSubmittedTerm(trimmed)
    setSearchNonce(n => n + 1)
  }

  async function handlePrintCertificate(row: GraduateTranscriptPrintSearchRow) {
    if (!row.isGenerated || !row.transcriptGuid || busyAction) return
    setBusyAction({ key: row.transcriptGuid, label: 'cert' })
    try {
      const res = await certPdfMut.mutateAsync(row.transcriptGuid)
      const fallback = `certificate_${row.transcriptGuid.replace(/-/g, '')}.pdf`
      printPdfBlob(res.blob, res.filename ?? fallback)
    } catch (err) {
      setFailurePopup({
        title: 'Print Certificate Failed',
        subtitle: formatPrintSearchError(err, 'Could not print certificate. Please try again.'),
      })
    } finally {
      setBusyAction(null)
    }
  }

  async function handlePrintFull(row: GraduateTranscriptPrintSearchRow) {
    if (!row.isGenerated || !row.transcriptGuid || busyAction) return
    setBusyAction({ key: row.transcriptGuid, label: 'full' })
    try {
      const res = await fullPdfMut.mutateAsync(row.transcriptGuid)
      const fallback = `graduate-transcript-full_${row.transcriptGuid.replace(/-/g, '')}.pdf`
      printPdfBlob(res.blob, res.filename ?? fallback)
    } catch (err) {
      setFailurePopup({
        title: 'Print Full Transcript Failed',
        subtitle: formatPrintSearchError(err, 'Could not print full transcript. Please try again.'),
      })
    } finally {
      setBusyAction(null)
    }
  }

  return {
    searchInput,
    validationError,
    submittedTerm,
    page,
    setPage,
    searchQuery,
    items,
    totalCount,
    totalPages,
    safePage,
    busyAction,
    failurePopup,
    setFailurePopup,
    handleSearchChange,
    handleSearchSubmit,
    clearSearch,
    handlePrintCertificate,
    handlePrintFull,
  }
}

type SearchController = ReturnType<typeof useStudentPrintSearch>

export function PrintSearchInputBar({ controller }: { controller: SearchController }) {
  return (
    <form onSubmit={controller.handleSearchSubmit} className="w-full max-w-md">
      <div className="fg mb-0">
        <label htmlFor="gt-print-search-input" className="lbl">
          Search Student
        </label>
        <div className="inp-wrap">
          <span className="inp-icon">
            <i className="lni lni-search-alt"></i>
          </span>
          <input
            id="gt-print-search-input"
            type="text"
            className={`ctrl${controller.searchInput || controller.searchQuery.isFetching ? ' !pr-8' : ''}`}
            value={controller.searchInput}
            maxLength={PRINT_SEARCH_MAX_CHARS + 20}
            onChange={e => controller.handleSearchChange(e.target.value)}
            placeholder="Search by student name or number (min 3 characters)…"
          />
          {controller.searchQuery.isFetching ? (
            <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs" aria-hidden="true">
              <i className="lni lni-spinner-solid animate-spin"></i>
            </span>
          ) : controller.searchInput ? (
            <button
              type="button"
              aria-label="Clear search text"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 text-xs p-0.5 cursor-pointer"
              onClick={() => controller.handleSearchChange('')}
            >
              <i className="lni lni-close" aria-hidden="true"></i>
            </button>
          ) : null}
        </div>
        {controller.validationError && (
          <p className="field-err text-xs text-red-600 mt-1" role="alert">
            {controller.validationError}
          </p>
        )}
      </div>
    </form>
  )
}

export function PrintSearchResultsCard({
  controller,
}: {
  controller: SearchController
}) {
  const {
    submittedTerm,
    searchQuery,
    items,
    totalCount,
    totalPages,
    safePage,
    setPage,
    busyAction,
    failurePopup,
    setFailurePopup,
    handlePrintCertificate,
    handlePrintFull,
  } = controller

  return (
    <>
      {failurePopup && (
        <FailurePopupModal
          title={failurePopup.title}
          subtitle={failurePopup.subtitle}
          onClose={() => setFailurePopup(null)}
        />
      )}

      <div className="card">
        <div className="card-hdr flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="card-title">
              <span className="ctitle-icon">
                <i className="lni lni-printer"></i>
              </span>
              <span>Search Results</span>
            </div>
            {submittedTerm && !searchQuery.isError && (
              <span className="badge badge-grey text-xs tabular-nums">
                {totalCount.toLocaleString()}
              </span>
            )}
          </div>
          {submittedTerm && (
            <button
              type="button"
              className="btn btn-neu btn-sm"
              onClick={() => controller.handleSearchChange('')}
            >
              <i className="lni lni-close"></i>
              <span>Clear Search</span>
            </button>
          )}
        </div>

        <ScrollTable>
          <table className="table w-full">
            <thead>
              <tr>
                <th>Number</th>
                <th>Name</th>
                <th>Program</th>
                <th>Exam</th>
                <th className="w-72">Action</th>
              </tr>
            </thead>
            <tbody style={{ opacity: submittedTerm && searchQuery.isFetching && !searchQuery.isLoading ? 0.6 : 1 }}>
              {searchQuery.isLoading ? (
                <TableLoadingState colSpan={5} title="Searching students…" />
              ) : searchQuery.isError ? (
                <tr>
                  <td colSpan={5} className="text-center py-8 px-4">
                    <div className="inline-flex flex-col items-center gap-2 max-w-lg mx-auto">
                      <div className="text-sm font-medium text-red-600 flex items-center gap-1.5">
                        <i className="lni lni-warning"></i>
                        <span>{formatPrintSearchError(searchQuery.error, 'Could not search graduate transcripts.')}</span>
                      </div>
                      <button
                        type="button"
                        className="btn btn-neu btn-sm"
                        onClick={() => void searchQuery.refetch()}
                      >
                        <i className="lni lni-reload"></i> Retry
                      </button>
                    </div>
                  </td>
                </tr>
              ) : totalCount === 0 || items.length === 0 ? (
                <EmptyState
                  colSpan={5}
                  title="No student found"
                  subtitle="No graduate transcript match was found for this search."
                />
              ) : (
                items.map((row, idx) => {
                  const rowKey = row.transcriptGuid ?? `${row.studentGuid}-${row.academicIntakeGuid ?? ''}-${row.examMonth ?? ''}-${row.examYear ?? ''}-${idx}`
                  const examText = row.examMonth != null && row.examYear != null ? `${row.examMonth}/${row.examYear}` : '—'
                  const isBusyCert = busyAction?.key === row.transcriptGuid && busyAction?.label === 'cert'
                  const isBusyFull = busyAction?.key === row.transcriptGuid && busyAction?.label === 'full'

                  return (
                    <tr key={rowKey}>
                      <td className="font-mono text-slate-700">{row.studentNumber ?? '—'}</td>
                      <td className="font-medium text-slate-800">{row.studentName ?? '—'}</td>
                      <td className="text-sm text-slate-600">{row.programName ?? '—'}</td>
                      <td className="text-sm tabular-nums text-slate-700">{examText}</td>
                      <td>
                        <div className="flex flex-wrap items-center gap-2">
                          {row.isGenerated && row.transcriptGuid ? (
                            <>
                              <button
                                type="button"
                                className="btn btn-neu btn-sm"
                                onClick={() => void handlePrintCertificate(row)}
                                disabled={busyAction !== null}
                              >
                                {isBusyCert ? <i className="lni lni-spinner-solid animate-spin"></i> : <i className="lni lni-certificate"></i>}
                                <span>Print certificate</span>
                              </button>
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => void handlePrintFull(row)}
                                disabled={busyAction !== null}
                              >
                                {isBusyFull ? <i className="lni lni-spinner-solid animate-spin"></i> : <i className="lni lni-printer"></i>}
                                <span>Print full transcript</span>
                              </button>
                            </>
                          ) : (
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span className="badge badge-grey">Not generated</span>
                              <Link
                                href="/assessment/graduate-transcript"
                                className="text-blue-600 hover:text-blue-800 underline font-medium"
                              >
                                Generate on Graduate Transcript
                              </Link>
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </ScrollTable>

        {submittedTerm && !searchQuery.isError && totalCount > 0 && (
          <Pagination
            page={safePage}
            totalPages={totalPages}
            totalCount={totalCount}
            itemLabel="students"
            disabled={searchQuery.isFetching}
            onPageChange={setPage}
          />
        )}
      </div>
    </>
  )
}
