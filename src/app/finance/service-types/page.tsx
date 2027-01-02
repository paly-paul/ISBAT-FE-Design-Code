'use client'
import { useState } from 'react'
import { ScrollTable } from '@/components/ScrollTable'
import { ActionMenu } from '@/components/ActionMenu'
import { Toast } from '@/components/Toast'
import { EmptyState } from '@/components/EmptyState'
import { TableLoadingState } from '@/components/TableLoadingState'
import { Pagination } from '@/components/Pagination'
import { PageHelpButton } from '@/components/HelpPanel'
import { ServiceTypeFormModal } from '@/components/modals/finance/ServiceTypeFormModal'
import { useServerTable } from '@/hooks/useServerTable'
import { SERVICE_TYPES_KEY, ServiceType, isServiceTypeGone, useDeleteServiceType } from '@/hooks/finance/useServiceTypes'
import { getServiceTypesPaged } from '@/lib/api/finance/serviceType'
import { usePagePermissions } from '@/hooks/users/usePagePermissions'

const PAGE_SIZE = 10

export default function Page() {
  const permissions = usePagePermissions()
  const [toast, setToast] = useState<{ msg: string; type: string } | null>(null)
  // The open form: a row to edit, or null for Add. undefined = closed.
  const [formTarget, setFormTarget] = useState<ServiceType | null | undefined>(undefined)
  const [deleteTarget, setDeleteTarget] = useState<ServiceType | null>(null)

  // One page at a time from the server, ordered by name. The API has no
  // search parameter, so there is no search box.
  const table = useServerTable({ queryKey: SERVICE_TYPES_KEY, fetchPage: getServiceTypesPaged, pageSize: PAGE_SIZE })
  const { items: rows, page, setPage, totalPages, totalCount } = table
  // searchPending also covers the next page loading.
  const isLoading = table.isLoading || table.searchPending
  const deleteServiceType = useDeleteServiceType()
  const hasActions = permissions.edit || permissions.delete

  function showToast(msg: string, type = '') { setToast({ msg, type }); setTimeout(() => setToast(null), 3500) }

  function confirmDelete() {
    if (!permissions.delete || !deleteTarget) return
    deleteServiceType.mutate(deleteTarget.serviceTypeGuid, {
      onSuccess: () => { setDeleteTarget(null); showToast('Service type deleted successfully', 'success') },
      onError: (error: Error) => {
        if (isServiceTypeGone(error)) setDeleteTarget(null)
        showToast(error.message || 'Failed to delete service type', 'error')
      },
    })
  }

  return (
    <>
      <div className="page active">
        <div className="pg-hdr">
          <div>
            <div className="pg-title">Service Types</div>
            <div className="pg-sub">Kinds of payment students choose when paying online, such as Tuition or Hostel</div>
          </div>
          <div className="flex items-center gap-[10px] flex-wrap">
            <PageHelpButton />
            {permissions.add && (
              <button className="btn btn-primary" onClick={() => setFormTarget(null)}>
                <i className="lni lni-plus"></i> Add Service Type
              </button>
            )}
          </div>
        </div>
        <div className="card">
          <div className="card-hdr">
            <div className="card-title"><span className="ctitle-icon"><i className="lni lni-layers"></i></span> Service Types</div>
          </div>
          <ScrollTable>
            <table>
              <thead>
                <tr>
                  <th style={{ width: 48 }}></th>
                  <th style={{ width: 64 }}>#</th>
                  <th>Service Name</th>
                </tr>
              </thead>
              <tbody>
                {isLoading
                  ? <TableLoadingState colSpan={3} />
                  : table.isError
                    ? <tr><td colSpan={3} className="text-clr-red text-center" style={{ padding: 16, fontSize: 12.5 }}><i className="lni lni-warning"></i> {table.error?.message || "Couldn't load service types."}</td></tr>
                    : rows.length === 0
                      ? <EmptyState colSpan={3} hasFilters={false} onClearFilters={() => {}} />
                      : rows.map((r, i) => (
                        <tr key={r.serviceTypeGuid}>
                          <td>
                            {hasActions && (
                              <ActionMenu>
                                {permissions.edit && <button className="btn btn-neu btn-sm" onClick={() => setFormTarget(r)}>
                                  <i className="lni lni-pencil"></i> Edit
                                </button>}
                                {permissions.delete && <button className="btn btn-neu btn-sm" onClick={() => setDeleteTarget(r)}>
                                  <i className="lni lni-trash-can"></i> Delete
                                </button>}
                              </ActionMenu>
                            )}
                          </td>
                          <td className="text-muted">{(page - 1) * PAGE_SIZE + i + 1}</td>
                          <td><strong>{r.serviceName}</strong></td>
                        </tr>
                      ))}
              </tbody>
            </table>
          </ScrollTable>
          <Pagination page={page} totalPages={totalPages} totalCount={totalCount} itemLabel="service types" onPageChange={setPage} />
        </div>
      </div>

      {formTarget !== undefined && (
        <ServiceTypeFormModal isOpen onClose={() => setFormTarget(undefined)} showToast={showToast} serviceType={formTarget} />
      )}
      <Toast toast={toast} />

      {deleteTarget && (
        <div className="perm-delete-overlay" style={{ position: 'fixed', zIndex: 500 }}>
          <div className="perm-delete-card tab-panel-in">
            <div className="perm-delete-icon"><i className="lni lni-trash-can"></i></div>
            <div className="perm-delete-title">Delete {deleteTarget.serviceName}?</div>
            <div className="perm-delete-sub">
              It will no longer be available for online payments. A service type that payments already use can&apos;t be deleted.
            </div>
            <div className="perm-delete-actions">
              <button className="btn btn-neu" onClick={() => setDeleteTarget(null)}>Cancel</button>
              <button className="btn btn-danger" disabled={deleteServiceType.isPending} onClick={confirmDelete}>
                <i className="lni lni-trash-can"></i> {deleteServiceType.isPending ? 'Deleting…' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
