'use client'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { FeeStructureModal } from '@/components/modals/academic/FeeStructureModal'
import { ViewFeeStructureModal } from '@/components/modals/academic/ViewFeeStructureModal'
import { Toast } from '@/components/Toast'
import { PageHelpButton } from '@/components/HelpPanel'
import { TableSearch } from '@/components/TableSearch'
import { ScrollTable } from '@/components/ScrollTable'
import { ActionMenu } from '@/components/ActionMenu'
import { EmptyState, TableErrorState } from '@/components/EmptyState'
import { readableError } from '@/lib/loadError'
import { TableLoadingState } from '@/components/TableLoadingState'
import { Pagination } from '@/components/Pagination'
import { GuidColumnFilter } from '@/components/GuidColumnFilter'
import { useProgramFeeStructuresPaged, useDeleteProgramFeeStructureComplete, ProgramFeeStructureHeader } from '@/hooks/academic/useProgramFeeStructure'
import { useProgramDropdown, useProgramsByGuids } from '@/hooks/academic/useProgramMaster'
import type { FeeStructureListFilters } from '@/lib/api/academic/programFeeStructure'
import { useIntakesDropdown } from '@/hooks/academic/useIntakes'
import { usePagePermissions } from '@/hooks/users/usePagePermissions'

const PAGE_SIZE = 10
// Don't narrow the table (or open the search dropdown) until the user's
// typed at least this many characters — same convention as the other
// academic master pages' search boxes.
const MIN_SEARCH_CHARS = 2

export default function Page() {
  const router = useRouter()
  const permissions = usePagePermissions()
  const [openModals, setOpenModals] = useState<Set<string>>(new Set())
  const [toast, setToast] = useState<{ msg: string; type: string } | null>(null)
  // Passed straight into FeeStructureModal as editData — the modal now
  // fetches its own real fee lines by feeHdGuid (GET fee-lines/:feeHdGuid),
  // this row supplies the header fields (feeCode, calcType, lef/cef/ace,
  // intakeGuid, etc.) that endpoint doesn't return.
  const [editRecord, setEditRecord] = useState<ProgramFeeStructureHeader | null>(null)
  const [viewRecord, setViewRecord] = useState<ProgramFeeStructureHeader | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<ProgramFeeStructureHeader | null>(null)
  const deleteFeeStructure = useDeleteProgramFeeStructureComplete()
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const { data: allPrograms = [] } = useProgramDropdown()
  const allProgramsByGuid = new Map(allPrograms.map(p => [p.programGuid, p]))

  // Column filters, all sent to the list API (get-fees-by-program.md):
  // Programme → repeated ?programGuids= (several allowed; picking a programme
  // from the search suggestions sets it too), Intake → ?intakeGuid=,
  // Local / Foreign → ?localOrForeign=0|1, Status → ?status=true|false. The
  // last three take one value each, so their filters are single-choice.
  // With no Status picked the API returns Active fee structures only.
  const [colFilters, setColFilters] = useState<{ program: string[]; intake: string; origin: string; status: string }>({ program: [], intake: '', origin: '', status: '' })
  const [openColFilter, setOpenColFilter] = useState<string | null>(null)
  const programFilter = colFilters.program
  const hasColFilters = programFilter.length > 0 || !!colFilters.intake || !!colFilters.origin || !!colFilters.status
  function setColFilter<K extends keyof typeof colFilters>(key: K, value: (typeof colFilters)[K]) {
    setColFilters(f => ({ ...f, [key]: value }))
    setPage(1)
    setOpenColFilter(null)
  }
  function clearColFilters() { setColFilters({ program: [], intake: '', origin: '', status: '' }); setPage(1); setOpenColFilter(null) }

  const listFilters: FeeStructureListFilters = {}
  if (programFilter.length) listFilters.programGuids = programFilter
  if (colFilters.intake) listFilters.intakeGuid = colFilters.intake
  if (colFilters.origin) listFilters.localOrForeign = colFilters.origin === '1' ? 1 : 0
  if (colFilters.status) listFilters.status = colFilters.status === 'true'

  const searchTrimmed = search.trim()
  // It waits for the typing to stop, then goes to page 1.
  const [activeSearch, setActiveSearch] = useState('')
  useEffect(() => {
    const next = searchTrimmed.length >= MIN_SEARCH_CHARS ? searchTrimmed : ''
    const apply = () => { setActiveSearch(next); setPage(1) }
    if (!next) { apply(); return }
    const t = setTimeout(apply, 400)
    return () => clearTimeout(t)
  }, [searchTrimmed])
  // Real server-side pagination (2026-09-10) — only PAGE_SIZE rows are ever
  // requested for the page on screen (see useProgramFeeStructuresPaged),
  // not the whole table in one 1000-row shot, same conversion Programme
  // Master's own table already went through.
  const { data, isLoading, isFetching, isPlaceholderData, isError, error, refetch } = useProgramFeeStructuresPaged(page, PAGE_SIZE, activeSearch, listFilters)
  const records = data?.items ?? []
  // A filter change keeps the old rows as placeholder data until the new
  // page arrives — show the loading row instead of the stale result.
  const searchPending = (searchTrimmed.length >= MIN_SEARCH_CHARS && (activeSearch !== searchTrimmed || isFetching)) || (isFetching && isPlaceholderData)

  // Programme column — one by-guids request for the programmes on this page.
  const programsByGuid = useProgramsByGuids(records.map(r => r.programGuid))
  function programmeOf(guid: string) { return programsByGuid.get(guid) ?? allProgramsByGuid.get(guid) }

  function nav(id: string) { router.push('/academic/' + id) }
  function openModal(id: string)  { setOpenModals(prev => new Set(prev).add(id)) }
  function closeModal(id: string) { setOpenModals(prev => { const s = new Set(prev); s.delete(id); return s }) }
  function showToast(msg: string, type = '') { setToast({ msg, type }); setTimeout(() => setToast(null), 3500) }

  function openViewModal(r: ProgramFeeStructureHeader) {
    setViewRecord(r)
    openModal('view-fee-structure-modal')
    setSearch('')
  }

  // DELETE .../hd/{feeHdGuid}/delete-complete removes the header and all its
  // fee lines. The backend refuses it while students or applications still use
  // the structure (fee_in_use) — its message names the modules, so show it as is.
  function confirmDeleteRecord() {
    if (!deleteTarget) return
    deleteFeeStructure.mutate(
      { feeHdGuid: deleteTarget.feeHdGuid, programGuid: deleteTarget.programGuid },
      {
        onSuccess: () => { setDeleteTarget(null); showToast('Fee structure deleted successfully', 'success') },
        onError: (error: Error) => showToast(error.message || 'Failed to delete fee structure. Please try again.', 'error'),
      },
    )
  }

  // Live preview shown in the search dropdown as the user types — reads the
  // current server-scoped page of records, capped to a handful. Empty below
  // MIN_SEARCH_CHARS, matching TableSearch's own minChars gate on when the
  // dropdown is even allowed to open. Same "reflects the current page only"
  // trade-off Programme Master's own search preview accepted.
  // Matches fee code, description, and the programme's name and code. The
  // programme comes from a separate by-guids lookup; until it resolves the
  // row is kept, trusting the server's own ?search= match.
  function matchesSearch(r: ProgramFeeStructureHeader) {
    // Kept client-side too, in case the backend ignores ?programGuids=.
    if (programFilter.length && !programFilter.includes(r.programGuid)) return false
    if (searchTrimmed.length < MIN_SEARCH_CHARS) return true
    const programme = programmeOf(r.programGuid)
    // Trusts the server's ?search= until the programme name resolves.
    if (!programme && r.programGuid) return true
    const haystack = `${r.feeCode} ${r.feeDesc} ${programme?.programName ?? ''} ${programme?.programCode ?? ''}`
    return haystack.toLowerCase().includes(searchTrimmed.toLowerCase())
  }

  const searchMatches = searchTrimmed.length >= MIN_SEARCH_CHARS ? records.filter(matchesSearch).slice(0, 8) : []

  // Programmes whose name or code matches — listed first in the suggestions.
  // Picking one shows every fee structure under it, not just this page's.
  const programMatches = searchTrimmed.length >= MIN_SEARCH_CHARS && !programFilter.length
    ? allPrograms
      .filter(p => `${p.programName} ${p.programCode}`.toLowerCase().includes(searchTrimmed.toLowerCase()))
      .slice(0, 5)
    : []

  const suggestions = [
    ...programMatches.map(p => ({ id: `prog:${p.programGuid}`, primary: p.programName, secondary: `Programme · ${p.programCode}` })),
    ...searchMatches.map(r => ({ id: `fee:${r.feeHdGuid}`, primary: r.feeCode, secondary: suggestionSecondary(r) })),
  ]

  function selectSuggestion(id: string) {
    if (id.startsWith('prog:')) {
      const prog = allPrograms.find(p => p.programGuid === id.slice(5))
      if (prog) { setColFilter('program', [prog.programGuid]); setSearch('') }
      return
    }
    const rec = records.find(x => x.feeHdGuid === id.slice(4))
    if (rec) openViewModal(rec)
  }

  function clearProgramFilter() { setColFilter('program', []) }
  // Badge label for the programme filter: the name when one is picked.
  const programFilterLabel = programFilter.length === 1
    ? allProgramsByGuid.get(programFilter[0])?.programName ?? '1 programme'
    : `${programFilter.length} programmes`

  // Re-filter client-side on top of whatever the server sent back, so
  // results stay correct even if the backend doesn't actually honor
  // ?search= (see the note on getProgramFeeStructures).
  const pageItems = records.filter(matchesSearch)
  const totalCount = data?.totalCount ?? 0
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE))
  // Deleting the last row on the last page leaves `page` past the end — step
  // back to the new last page instead of showing an empty one.
  useEffect(() => {
    if (data && page > totalPages) setPage(totalPages)
  }, [data, page, totalPages])

  function suggestionSecondary(r: ProgramFeeStructureHeader) {
    const programme = programmeOf(r.programGuid)
    return programme ? `${r.feeDesc} · ${programme.programName}` : r.feeDesc
  }

  // Intake column — the dropdown carries every intake's code in one cached
  // request, and there's no by-guids endpoint for intakes.
  const { data: intakeDropdownItems = [] } = useIntakesDropdown()
  function intakeCodeFor(intakeGuid: string | null) {
    if (!intakeGuid) return '—'
    const intake = intakeDropdownItems.find(i => i.intakeGuid === intakeGuid)
    return intake ? String(intake.intakeCode) : '—'
  }

  const programOptions = allPrograms.map(p => ({ value: p.programGuid, label: `${p.programName} (${p.programCode})` }))
  const intakeOptions = intakeDropdownItems.map(i => ({ value: i.intakeGuid, label: `${i.intakeCode} — ${i.description}` }))

  function colTh(key: 'intake' | 'origin' | 'status', label: string, options: { value: string; label: string }[]) {
    return (
      <GuidColumnFilter
        single
        label={label}
        options={options}
        isOpen={openColFilter === key}
        activeFilter={colFilters[key] ? [colFilters[key]] : []}
        onToggle={e => { e.stopPropagation(); setOpenColFilter(v => v === key ? null : key) }}
        onSelect={vals => setColFilter(key, vals[0] ?? '')}
        onClear={() => setColFilter(key, '')}
        onClose={() => setOpenColFilter(null)}
      />
    )
  }

  return (
    <>
      <div className="page active">
        <div className="pg-hdr">
          <div>
            <div className="pg-title">Programme Fee Structure</div>
            <div className="pg-sub">Define and manage fee structures per programme · Set fee items, priorities and base currency</div>
          </div>
          <div className="flex items-center gap-[10px] flex-wrap">
            <PageHelpButton />
            {/* Commented out per request — never wired to a real endpoint,
                only fired a fake success toast. Kept here in case cloning
                gets a real backend implementation later.
            <button className="btn btn-neu" onClick={() => showToast('Fee structure duplicated for next intake.', 'success')}>
              <i className="lni lni-files"></i> Clone Last Year
            </button>
            */}
            {permissions.add && (
              <button className="btn btn-primary" onClick={() => openModal('new-fee-structure-modal')}>
                <i className="lni lni-plus"></i> New Fee Structure
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 mb-3">
          {programFilter.length > 0 && (
            <span className="badge badge-blue inline-flex items-center gap-1.5">
              Programme: {programFilterLabel}
              <button type="button" onClick={clearProgramFilter} aria-label="Clear programme filter" title="Clear programme filter" className="inline-flex" style={{ background: 'transparent', border: 'none', padding: 0, cursor: 'pointer', color: 'inherit' }}>
                <i className="lni lni-close" style={{ fontSize: 10 }}></i>
              </button>
            </span>
          )}
          <TableSearch
            className="w-72"
            placeholder={programFilter.length ? 'Search this programme’s fee structures…' : 'Search by fee code, description or programme…'}
            value={search}
            onChange={setSearch}
            results={suggestions}
            loading={searchPending && programMatches.length === 0}
            minChars={MIN_SEARCH_CHARS}
            onSelect={r => selectSuggestion(r.id)}
          />
        </div>

        <ScrollTable>
          <table>
            <thead>
              <tr>
                <th style={{ width: 48 }}></th>
                <th>Fee Code</th>
                <th>Description</th>
                <GuidColumnFilter
                  label="Programme"
                  options={programOptions}
                  isOpen={openColFilter === 'program'}
                  activeFilter={programFilter}
                  onToggle={e => { e.stopPropagation(); setOpenColFilter(v => v === 'program' ? null : 'program') }}
                  onSelect={vals => setColFilter('program', vals)}
                  onClear={() => setColFilter('program', [])}
                  onClose={() => setOpenColFilter(null)}
                />
                {colTh('intake', 'Intake', intakeOptions)}
                {colTh('origin', 'Local / Foreign', [{ value: '0', label: 'Local' }, { value: '1', label: 'Foreign' }])}
                {colTh('status', 'Status', [{ value: 'true', label: 'Active' }, { value: 'false', label: 'Inactive' }])}
              </tr>
            </thead>
            <tbody>
              {(isLoading || searchPending)
                ? <TableLoadingState colSpan={999} />
                : isError && !data
                ? <TableErrorState colSpan={999} title="Couldn't load fee structures" error={readableError(error) ? error : undefined} onRetry={() => { void refetch() }} />
                : pageItems.length === 0
                  ? <EmptyState colSpan={999} hasFilters={!!search || hasColFilters} onClearFilters={() => { setSearch(''); clearColFilters() }} />
                  : null}
              {!(isLoading || searchPending) && pageItems.map(r => {
                const programme = programmeOf(r.programGuid)
                return (
                  <tr key={r.feeHdGuid}>
                    <td>
                      <ActionMenu>
                        <button
                          className="btn btn-neu btn-sm"
                          onClick={() => openViewModal(r)}
                        ><i className="lni lni-eye"></i> View</button>
                        {permissions.edit && (
                          <button
                            className="btn btn-neu btn-sm"
                            onClick={() => { setEditRecord(r); openModal('edit-fee-structure-modal') }}
                          ><i className="lni lni-pencil"></i> Edit</button>
                        )}
                        {permissions.delete && <button className="btn btn-neu btn-sm" onClick={() => setDeleteTarget(r)}><i className="lni lni-trash-can"></i> Delete</button>}
                      </ActionMenu>
                    </td>
                    <td><span className="font-mono text-[var(--b700)] font-semibold">{r.feeCode}</span></td>
                    <td>{r.feeDesc}</td>
                    <td>{programme ? `${programme.programName} (${programme.programCode})` : '—'}</td>
                    <td>{intakeCodeFor(r.intakeGuid)}</td>
                    <td><span className={`badge ${r.localOrForeign ? 'badge-blue' : 'badge-grey'}`}>{r.localOrForeign ? 'Foreign' : 'Local'}</span></td>
                    <td><span className={`badge ${r.status ? 'badge-green' : 'badge-grey'}`}>{r.status ? 'Active' : 'Inactive'}</span></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </ScrollTable>
        <Pagination page={page} totalPages={totalPages} totalCount={totalCount} itemLabel="fee structures" onPageChange={setPage} />
      </div>

      {openModals.has('new-fee-structure-modal') && (
        <FeeStructureModal isOpen onClose={() => closeModal('new-fee-structure-modal')} showToast={showToast} nav={nav} />
      )}
      {openModals.has('edit-fee-structure-modal') && (
        <FeeStructureModal isOpen onClose={() => closeModal('edit-fee-structure-modal')} showToast={showToast} nav={nav} mode="edit" editData={editRecord ?? undefined} />
      )}
      {openModals.has('view-fee-structure-modal') && (
        <ViewFeeStructureModal 
          isOpen
          onClose={() => closeModal('view-fee-structure-modal')} 
          showToast={showToast} 
          feeStructure={viewRecord ?? undefined} 
          onEdit={permissions.edit ? (r) => {
            closeModal('view-fee-structure-modal')
            setEditRecord(r)
            openModal('edit-fee-structure-modal')
          } : undefined}
        />
      )}
      <Toast toast={toast} />

      {/* No onClick on the overlay — only Cancel closes it (app-wide rule). */}
      {deleteTarget && (
        <div className="perm-delete-overlay" style={{ position: 'fixed', zIndex: 500 }}>
          <div className="perm-delete-card tab-panel-in" onClick={e => e.stopPropagation()}>
            <div className="perm-delete-icon"><i className="lni lni-trash-can"></i></div>
            <div className="perm-delete-title">Delete {deleteTarget.feeCode}?</div>
            <div className="perm-delete-sub">
              This will delete this fee structure and all its fee lines. It can&apos;t be deleted while students or applications still use it.
            </div>
            <div className="perm-delete-actions">
              <button className="btn btn-neu" disabled={deleteFeeStructure.isPending} onClick={() => setDeleteTarget(null)}>Cancel</button>
              <button className="btn btn-danger" disabled={deleteFeeStructure.isPending} onClick={confirmDeleteRecord}>
                <i className="lni lni-trash-can"></i> {deleteFeeStructure.isPending ? 'Deleting…' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
