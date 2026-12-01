'use client'
import { useEffect, useState } from 'react'
import { Toast } from '@/components/Toast'
import { ScrollTable } from '@/components/ScrollTable'
import { ActionMenu } from '@/components/ActionMenu'
import { EmptyState } from '@/components/EmptyState'
import { TableLoadingState } from '@/components/TableLoadingState'
import { SearchSelect } from '@/components/SearchSelect'
import { GuidColumnFilter } from '@/components/GuidColumnFilter'
import { ResitConfigFormModal } from './_components/ResitConfigFormModal'
import { ResitConfigViewModal } from './_components/ResitConfigViewModal'
import { useResitConfigs, useResitConfigsMulti, useDeleteResitConfig } from '@/hooks/assessment/useResitConfigs'
import { useIntakesDropdown } from '@/hooks/academic/useIntakes'
import { usePagePermissions } from '@/hooks/users/usePagePermissions'

const PAGE_SIZE = 10

export default function ResitConfigsPage() {
  const permissions = usePagePermissions()
  const [toast, setToast] = useState<{ msg: string; type: string } | null>(null)

  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingGuid, setEditingGuid] = useState<string | null>(null)

  const [isViewModalOpen, setIsViewModalOpen] = useState(false)
  const [viewingGuid, setViewingGuid] = useState<string | null>(null)

  const [deleteTarget, setDeleteTarget] = useState<string | null>(null)
  const [intakeFilterGuids, setIntakeFilterGuids] = useState<string[]>([])
  const [intakeFilterOpen, setIntakeFilterOpen] = useState(false)
  const [page, setPage] = useState(1)

  const { data: intakes = [], isLoading: intakesLoading } = useIntakesDropdown()
  const intakeOptions = intakes.map(i => ({ value: i.intakeGuid, label: i.description }))

  const isMultiIntakes = intakeFilterGuids.length > 1
  const singleQuery = useResitConfigs(page, PAGE_SIZE, intakeFilterGuids[0] || undefined, !isMultiIntakes)
  const multiQuery = useResitConfigsMulti(intakeFilterGuids, page, PAGE_SIZE, isMultiIntakes)
  const deleteMut = useDeleteResitConfig()

  const loading = isMultiIntakes ? multiQuery.isLoading : singleQuery.isLoading
  const fetching = isMultiIntakes ? multiQuery.isFetching : singleQuery.isFetching
  const pageItems = isMultiIntakes ? multiQuery.items : singleQuery.data?.items ?? []
  const totalCount = isMultiIntakes ? multiQuery.totalCount : singleQuery.data?.totalCount ?? 0
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE))

  useEffect(() => {
    if (!loading && page > totalPages) setPage(totalPages)
  }, [loading, page, totalPages])

  function applyIntakeFilter(vals: string[]) {
    setIntakeFilterGuids(vals)
    setPage(1)
    setIntakeFilterOpen(false)
  }

  function showToast(msg: string, type = '') {
    setToast({ msg, type })
    setTimeout(() => setToast(null), 3500)
  }

  function handleAddNew() {
    if (!permissions.add) return
    setEditingGuid(null)
    setIsModalOpen(true)
  }

  function handleEdit(guid: string) {
    if (!permissions.edit) return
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
    if (!deleteTarget || !permissions.delete) return
    try {
      await deleteMut.mutateAsync(deleteTarget)
      showToast('Resit Config deleted successfully', 'success')
      setDeleteTarget(null)
    } catch (err: any) {
      showToast(err.message || 'Failed to delete', 'error')
      setDeleteTarget(null)
    }
  }

  return (
    <div id="page-resit-configs">
      <div className="pg-hdr">
        <div>
          <h1 className="text-xl font-semibold text-g900">Resit Configs Master</h1>
          <p className="text-sm text-g500 mt-0.5">Manage resit exam windows and supplementary schedules</p>
        </div>
        <div className="flex flex-wrap gap-2 w-full sm:w-auto">
          {permissions.add && (
            <button className="btn btn-primary flex-1 sm:flex-none justify-center whitespace-nowrap" onClick={handleAddNew}>
              <i className="lni lni-plus" /> Create Resit Window
            </button>
          )}
        </div>
      </div>

      <div className="card">
        <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
          <div>
            <h2 className="text-base font-semibold text-g800">Resit Configurations</h2>
            <p className="text-xs text-g400 mt-0.5">{totalCount.toLocaleString()} total entries</p>
          </div>

          <div className="flex items-center gap-2">
            <SearchSelect
              options={intakeOptions}
              value={intakeFilterGuids.length === 1 ? intakeFilterGuids[0] : ''}
              onChange={val => applyIntakeFilter(val ? [val] : [])}
              placeholder={intakeFilterGuids.length > 1 ? `${intakeFilterGuids.length} intakes selected` : 'All Intakes'}
              style={{ width: 200, margin: 0 }}
            />
          </div>
        </div>

        <ScrollTable
          filters={{ academicIntakeGuid: intakeFilterGuids }}
          onResetFilters={() => applyIntakeFilter([])}
        >
          <table>
            <thead>
              <tr>
                <th style={{ width: 48 }}></th>
                <th>Reference Code</th>
                <GuidColumnFilter
                  label="Academic Intake"
                  options={intakeOptions}
                  isLoading={intakesLoading}
                  isOpen={intakeFilterOpen}
                  activeFilter={intakeFilterGuids}
                  onToggle={e => { e.stopPropagation(); setIntakeFilterOpen(v => !v) }}
                  onSelect={applyIntakeFilter}
                  onClear={() => applyIntakeFilter([])}
                  onClose={() => setIntakeFilterOpen(false)}
                />
                <th>Start Date</th>
                <th>End Date</th>
                <th style={{ width: 100 }}>Status</th>
              </tr>
            </thead>
            <tbody style={{ opacity: fetching && !loading ? 0.6 : 1 }}>
              {loading
                ? <TableLoadingState colSpan={6} />
                : pageItems.length === 0
                  ? <EmptyState colSpan={6} hasFilters={intakeFilterGuids.length > 0} onClearFilters={() => applyIntakeFilter([])} />
                  : null}
              {pageItems.map(r => {
                const intakeDesc = intakes.find(i => i.intakeGuid === r.academicIntakeGuid)?.description || 'Unknown'
                return (
                  <tr key={r.resitConfigGuid}>
                    <td>
                      <ActionMenu>
                        <button className="btn btn-neu btn-sm" onClick={() => handleView(r.resitConfigGuid)}>
                          <i className="lni lni-eye" /> View
                        </button>
                        {permissions.edit && (
                          <button className="btn btn-neu btn-sm" onClick={() => handleEdit(r.resitConfigGuid)}>
                            <i className="lni lni-pencil" /> Edit
                          </button>
                        )}
                        {permissions.delete && (
                          <button className="btn btn-neu btn-sm text-clr-red" onClick={() => setDeleteTarget(r.resitConfigGuid)}>
                            <i className="lni lni-trash-can" /> Delete
                          </button>
                        )}
                      </ActionMenu>
                    </td>
                    <td className="font-medium text-g800">{r.refCode}</td>
                    <td className="text-g600">{intakeDesc}</td>
                    <td className="font-mono text-sm text-g600">{r.startDate ? new Date(r.startDate).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}</td>
                    <td className="font-mono text-sm text-g600">{r.endDate ? new Date(r.endDate).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}</td>
                    <td>
                      {r.isActive
                        ? <span className="badge badge-green">Active Window</span>
                        : <span className="badge badge-red">Inactive</span>}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </ScrollTable>

        {totalCount > 0 && (
          <div className="flex items-center justify-between mt-3" style={{ fontSize: 12.5, color: 'var(--g500)' }}>
            <span>Page {page} of {totalPages}</span>
            <div className="flex gap-2">
              <button className="btn btn-neu btn-sm" disabled={page <= 1} onClick={() => setPage(p => Math.max(1, p - 1))}>
                <i className="lni lni-chevron-left" /> Previous
              </button>
              <button className="btn btn-neu btn-sm" disabled={page >= totalPages} onClick={() => setPage(p => Math.min(totalPages, p + 1))}>
                Next <i className="lni lni-chevron-right" />
              </button>
            </div>
          </div>
        )}
      </div>

      <ResitConfigFormModal
        isOpen={isModalOpen && (editingGuid ? Boolean(permissions.edit) : Boolean(permissions.add))}
        onClose={() => setIsModalOpen(false)}
        showToast={showToast}
        editingGuid={editingGuid}
      />

      <ResitConfigViewModal
        isOpen={isViewModalOpen}
        onClose={() => setIsViewModalOpen(false)}
        onEdit={handleEditFromView}
        viewingGuid={viewingGuid}
        canEdit={Boolean(permissions.edit)}
      />

      <Toast toast={toast} />

      {deleteTarget && permissions.delete && (
        <div className="perm-delete-overlay" style={{ position: 'fixed', zIndex: 500 }} onClick={() => setDeleteTarget(null)}>
          <div className="perm-delete-card tab-panel-in" onClick={e => e.stopPropagation()}>
            <div className="perm-delete-icon"><i className="lni lni-trash-can"></i></div>
            <div className="perm-delete-title">Delete Resit Config?</div>
            <div className="perm-delete-sub">
              This will remove the resit configuration entry. This action cannot be undone.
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
