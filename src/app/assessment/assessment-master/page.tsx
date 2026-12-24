'use client'
import { useState } from 'react'
import { SuccessPopupModal } from '@/components/modals/shared/SuccessPopup'
import { FailurePopupModal } from '@/components/modals/shared/FailurePopup'
import { ScrollTable } from '@/components/ScrollTable'
import { TableSearch } from '@/components/TableSearch'
import { ActionMenu } from '@/components/ActionMenu'
import { EmptyState } from '@/components/EmptyState'
import { TableLoadingState } from '@/components/TableLoadingState'
import { Pagination } from '@/components/Pagination'
import { useServerTable } from '@/hooks/useServerTable'
import { AssessmentTypeFormModal } from './_components/AssessmentTypeFormModal'
import { AssessmentTypeViewModal } from './_components/AssessmentTypeViewModal'
import { ASSESSMENT_TYPES_KEY, useDeleteAssessmentType } from '@/hooks/assessment/useAssessmentTypes'
import { getAssessmentTypes } from '@/lib/api/assessment/assessmentType'
import { usePagePermissions } from '@/hooks/users/usePagePermissions'
import { PageHelpButton } from '@/components/HelpPanel'

const PAGE_SIZE = 10

export default function AssessmentTypesPage() {
  const permissions = usePagePermissions()
  const [successPopup, setSuccessPopup] = useState<{ title: string; subtitle?: string } | null>(null)
  const [failurePopup, setFailurePopup] = useState<{ title: string; subtitle?: string } | null>(null)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingGuid, setEditingGuid] = useState<string | null>(null)
  const [isViewModalOpen, setIsViewModalOpen] = useState(false)
  const [viewingGuid, setViewingGuid] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<{ guid: string; name: string } | null>(null)

  const table = useServerTable({
    queryKey: ASSESSMENT_TYPES_KEY,
    fetchPage: getAssessmentTypes,
    pageSize: PAGE_SIZE,
    minSearch: 1,
  })
  const { items: rows, search, setSearch, term, page, setPage, totalPages, totalCount } = table
  const loading = table.isLoading || table.searchPending
  const pageItems = table.searchPending ? [] : rows
  const deleteMut = useDeleteAssessmentType()

  function handleAddNew() {
    setEditingGuid(null)
    setIsModalOpen(true)
  }

  function handleEdit(guid: string) {
    setEditingGuid(guid)
    setIsModalOpen(true)
  }

  function handleView(guid: string) {
    setViewingGuid(guid)
    setIsViewModalOpen(true)
  }

  function handleEditFromView() {
    if (!permissions.edit) return
    setIsViewModalOpen(false)
    setEditingGuid(viewingGuid)
    setIsModalOpen(true)
  }

  async function confirmDelete() {
    if (!deleteTarget) return
    try {
      await deleteMut.mutateAsync(deleteTarget.guid)
      setDeleteTarget(null)
      setSuccessPopup({ title: 'Assessment Type Deleted', subtitle: 'Assessment Type deleted successfully.' })
    } catch (err: any) {
      setDeleteTarget(null)
      setFailurePopup({ title: 'Delete Failed', subtitle: err.message || 'Failed to delete' })
    }
  }

  return (
    <div id="page-assessment-types">
      <div className="flex items-center justify-between mt-3 mb-6">
        <div>
          <h1 className="text-[20px] font-semibold text-g900 leading-tight">Fee Clearance Master</h1>
          <p className="text-[13.5px] text-g500 mt-0.5">Manage assessment categories and fee clearances</p>
        </div>
        <div className="flex items-center gap-3">
          {permissions.add && (
            <button className="btn btn-primary btn-sm flex items-center gap-1.5" onClick={handleAddNew}>
              <i className="lni lni-plus font-bold" /> Add Fee Clearance
            </button>
          )}
          <PageHelpButton />
        </div>
      </div>

      <div className="card pt-5 pb-5">
        <div className="px-6 mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-[15px] font-semibold text-g900">Fee Clearances</h2>
            <div className="text-[12.5px] text-g500">{totalCount} total active clearances</div>
          </div>
          <TableSearch
            className="w-full sm:w-64"
            placeholder="Search by code or name…"
            value={search}
            onChange={setSearch}
          />
        </div>
        
        <ScrollTable>
          <table>
            <thead>
              <tr>
                <th style={{ width: 48 }}></th>
                <th>Code</th>
                <th>Name</th>
                <th className="text-right">Fee Clearance</th>
                <th className="text-right">Actual Fee Clearance</th>
              </tr>
            </thead>
            <tbody>
              {loading
                ? <TableLoadingState colSpan={5} />
                : table.isError
                  ? (
                    <tr>
                      <td colSpan={5} className="text-center py-8">
                        <div className="text-sm font-semibold text-clr-red mb-1">Could not load assessment types.</div>
                        <button type="button" className="btn btn-neu btn-sm mt-2" onClick={() => table.refetch()}>
                          <i className="lni lni-reload" /> Retry
                        </button>
                      </td>
                    </tr>
                  )
                  : pageItems.length === 0
                    ? <EmptyState colSpan={5} hasFilters={!!term} onClearFilters={() => setSearch('')} />
                    : null}
              {pageItems.map(r => (
                <tr key={r.assessmentTypeGuid}>
                  <td>
                    <ActionMenu>
                      <button className="btn btn-neu btn-sm" onClick={() => handleView(r.assessmentTypeGuid)}>
                        <i className="lni lni-eye" /> View
                      </button>
                      {permissions.edit && (
                        <button className="btn btn-neu btn-sm" onClick={() => handleEdit(r.assessmentTypeGuid)}>
                          <i className="lni lni-pencil" /> Edit Fee
                        </button>
                      )}
                      {permissions.delete && (
                        <button className="btn btn-neu btn-sm text-clr-red" onClick={() => setDeleteTarget({ guid: r.assessmentTypeGuid, name: r.assessmentName || '' })}>
                          <i className="lni lni-trash-can" /> Delete
                        </button>
                      )}
                    </ActionMenu>
                  </td>
                  <td className="font-mono text-sm">{r.assessmentCode}</td>
                  <td className="font-medium">{r.assessmentName}</td>
                  <td className="text-right font-mono">
                    {r.feeClearance != null ? r.feeClearance.toFixed(2) : <span className="text-g400">—</span>}
                  </td>
                  <td className="text-right font-mono text-g600">
                    {r.displayFeeClearance != null ? r.displayFeeClearance.toFixed(2) : <span className="text-g400">—</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollTable>

        <Pagination
          page={page}
          totalPages={totalPages}
          totalCount={totalCount}
          itemLabel="clearances"
          onPageChange={setPage}
        />
      </div>

      <AssessmentTypeFormModal 
        isOpen={isModalOpen} 
        onClose={() => setIsModalOpen(false)} 
        editingGuid={editingGuid} 
      />

      <AssessmentTypeViewModal 
        isOpen={isViewModalOpen}
        onClose={() => setIsViewModalOpen(false)}
        onEdit={handleEditFromView}
        viewingGuid={viewingGuid}
        canEdit={Boolean(permissions.edit)}
      />
      
      {successPopup && (
        <SuccessPopupModal
          title={successPopup.title}
          subtitle={successPopup.subtitle}
          onClose={() => setSuccessPopup(null)}
        />
      )}
      {failurePopup && (
        <FailurePopupModal
          title={failurePopup.title}
          subtitle={failurePopup.subtitle}
          onClose={() => setFailurePopup(null)}
        />
      )}

      {deleteTarget && (
        <div className="perm-delete-overlay" style={{ position: 'fixed', zIndex: 500 }}>
          <div className="perm-delete-card tab-panel-in" onClick={e => e.stopPropagation()}>
            <div className="perm-delete-icon"><i className="lni lni-trash-can"></i></div>
            <div className="perm-delete-title">Delete {deleteTarget.name}?</div>
            <div className="perm-delete-sub">
              This will permanently delete this assessment type. This can&apos;t be undone.
            </div>
            <div className="perm-delete-actions">
              <button className="btn btn-neu" onClick={() => setDeleteTarget(null)}>Cancel</button>
              <button className="btn btn-danger" disabled={deleteMut.isPending} onClick={confirmDelete}>
                <i className="lni lni-trash-can"></i> {deleteMut.isPending ? 'Deleting…' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
