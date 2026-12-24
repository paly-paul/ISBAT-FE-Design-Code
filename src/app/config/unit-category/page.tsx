'use client'
import { useState } from 'react'
import { ScrollTable } from '@/components/ScrollTable'
import { ActionMenu } from '@/components/ActionMenu'
import { TableSearch } from '@/components/TableSearch'
import { Toast } from '@/components/Toast'
import { EmptyState } from '@/components/EmptyState'
import { TableLoadingState } from '@/components/TableLoadingState'
import { Pagination } from '@/components/Pagination'
import { useServerTable } from '@/hooks/useServerTable'
import { getUnitCategoriesPaged } from '@/lib/api/academic/unitCategory'
import { UnitCategoryFormModal } from '@/components/modals/config/UnitCategoryFormModal'
import { ViewUnitCategoryModal } from '@/components/modals/config/ViewUnitCategoryModal'
import { PageHelpButton } from '@/components/HelpPanel'
import { UNIT_CATEGORIES_KEY, useCreateUnitCategory, useUpdateUnitCategory, useDeleteUnitCategory, UnitCategory } from '@/hooks/config/useUnitCategories'
import { usePagePermissions } from '@/hooks/users/usePagePermissions'

const PAGE_SIZE = 10
// Don't narrow the table (or open the search dropdown) until the user's
// typed at least this many characters — same convention as the other
// master pages' search boxes.
const MIN_SEARCH_CHARS = 2

export default function Page() {
  const permissions = usePagePermissions()
  const [openModals, setOpenModals] = useState<Set<string>>(new Set())
  const [toast, setToast]           = useState<{ msg: string; type: string } | null>(null)
  const [editingUnitCatGuid, setEditingUnitCatGuid] = useState<string | null>(null)
  const [viewingUnitCatGuid, setViewingUnitCatGuid] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<UnitCategory | null>(null)

  // One page at a time from the server (?page=&pageSize=&search=), so the
  // search box narrows the whole list, not just the rows on screen.
  const table = useServerTable({ queryKey: UNIT_CATEGORIES_KEY, fetchPage: getUnitCategoriesPaged, pageSize: PAGE_SIZE, minSearch: MIN_SEARCH_CHARS })
  const { items: rows, search, setSearch, page, setPage, totalPages, totalCount } = table
  const isLoading = table.isLoading || table.searchPending
  const createUnitCategory = useCreateUnitCategory()
  const updateUnitCategory = useUpdateUnitCategory()
  const deleteUnitCategory = useDeleteUnitCategory()

  // Search-box preview: the first of the server's matches.
  const searchMatches = search.trim().length >= MIN_SEARCH_CHARS && !table.searchPending ? rows.slice(0, 8) : []
  const pageItems = table.searchPending ? [] : rows

  function openModal(id: string)  { setOpenModals(prev => new Set(prev).add(id)) }
  function closeModal(id: string) { setOpenModals(prev => { const s = new Set(prev); s.delete(id); return s }) }
  function showToast(msg: string, type = '') { setToast({ msg, type }); setTimeout(() => setToast(null), 3500) }

  function openEditModal(guid: string) {
    setEditingUnitCatGuid(guid)
    openModal('edit-unit-category-modal')
  }

  function openViewModal(guid: string) {
    setViewingUnitCatGuid(guid)
    openModal('view-unit-category-modal')
    setSearch('')
  }

  function confirmDeleteUnitCategory() {
    if (!deleteTarget) return
    deleteUnitCategory.mutate(deleteTarget.unitCatGuid, {
      onSuccess: () => { setDeleteTarget(null); showToast('Unit category deleted successfully', 'success') },
      onError: (error: Error) => showToast(error.message || 'Failed to delete unit category', 'error'),
    })
  }

  return (
    <>
      <div className="page active">
        <div className="pg-hdr">
          <div>
            <div className="pg-title">Unit Category Master</div>
            <div className="pg-sub">Manage the unit categories used when allocating course units to a programme</div>
          </div>
          <div className="flex items-center gap-[10px] flex-wrap">
            <PageHelpButton />
            {permissions.add && (
              <button className="btn btn-primary" onClick={() => openModal('new-unit-category-modal')}>
                <i className="lni lni-plus"></i> Add Unit Category
              </button>
            )}
          </div>
        </div>
        <div className="card">
          <div className="card-hdr">
            <div className="card-title"><span className="ctitle-icon"><i className="lni lni-tag"></i></span> Unit Categories</div>
            <div className="flex gap-2">
              <TableSearch
                className="w-56"
                placeholder="Search by code or name…"
                value={search}
                onChange={setSearch}
                results={searchMatches.map(r => ({ id: r.unitCatGuid, primary: r.unitCatName }))}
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
                  <th>Unit Category Name</th>
                </tr>
              </thead>
              <tbody>
                {isLoading
                  ? <TableLoadingState colSpan={999} />
                  : pageItems.length === 0
                    ? <EmptyState colSpan={999} hasFilters={false} onClearFilters={() => {}} />
                    : null}
                {pageItems.map((r) => (
                  <tr key={r.unitCatGuid}>
                    <td>
                      {(true) && (
                        <ActionMenu>
                          <button className="btn btn-neu btn-sm" onClick={() => openViewModal(r.unitCatGuid)}><i className="lni lni-eye"></i> View</button>
                          {permissions.edit && <button className="btn btn-neu btn-sm" onClick={() => openEditModal(r.unitCatGuid)}>
                            <i className="lni lni-pencil"></i> Edit
                          </button>}
                          {permissions.delete && <button className="btn btn-neu btn-sm" onClick={() => setDeleteTarget(r)}>
                            <i className="lni lni-trash-can"></i> Delete
                          </button>}
                        </ActionMenu>
                      )}
                    </td>
                    <td><strong>{r.unitCatName}</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollTable>
          <Pagination page={page} totalPages={totalPages} totalCount={totalCount} itemLabel="unit categories" onPageChange={setPage} />
        </div>
      </div>
      <UnitCategoryFormModal
        mode="new"
        isOpen={openModals.has('new-unit-category-modal')}
        onClose={() => closeModal('new-unit-category-modal')}
        showToast={showToast}
        unitCatGuid={null}
        createUnitCategory={createUnitCategory}
        updateUnitCategory={updateUnitCategory}
      />
      <UnitCategoryFormModal
        mode="edit"
        isOpen={openModals.has('edit-unit-category-modal')}
        onClose={() => closeModal('edit-unit-category-modal')}
        showToast={showToast}
        unitCatGuid={editingUnitCatGuid}
        createUnitCategory={createUnitCategory}
        updateUnitCategory={updateUnitCategory}
      />
      <ViewUnitCategoryModal
        isOpen={openModals.has('view-unit-category-modal')}
        onClose={() => closeModal('view-unit-category-modal')}
        showToast={showToast}
        unitCatGuid={viewingUnitCatGuid}
        canEdit={Boolean(permissions.edit)}
        onEdit={() => {
          closeModal('view-unit-category-modal')
          openEditModal(viewingUnitCatGuid!)
        }}
      />
      <Toast toast={toast} />

      {deleteTarget && (
        <div className="perm-delete-overlay" style={{ position: 'fixed', zIndex: 500 }}>
          <div className="perm-delete-card tab-panel-in" onClick={e => e.stopPropagation()}>
            <div className="perm-delete-icon"><i className="lni lni-trash-can"></i></div>
            <div className="perm-delete-title">Delete {deleteTarget.unitCatName}?</div>
            <div className="perm-delete-sub">
              This will permanently delete this unit category. This can&apos;t be undone.
            </div>
            <div className="perm-delete-actions">
              <button className="btn btn-neu" onClick={() => setDeleteTarget(null)}>Cancel</button>
              <button className="btn btn-danger" disabled={deleteUnitCategory.isPending} onClick={confirmDeleteUnitCategory}>
                <i className="lni lni-trash-can"></i> {deleteUnitCategory.isPending ? 'Deleting…' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
