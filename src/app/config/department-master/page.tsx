'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { ScrollTable } from '@/components/ScrollTable'
import { ActionMenu } from '@/components/ActionMenu'
import { TableSearch } from '@/components/TableSearch'
import { Toast } from '@/components/Toast'
import { EmptyState } from '@/components/EmptyState'
import { TableLoadingState } from '@/components/TableLoadingState'
import { Pagination } from '@/components/Pagination'
import { useServerTable } from '@/hooks/useServerTable'
import { DepartmentFormModal } from '@/components/modals/config/DepartmentFormModal'
import { ViewDepartmentModal } from '@/components/modals/config/ViewDepartmentModal'
import { PageHelpButton } from '@/components/HelpPanel'
import { DEPARTMENTS_KEY, useCreateDepartment, useUpdateDepartment, useDeleteDepartment, Department } from '@/hooks/config/useDepartments'
import { getDepartmentsPaged } from '@/lib/api/academic/department'
import { usePagePermissions } from '@/hooks/users/usePagePermissions'

const PAGE_SIZE = 10
// Don't narrow the table (or open the search dropdown) until the user's
// typed at least this many characters — same convention as the other
// master pages' search boxes.
const MIN_SEARCH_CHARS = 2

function StatusBadge({ status }: { status: string }) {
  if (status === 'Active') return <span className="badge-green">{status}</span>
  return <span className="badge-grey">{status}</span>
}

export default function Page() {
  const router = useRouter()
  const permissions = usePagePermissions()
  const [openModals, setOpenModals] = useState<Set<string>>(new Set())
  const [toast, setToast]           = useState<{ msg: string; type: string } | null>(null)
  const [editingDepartment, setEditingDepartment] = useState<Department | null>(null)
  const [viewingDepartment, setViewingDepartment] = useState<Department | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Department | null>(null)

  // One page at a time from the server (?page=&pageSize=&search=; search
  // matches name and short code), so it narrows the whole list.
  const table = useServerTable({ queryKey: DEPARTMENTS_KEY, fetchPage: getDepartmentsPaged, pageSize: PAGE_SIZE, minSearch: MIN_SEARCH_CHARS })
  const { items: rows, search, setSearch, page, setPage, totalPages, totalCount } = table
  const isLoading = table.isLoading || table.searchPending
  const createDepartment = useCreateDepartment()
  const updateDepartment = useUpdateDepartment()
  const deleteDepartment = useDeleteDepartment()

  function nav(id: string) { router.push('/config/' + id) }
  function openModal(id: string)  { setOpenModals(prev => new Set(prev).add(id)) }
  function closeModal(id: string) { setOpenModals(prev => { const s = new Set(prev); s.delete(id); return s }) }
  function showToast(msg: string, type = '') { setToast({ msg, type }); setTimeout(() => setToast(null), 3500) }

  function openEditModal(department: Department) {
    setEditingDepartment(department)
    openModal('edit-dept-modal')
  }

  function openViewModal(department: Department) {
    setViewingDepartment(department)
    openModal('view-dept-modal')
    setSearch('')
  }

  function confirmDeleteDepartment() {
    if (!deleteTarget) return
    deleteDepartment.mutate(String(deleteTarget.intDept), {
      onSuccess: () => { setDeleteTarget(null); showToast('Department deleted successfully', 'success') },
      onError: (error: Error) => showToast(error.message || 'Failed to delete department', 'error'),
    })
  }

  // Search-box preview: the first of the server's matches.
  const searchMatches = search.trim().length >= MIN_SEARCH_CHARS && !table.searchPending ? rows.slice(0, 8) : []
  const pageItems = table.searchPending ? [] : rows

  return (
    <>
      <div className="page active">
        <div className="pg-hdr">
          <div>
            <div className="pg-title">Department Master</div>
            <div className="pg-sub">Manage academic departments and their faculty assignments</div>
          </div>
          <div className="flex items-center gap-[10px] flex-wrap">
            <PageHelpButton />
            {permissions.add && (
              <button className="btn btn-primary" onClick={() => openModal('new-dept-modal')}>
                <i className="lni lni-plus"></i> Add Department
              </button>
            )}
          </div>
        </div>
        <div className="card">
          <div className="card-hdr">
            <div className="card-title"><span className="ctitle-icon"><i className="lni lni-apartment"></i></span> Departments</div>
            <div className="flex gap-2">
              <TableSearch
                className="w-56"
                placeholder="Search by code or name…"
                value={search}
                onChange={setSearch}
                results={searchMatches.map(r => ({ id: String(r.intDept), primary: r.shortCode, secondary: r.deptName }))}
                minChars={MIN_SEARCH_CHARS}
                loading={table.searchPending}
                onSelect={(res) => { const row = rows.find(x => String(x.intDept) === res.id); if (row) openViewModal(row) }}
              />
            </div>
          </div>
          <ScrollTable>
            <table>
              {/* Previous header (pre GET /api/v1/users/departments integration) — kept for reference.
              <thead>
                <tr>
                  <th style={{ width: 48 }}></th>
                  <th>Short Code</th>
                  <th>Department Name</th>
                  {fth('Faculty', 'faculty', ['Faculty of Computing', 'Faculty of Business', 'Faculty of Engineering', 'Faculty of Health Sciences'])}
                  {fth('Status', 'status', ['Active', 'Inactive'])}
                </tr>
              </thead>
              */}
              <thead>
                <tr>
                  <th style={{ width: 48 }}></th>
                  <th>Short Code</th>
                  <th>Department Name</th>
                </tr>
              </thead>
              <tbody>
                {isLoading
                  ? <TableLoadingState colSpan={999} />
                  : pageItems.length === 0
                    ? <EmptyState colSpan={999} hasFilters={!!table.term} onClearFilters={() => setSearch('')} />
                    : null}
                {/* Previous row markup (pre GET /api/v1/users/departments integration) — kept for reference.
                {filteredRows.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <ActionMenu>
                        <button className="btn btn-neu btn-sm" onClick={() => openEditModal(r)}>
                          <i className="lni lni-pencil"></i> Edit
                        </button>
                      </ActionMenu>
                    </td>
                    <td className="font-mono font-bold">{r.shortCode}</td>
                    <td><strong>{r.deptName}</strong></td>
                    <td>{r.faculty}</td>
                    <td><StatusBadge status={r.status} /></td>
                  </tr>
                ))}
                */}
                {pageItems.map((r) => (
                  <tr key={r.intDept}>
                    <td>
                      {(true) && (
                        <ActionMenu>
                          <button className="btn btn-neu btn-sm" onClick={() => openViewModal(r)}><i className="lni lni-eye"></i> View</button>
                          {permissions.edit && <button className="btn btn-neu btn-sm" onClick={() => openEditModal(r)}>
                            <i className="lni lni-pencil"></i> Edit
                          </button>}
                          {permissions.delete && <button className="btn btn-neu btn-sm" onClick={() => setDeleteTarget(r)}>
                            <i className="lni lni-trash-can"></i> Delete
                          </button>}
                        </ActionMenu>
                      )}
                    </td>
                    <td className="font-mono font-bold">{r.shortCode}</td>
                    <td><strong>{r.deptName}</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollTable>
          <Pagination page={page} totalPages={totalPages} totalCount={totalCount} itemLabel="departments" onPageChange={setPage} />
        </div>
      </div>
      <DepartmentFormModal
        mode="new"
        isOpen={openModals.has('new-dept-modal')}
        onClose={() => closeModal('new-dept-modal')}
        showToast={showToast}
        department={null}
        createDepartment={createDepartment}
        updateDepartment={updateDepartment}
      />
      <DepartmentFormModal
        mode="edit"
        isOpen={openModals.has('edit-dept-modal')}
        onClose={() => closeModal('edit-dept-modal')}
        showToast={showToast}
        department={editingDepartment}
        createDepartment={createDepartment}
        updateDepartment={updateDepartment}
      />
      <ViewDepartmentModal
        isOpen={openModals.has('view-dept-modal')}
        onClose={() => closeModal('view-dept-modal')}
        showToast={showToast}
        department={viewingDepartment}
        canEdit={Boolean(permissions.edit)}
        onEdit={() => {
          closeModal('view-dept-modal')
          openEditModal(viewingDepartment!)
        }}
      />
      <Toast toast={toast} />

      {deleteTarget && (
        <div className="perm-delete-overlay" style={{ position: 'fixed', zIndex: 500 }}>
          <div className="perm-delete-card tab-panel-in" onClick={e => e.stopPropagation()}>
            <div className="perm-delete-icon"><i className="lni lni-trash-can"></i></div>
            <div className="perm-delete-title">Delete {deleteTarget.deptName}?</div>
            <div className="perm-delete-sub">
              This will permanently delete this department. This can&apos;t be undone.
            </div>
            <div className="perm-delete-actions">
              <button className="btn btn-neu" onClick={() => setDeleteTarget(null)}>Cancel</button>
              <button className="btn btn-danger" disabled={deleteDepartment.isPending} onClick={confirmDeleteDepartment}>
                <i className="lni lni-trash-can"></i> {deleteDepartment.isPending ? 'Deleting…' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
