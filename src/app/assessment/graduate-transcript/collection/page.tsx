'use client'

import { usePagePermissions } from '@/hooks/users/usePagePermissions'
import { useState, useEffect, useMemo } from 'react'
import { codeName } from '@/lib/codeName'
import { TableSearch } from '@/components/TableSearch'
import { ActionMenu } from '@/components/ActionMenu'
import { SearchSelect } from '@/components/SearchSelect'
import { ScrollTable } from '@/components/ScrollTable'
import { FilterTh } from '@/components/FilterTh'
import { GuidColumnFilter } from '@/components/GuidColumnFilter'
import { Pagination } from '@/components/Pagination'
import { EmptyState } from '@/components/EmptyState'
import { TableLoadingState } from '@/components/TableLoadingState'
import { SuccessPopupModal } from '@/components/modals/shared/SuccessPopup'
import { FailurePopupModal } from '@/components/modals/shared/FailurePopup'
import { extractApiErrorMessage } from '@/lib/errorMessages'
import { useProgramDropdown } from '@/hooks/academic/useProgramMaster'
import { 
  useGraduateTranscriptCollectionList,
  useRecordGraduateTranscriptCollection 
} from '@/hooks/assessment/useGraduateTranscript'
import { GraduateTranscriptCollectionRow } from '@/lib/api/assessment/graduateTranscript'
import { PageHelpButton } from '@/components/HelpPanel'

const PAGE_SIZES = [10, 25, 50, 100]
const COLLECTION_STATUS_OPTS = ['Collected', 'Pending Collection']

export default function GraduateTranscriptCollectionPage() {
  const permissions = usePagePermissions()
  const [searchInput, setSearchInput] = useState('')
  const [appliedSearch, setAppliedSearch] = useState('')
  const [programFilter, setProgramFilter] = useState<string[]>([])
  const [collectedFilter, setCollectedFilter] = useState<string[]>([])
  const [openFilter, setOpenFilter] = useState<'program' | 'collected' | null>(null)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [failurePopup, setFailurePopup] = useState<{ title: string; subtitle?: string } | null>(null)
  
  const [recordingRow, setRecordingRow] = useState<GraduateTranscriptCollectionRow | null>(null)

  const programGuid = programFilter[0] || undefined
  const collected: boolean | undefined =
    collectedFilter.length === 1 ? collectedFilter[0] === 'Collected' : undefined

  const { data: programs = [], isLoading: programsLoading } = useProgramDropdown()
  const programOptions = useMemo(
    () => programs.map(p => ({ value: p.programGuid, label: `${p.programCode} · ${p.programName}` })),
    [programs],
  )
  
  const {
    data: listData,
    isLoading,
    isFetching,
    isError,
    error,
    refetch,
  } = useGraduateTranscriptCollectionList({
    searchTerm: appliedSearch || undefined,
    programGuid,
    collected,
    page,
    pageSize,
  })

  const items = listData?.items ?? []
  const totalCount = listData?.totalCount ?? 0
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize))
  const hasColumnFilters = programFilter.length > 0 || collectedFilter.length > 0
  const hasFilters = Boolean(appliedSearch) || hasColumnFilters

  function applySearch(text: string) {
    const next = text.trim().slice(0, 100)
    if (next !== appliedSearch) {
      setAppliedSearch(next)
      setPage(1)
    }
  }

  useEffect(() => {
    const timer = setTimeout(() => applySearch(searchInput), 400)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput, appliedSearch])

  useEffect(() => {
    if (listData && items.length === 0 && totalCount > 0 && page > 1) {
      setPage(Math.max(1, Math.ceil(totalCount / pageSize)))
    }
  }, [listData, items.length, totalCount, page, pageSize])

  const clearColumnFilters = () => {
    setProgramFilter([])
    setCollectedFilter([])
    setOpenFilter(null)
    setPage(1)
  }

  const clearAllFilters = () => {
    clearColumnFilters()
    setSearchInput('')
    setAppliedSearch('')
  }

  return (
    <div className="page active">
      {failurePopup && (
        <FailurePopupModal
          title={failurePopup.title}
          subtitle={failurePopup.subtitle}
          onClose={() => setFailurePopup(null)}
        />
      )}
      
      {recordingRow && (
        <RecordCollectionModal 
          row={recordingRow} 
          onClose={() => setRecordingRow(null)}
          onSuccess={() => {
            setRecordingRow(null)
          }}
          onError={(msg) => setFailurePopup({ title: 'Collection Error', subtitle: msg })}
        />
      )}

      <div className="pg-hdr flex justify-between items-end">
        <div>
          <h1 className="pg-title">Transcript Collection</h1>
          <p className="pg-sub">Record physical collection of printed graduate transcripts.</p>
        </div>
        <PageHelpButton />
      </div>

      <div className="card mb-5">
        <div className="p-4 border-b border-gray-100 flex items-center justify-between gap-2 flex-wrap">
          <div className="w-full sm:w-96">
            <TableSearch
              placeholder="Search Student Number or Name..."
              value={searchInput}
              onChange={v => setSearchInput(v.slice(0, 100))}
              onEnter={() => applySearch(searchInput)}
              results={[]}
              minChars={999}
            />
          </div>
        </div>

        <ScrollTable
          filters={{ programGuid: programFilter, collected: collectedFilter }}
          onResetFilters={clearColumnFilters}
        >
          <table className="table w-full">
            <thead>
              <tr>
                <th className="w-12"></th>
                <th>Student No</th>
                <th>Student Name</th>
                <GuidColumnFilter
                  label="Programme"
                  options={programOptions}
                  isLoading={programsLoading}
                  single
                  isOpen={openFilter === 'program'}
                  activeFilter={programFilter}
                  onToggle={e => { e.stopPropagation(); setOpenFilter(p => (p === 'program' ? null : 'program')) }}
                  onSelect={vals => { setProgramFilter(vals); setOpenFilter(null); setPage(1) }}
                  onClear={() => { setProgramFilter([]); setOpenFilter(null); setPage(1) }}
                  onClose={() => setOpenFilter(null)}
                />
                <FilterTh
                  label="Collection Status"
                  opts={COLLECTION_STATUS_OPTS}
                  isOpen={openFilter === 'collected'}
                  activeFilter={collectedFilter}
                  onToggle={e => { e.stopPropagation(); setOpenFilter(p => (p === 'collected' ? null : 'collected')) }}
                  onSelect={vals => { setCollectedFilter(vals.length === 2 ? [] : vals); setOpenFilter(null); setPage(1) }}
                  onClear={() => { setCollectedFilter([]); setOpenFilter(null); setPage(1) }}
                  onClose={() => setOpenFilter(null)}
                />
              </tr>
            </thead>
            <tbody style={{ opacity: isFetching && !isLoading ? 0.6 : 1 }}>
              {isLoading ? (
                <TableLoadingState colSpan={5} title="Loading transcripts..." />
              ) : isError ? (
                <tr>
                  <td colSpan={5} className="text-center py-8 text-sm">
                    <span style={{ color: 'var(--red)' }}>
                      {extractApiErrorMessage(error, 'Could not load transcripts.')}
                    </span>{' '}
                    <button className="btn btn-neu btn-sm ml-2" onClick={() => refetch()}>
                      <i className="lni lni-reload"></i> Retry
                    </button>
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <EmptyState
                  colSpan={5}
                  title={hasFilters ? 'No transcripts match your filters.' : 'No printed transcripts found.'}
                  subtitle={hasFilters ? 'Try clearing your search or column filters.' : 'Generated graduate transcripts ready for collection will appear here.'}
                  hasFilters={hasFilters}
                  onClearFilters={hasFilters ? clearAllFilters : undefined}
                />
              ) : (
                items.map((row) => (
                  <tr key={row.transcriptGuid}>
                    <td className="text-center">
                      {!row.collectionDate && permissions.add && (
                        <ActionMenu>
                          <button
                            className="btn btn-sm btn-outline-primary w-full text-left"
                            onClick={() => setRecordingRow(row)}
                          >
                            <i className="lni lni-check-box text-primary"></i> Record Collection
                          </button>
                        </ActionMenu>
                      )}
                    </td>
                    <td className="font-mono text-slate-700">{row.studentNumber || '-'}</td>
                    <td className="font-medium text-slate-800">{row.studentName || '-'}</td>
                    <td className="text-sm text-slate-500 max-w-xs truncate" title={codeName(row.programCode, row.programName)}>{codeName(row.programCode, row.programName) || '-'}</td>
                    <td>
                      {row.collectionDate ? (
                        <div className="flex flex-col gap-0.5">
                          <span className="badge badge-green self-start">Collected on {new Date(row.collectionDate).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}</span>
                          <span className="text-xs text-slate-500 mt-1">
                            By: <span className="font-semibold text-slate-700">{row.collectedByName}</span>
                            {row.phone && ` (${row.phone})`}
                          </span>
                        </div>
                      ) : (
                        <span className="badge badge-amber">Pending Collection</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </ScrollTable>

        {!isError && totalCount > 0 && (
          <div className="flex items-center justify-between flex-wrap gap-3 px-4 pb-4">
            <label className="flex items-center gap-2 text-sm text-g600 mt-3">
              Show
              <select
                className="ctrl"
                style={{ width: 80, height: 32 }}
                value={pageSize}
                onChange={e => { setPageSize(Number(e.target.value)); setPage(1) }}
              >
                {PAGE_SIZES.map(n => <option key={n} value={n}>{n}</option>)}
              </select>
              entries
            </label>
            <div className="min-w-full sm:min-w-[320px] flex-1">
              <Pagination
                page={page}
                totalPages={totalPages}
                totalCount={totalCount}
                itemLabel="transcripts"
                onPageChange={setPage}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function RecordCollectionModal({ 
  row, 
  onClose, 
  onSuccess,
  onError
}: { 
  row: GraduateTranscriptCollectionRow
  onClose: () => void
  onSuccess: () => void
  onError: (msg: string) => void
}) {
  const [collectionMode, setCollectionMode] = useState('SELF')
  const [proxyName, setProxyName] = useState('')
  const [phone, setPhone] = useState('')
  const [savedInfo, setSavedInfo] = useState<{ title: string; subtitle: string } | null>(null)
  
  const recordMut = useRecordGraduateTranscriptCollection()

  const isSelf = collectionMode === 'SELF'
  const isSubmitDisabled = recordMut.isPending || (!isSelf && (!proxyName.trim() || !phone.trim()))

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    if (isSubmitDisabled) return

    recordMut.mutate({
      transcriptGuid: row.transcriptGuid,
      collectedByName: isSelf ? 'SELF' : proxyName.trim(),
      phone: isSelf ? null : phone.trim()
    }, {
      onSuccess: (res: any) => {
        setSavedInfo({
          title: 'Collection Recorded!',
          subtitle: res?.message || 'Collection recorded successfully.',
        })
      },
      // AuthError's message already holds the server's errors[0].
      onError: (err: any) => onError(extractApiErrorMessage(err, 'Failed to record collection.'))
    })
  }

  if (savedInfo) {
    return (
      <SuccessPopupModal
        title={savedInfo.title}
        subtitle={savedInfo.subtitle}
        onClose={() => { setSavedInfo(null); onSuccess() }}
        zIndex={680}
      />
    )
  }

  return (
    <div className="modal-overlay open">
      <div className="modal modal-md" onClick={e => e.stopPropagation()}>
        <div className="modal-hdr modal-hdr-blue">
          <div className="modal-title"><i className="lni lni-check-box"></i> Record Transcript Collection</div>
          <button className="modal-close" onClick={onClose}><i className="lni lni-close"></i></button>
        </div>
        
        <div className="g2 p-4">
          <div className="fg span2">
            <div className="bg-slate-50 rounded p-3 border border-slate-100">
              <div className="text-sm">
                <span className="text-slate-500">Student:</span> <span className="font-semibold text-slate-800">{row.studentName} ({row.studentNumber})</span>
              </div>
              <div className="text-sm mt-1">
                <span className="text-slate-500">Programme:</span> <span className="font-medium text-slate-700">{codeName(row.programCode, row.programName) || '—'}</span>
              </div>
            </div>
          </div>

          <div className="fg span2">
            <div className="lbl">Collection Mode <span className="req">*</span></div>
            <SearchSelect
              placeholder="Select Mode"
              value={collectionMode}
              onChange={setCollectionMode}
              options={[
                { value: 'SELF', label: 'Self Collection' },
                { value: 'PROXY', label: 'Proxy Collection' }
              ]}
            />
          </div>

          {!isSelf && (
            <>
              <div className="fg span2">
                <div className="lbl">Proxy Name <span className="req">*</span></div>
                <input
                  type="text"
                  className="ctrl"
                  value={proxyName}
                  onChange={e => setProxyName(e.target.value)}
                  placeholder="Full name of proxy"
                  autoFocus
                />
              </div>

              <div className="fg span2">
                <div className="lbl">Proxy Phone Number <span className="req">*</span></div>
                <input
                  type="text"
                  className="ctrl"
                  value={phone}
                  onChange={e => setPhone(e.target.value)}
                  placeholder="Contact number"
                />
              </div>
            </>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-neu" onClick={onClose} disabled={recordMut.isPending}>Cancel</button>
          <button type="button" className="btn btn-primary" disabled={isSubmitDisabled} onClick={handleSubmit}>
            <i className="lni lni-checkmark"></i> {recordMut.isPending ? 'Confirming...' : 'Confirm Collection'}
          </button>
        </div>
      </div>
    </div>
  )
}
