'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { ScrollTable } from '@/components/ScrollTable'
import { ActionMenu } from '@/components/ActionMenu'
import { TableSearch } from '@/components/TableSearch'
import { SearchSelect } from '@/components/SearchSelect'
import { Toast } from '@/components/Toast'
import { EmptyState } from '@/components/EmptyState'
import { TableLoadingState } from '@/components/TableLoadingState'
import { Pagination } from '@/components/Pagination'
import { useServerTable } from '@/hooks/useServerTable'
import { getStreamsPaged } from '@/lib/api/academic/stream'
import { StreamFormModal } from '@/components/modals/config/StreamFormModal'
import { ViewStreamModal } from '@/components/modals/config/ViewStreamModal'
import { PageHelpButton } from '@/components/HelpPanel'
import { STREAMS_KEY, useCreateStream, useUpdateStream, useDeleteStream, Stream } from '@/hooks/config/useStreams'
import { useProgramDropdown } from '@/hooks/academic/useProgramMaster'
import { useSemestersForProgram } from '@/hooks/academic/useSemesters'
import { usePagePermissions } from '@/hooks/users/usePagePermissions'

const PAGE_SIZE = 10
// Don't narrow the table (or open the search dropdown) until the user's
// typed at least this many characters — same convention as the other
// master pages' search boxes.
const MIN_SEARCH_CHARS = 2

export default function Page() {
  const router = useRouter()
  const permissions = usePagePermissions()
  const [openModals, setOpenModals] = useState<Set<string>>(new Set())
  const [toast, setToast]           = useState<{ msg: string; type: string } | null>(null)
  const [editingStreamGuid, setEditingStreamGuid] = useState<string | null>(null)
  const [viewingStreamGuid, setViewingStreamGuid] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Stream | null>(null)

  // Programme / Semester filters (?programGuid=&semesterGuid=). A semester
  // belongs to a programme, so it needs one picked first.
  const [programGuid, setProgramGuid] = useState('')
  const [semesterGuid, setSemesterGuid] = useState('')
  const { data: programs = [], isLoading: programsLoading } = useProgramDropdown()
  const { data: semesters = [], isLoading: semestersLoading } = useSemestersForProgram(programGuid || null, true)

  // One page at a time from the server, so the search box and the filters
  // narrow the whole list, not just the rows on screen.
  const table = useServerTable({
    queryKey: [...STREAMS_KEY, 'list', programGuid, semesterGuid],
    fetchPage: (p, size, term) => getStreamsPaged(p, size, term, { programGuid, semesterGuid }),
    pageSize: PAGE_SIZE,
    minSearch: MIN_SEARCH_CHARS,
  })
  const { items: rows, search, setSearch, page, setPage, totalPages, totalCount } = table
  const isLoading = table.isLoading || table.searchPending
  const createStream = useCreateStream()
  const updateStream = useUpdateStream()
  const deleteStream = useDeleteStream()

  // Search-box preview: the first of the server's matches.
  const searchMatches = search.trim().length >= MIN_SEARCH_CHARS && !table.searchPending ? rows.slice(0, 8) : []
  const pageItems = table.searchPending ? [] : rows

  function changeProgram(guid: string) { setProgramGuid(guid); setSemesterGuid(''); setPage(1) }
  function changeSemester(guid: string) { setSemesterGuid(guid); setPage(1) }
  function clearFilters() { setSearch(''); changeProgram('') }

  function nav(id: string) { router.push('/config/' + id) }
  function openModal(id: string)  { setOpenModals(prev => new Set(prev).add(id)) }
  function closeModal(id: string) { setOpenModals(prev => { const s = new Set(prev); s.delete(id); return s }) }
  function showToast(msg: string, type = '') { setToast({ msg, type }); setTimeout(() => setToast(null), 3500) }

  function openEditModal(guid: string) {
    setEditingStreamGuid(guid)
    openModal('edit-stream-modal')
  }

  function openViewModal(guid: string) {
    setViewingStreamGuid(guid)
    openModal('view-stream-modal')
    setSearch('')
  }

  function confirmDeleteStream() {
    if (!deleteTarget) return
    deleteStream.mutate(deleteTarget.streamGuid, {
      onSuccess: () => { setDeleteTarget(null); showToast('Stream deleted successfully', 'success') },
      onError: (error: Error) => showToast(error.message || 'Failed to delete stream', 'error'),
    })
  }

  return (
    <>
      <div className="page active">
        <div className="pg-hdr">
          <div>
            <div className="pg-title">Specialization Master</div>
            <div className="pg-sub">Manage academic specialization streams</div>
          </div>
          <div className="flex items-center gap-[10px] flex-wrap">
            <PageHelpButton />
            {permissions.add && (
              <button className="btn btn-primary" onClick={() => openModal('new-stream-modal')}>
                <i className="lni lni-plus"></i> Add Stream
              </button>
            )}
          </div>
        </div>
        <div className="card">
          <div className="card-hdr">
            <div className="card-title"><span className="ctitle-icon"><i className="lni lni-certificate"></i></span> Specialization Streams</div>
            <div className="flex gap-2 flex-wrap">
              <SearchSelect
                className="w-56"
                placeholder="All programmes"
                options={programs.map(p => ({ value: p.programGuid, label: p.programName }))}
                value={programGuid}
                onChange={changeProgram}
                isLoading={programsLoading}
              />
              <SearchSelect
                className="w-48"
                placeholder="All semesters"
                options={semesters.map(s => ({ value: s.semesterGuid, label: s.semName }))}
                value={semesterGuid}
                onChange={changeSemester}
                disabled={!programGuid}
                isLoading={semestersLoading}
              />
              <TableSearch
                className="w-56"
                placeholder="Search by code or name…"
                value={search}
                onChange={setSearch}
                results={searchMatches.map(r => ({ id: r.streamGuid, primary: r.streamCode, secondary: r.streamName }))}
                minChars={MIN_SEARCH_CHARS}
                loading={table.searchPending}
                onSelect={(r) => openViewModal(r.id)}
              />
            </div>
          </div>
          <ScrollTable>
            <table>
              <thead>
                <tr>
                  <th style={{ width: 48 }}></th>
                  <th>Stream Code</th>
                  <th>Stream Name</th>
                </tr>
              </thead>
              <tbody>
                {isLoading
                  ? <TableLoadingState colSpan={999} />
                  : pageItems.length === 0
                    ? <EmptyState colSpan={999} hasFilters={!!table.term || !!programGuid} onClearFilters={clearFilters} />
                    : null}
                {pageItems.map((r) => (
                  <tr key={r.streamGuid}>
                    <td>
                      {(true) && (
                        <ActionMenu>
                          <button className="btn btn-neu btn-sm" onClick={() => openViewModal(r.streamGuid)}><i className="lni lni-eye"></i> View</button>
                          {permissions.edit && <button className="btn btn-neu btn-sm" onClick={() => openEditModal(r.streamGuid)}>
                            <i className="lni lni-pencil"></i> Edit
                          </button>}
                          {permissions.delete && <button className="btn btn-neu btn-sm" onClick={() => setDeleteTarget(r)}>
                            <i className="lni lni-trash-can"></i> Delete
                          </button>}
                        </ActionMenu>
                      )}
                    </td>
                    <td className="font-mono font-bold">{r.streamCode}</td>
                    <td><strong>{r.streamName}</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollTable>
          <Pagination page={page} totalPages={totalPages} totalCount={totalCount} itemLabel="specializations" onPageChange={setPage} />
        </div>
      </div>
      <StreamFormModal
        mode="new"
        isOpen={openModals.has('new-stream-modal')}
        onClose={() => closeModal('new-stream-modal')}
        showToast={showToast}
        streamGuid={null}
        createStream={createStream}
        updateStream={updateStream}
      />
      <StreamFormModal
        mode="edit"
        isOpen={openModals.has('edit-stream-modal')}
        onClose={() => closeModal('edit-stream-modal')}
        showToast={showToast}
        streamGuid={editingStreamGuid}
        createStream={createStream}
        updateStream={updateStream}
      />
      <ViewStreamModal
        isOpen={openModals.has('view-stream-modal')}
        onClose={() => closeModal('view-stream-modal')}
        showToast={showToast}
        streamGuid={viewingStreamGuid}
        canEdit={Boolean(permissions.edit)}
        onEdit={() => {
          closeModal('view-stream-modal')
          openEditModal(viewingStreamGuid!)
        }}
      />
      <Toast toast={toast} />

      {deleteTarget && (
        <div className="perm-delete-overlay" style={{ position: 'fixed', zIndex: 500 }}>
          <div className="perm-delete-card tab-panel-in" onClick={e => e.stopPropagation()}>
            <div className="perm-delete-icon"><i className="lni lni-trash-can"></i></div>
            <div className="perm-delete-title">Delete {deleteTarget.streamName}?</div>
            <div className="perm-delete-sub">
              This will permanently delete this stream. This can&apos;t be undone.
            </div>
            <div className="perm-delete-actions">
              <button className="btn btn-neu" onClick={() => setDeleteTarget(null)}>Cancel</button>
              <button className="btn btn-danger" disabled={deleteStream.isPending} onClick={confirmDeleteStream}>
                <i className="lni lni-trash-can"></i> {deleteStream.isPending ? 'Deleting…' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
