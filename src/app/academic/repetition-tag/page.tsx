'use client'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ScrollTable } from '@/components/ScrollTable'
import { ActionMenu } from '@/components/ActionMenu'
import { TableSearch } from '@/components/TableSearch'
import { RepTagFormModal } from '@/components/modals/academic/RepTagFormModal'
import { ViewRepTagModal } from '@/components/modals/academic/ViewRepTagModal'
import { Toast } from '@/components/Toast'
import { PageHelpButton } from '@/components/HelpPanel'
import { GuidColumnFilter } from '@/components/GuidColumnFilter'
import { EmptyState, TableErrorState } from '@/components/EmptyState'
import { TableLoadingState } from '@/components/TableLoadingState'
import { Pagination } from '@/components/Pagination'
import { useRepetitionTagsPaged, useCreateRepetitionTag, useUpdateRepetitionTag, useDeleteRepetitionTag, RepetitionTag } from '@/hooks/academic/useRepetitionTags'
import { useProgramLevelsDropdown } from '@/hooks/academic/useProgramLevels'
import { usePagePermissions } from '@/hooks/users/usePagePermissions'
import { AuthError } from '@/lib/api/client'
import { readableError } from '@/lib/loadError'

const PAGE_SIZE = 10
// Don't narrow the table (or open the search dropdown) until the user's
// typed at least this many characters — same convention as Intake Master /
// Skill Master / Batch Management's search boxes.
const MIN_SEARCH_CHARS = 2

export default function Page() {
  const router = useRouter()
  const permissions = usePagePermissions()
  const [openModals, setOpenModals] = useState<Set<string>>(new Set())
  const [toast, setToast] = useState<{ msg: string; type: string } | null>(null)
  // Programme Level column filter: programLevelGuids, applied server-side.
  const [levelGuids, setLevelGuids] = useState<string[]>([])
  const [levelFilterOpen, setLevelFilterOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [editingRepTagGuid, setEditingRepTagGuid] = useState<string | null>(null)
  const [viewingRepTagGuid, setViewingRepTagGuid] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<RepetitionTag | null>(null)

  function nav(id: string) { router.push('/academic/' + id) }
  function openModal(id: string) { setOpenModals(prev => new Set(prev).add(id)) }
  function closeModal(id: string) { setOpenModals(prev => { const s = new Set(prev); s.delete(id); return s }) }
  function showToast(msg: string, type = '') { setToast({ msg, type }); setTimeout(() => setToast(null), 3500) }

  function openEditModal(guid: string) {
    setEditingRepTagGuid(guid)
    openModal('edit-rep-tag-modal')
  }

  function openViewModal(guid: string) {
    setViewingRepTagGuid(guid)
    openModal('view-rep-tag-modal')
    setSearch('')
  }

  function confirmDeleteRepetitionTag() {
    if (!deleteTarget) return
    deleteRepetitionTag.mutate(deleteTarget.courseUnitRepetitionGuid, {
      onSuccess: () => { setDeleteTarget(null); showToast('Repetition tag deleted successfully', 'success') },
      onError: (error: Error) => {
        // delete-course-unit-repetition.md: tag_in_use while any course unit
        // still points at this tag — say how to free it up.
        if (error instanceof AuthError && error.code === 'tag_in_use') {
          setDeleteTarget(null)
          showToast(`"${deleteTarget.tagCode}" is still used by one or more course units. Change or clear their repetition tag in Course Units, then delete it.`, 'error')
          return
        }
        showToast(error.message || 'Failed to delete repetition tag', 'error')
      },
    })
  }

  // Previous hardcoded rows (pre GET /api/v1/academic/course-unit-repetitions
  // integration) — kept here for reference until the backend fields are
  // fully confirmed.
  // const rows = [
  //   { code: 'RT-CU-001', description: 'Standard repeat for failed course units',       level: "Bachelor's Degree"    },
  //   { code: 'RT-CU-002', description: 'Supplementary exam carry-forward repeat',        level: 'Diploma'              },
  //   { code: 'RT-CU-003', description: 'Medical or special consideration repeat',        level: "Master's Degree"      },
  //   { code: 'RT-CU-004', description: 'Retake after academic probation',                level: "Bachelor's Degree"    },
  //   { code: 'RT-CU-005', description: 'Credit exemption repeat for lateral entrants',   level: 'Postgraduate Diploma' },
  // ]

  // Real server-side pagination (2026-09-09) — only PAGE_SIZE rows are ever
  // requested for the page on screen (see useRepetitionTagsPaged). Search and
  // the Programme Level filter (repeated ?programLevelGuids=) are both
  // applied by the server, so they cover every tag, not just the current
  // page — one paged request however many levels are picked.
  const [page, setPage] = useState(1)
  const searchTrimmed = search.trim()
  // Only actually queried once the term clears MIN_SEARCH_CHARS, same gate
  // TableSearch's own dropdown uses, so a 1-character keystroke doesn't fire
  // a request.
  // It waits for the typing to stop (as on Course Units), then goes to page 1.
  const [activeSearch, setActiveSearch] = useState('')
  useEffect(() => {
    const next = searchTrimmed.length >= MIN_SEARCH_CHARS ? searchTrimmed : ''
    const apply = () => { setActiveSearch(next); setPage(1) }
    if (!next) { apply(); return }
    const t = setTimeout(apply, 400)
    return () => clearTimeout(t)
  }, [searchTrimmed])
  const { data, isLoading, isFetching, isPlaceholderData, isError, error, refetch } = useRepetitionTagsPaged(page, PAGE_SIZE, activeSearch, levelGuids)
  const rows = data?.items ?? []
  const totalCount = data?.totalCount ?? 0
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE))
  // Deleting the last row of the last page leaves `page` past the end — step
  // back to the new last page instead of showing an empty table.
  useEffect(() => {
    if (data && !isPlaceholderData && page > totalPages) setPage(totalPages)
  }, [data, isPlaceholderData, page, totalPages])
  // A filter change keeps the old rows as placeholder data until the new
  // page arrives — show the loading row instead of the stale result.
  const searchPending = (searchTrimmed.length >= MIN_SEARCH_CHARS && (activeSearch !== searchTrimmed || isFetching)) || (isFetching && isPlaceholderData)

  // Filter options from GET /program-levels/dropdown, loaded once the filter opens.
  const { data: levels = [], isLoading: levelsLoading } = useProgramLevelsDropdown(levelFilterOpen || levelGuids.length > 0)
  const levelOptions = levels.map(l => ({ value: l.guid, label: l.name }))

  function applyLevels(vals: string[]) { setLevelGuids(vals); setPage(1); setLevelFilterOpen(false) }

  const createRepetitionTag = useCreateRepetitionTag()
  const updateRepetitionTag = useUpdateRepetitionTag()
  const deleteRepetitionTag = useDeleteRepetitionTag()

  const filteredRows = rows
  const pageItems = rows

  // Live preview shown in the search dropdown as the user types — rows are
  // already server-filtered by activeSearch, so this just previews up to 8
  // of what's already loaded (same convention as enquiry-list's own
  // searchMatches). Empty below MIN_SEARCH_CHARS, matching TableSearch's own
  // minChars gate on when the dropdown is even allowed to open.
  const searchMatches = searchTrimmed.length >= MIN_SEARCH_CHARS ? filteredRows.slice(0, 8) : []

  return (
    <>
      <div className="page active">
        <div className="pg-hdr">
          <div>
            <div className="pg-title">Course Units Repetition Tag</div>
            <div className="pg-sub">Define repetition tags for course units · Linked to programme levels</div>
          </div>
          <div className="flex items-center gap-[10px] flex-wrap">
            <PageHelpButton />
            {permissions.add && (
              <button className="btn btn-primary" onClick={() => openModal('new-rep-tag-modal')}>
                <i className="lni lni-plus"></i> Add Repetition Tag
              </button>
            )}
          </div>
        </div>
        <div className="card">
          <div className="card-hdr">
            <div className="card-title">
              <span className="ctitle-icon"><i className="lni lni-reload"></i></span>
              Repetition Tags
            </div>
            <TableSearch
              className="w-56"
              placeholder="Search by code or description…"
              value={search}
              onChange={setSearch}
              results={searchMatches.map(r => ({ id: r.courseUnitRepetitionGuid, primary: r.tagCode, secondary: r.tagName }))}
              loading={searchPending}
              minChars={MIN_SEARCH_CHARS}
              onSelect={(r) => openViewModal(r.id)}
            />
          </div>
          <ScrollTable filters={{ programLevelGuid: levelGuids }} onResetFilters={() => applyLevels([])}>
            <table>
              <thead>
                <tr>
                  <th style={{ width: 48 }}></th>
                  <th>Repetition Tag Code</th>
                  <th>Description</th>
                  <GuidColumnFilter
                    label="Programme Level"
                    options={levelOptions}
                    isLoading={levelsLoading}
                    isOpen={levelFilterOpen}
                    activeFilter={levelGuids}
                    onToggle={e => { e.stopPropagation(); setLevelFilterOpen(v => !v) }}
                    onSelect={applyLevels}
                    onClear={() => applyLevels([])}
                    onClose={() => setLevelFilterOpen(false)}
                  />
                </tr>
              </thead>
              <tbody>
                {(isLoading || searchPending)
                  ? <TableLoadingState colSpan={999} />
                  : isError && !data
                  ? <TableErrorState colSpan={999} title="Couldn't load repetition tags" error={readableError(error) ? error : undefined} onRetry={() => { void refetch() }} />
                  : filteredRows.length === 0
                    ? <EmptyState colSpan={999} hasFilters={!!search || levelGuids.length > 0} onClearFilters={() => { setSearch(''); applyLevels([]) }} />
                    : null}
                {!(isLoading || searchPending) && pageItems.map((r) => (
                  <tr key={r.courseUnitRepetitionGuid}>
                    <td>
                      <ActionMenu>
                        <button className="btn btn-neu btn-sm" onClick={() => openViewModal(r.courseUnitRepetitionGuid)}>
                          <i className="lni lni-eye"></i> View
                        </button>
                        {permissions.edit && (
                          <button className="btn btn-neu btn-sm" onClick={() => openEditModal(r.courseUnitRepetitionGuid)}>
                            <i className="lni lni-pencil"></i> Edit
                          </button>
                        )}
                        {permissions.delete && (
                          <button className="btn btn-neu btn-sm" onClick={() => setDeleteTarget(r)}>
                            <i className="lni lni-trash-can"></i> Delete
                          </button>
                        )}
                      </ActionMenu>
                    </td>
                    <td className="font-mono font-bold text-b700">{r.tagCode}</td>
                    <td>{r.tagName}</td>
                    <td><span className="badge badge-blue">{r.levelName}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollTable>
          <Pagination page={page} totalPages={totalPages} totalCount={totalCount} itemLabel="repetition tags" onPageChange={setPage} />
        </div>
      </div>
      <RepTagFormModal
        mode="new"
        isOpen={openModals.has('new-rep-tag-modal')}
        onClose={() => closeModal('new-rep-tag-modal')}
        showToast={showToast}
        courseUnitRepetitionGuid={null}
        createRepetitionTag={createRepetitionTag}
        updateRepetitionTag={updateRepetitionTag}
      />
      <RepTagFormModal
        mode="edit"
        isOpen={openModals.has('edit-rep-tag-modal')}
        onClose={() => closeModal('edit-rep-tag-modal')}
        showToast={showToast}
        courseUnitRepetitionGuid={editingRepTagGuid}
        createRepetitionTag={createRepetitionTag}
        updateRepetitionTag={updateRepetitionTag}
      />
      <ViewRepTagModal canEdit={permissions.edit} onEdit={() => { closeModal('view-rep-tag-modal'); openEditModal(viewingRepTagGuid || '') }}
        isOpen={openModals.has('view-rep-tag-modal')}
        onClose={() => closeModal('view-rep-tag-modal')}
        showToast={showToast}
        courseUnitRepetitionGuid={viewingRepTagGuid}
      />
      <Toast toast={toast} />

      {deleteTarget && (
        <div className="perm-delete-overlay" style={{ position: 'fixed', zIndex: 500 }}>
          <div className="perm-delete-card tab-panel-in" onClick={e => e.stopPropagation()}>
            <div className="perm-delete-icon"><i className="lni lni-trash-can"></i></div>
            <div className="perm-delete-title">Delete {deleteTarget.tagCode}?</div>
            <div className="perm-delete-sub">
              This will permanently delete this repetition tag. This can&apos;t be undone.
            </div>
            <div className="perm-delete-actions">
              <button className="btn btn-neu" onClick={() => setDeleteTarget(null)}>Cancel</button>
              <button className="btn btn-danger" disabled={deleteRepetitionTag.isPending} onClick={confirmDeleteRepetitionTag}>
                <i className="lni lni-trash-can"></i> {deleteRepetitionTag.isPending ? 'Deleting…' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
