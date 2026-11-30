'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { FeeStructureModal } from '@/components/modals/academic/FeeStructureModal'
import { ViewFeeStructureModal } from '@/components/modals/academic/ViewFeeStructureModal'
import { Toast } from '@/components/Toast'
import { TableSearch } from '@/components/TableSearch'
import { ScrollTable } from '@/components/ScrollTable'
import { ActionMenu } from '@/components/ActionMenu'
import { EmptyState } from '@/components/EmptyState'
import { TableLoadingState } from '@/components/TableLoadingState'
import { Pagination } from '@/components/Pagination'
import { FilterTh } from '@/components/FilterTh'
import { GuidColumnFilter } from '@/components/GuidColumnFilter'
import { useProgramFeeStructuresPaged, useAllProgramFeeStructures, ProgramFeeStructureHeader } from '@/hooks/academic/useProgramFeeStructure'
import { useProgramDropdown, useProgramsByGuids } from '@/hooks/academic/useProgramMaster'
import type { ProgramDropdownItem } from '@/lib/api/academic/programMaster'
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
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  // Picked from the search suggestions: narrows the table to one
  // programme's fee structures via the list endpoint's ?programGuid=.
  const [programFilter, setProgramFilter] = useState<ProgramDropdownItem | null>(null)
  const { data: allPrograms = [] } = useProgramDropdown()
  const allProgramsByGuid = new Map(allPrograms.map(p => [p.programGuid, p]))

  // Column filters (multi-select). Programme, Intake, Local / Foreign and
  // Status. The list endpoint only filters by one programmeGuid and has no
  // params for the rest, so while any of them is set the page loads every
  // fee structure once (useAllProgramFeeStructures) and filters and pages
  // it here — covering every row, not just the current page.
  const [colFilters, setColFilters] = useState<{ program: string[]; intake: string[]; origin: string[]; status: string[] }>({ program: [], intake: [], origin: [], status: [] })
  const [openColFilter, setOpenColFilter] = useState<string | null>(null)
  const hasColFilters = Object.values(colFilters).some(v => v.length > 0)
  function setColFilter(key: keyof typeof colFilters, vals: string[]) { setColFilters(f => ({ ...f, [key]: vals })); setPage(1); setOpenColFilter(null) }
  function clearColFilters() { setColFilters({ program: [], intake: [], origin: [], status: [] }); setPage(1); setOpenColFilter(null) }

  const searchTrimmed = search.trim()
  const activeSearch = searchTrimmed.length >= MIN_SEARCH_CHARS ? searchTrimmed : ''
  // Real server-side pagination (2026-09-10) — only PAGE_SIZE rows are ever
  // requested for the page on screen (see useProgramFeeStructuresPaged),
  // not the whole table in one 1000-row shot, same conversion Programme
  // Master's own table already went through.
  const { data, isLoading: pagedLoading, isFetching } = useProgramFeeStructuresPaged(page, PAGE_SIZE, activeSearch, programFilter?.programGuid, !hasColFilters)
  const allQuery = useAllProgramFeeStructures(hasColFilters)
  const records = hasColFilters ? allQuery.data ?? [] : data?.items ?? []
  const isLoading = hasColFilters ? allQuery.isLoading : pagedLoading
  const searchPending = !hasColFilters && searchTrimmed.length >= MIN_SEARCH_CHARS && isFetching

  // Programme column — one by-guids request for the programmes on this page
  // (the full list falls back to the programme dropdown's names).
  const programsByGuid = useProgramsByGuids(hasColFilters ? [] : records.map(r => r.programGuid))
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

  // No delete endpoint is confirmed for this resource yet (only
  // hd/save-complete has been seen) — flagged rather than faked, same
  // convention as AdjustLedgerModal/the Finance "New Deposit" stub. Removing
  // the row from local state here would look like a real delete but
  // silently reappear on the next refetch, which is worse than doing
  // nothing.
  function deleteRecord() {
    showToast("Delete isn't wired to a real endpoint yet.", 'error')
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
    // Kept client-side too, in case the backend ignores ?programGuid=.
    if (programFilter && r.programGuid !== programFilter.programGuid) return false
    if (searchTrimmed.length < MIN_SEARCH_CHARS) return true
    const programme = programmeOf(r.programGuid)
    // Paged mode trusts the server's ?search= until the name resolves; the
    // full list has no server search, so it matches on what it has.
    if (!programme && r.programGuid && !hasColFilters) return true
    const haystack = `${r.feeCode} ${r.feeDesc} ${programme?.programName ?? ''} ${programme?.programCode ?? ''}`
    return haystack.toLowerCase().includes(searchTrimmed.toLowerCase())
  }

  const searchMatches = searchTrimmed.length >= MIN_SEARCH_CHARS ? records.filter(matchesSearch).slice(0, 8) : []

  // Programmes whose name or code matches — listed first in the suggestions.
  // Picking one shows every fee structure under it, not just this page's.
  const programMatches = searchTrimmed.length >= MIN_SEARCH_CHARS && !programFilter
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
      if (prog) { setProgramFilter(prog); setSearch(''); setPage(1) }
      return
    }
    const rec = records.find(x => x.feeHdGuid === id.slice(4))
    if (rec) openViewModal(rec)
  }

  function clearProgramFilter() { setProgramFilter(null); setPage(1) }

  function matchesColFilters(r: ProgramFeeStructureHeader) {
    const f = colFilters
    return (!f.program.length || f.program.includes(r.programGuid))
      && (!f.intake.length || f.intake.includes(r.intakeGuid ?? ''))
      && (!f.origin.length || f.origin.includes(r.localOrForeign ? 'Foreign' : 'Local'))
      && (!f.status.length || f.status.includes(r.status ? 'Active' : 'Inactive'))
  }

  // Re-filter client-side on top of whatever the server sent back, so
  // results stay correct even if the backend doesn't actually honor
  // ?search= (see the note on getProgramFeeStructures). With column filters
  // on, `records` is every fee structure, so it's filtered and paged here.
  const matched = records.filter(r => matchesSearch(r) && matchesColFilters(r))
  const pageItems = hasColFilters ? matched.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE) : matched
  const totalCount = hasColFilters ? matched.length : data?.totalCount ?? 0
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE))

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

  function guidTh(key: 'program' | 'intake', label: string, options: { value: string; label: string }[]) {
    return (
      <GuidColumnFilter
        label={label}
        options={options}
        isOpen={openColFilter === key}
        activeFilter={colFilters[key]}
        onToggle={e => { e.stopPropagation(); setOpenColFilter(v => v === key ? null : key) }}
        onSelect={vals => setColFilter(key, vals)}
        onClear={() => setColFilter(key, [])}
        onClose={() => setOpenColFilter(null)}
      />
    )
  }

  function textTh(key: 'origin' | 'status', label: string, opts: string[]) {
    return (
      <FilterTh
        label={label}
        opts={opts}
        isOpen={openColFilter === key}
        activeFilter={colFilters[key]}
        onToggle={e => { e.stopPropagation(); setOpenColFilter(v => v === key ? null : key) }}
        onSelect={vals => setColFilter(key, vals)}
        onClear={() => setColFilter(key, [])}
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
          <div className="flex gap-2">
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
          {programFilter && (
            <span className="badge badge-blue inline-flex items-center gap-1.5">
              Programme: {programFilter.programName}
              <button type="button" onClick={clearProgramFilter} aria-label="Clear programme filter" title="Clear programme filter" className="inline-flex" style={{ background: 'transparent', border: 'none', padding: 0, cursor: 'pointer', color: 'inherit' }}>
                <i className="lni lni-close" style={{ fontSize: 10 }}></i>
              </button>
            </span>
          )}
          <TableSearch
            className="w-72"
            placeholder={programFilter ? 'Search this programme’s fee structures…' : 'Search by fee code, description or programme…'}
            value={search}
            onChange={v => { setSearch(v); setPage(1) }}
            results={suggestions}
            loading={searchPending && programMatches.length === 0}
            minChars={MIN_SEARCH_CHARS}
            onSelect={r => selectSuggestion(r.id)}
          />
        </div>

        <ScrollTable filters={colFilters} onResetFilters={clearColFilters}>
          <table>
            <thead>
              <tr>
                <th style={{ width: 48 }}></th>
                <th>Fee Code</th>
                <th>Description</th>
                {guidTh('program', 'Programme', programOptions)}
                {guidTh('intake', 'Intake', intakeOptions)}
                {textTh('origin', 'Local / Foreign', ['Local', 'Foreign'])}
                {textTh('status', 'Status', ['Active', 'Inactive'])}
              </tr>
            </thead>
            <tbody>
              {(isLoading || searchPending)
                ? <TableLoadingState colSpan={999} />
                : pageItems.length === 0
                  ? <EmptyState colSpan={999} hasFilters={!!search || !!programFilter || hasColFilters} onClearFilters={() => { setSearch(''); setProgramFilter(null); clearColFilters() }} />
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
                        {permissions.delete && <button className="btn btn-neu btn-sm" onClick={deleteRecord}><i className="lni lni-trash-can"></i> Delete</button>}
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
    </>
  )
}
