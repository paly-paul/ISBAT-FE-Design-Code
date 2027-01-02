'use client'
import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { Breadcrumb } from '@/components/Breadcrumb'
import { ScrollTable } from '@/components/ScrollTable'
import { ActionMenu } from '@/components/ActionMenu'
import { TableSearch } from '@/components/TableSearch'
import { GuidColumnFilter } from '@/components/GuidColumnFilter'
import { ViewProgrammeModal } from '@/components/modals/academic/ViewProgrammeModal'
import { Toast } from '@/components/Toast'
import { PageHelpButton } from '@/components/HelpPanel'
import { SuccessPopupModal } from '@/components/modals/shared/SuccessPopup'
import { FailurePopup } from '@/components/modals/shared/FailurePopup'
import { EmptyState, TableErrorState } from '@/components/EmptyState'
import { readableError } from '@/lib/loadError'
import { TableLoadingState } from '@/components/TableLoadingState'
import { Pagination } from '@/components/Pagination'
import { useProgramApprovals, useUpdateProgramApproval } from '@/hooks/academic/useProgramApproval'
import { useProgramLevelsDropdown } from '@/hooks/academic/useProgramLevels'
import { useProgramGroupsDropdown } from '@/hooks/academic/useProgramGroups'
import { useDeleteProgramMasterComplete } from '@/hooks/academic/useProgramMaster'
import { usePagePermissions } from '@/hooks/users/usePagePermissions'
import { useRecordPopups } from '@/hooks/useRecordPopups'
import { formatDate } from '@/lib/date'

const PAGE_SIZE = 10
// Don't hit the search endpoint (or open the search dropdown) until the
// user's typed at least this many characters — same convention as the
// other academic master pages' search boxes.
const MIN_SEARCH_CHARS = 2

export default function Page() {
  const router = useRouter()
  const permissions = usePagePermissions()
  const [toast, setToast] = useState<{ msg: string; type: string } | null>(null)
  
  const [openFilter, setOpenFilter] = useState<string | null>(null)
  
  const [levelFilter, setLevelFilter] = useState('')
  // programGroupGuid, filtered server-side (?programGroupGuid=, 2026-12-01).
  const [groupFilter, setGroupFilter] = useState('')
  const [search, setSearch] = useState('')
  
  const [viewingProgramGuid, setViewingProgramGuid] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<{ programGuid: string; progName: string } | null>(null)
  const [approveTarget, setApproveTarget] = useState<{ programGuid: string; progName: string } | null>(null)
  // Approve outcome — SuccessPopup / FailurePopup, like the module's other submits.
  const [outcome, setOutcome] = useState<{ ok: boolean; title: string; subtitle: string } | null>(null)

  // Debounced so the backend's ?search= isn't hit on every keystroke, and
  // held at '' (falling back to the unfiltered list) until MIN_SEARCH_CHARS
  // is met — this page already had a real server-side search wired up
  // (get-program-master-not-approved.md), it just wasn't debounced yet.
  const [debouncedSearch, setDebouncedSearch] = useState('')
  useEffect(() => {
    const trimmed = search.trim()
    if (trimmed.length < MIN_SEARCH_CHARS) { setDebouncedSearch(''); return }
    const t = setTimeout(() => setDebouncedSearch(trimmed), 400)
    return () => clearTimeout(t)
  }, [search])

  const [page, setPage] = useState(1)
  // levelFilter is a programLevelGuid, filtered server-side (programLevelGuid
  // param, 2026-10-15) so it spans every page, not just the one on screen.
  const { data: approvalsData, isLoading, isFetching, isPlaceholderData, isError, error, refetch, dataUpdatedAt } = useProgramApprovals(page, PAGE_SIZE, debouncedSearch, true, levelFilter, groupFilter)
  // View fetches the record on every open, and reload this list on close.
  const { openModals, closeModal, openRecord } = useRecordPopups({ dataUpdatedAt, refetch })
  const { data: programLevels = [], isLoading: programLevelsLoading } = useProgramLevelsDropdown()
  const levelDropdownOpts = programLevels.map(l => ({ value: l.guid, label: l.name }))
  // Group options (GET /program-groups/dropdown), loaded once the filter opens.
  // A picked Programme Level narrows them to that level's groups.
  const { data: programGroups = [], isLoading: programGroupsLoading } = useProgramGroupsDropdown(openFilter === 'group' || !!groupFilter, levelFilter)
  const groupDropdownOpts = programGroups.map(g => ({ value: g.guid, label: g.name }))
  const programs = approvalsData?.items || []
  const searchTrimmed = search.trim()
  // A filter change keeps the old rows as placeholder data until the new
  // page arrives — show the loading row instead of the stale result.
  const searchPending = (searchTrimmed.length >= MIN_SEARCH_CHARS && (debouncedSearch !== searchTrimmed || isFetching)) || (isFetching && isPlaceholderData)

  const updateProgramApproval = useUpdateProgramApproval()
  const deleteProgramMasterComplete = useDeleteProgramMasterComplete()

  // Groups belong to one level, so picking another level clears the Group.
  function pickLevel(v: string) { if (v && v !== levelFilter) setGroupFilter(''); setLevelFilter(v) }
  function showToast(msg: string, type = '') { setToast({ msg, type }); setTimeout(() => setToast(null), 3500) }

  function openViewModal(guid: string) {
    setViewingProgramGuid(guid)
    openRecord('view-prog-modal')
    setSearch('')
  }

  function confirmApproveProgram() {
    if (!approveTarget || updateProgramApproval.isPending) return
    const { programGuid, progName } = approveTarget
    updateProgramApproval.mutate({ programGuid, isApproved: true }, {
      onSuccess: () => {
        setApproveTarget(null)
        setOutcome({ ok: true, title: 'Programme Approved!', subtitle: `${progName} has been approved successfully.` })
      },
      onError: (error: Error) => {
        setApproveTarget(null)
        setOutcome({ ok: false, title: "Couldn't Approve Programme", subtitle: error.message || 'Failed to update approval. Please try again.' })
      },
    })
  }

  function confirmDeleteProgram() {
    if (!deleteTarget) return
    deleteProgramMasterComplete.mutate(deleteTarget.programGuid, {
      onSuccess: () => { setDeleteTarget(null); showToast('Programme deleted successfully', 'success') },
      onError: (error: Error) => showToast(error.message || 'Failed to delete programme', 'error'),
    })
  }

  useEffect(() => {
    function closeFilter(e: MouseEvent) {
      const target = e.target as HTMLElement
      if (!target.closest('th')) setOpenFilter(null)
    }
    document.addEventListener('click', closeFilter)
    return () => document.removeEventListener('click', closeFilter)
  }, [])

  const rows = programs.map(p => {
    return {
      programGuid: p.programGuid,
      progCode: p.programCode,
      progName: p.programName,
      group: p.programGroupName || '—',
      level: p.programLevelName ? `${p.programLevelName} · ${p.yearCount}yr / ${p.semCount}sem` : `${p.yearCount}yr / ${p.semCount}sem`,
      faculty: p.facultyName || '—',
      dateAccRaw: p.dateAcc,
      accredDate: p.dateAcc ? formatDate(p.dateAcc) : '—',
      noIA: p.noIa ? 'Yes' : 'No',
      admissionStatus: 'Not Approved'
    }
  }).sort((a, b) => new Date(b.dateAccRaw || 0).getTime() - new Date(a.dateAccRaw || 0).getTime())

  // Group and Programme Level are header GuidColumnFilters bound to
  // groupFilter / levelFilter (?programGroupGuid= / ?programLevelGuid=), so
  // they cover every page.

  // Empty below MIN_SEARCH_CHARS, matching TableSearch's own minChars gate on
  // when the dropdown is even allowed to open.
  const searchMatches = searchTrimmed.length >= MIN_SEARCH_CHARS
    ? rows.filter(r => `${r.progCode} ${r.progName}`.toLowerCase().includes(searchTrimmed.toLowerCase())).slice(0, 8)
    : []

  const filteredRows = rows.filter(r => {
    // Re-filter client-side on top of whatever the server sent back — rows
    // is already search-scoped via debouncedSearch, but this keeps results
    // correct even if the backend doesn't actually honor ?search=.
    return searchTrimmed.length < MIN_SEARCH_CHARS || `${r.progCode} ${r.progName}`.toLowerCase().includes(searchTrimmed.toLowerCase())
  })

  // Reset back to page 1 whenever the (debounced) search term or level
  // filter changes — the previous page offset almost never lands on a valid
  // page of the newly-filtered result set.
  useEffect(() => {
    setPage(1)
  }, [debouncedSearch, levelFilter, groupFilter])

  const totalCount = approvalsData?.totalCount ?? 0
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE))
  const pageItems = filteredRows

  // Approving or deleting the only row on the last page leaves this page past
  // the end of the list, so step back to the new last page instead of showing
  // an empty table.
  useEffect(() => {
    if (approvalsData && page > totalPages) setPage(totalPages)
  }, [approvalsData, page, totalPages])

  return (
    <>
      <div className="page active">
        <div className="pg-hdr">
          <div><div className="pg-title">Programme Approval</div><div className="pg-sub">Approve or delete pending programmes</div></div>
          <PageHelpButton />
        </div>

        <Breadcrumb items={[
          { label: 'Programme Level', icon: 'lni lni-graduation', id: 'programme-level' },
          { label: 'Programme Group', icon: 'lni lni-folder', id: 'programme-group' },
          { label: 'Programme Master', icon: 'lni lni-graduation', id: 'programme-master' },
          { label: 'Programme Approval', icon: 'lni lni-check-box' },
          { label: 'Course Units', icon: 'lni lni-book', id: 'course-units' },
        ]} />

        <div className="card">
          <div className="card-hdr">
            <div className="card-title"><span className="ctitle-icon"><i className="lni lni-check-box"></i></span> Pending Approvals</div>
            <div className="flex gap-2">
              <TableSearch
                className="w-56"
                placeholder="Search by code or name…"
                value={search}
                onChange={setSearch}
                results={searchMatches.map(r => ({ id: r.programGuid, primary: r.progCode, secondary: r.progName }))}
                loading={searchPending}
                minChars={MIN_SEARCH_CHARS}
                onSelect={(r) => openViewModal(r.id)}
              />
            </div>
          </div>
          <ScrollTable>
            <table>
              <thead><tr><th style={{ width: 48 }}></th><th>Prog. Code</th><th>Programme Name</th><GuidColumnFilter
                single
                label="Group"
                options={groupDropdownOpts}
                isLoading={programGroupsLoading}
                isOpen={openFilter === 'group'}
                activeFilter={groupFilter ? [groupFilter] : []}
                onToggle={e => { e.stopPropagation(); setOpenFilter(p => p === 'group' ? null : 'group') }}
                onSelect={vals => { setGroupFilter(vals[0] ?? ''); setOpenFilter(null) }}
                onClear={() => { setGroupFilter(''); setOpenFilter(null) }}
                onClose={() => setOpenFilter(null)}
              /><GuidColumnFilter
                single
                label="Programme Level"
                options={levelDropdownOpts}
                isLoading={programLevelsLoading}
                isOpen={openFilter === 'level'}
                activeFilter={levelFilter ? [levelFilter] : []}
                onToggle={e => { e.stopPropagation(); setOpenFilter(p => p === 'level' ? null : 'level') }}
                onSelect={vals => { pickLevel(vals[0] ?? ''); setOpenFilter(null) }}
                onClear={() => { setLevelFilter(''); setOpenFilter(null) }}
                onClose={() => setOpenFilter(null)}
              /><th>Faculty → Campus</th><th>Accreditation Date</th><th>No IA</th></tr></thead>
              <tbody>
                {(isLoading || searchPending)
                  ? <TableLoadingState colSpan={999} />
                  : isError && !approvalsData
                  ? <TableErrorState colSpan={999} title="Couldn't load pending programmes" error={readableError(error) ? error : undefined} onRetry={() => { void refetch() }} />
                  : filteredRows.length === 0
                    ? <EmptyState colSpan={999} hasFilters={!!search || !!levelFilter || !!groupFilter} onClearFilters={() => { setSearch(''); setLevelFilter(''); setGroupFilter('') }} />
                    : null}
                {!(isLoading || searchPending) && pageItems.map(r => (
                  <tr key={r.programGuid}>
                    <td>
                      <ActionMenu>
                        <button className="btn btn-neu btn-sm" onClick={() => openViewModal(r.programGuid)}><i className="lni lni-eye"></i> View</button>
                        {permissions.approve && <button className="btn btn-neu btn-sm" style={{ color: 'var(--green, #10b981)' }} onClick={() => setApproveTarget({ programGuid: r.programGuid, progName: r.progName })}><i className="lni lni-checkmark"></i> Approve</button>}
                        {permissions.delete && <button className="btn btn-neu btn-sm" style={{ color: 'var(--danger, #ef4444)' }} onClick={() => setDeleteTarget({ programGuid: r.programGuid, progName: r.progName })}><i className="lni lni-trash-can"></i> Delete</button>}
                      </ActionMenu>
                    </td>
                    <td className="font-mono text-[var(--fs-xs)] text-b700">{r.progCode}</td>
                    <td><strong>{r.progName}</strong></td>
                    <td>{r.group}</td>
                    <td>{r.level}</td>
                    <td>{r.faculty}</td>
                    <td>{r.accredDate}</td>
                    <td>
                      {r.noIA === 'Yes'
                        ? <span className="badge badge-amber"><i className="lni lni-checkmark"></i> No Internal Assessment</span>
                        : <span className="badge badge-grey">No</span>
                      }
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollTable>
          <Pagination page={page} totalPages={totalPages} totalCount={totalCount} itemLabel="programmes" onPageChange={setPage} />
        </div>
      </div>

      <ViewProgrammeModal
        isOpen={openModals.has('view-prog-modal')}
        onClose={() => closeModal('view-prog-modal')}
        showToast={showToast}
        programGuid={viewingProgramGuid}
      />

      {outcome?.ok && (
        <SuccessPopupModal title={outcome.title} subtitle={outcome.subtitle} onClose={() => setOutcome(null)} />
      )}
      {outcome && !outcome.ok && (
        <div className="modal-overlay open" style={{ zIndex: 680 }}>
          <div className="modal" style={{ maxWidth: 420 }} role="dialog" aria-modal="true">
            <FailurePopup title={outcome.title} subtitle={outcome.subtitle} onClose={() => setOutcome(null)} />
          </div>
        </div>
      )}
      <Toast toast={toast} />

      {approveTarget && (
        <div className="perm-delete-overlay" style={{ position: 'fixed', zIndex: 500 }}>
          <div className="perm-delete-card tab-panel-in" role="dialog" aria-modal="true">
            <div className="perm-delete-icon" style={{ background: 'var(--green-bg)', borderColor: 'var(--green-bd)', color: 'var(--green)' }}><i className="lni lni-checkmark"></i></div>
            <div className="perm-delete-title">Approve {approveTarget.progName}?</div>
            <div className="perm-delete-sub">
              This programme will be marked as approved and removed from the pending list.
            </div>
            <div className="perm-delete-actions">
              <button className="btn btn-neu" disabled={updateProgramApproval.isPending} onClick={() => setApproveTarget(null)}>Cancel</button>
              <button className="btn btn-success" disabled={updateProgramApproval.isPending} onClick={confirmApproveProgram}>
                <i className="lni lni-checkmark"></i> {updateProgramApproval.isPending ? 'Approving…' : 'Approve'}
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="perm-delete-overlay" style={{ position: 'fixed', zIndex: 500 }}>
          <div className="perm-delete-card tab-panel-in" onClick={e => e.stopPropagation()}>
            <div className="perm-delete-icon"><i className="lni lni-trash-can"></i></div>
            <div className="perm-delete-title">Delete {deleteTarget.progName}?</div>
            <div className="perm-delete-sub">
              This will permanently delete this programme version and all its course units and fee structures. This can&apos;t be undone.
            </div>
            <div className="perm-delete-actions">
              <button className="btn btn-neu" onClick={() => setDeleteTarget(null)}>Cancel</button>
              <button className="btn btn-danger" disabled={deleteProgramMasterComplete.isPending} onClick={confirmDeleteProgram}>
                <i className="lni lni-trash-can"></i> {deleteProgramMasterComplete.isPending ? 'Deleting…' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
